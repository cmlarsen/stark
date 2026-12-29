import type { EnvironmentId } from "@t3tools/contracts";
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import {
  BugIcon,
  HomeIcon,
  type LucideIcon,
  PackageIcon,
  SettingsIcon,
  ToolCaseIcon,
  Trash2Icon,
} from "lucide-react";

import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "../ui/sidebar";
import { useAllChats, waitingChats } from "./allChats";
import { libraryHref } from "./library/librarySearch";
import { useOpenWorkspaceStore } from "./openWorkspace";
import { openProblemReport } from "./problemReportStore";
import { openToolbox, useToolboxOpen } from "./toolboxOpen";
import { setStudioInterface, useSimpleLevel } from "./studioInterface";
import { railMark } from "./studioPlaces";

/** Where each place's page is. */
type PlacePage = "/" | "/parts" | "/trash" | "/settings";

/**
 * Opens the Library, or one of its entries, as the sidebar and ⌘K do: from a project, its Make one
 * comes back there, where its New is.
 */
export function useOpenLibrary() {
  const navigate = useNavigate();
  const router = useRouter();
  const inProject = useOpenWorkspaceStore((store) => store.workspace !== null);
  return (entry?: string) =>
    void navigate(
      libraryHref({
        ...(entry === undefined ? {} : { entry }),
        ...(inProject ? { from: router.state.location.href } : {}),
      }),
    );
}

/**
 * Studio's places in the sidebar column: Home on top with how many chats wait on the person, the
 * parts library and the Toolbox under it, Trash and Settings at the foot. The Chats and Projects pages stay a link away
 * from Home.
 */
export function StudioHomeLink(props: { readonly environmentId: EnvironmentId }) {
  const waiting = waitingChats(useAllChats(props.environmentId).chats).length;
  const { mark, go, leave } = usePlaces();
  const openLibrary = useOpenLibrary();
  const toolboxShown = useToolboxOpen((state) => state.open);
  const simple = useSimpleLevel();
  return (
    <SidebarMenu aria-label="Stark">
      <PlaceItem
        icon={HomeIcon}
        label="Home"
        count={waiting}
        marked={mark === "home"}
        onClick={() => go("/")}
      />
      <PlaceItem
        icon={PackageIcon}
        label="Parts library"
        marked={mark === "parts"}
        onClick={() => go("/parts")}
      />
      {simple ? null : (
        <PlaceItem
          icon={ToolCaseIcon}
          label="Toolbox"
          marked={mark === "library" || toolboxShown}
          onClick={() => {
            leave();
            // In a project the Toolbox is its popup, the one way in; elsewhere, its page.
            if (!openToolbox()) openLibrary();
          }}
        />
      )}
    </SidebarMenu>
  );
}

/** How much of the app shows: the one switch between Simple and Engineer. The work stays open. */
function LevelSwitch() {
  const simple = useSimpleLevel();
  return (
    <div role="group" aria-label="Interface" className="mb-1 flex rounded-md bg-muted p-0.5">
      {(["simple", "engineering"] as const).map((level) => {
        const on = simple === (level === "simple");
        return (
          <button
            key={level}
            type="button"
            aria-pressed={on}
            onClick={() => setStudioInterface(level)}
            className={cn(
              "h-7 flex-1 rounded-sm text-xs outline-hidden ring-ring focus-visible:ring-2 focus-visible:ring-inset",
              on
                ? "bg-background font-medium text-foreground shadow-xs/5"
                : "text-muted-foreground",
            )}
          >
            {level === "simple" ? "Simple" : "Engineer"}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The level switch, Trash, Report a problem and Settings, at the foot of the column (`StudioHomeLink`). Inside Settings its row goes: pressing it
 * would do nothing, its section rows in the column above say where the person is, and Back is the
 * way out.
 */
export function StudioFootLinks() {
  const { mark, go } = usePlaces();
  return (
    <SidebarMenu aria-label="More">
      <LevelSwitch />
      <PlaceItem
        icon={Trash2Icon}
        label="Trash"
        marked={mark === "trash"}
        onClick={() => go("/trash")}
      />
      <PlaceItem
        icon={BugIcon}
        label="Report a problem…"
        marked={false}
        onClick={openProblemReport}
      />
      {mark === "settings" ? null : (
        <PlaceItem
          icon={SettingsIcon}
          label="Settings"
          marked={false}
          onClick={() => go("/settings")}
        />
      )}
    </SidebarMenu>
  );
}

function usePlaces() {
  const { isMobile, setOpenMobile } = useSidebar();
  const pathname = useLocation({ select: (location) => location.pathname });
  const navigate = useNavigate();
  const leave = () => {
    if (isMobile) setOpenMobile(false);
  };
  const go = (to: PlacePage) => {
    leave();
    void navigate({ to });
  };
  return { mark: railMark(pathname), go, leave };
}

function PlaceItem(props: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly marked: boolean;
  readonly count?: number;
  readonly onClick: () => void;
}) {
  const Icon = props.icon;
  const count = props.count ?? 0;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        size="compact"
        isActive={props.marked}
        aria-current={props.marked ? "page" : undefined}
        aria-label={count > 0 ? `${props.label}, ${count} waiting for reply` : props.label}
        onClick={props.onClick}
      >
        <Icon aria-hidden="true" />
        <span className="flex-1">{props.label}</span>
        {count > 0 ? (
          <Badge aria-hidden="true" variant="default" size="sm">
            {count > 9 ? "9+" : count}
          </Badge>
        ) : null}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
