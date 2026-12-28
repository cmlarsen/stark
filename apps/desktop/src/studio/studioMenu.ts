// Studio's items in the desktop Help menu, spread in by `DesktopApplicationMenu.ts` with one line.
import * as Effect from "effect/Effect";
import type * as Electron from "electron";

import * as DesktopWindow from "../window/DesktopWindow.ts";

/** The page opens the report (`components/workbench/ReportProblem.tsx`), as its own buttons do. */
const reportProblem = Effect.gen(function* () {
  const desktopWindow = yield* DesktopWindow.DesktopWindow;
  yield* desktopWindow.dispatchMenuAction("report-problem", { reveal: true });
}).pipe(Effect.withSpan("desktop.menu.reportProblem"));

/** After T3's own Help items; `run` is the menu's runner, which logs a failed action. */
export const helpMenuItems = (
  run: (
    action: string,
    effect: Effect.Effect<void, DesktopWindow.DesktopWindowError, DesktopWindow.DesktopWindow>,
  ) => void,
): Electron.MenuItemConstructorOptions[] => [
  { type: "separator" },
  {
    label: "Report a Problem…",
    click: () => run("report-problem", reportProblem),
  },
];
