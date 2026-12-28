import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import {
  makeMcpAppHost,
  McpAppHostRefusal,
  mcpAppStyleVariables,
  mcpResourceBytes,
  type McpAppCallToolResult,
  type McpAppHost,
  type McpAppHostContext,
} from "@t3tools/client-runtime/mcp-apps";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  CommandId,
  EnvironmentId,
  MessageId,
  PluginId,
  PluginOperationError,
  ThreadId,
  type PluginViewDocument,
} from "@t3tools/contracts";
import { readMcpAppCsp } from "@t3tools/shared/mcpApp";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import Constants from "expo-constants";
import { msg, useGT } from "gt-react-native";
import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppBar } from "../../components/ui/AppBar";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { useBarOverlap } from "../../components/ui/useBarInset";
import { m } from "../../i18n/messages";
import { shareGeneratedAttachment } from "../../lib/attachmentDownload";
import { mobileHtmlRenderTheme } from "../../lib/htmlRenderTheme";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { uuidv4 } from "../../lib/uuid";
import { pluginEnvironment } from "../../state/plugins";
import { enqueueThreadOutboxMessage } from "../../state/thread-outbox";
import { useAtomCommand } from "../../state/use-atom-command";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { pluginViewPage } from "./pluginViewPage";

const APP_VERSION = Constants.expoConfig?.version ?? "0.0.0";
const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;

type PluginViewScreenProps = StaticScreenProps<{
  readonly environmentId: string;
  readonly threadId: string;
  readonly pluginId: string;
  readonly server: string;
  readonly tool: string;
  readonly resourceUri: string;
  readonly title: string;
  readonly argumentsJson: string;
  readonly file?: string;
}>;

type Failure = { readonly cause: Parameters<typeof squashAtomCommandFailure>[0]["cause"] };

const isPluginOperationError = Schema.is(PluginOperationError);

const refusal = (failure: Failure) => {
  const error = squashAtomCommandFailure(failure);
  return new McpAppHostRefusal({
    message:
      error instanceof Error && error.message.trim() !== "" ? error.message : "Request failed.",
  });
};

/** A slow call is the plugin's own error, so the view says so and keeps calling, as on the desktop. */
const timedOut = (failure: Failure): McpAppCallToolResult | null => {
  const error = squashAtomCommandFailure(failure);
  return isPluginOperationError(error) && error.reason === "timed_out"
    ? { isError: true, content: [{ type: "text", text: error.message }] }
    : null;
};

const confirm = (title: string, message: string, action: string) =>
  new Promise<void>((resolve, reject) => {
    const decline = () => reject(new McpAppHostRefusal({ message: "Declined by the user." }));
    Dialog.alert(
      title,
      message,
      [
        { text: m(msg("Cancel")), style: "cancel", onPress: decline },
        { text: action, onPress: () => resolve() },
      ],
      { cancelable: true, onDismiss: decline },
    );
  });

type Loaded =
  | { readonly _tag: "loading" }
  | { readonly _tag: "error"; readonly message: string }
  | {
      readonly _tag: "ready";
      readonly document: PluginViewDocument;
      readonly secret: string;
      readonly html: string;
      readonly baseUrl: string;
    };

