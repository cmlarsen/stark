import { create } from "zustand";

import { formatShortcutLabel } from "~/keybindings";
import { getLocalFileManagerName } from "~/lib/utils";

/**
 * Studio's tour, the first time a workspace opens (`StudioTour`): the project, its Overview, the
 * tabs, New, the model and how to change it by pick or by hand, how checks report, and the Toolbox,
 * each pointed at where it is on screen.
 */
export interface TourStep {
  /** The element pointed at: `[data-tour="…"]`, or another selector. */
  readonly target: string;
  readonly title: string;
  readonly body: string;
  /** What it points at is in the sidebar, which a project opens folded: the step opens it. */
  readonly sidebar?: boolean;
}

/**
 * The steps in this computer's own words (`platform`, the browser's `navigator.platform`): its file
 * manager's name, and Cmd or Ctrl for a tab's number.
 */
export const tourSteps = (platform: string): ReadonlyArray<TourStep> => [
  {
    target: '[data-tour="project"]',
    sidebar: true,
    title: "Projects",
    body: `Lists each project and its chats. Use the … menu to rename a project, back it up or show it in ${getLocalFileManagerName(platform)}.`,
  },
  {
    target: "[data-pinned-project-tab]",
    title: "Overview",
    body: "Shows all files in the project: CAD, electronics, analysis and documents.",
  },
  {
    target: "[data-right-panel-tab-list]",
    title: "Tabs",
    body: `Shows open files. Press Ctrl+Tab for the next tab, or ${formatShortcutLabel(
      { key: "1", modKey: true, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false },
      platform,
    )} to 9 for a numbered tab.`,
  },
  {
    target: "[data-studio-new-tab]",
    title: "New",
    body: "The + button creates a part, board or document.",
  },
  {
    // The model view in front, whichever tab holds it (`KeptSurface`).
    target: "[data-studio-surface]:not([hidden])",
    title: "Change the model",
    body: "Click faces, edges or parts on the model, then enter the change in the box below it. The change and the selection are sent to the chat.",
  },
  {
    target: "[data-studio-cad-tools]",
    title: "CAD tools",
    body: "Shows or hides the ribbon and the FeatureManager. Changes are saved in the part's script.",
  },
  {
    target: "[data-pinned-project-tab]",
    title: "Checks",
    body: "Results are passed, warning or failed, and are shown in the Overview and under the part. Checks that were not run are marked.",
  },
  {
    // The Toolbox's button, the one way in, there whether the Toolbox is open or not.
    target: "[data-right-panel-toggle]",
    title: "Toolbox",
    body: "Contains tools for Analysis, Manufacturing and Documents. Click a tool to start it in the chat.",
  },
];

const DONE_KEY = "studio:tour-done";

export function tourDone(): boolean {
  try {
    return globalThis.localStorage?.getItem(DONE_KEY) === "1";
  } catch {
    return true;
  }
}

/**
 * The tour, open or not, and its step; it opens on its own once, and from Take the tour in ⌘K. Opened
 * on its own it gives way to the chat (`hold`): a reply or a question comes first, and it comes back
 * when the chat is quiet. Asked for, it stays.
 */
export const useTourStore = create<{
  readonly open: boolean;
  readonly step: number;
  /** Opened on its own, not from ⌘K. */
  readonly auto: boolean;
  readonly start: () => void;
  readonly startFirst: () => void;
  readonly hold: () => void;
  readonly next: () => void;
  readonly finish: () => void;
}>()((set) => ({
  open: false,
  step: 0,
  auto: false,
  start: () => set({ open: true, step: 0, auto: false }),
  startFirst: () => set({ open: true, step: 0, auto: true }),
  hold: () => set((state) => (state.auto ? { open: false, step: 0, auto: false } : state)),
  next: () => set((state) => ({ step: state.step + 1 })),
  finish: () => {
    set({ open: false, step: 0, auto: false });
    try {
      globalThis.localStorage?.setItem(DONE_KEY, "1");
    } catch {
      // Shown again next time, then.
    }
  },
}));

interface Box {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A target's box as the tour points at it: null for one with no size or wholly outside the window
 * (a folded sidebar slides its rows off screen), so its card is centered rather than pointing at
 * nothing.
 */
export function shownBox(
  rect: Box | undefined,
  window: { readonly width: number; readonly height: number },
): Box | null {
  if (rect === undefined || rect.width === 0 || rect.height === 0) return null;
  const outside =
    rect.left + rect.width <= 0 ||
    rect.top + rect.height <= 0 ||
    rect.left >= window.width ||
    rect.top >= window.height;
  return outside
    ? null
    : { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
}

/**
 * Where a step's card goes: under what it points at when there is room, else above it, its left
 * edge with the target's but kept inside the window by a margin; centered when there is no target.
 */
export function cardPlace(
  target: Box | null,
  card: { readonly width: number; readonly height: number },
  window: { readonly width: number; readonly height: number },
  gap = 12,
  margin = 16,
): { readonly top: number; readonly left: number } {
  if (target === null) {
    return {
      top: Math.max(margin, (window.height - card.height) / 2),
      left: Math.max(margin, (window.width - card.width) / 2),
    };
  }
  const below = target.top + target.height + gap;
  const top =
    below + card.height + margin <= window.height
      ? below
      : Math.max(margin, target.top - gap - card.height);
  const left = Math.min(Math.max(margin, target.left), window.width - card.width - margin);
  return { top, left: Math.max(margin, left) };
}
