// Studio's items in the desktop Help menu, spread in by `DesktopApplicationMenu.ts` with one line.
import * as Effect from "effect/Effect";
import type * as Electron from "electron";

import * as ElectronShell from "../electron/ElectronShell.ts";

/** Stark's own issues: the Discord is text-to-cad's and Studio's. */
export const FEEDBACK_URL = "https://github.com/cmlarsen/stark/issues";

const openFeedback = Effect.gen(function* () {
  const shell = yield* ElectronShell.ElectronShell;
  yield* shell.openExternal(FEEDBACK_URL);
}).pipe(Effect.withSpan("desktop.menu.openFeedback"));

/** After T3's own Help items; `run` is the menu's runner, which logs a failed action. */
export const helpMenuItems = (
  run: (action: string, effect: Effect.Effect<void, never, ElectronShell.ElectronShell>) => void,
): Electron.MenuItemConstructorOptions[] => [
  { type: "separator" },
  {
    label: "Report a problem",
    click: () => run("open-feedback", openFeedback),
  },
];
