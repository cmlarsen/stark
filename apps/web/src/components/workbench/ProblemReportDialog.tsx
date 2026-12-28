import { useAtomValue } from "@effect/atom-react";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { FileIcon, PaperclipIcon, XIcon } from "lucide-react";
import { type ClipboardEvent, useId, useRef, useState } from "react";

import { APP_BASE_NAME, APP_VERSION } from "~/branding";
import { readFileAsDataUrl } from "~/lib/imageCompression";
import { readLocalApi } from "~/localApi";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { pluginEnvironment } from "~/state/plugins";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { studioProjectsEnvironment } from "~/state/studioProjects";
import { useAtomCommand } from "~/state/use-atom-command";
import { GitHubSignIn } from "../settings/GitHubSignIn";
import {
  problemBody,
  problemDetails,
  type ProblemScreen,
  problemTitle,
} from "../settings/reportProblem";
import { textToCadVersion } from "../settings/textToCadVersion";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { closeProblemReport, useProblemReportStore } from "./problemReportStore";

const MAX_FILES = 10;
const MAX_BYTES = 24 * 1024 * 1024;

interface ReportFile {
  readonly id: number;
  readonly file: File;
  /** As a data URL, which both shows an image and holds the base64 that is sent. */
  readonly url: string;
}

let nextFileId = 0;
const toReportFile = async (file: File): Promise<ReportFile> => ({
  id: nextFileId++,
  file,
  url: await readFileAsDataUrl(file),
});

const IMAGE_TYPE = /^image\/(png|jpeg|gif|webp)$/;

