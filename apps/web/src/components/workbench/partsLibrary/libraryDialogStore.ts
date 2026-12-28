import type { StudioHardwareSpec } from "@t3tools/contracts";
import { create } from "zustand";

import type { ReleaseSource } from "./useLibrary";

/** Which of the parts library's dialogs is open. Its host is on the page and in a project's toolbar. */
export type LibraryDialog =
  /** Add a part (`id` null) or release its next version. */
  | { readonly kind: "release"; readonly id: string | null; readonly source: ReleaseSource }
  | { readonly kind: "part"; readonly id: string }
  | { readonly kind: "insert"; readonly cwd: string }
  /** Standard hardware, into a project or (`cwd` null) the library alone. */
  | { readonly kind: "hardware"; readonly cwd: string | null }
  /** Another version or other sizes for a part in a project; opens at `version`. */
  | {
      readonly kind: "change";
      readonly cwd: string;
      readonly module: string;
      readonly part: string;
      readonly name: string;
      readonly version: number;
    };

export const useLibraryDialogStore = create<{
  readonly dialog: LibraryDialog | null;
  /** What Insert hardware last created, which it opens on: a screw, then its nut and washer. */
  readonly lastHardware: StudioHardwareSpec | null;
  readonly show: (dialog: LibraryDialog) => void;
  readonly close: () => void;
}>()((set) => ({
  dialog: null,
  lastHardware: null,
  show: (dialog) => set({ dialog }),
  close: () => set({ dialog: null }),
}));
