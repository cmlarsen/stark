import { create } from "zustand";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import type { RightPanelSurface, useRightPanelStore } from "~/rightPanelStore";
import { useEngineeringInterface } from "./studioInterface";
import { RIGHT_PANEL_SHEET_MEDIA_QUERY } from "./workbenchLayout";

/** What fills the phone's screen. Print, opened by its own button, is no stop on the bar. */
export type PhonePlace = "overview" | "model" | "print" | "chat";

/**
 * The chat that is in front of its open panel, and the one on screen, by thread key. The panel stays
 * open behind it, so going back to the model shows it as it was, with no reload.
 */
export const usePhoneChat = create<{
  readonly front: string | null;
  readonly onScreen: string | null;
}>()(() => ({ front: null, onScreen: null }));

/** Brings a chat in front of its panel: the one named, else the one on screen. */
export const showPhoneChat = (threadKey?: string) =>
  usePhoneChat.setState((state) => ({ front: threadKey ?? state.onScreen }));

/** Brings the panel in front of the chat. */
export const showPhonePanel = () => usePhoneChat.setState({ front: null });

/** A window too small for the chat and the model side by side, in Stark's own interface. */
export function usePhoneLayout(): boolean {
  const narrow = useMediaQuery(RIGHT_PANEL_SHEET_MEDIA_QUERY);
  return useEngineeringInterface() && narrow;
}

type Panels = Pick<
  ReturnType<typeof useRightPanelStore.getState>,
  "byThreadKey" | "userActionRevisionByThreadKey"
>;

/** Whether this change to the panels is the person opening a surface in this chat's. */
export function openedByPerson(threadKey: string, now: Panels, before: Panels): boolean {
  const panel = now.byThreadKey[threadKey];
  const was = before.byThreadKey[threadKey];
  return (
    now.userActionRevisionByThreadKey[threadKey] !==
      before.userActionRevisionByThreadKey[threadKey] &&
    panel?.isOpen === true &&
    (was?.isOpen !== true || panel.activeSurfaceId !== was.activeSurfaceId)
  );
}

const isPrint = (surface: RightPanelSurface) =>
  surface.kind === "plugin-app" && surface.pluginId === "print";

/** The place on screen. A document opens from the Overview, so it stands there. */
export function phonePlace(input: {
  readonly chatInFront: boolean;
  readonly panelOpen: boolean;
  readonly surface: RightPanelSurface | null;
}): PhonePlace {
  if (input.chatInFront || !input.panelOpen) return "chat";
  if (input.surface?.kind !== "plugin-app") return "overview";
  return isPrint(input.surface) ? "print" : "model";
}

/** The model the bar goes back to: the one in front, else the one opened last. */
export function phoneModel(
  surfaces: ReadonlyArray<RightPanelSurface>,
  activeId: string | null,
): RightPanelSurface | null {
  const models = surfaces.filter((surface) => surface.kind === "plugin-app" && !isPrint(surface));
  return models.find((surface) => surface.id === activeId) ?? models.at(-1) ?? null;
}
