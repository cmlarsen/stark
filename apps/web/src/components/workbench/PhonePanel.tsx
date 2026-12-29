import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react";
import { useEffect } from "react";

import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { type RightPanelSurface, useRightPanelStore } from "~/rightPanelStore";
import { RightPanelTabs, type RightPanelTabsProps } from "../RightPanelTabs";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { openedByPerson, showPhonePanel, usePhoneChat } from "./phonePlace";
import { useSimpleLevel } from "./studioInterface";
import { useStudioTabs } from "./studioRightPanelTabs";

/**
 * The workspace panel on a phone: the whole screen above the bar (`PhoneBar`), its tabs one menu
 * under the open one's name. Behind the chat it keeps its size, unseen and inert, so a model keeps
 * its canvas and its view.
 */
export function PhonePanel(props: Omit<RightPanelTabsProps, "mode">) {
  const { toolbar, layoutControls, ...tabs } = props;
  const chatInFront = usePhoneChat(
    (store) => store.front !== null && store.front === store.onScreen,
  );
  const simple = useSimpleLevel();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens to the panel store: a surface the person opened comes in front of the chat, one the agent opened waits behind it
  useEffect(
    () =>
      useRightPanelStore.subscribe((now, before) => {
        const chat = usePhoneChat.getState().onScreen;
        if (chat !== null && openedByPerson(chat, now, before)) showPhonePanel();
      }),
    [],
  );
  if (props.open !== true) return null;
  return (
    <div
      {...workspaceAreaProps("panel", 4)}
      inert={chatInFront}
      data-studio-phone-panel=""
      className={cn(
        "absolute inset-x-0 top-0 bottom-(--studio-phone-foot) z-30 flex min-w-0 flex-col bg-background",
        chatInFront && "pointer-events-none invisible",
      )}
    >
      {/* Takes the focus a newly opened panel is given, so no button shows a focus ring unasked. */}
      <div
        tabIndex={-1}
        data-workspace-focus-default=""
        className="flex h-(--workspace-topbar-height) shrink-0 items-center gap-1 border-b border-border px-2 outline-none"
      >
        {/* The window's own sidebar button floats here. */}
        <span aria-hidden="true" className="w-(--workspace-titlebar-control-size) shrink-0" />
        <SurfaceMenu
          surfaces={props.surfaces}
          activeSurfaceId={props.activeSurfaceId}
          onActivate={props.onActivate}
          onAddFiles={props.onAddFiles}
          onCloseSurface={props.onCloseSurface}
        />
        <div className="flex shrink-0 items-center">
          {toolbar}
          {simple ? null : layoutControls}
        </div>
      </div>
      <RightPanelTabs {...tabs} mode="sheet" />
    </div>
  );
}

function SurfaceMenu(
  props: Pick<
    RightPanelTabsProps,
    "surfaces" | "activeSurfaceId" | "onActivate" | "onAddFiles" | "onCloseSurface"
  >,
) {
  const studio = useStudioTabs(props);
  const titleOf = (surface: RightPanelSurface) =>
    surface.kind === "files" ? "Overview" : (studio.title(surface) ?? surface.kind);
  const front = props.surfaces.find((surface) => surface.id === props.activeSurfaceId);
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="ghost" size="sm" />}
        className="min-w-0 flex-1 justify-start"
      >
        <span className="truncate">{front === undefined ? "Overview" : titleOf(front)}</span>
        <ChevronDownIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start" className="min-w-56">
        {props.surfaces.map((surface) => (
          <MenuItem key={surface.id} onClick={() => props.onActivate(surface)}>
            <CheckIcon
              aria-hidden="true"
              className={cn(surface.id !== props.activeSurfaceId && "invisible")}
            />
            <span className="min-w-0 truncate">{titleOf(surface)}</span>
          </MenuItem>
        ))}
        {front === undefined || front.kind === "files" ? null : (
          <MenuItem onClick={() => props.onCloseSurface(front)}>
            <XIcon aria-hidden="true" />
            Close
          </MenuItem>
        )}
      </MenuPopup>
    </Menu>
  );
}
