import type { EnvironmentId } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { Dialog, DialogPopup } from "../../ui/dialog";
import { ChangeDialog } from "./ChangeDialog";
import { HardwareDialog } from "./HardwareDialog";
import { InsertDialog } from "./InsertDialog";
import { type LibraryDialog, useLibraryDialogStore } from "./libraryDialogStore";
import { PartDialog } from "./PartDialog";
import { ReleaseDialog } from "./ReleaseDialog";
import { useLibraryParts } from "./useLibrary";

/** The parts library's dialogs, one at a time (`libraryDialogStore.ts`). */
export function LibraryDialogs(props: {
  readonly environmentId: EnvironmentId;
  readonly onPlace: ((module: string) => void) | null;
}) {
  const { dialog, close } = useLibraryDialogStore();
  return (
    <Dialog open={dialog !== null} onOpenChange={(open) => !open && close()}>
      <DialogPopup className="max-w-xl">
        {dialog === null ? null : <Shown {...props} dialog={dialog} onClose={close} />}
      </DialogPopup>
    </Dialog>
  );
}

function Shown(props: {
  readonly environmentId: EnvironmentId;
  readonly onPlace: ((module: string) => void) | null;
  readonly dialog: LibraryDialog;
  readonly onClose: () => void;
}): ReactNode {
  const { environmentId, dialog, onClose } = props;
  const { parts } = useLibraryParts(environmentId);
  switch (dialog.kind) {
    case "release": {
      const part = parts.find(({ id }) => id === dialog.id) ?? null;
      if (part === null && dialog.id !== null) return null;
      return (
        <ReleaseDialog
          environmentId={environmentId}
          source={dialog.source}
          part={part}
          onClose={onClose}
        />
      );
    }
    case "part": {
      const part = parts.find(({ id }) => id === dialog.id);
      return part === undefined ? null : (
        <PartDialog key={part.id} environmentId={environmentId} part={part} onClose={onClose} />
      );
    }
    case "insert":
      return (
        <InsertDialog
          environmentId={environmentId}
          parts={parts}
          cwd={dialog.cwd}
          onPlace={props.onPlace}
          onClose={onClose}
        />
      );
    case "hardware":
      return (
        <HardwareDialog
          environmentId={environmentId}
          parts={parts}
          cwd={dialog.cwd}
          onPlace={props.onPlace}
          onClose={onClose}
        />
      );
    case "change":
      return (
        <ChangeDialog
          environmentId={environmentId}
          cwd={dialog.cwd}
          module={dialog.module}
          name={dialog.name}
          versions={parts.find(({ id }) => id === dialog.part)?.versions ?? []}
          version={dialog.version}
          onClose={onClose}
        />
      );
  }
}