/** One of Stark's CAD or Print pages, full screen. Its calls go through the server connection. */
export function PluginViewScreen({ route }: PluginViewScreenProps) {
  const gt = useGT();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const barOverlap = useBarOverlap();
  const { params } = route;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState<Loaded>({ _tag: "loading" });
  const [generation, setGeneration] = useState(0);
  const openView = useAtomCommand(pluginEnvironment.openView, { reportFailure: false });
  const request = useAtomCommand(pluginEnvironment.request, { reportFailure: false });

  const { themeId, themeAppearance, themeVariables, systemColorsActive } =
    useAppearancePreferences();
  const theme = mobileHtmlRenderTheme({
    themeId,
    appearance: themeAppearance,
    variables: themeVariables,
    systemColors: systemColorsActive,
    platform: Platform.OS,
  });

  const open = useRef(openView);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the server to run the page's tool when the screen opens and on Try again, dropping a superseded answer
  useEffect(() => {
    let cancelled = false;
    void open
      .current({
        environmentId: EnvironmentId.make(params.environmentId),
        input: {
          threadId: ThreadId.make(params.threadId),
          pluginId: PluginId.make(params.pluginId),
          server: params.server,
          tool: params.tool,
          arguments: JSON.parse(params.argumentsJson) as Record<string, unknown>,
          ...(params.file === undefined ? {} : { file: params.file }),
        },
      })
      .then((result) => {
        if (cancelled) return;
        if (result._tag === "Success") {
          const secret = uuidv4();
          setLoaded({
            _tag: "ready",
            document: result.value,
            secret,
            html: pluginViewPage(result.value, secret),
            baseUrl: `https://${uuidv4()}.invalid/`,
          });
        } else if (!isAtomCommandInterrupted(result)) {
          setLoaded({ _tag: "error", message: refusal(result).message });
        }
      });
    return () => {
      cancelled = true;
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- Bumped by Try again to reopen.
  }, [params, generation]);

  const reload = () => {
    setLoaded({ _tag: "loading" });
    setGeneration((value) => value + 1);
  };

  const live = { theme, size, request };
  const latest = useRef(live);
  const host = useRef<McpAppHost | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes the committed theme and size to the page's long-lived host
  useEffect(() => {
    const previous = latest.current;
    latest.current = live;
    if (previous.theme !== theme || previous.size !== size) host.current?.updateHostContext();
  });

  const ready = loaded._tag === "ready" ? loaded : null;
  // Per-render values are read through `latest`: a new callback would detach the page and its host.
  const attachWebView = (view: WebView<object> | null) => {
    if (view === null || ready === null) return;
    const call = async (
      method: "tools/call" | "resources/read",
      callParams: Record<string, unknown>,
    ): Promise<unknown> => {
      const result = await latest.current.request({
        environmentId: EnvironmentId.make(params.environmentId),
        input: {
          threadId: ThreadId.make(params.threadId),
          pluginId: PluginId.make(params.pluginId),
          server: params.server,
          method,
          params: callParams,
        },
      });
      if (result._tag === "Success") return result.value.result;
      const late = method === "tools/call" ? timedOut(result) : null;
      if (late !== null) return late;
      throw refusal(result);
    };
    const csp = readMcpAppCsp(ready.document.csp);
    const created = makeMcpAppHost({
      app: {
        attachmentId: "",
        server: params.server,
        tool: params.tool,
        resourceUri: params.resourceUri,
        ...(csp === undefined ? {} : { csp }),
      },
      hostVersion: APP_VERSION,
      post: (message) =>
        view.injectJavaScript(
          `window.__starkViewReceive&&window.__starkViewReceive(${JSON.stringify(message)});true;`,
        ),
      hostContext: () =>
        ({
          theme: latest.current.theme.appearance,
          styles: { variables: mcpAppStyleVariables(latest.current.theme.variables) },
          displayMode: "inline",
          availableDisplayModes: ["inline"],
          containerDimensions: latest.current.size,
          platform: "mobile",
          locale: Intl.DateTimeFormat().resolvedOptions().locale,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          userAgent: `t3-code/${APP_VERSION}`,
          deviceCapabilities: { touch: true, hover: false },
          safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
          // The CAD tools need a pointer and a wide window, so the phone takes the simple layout.
          "studio/editLayout": "ai",
        }) as McpAppHostContext,
      callTool: async (input) =>
        (await call("tools/call", {
          name: input.name,
          arguments: input.arguments,
        })) as McpAppCallToolResult,
      readResource: ({ uri }) => call("resources/read", { uri }),
      openLink: async (url) => {
        await confirm(
          m(msg("Open a link from {server}?", { server: params.title })),
          url,
          m(msg("Open", { $context: "verb, opens a link" })),
        );
        if (!(await tryOpenExternalUrl(url, "mcp-app"))) {
          throw new McpAppHostRefusal({ message: "Cannot open link." });
        }
      },
      sendMessage: async (text) => {
        await confirm(
          m(msg("Send this message from {server}?", { server: params.title })),
          text,
          m(msg("Send", { $context: "verb, sends the message" })),
        );
        await enqueueThreadOutboxMessage({
          environmentId: EnvironmentId.make(params.environmentId),
          threadId: ThreadId.make(params.threadId),
          messageId: MessageId.make(uuidv4()),
          commandId: CommandId.make(uuidv4()),
          text,
          attachments: [],
          dispatchMode: "queue",
          createdAt: new Date().toISOString(),
        });
      },
      updateModelContext: async (context) => {
        // An empty context clears what was added, and nothing ever is here.
        if ((context.content ?? []).length === 0) return;
        throw new McpAppHostRefusal({ message: "Cannot add to a chat from the mobile app." });
      },
      requestDisplayMode: async () => "inline",
      downloadFile: async (files) => {
        await confirm(
          m(msg("Save a file from {server}?", { server: params.title })),
          files.map((file) => file.name).join(", "),
          m(msg("Save", { $context: "verb, confirm button" })),
        );
        for (const file of files) {
          let bytes: Uint8Array | undefined;
          let mimeType = file.mimeType ?? "application/octet-stream";
          if (file._tag === "embedded") {
            bytes = file.bytes;
          } else {
            const read = (await call("resources/read", { uri: file.uri })) as {
              readonly contents?: ReadonlyArray<{ readonly mimeType?: unknown }>;
            };
            const content = read?.contents?.[0];
            bytes = mcpResourceBytes(content);
            if (typeof content?.mimeType === "string") mimeType = content.mimeType;
          }
          if (bytes === undefined || bytes.byteLength > MAX_DOWNLOAD_BYTES) {
            throw new McpAppHostRefusal({
              message: `Cannot save ${file.name}. ${bytes === undefined ? "It has no contents." : "It is larger than 25 MB."}`,
            });
          }
          const shared = await shareGeneratedAttachment({
            bytes,
            attachment: { name: file.name, mimeType },
            signal: new AbortController().signal,
          });
          if (!shared) {
            throw new McpAppHostRefusal({
              message: `Cannot save ${file.name}. Sharing is not available on this device.`,
            });
          }
        }
      },
      onRequestTeardown: () => navigation.goBack(),
      onSizeChanged: () => {},
    });
    created.setToolCall({
      arguments: ready.document.toolInput,
      result: ready.document.toolResult as McpAppCallToolResult | undefined,
    });
    host.current = created;
    return () => {
      if (host.current === created) host.current = null;
      void created.teardown();
    };
  };
  const receive = (event: WebViewMessageEvent) => {
    let envelope: unknown;
    try {
      envelope = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (!Predicate.isObject(envelope) || envelope.secret !== ready?.secret) return;
    host.current?.receive(envelope.message);
  };

  return (
    <View className="flex-1 bg-screen">
      <AppBar title={params.title} onClose={() => navigation.goBack()} />
      <View
        className="flex-1"
        style={{ marginTop: barOverlap, marginBottom: insets.bottom }}
        onLayout={(event) => {
          const width = Math.round(event.nativeEvent.layout.width);
          const height = Math.round(event.nativeEvent.layout.height);
          setSize((current) =>
            current.width === width && current.height === height ? current : { width, height },
          );
        }}
      >
        {loaded._tag === "error" ? (
          <View className="flex-1 items-center justify-center gap-4 p-6">
            <Text className="text-center text-sm text-foreground-muted">{loaded.message}</Text>
            <View className="items-center">
              <Button label={gt("Try again")} tone="secondary" onPress={reload} />
            </View>
          </View>
        ) : ready === null || size.width === 0 ? (
          <View className="flex-1 items-center justify-center">
            <AppActivityIndicator />
          </View>
        ) : (
          <WebView<object>
            key={ready.baseUrl}
            ref={attachWebView}
            source={{ html: ready.html, baseUrl: ready.baseUrl }}
            accessibilityLabel={params.title}
            style={{ flex: 1, backgroundColor: "transparent" }}
            incognito
            bounces={false}
            scrollEnabled={false}
            originWhitelist={["*"]}
            setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={(navigationRequest) =>
              navigationRequest.isTopFrame === false ||
              navigationRequest.url === ready.baseUrl ||
              navigationRequest.url.startsWith("about:")
            }
            onContentProcessDidTerminate={reload}
            onRenderProcessGone={reload}
            onMessage={receive}
          />
        )}
      </View>
    </View>
  );
}