function ReportForm(props: {
  readonly screen: ProblemScreen;
  readonly environmentId: EnvironmentId;
  readonly sending: boolean;
  readonly setSending: (sending: boolean) => void;
}) {
  const { screen, environmentId, sending, setSending } = props;
  const id = useId();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tackle, setTackle] = useState(true);
  const [files, setFiles] = useState<ReadonlyArray<ReportFile>>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [signIn, setSignIn] = useState(false);
  const file = useAtomCommand(studioProjectsEnvironment.problemReportFile, {
    reportFailure: false,
  });
  const allowed = useAtomValue(
    studioProjectsEnvironment.problemReportFile.permissionAtom(environmentId),
  );
  const serverConfig = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const plugins = useEnvironmentQuery(pluginEnvironment.list({ environmentId, input: {} })).data
    ?.plugins;
  const details = problemDetails({
    appName: APP_BASE_NAME,
    version: APP_VERSION,
    textToCadVersion: textToCadVersion(plugins ?? []),
    platform: serverConfig?.environment.platform ?? null,
    screen,
  });
  const issueTitle = problemTitle(title, description);
  const ready = issueTitle !== "" && allowed && !sending;

  const attach = async (chosen: ReadonlyArray<File>) => {
    // Checked before reading, so a huge file is never loaded.
    if (files.length + chosen.length > MAX_FILES) {
      setError(`Cannot attach files. The limit is ${MAX_FILES} files.`);
      return;
    }
    if (
      [...files.map((entry) => entry.file), ...chosen].reduce((n, f) => n + f.size, 0) > MAX_BYTES
    ) {
      setError("Cannot attach files. The limit is 24 MB in total.");
      return;
    }
    try {
      const added = await Promise.all(chosen.map(toReportFile));
      setFiles((shown) => [...shown, ...added]);
      setError(null);
    } catch {
      setError("Cannot attach files. Folders and unreadable files are not supported.");
    }
  };

  const paste = (event: ClipboardEvent) => {
    const { types, files: pasted } = event.clipboardData;
    // Text copied from a document can carry a picture of itself, and pastes as text.
    const richText = types.includes("text/plain") && types.includes("text/html");
    if (pasted.length === 0 || richText || sending) return;
    event.preventDefault();
    void attach([...pasted]);
  };

  const send = async () => {
    if (!ready) return;
    setSending(true);
    setError(null);
    setSignIn(false);
    const result = await file({
      environmentId,
      input: {
        title: issueTitle,
        body: problemBody(description, details),
        tackle,
        files: files.map((entry) => ({
          name: entry.file.name,
          data: entry.url.slice(entry.url.indexOf(",") + 1),
        })),
      },
    });
    setSending(false);
    if (result._tag === "Failure") {
      const failure = squashAtomCommandFailure(result);
      setError(failure instanceof Error ? failure.message : "Cannot file issue. Try again.");
      setSignIn(
        typeof failure === "object" &&
          failure !== null &&
          "failure" in failure &&
          failure.failure === "sign-in",
      );
      return;
    }
    const { number, url, filesAttached } = result.value;
    closeProblemReport();
    toastManager.add({
      type: filesAttached ? "success" : "warning",
      title: `Issue #${number} filed`,
      ...(filesAttached
        ? {}
        : {
            description: "Files were not attached. The GitHub account does not have write access.",
          }),
      timeout: 10_000,
      actionProps: {
        children: "Open issue",
        onClick: () => void readLocalApi()?.shell.openExternal(url),
      },
    });
  };

  return (
    <form
      className="contents"
      onPaste={paste}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
        event.preventDefault();
        void send();
      }}
    >
      <DialogHeader>
        <DialogTitle>Report a problem</DialogTitle>
        <DialogDescription>
          Files a public GitHub issue with the attachments and app details below.
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-description`}>Description</Label>
          <Textarea
            id={`${id}-description`}
            rows={5}
            autoFocus
            value={description}
            disabled={sending}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-title`}>Title</Label>
          <Input
            id={`${id}-title`}
            value={title}
            disabled={sending}
            placeholder="First line of the description"
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-medium text-foreground">Attachments</span>
          <div className="flex min-h-14 flex-wrap items-center gap-2 rounded-lg border border-dashed p-2">
            {files.map((entry) => (
              <div key={entry.id} className="relative">
                {IMAGE_TYPE.test(entry.file.type) ? (
                  <img
                    src={entry.url}
                    alt={entry.file.name}
                    className="h-24 max-w-48 rounded-md border object-cover"
                  />
                ) : (
                  <div className="flex h-24 w-32 flex-col items-center justify-center gap-1 rounded-md border px-2 text-xs text-muted-foreground">
                    <FileIcon aria-hidden="true" className="size-5" />
                    <span className="line-clamp-2 text-center wrap-anywhere">
                      {entry.file.name}
                    </span>
                  </div>
                )}
                <span className="absolute end-1 top-1">
                  <Button
                    size="icon-xs"
                    variant="outline"
                    disabled={sending}
                    aria-label={`Remove ${entry.file.name}`}
                    onClick={() => setFiles(files.filter((shown) => shown.id !== entry.id))}
                  >
                    <XIcon aria-hidden="true" />
                  </Button>
                </span>
              </div>
            ))}
            <Button
              size="sm"
              variant="outline"
              disabled={sending}
              onClick={() => fileInput.current?.click()}
            >
              <PaperclipIcon aria-hidden="true" />
              Attach files…
            </Button>
            {files.length === 0 ? (
              <span className="text-xs text-muted-foreground">Or paste images or files.</span>
            ) : null}
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                const chosen = [...(event.target.files ?? [])];
                // So the same file can be chosen again after it is removed.
                event.target.value = "";
                if (chosen.length > 0) void attach(chosen);
              }}
            />
          </div>
        </div>
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">App details</summary>
          <pre className="mt-2 font-sans whitespace-pre-wrap wrap-anywhere">
            {details.join("\n")}
          </pre>
        </details>
        {allowed ? null : (
          <p className="text-sm text-muted-foreground">
            Cannot file issue. This device does not have source control permission.
          </p>
        )}
        {error === null ? null : (
          <p role="alert" className="text-sm text-destructive-foreground">
            {error}
          </p>
        )}
        {signIn ? (
          <GitHubSignIn environmentId={environmentId} onSignedIn={() => void send()} />
        ) : null}
      </DialogPanel>
      <DialogFooter>
        <Label className="me-auto">
          <Checkbox
            checked={tackle}
            disabled={sending}
            onCheckedChange={(on) => setTackle(on === true)}
          />
          Add tackle label
        </Label>
        <Button variant="outline" size="sm" disabled={sending} onClick={closeProblemReport}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!ready}>
          {sending ? "Filing…" : "File issue"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The one report dialog, over whatever page asked for it (`openProblemReport`). */
export function ProblemReportHost() {
  const screen = useProblemReportStore((store) => store.screen);
  const environmentId = usePrimaryEnvironmentId();
  const [sending, setSending] = useState(false);
  return (
    <Dialog
      open={screen !== null && environmentId !== null}
      // A press outside would lose what is written, and closing mid-send would lose its answer.
      disablePointerDismissal
      onOpenChange={(open) => {
        if (!open && !sending) closeProblemReport();
      }}
    >
      <DialogPopup>
        {screen === null || environmentId === null ? null : (
          <ReportForm
            screen={screen}
            environmentId={environmentId}
            sending={sending}
            setSending={setSending}
          />
        )}
      </DialogPopup>
    </Dialog>
  );
}
