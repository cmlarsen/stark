import "./phone.css";

import type { ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { BoxIcon, LayoutGridIcon, type LucideIcon, MessageSquareIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "~/lib/utils";
import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
import {
  phoneModel,
  phonePlace,
  showPhoneChat,
  showPhonePanel,
  usePhoneChat,
  usePhoneLayout,
} from "./phonePlace";
import { usePhoneKeyboard } from "./phoneKeyboard";
import { useLeadPart } from "./useLeadPart";
import { useOpenInWorkbench } from "./useOpenInWorkbench";

/** What the chat is doing while another place is on screen. */
type ChatNews = "reply" | "working" | "new" | null;

/**
 * A phone's bar at the foot of a project: its Overview, its model and its chat, each the whole
 * screen. The model is the one last open, else the project's lead part.
 */
export function PhoneBar(props: {
  readonly threadRef: ScopedThreadRef | null;
  readonly folder: string | null;
  /** The agent waits on an answer. */
  readonly waiting: boolean;
  readonly working: boolean;
}) {
  const phone = usePhoneLayout();
  return phone && props.threadRef !== null ? (
    <PhoneBarFor
      threadRef={props.threadRef}
      folder={props.folder}
      news={props.waiting ? "reply" : props.working ? "working" : null}
    />
  ) : null;
}

function PhoneBarFor(props: {
  readonly threadRef: ScopedThreadRef;
  readonly folder: string | null;
  readonly news: ChatNews;
}) {
  const { threadRef } = props;
  usePhoneKeyboard();
  const threadKey = scopedThreadKey(threadRef);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells callers outside this tree (a job handed to the chat) which chat is mounted, until it unmounts
  useEffect(() => {
    usePhoneChat.setState({ onScreen: threadKey });
    return () => usePhoneChat.setState({ onScreen: null });
  }, [threadKey]);
  const panel = useRightPanelStore((store) =>
    selectThreadRightPanelState(store.byThreadKey, threadRef),
  );
  const chatInFront = usePhoneChat((store) => store.front === threadKey);
  const lead = useLeadPart(threadRef.environmentId, props.folder);
  const openPart = useOpenInWorkbench(threadRef);
  const model = phoneModel(panel.surfaces, panel.activeSurfaceId);
  const place = phonePlace({
    chatInFront,
    panelOpen: panel.isOpen,
    surface: panel.surfaces.find((surface) => surface.id === panel.activeSurfaceId) ?? null,
  });
  // A turn that ended while the chat was out of sight has something to read in it.
  const working = props.news === "working";
  const [seen, setSeen] = useState({ working, unread: false });
  const unread = place !== "chat" && (seen.unread || (seen.working && !working));
  if (seen.working !== working || seen.unread !== unread) setSeen({ working, unread });
  const showModel = () => {
    if (model !== null) useRightPanelStore.getState().activateSurface(threadRef, model.id);
    else if (lead !== null) openPart(lead.file.path);
    showPhonePanel();
  };

  return (
    <nav
      aria-label="Project"
      data-studio-phone-bar=""
      className="absolute inset-x-0 bottom-0 z-40 flex border-t border-border bg-background"
    >
      <Place
        icon={LayoutGridIcon}
        label="Overview"
        current={place === "overview"}
        onClick={() => {
          useRightPanelStore.getState().open(threadRef, "files");
          showPhonePanel();
        }}
      />
      <Place
        icon={BoxIcon}
        label="Model"
        current={place === "model"}
        disabled={model === null && lead === null}
        onClick={showModel}
      />
      <Place
        icon={MessageSquareIcon}
        label="Chat"
        current={place === "chat"}
        news={place === "chat" ? null : (props.news ?? (unread ? "new" : null))}
        onClick={() => showPhoneChat(threadKey)}
      />
    </nav>
  );
}

const NEWS_LABEL = { reply: "Waiting for reply", working: "Working", new: "New message" } as const;

function Place(props: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly current: boolean;
  readonly disabled?: boolean;
  readonly news?: ChatNews;
  readonly onClick: () => void;
}) {
  const Icon = props.icon;
  const news = props.news ?? null;
  return (
    <button
      type="button"
      aria-current={props.current ? "page" : undefined}
      disabled={props.disabled}
      onClick={(event) => {
        // iOS focuses no button it taps, and the chat box would take the focus, keyboard and all.
        event.currentTarget.focus({ focusVisible: false });
        props.onClick();
      }}
      className={cn(
        "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:opacity-40",
        props.current || news === "reply" || news === "new"
          ? "font-medium text-foreground"
          : "text-muted-foreground",
      )}
    >
      <span className="relative">
        <Icon className="size-5" aria-hidden="true" />
        {news === "reply" || news === "new" ? (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-1 size-2 rounded-full bg-primary"
          />
        ) : null}
      </span>
      {news === null ? props.label : NEWS_LABEL[news]}
      {news === null ? null : <span className="sr-only">, {props.label}</span>}
    </button>
  );
}
