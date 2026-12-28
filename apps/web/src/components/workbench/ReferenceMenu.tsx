import { BoxIcon, DraftingCompassIcon, FileTextIcon, FolderIcon, ImageIcon } from "lucide-react";
import { type ReactElement, useRef, useState } from "react";

import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { REFERENCE_KINDS } from "./referenceFiles";
import { SketchDialog } from "./SketchDialog";
import { readStudioImport } from "./studioImportBridge";

const ICONS = { drawing: FileTextIcon, photo: ImageIcon, model: BoxIcon } as const;

/**
 * Add reference, the same menu everywhere the person gives the agent something to work from: Home's
 * box, the chat's, the Overview's References and the Brief. Each kind opens the file dialog on its
 * own formats; New sketch draws one here.
 */
export function ReferenceMenu(props: {
  readonly trigger: ReactElement;
  readonly onFiles: (files: File[]) => void;
  /** Takes files and folders by their paths; without it the last item picks files alone. */
  readonly onPaths?: (paths: ReadonlyArray<string>) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [sketching, setSketching] = useState(false);
  const bridge = readStudioImport();
  const { onPaths } = props;
  const choose = (accept: string) => {
    if (input.current === null) return;
    input.current.accept = accept;
    input.current.click();
  };
  const chooseAny = () => {
    if (bridge === null || onPaths === undefined) choose("");
    else {
      void bridge.pick("Add reference").then((paths) => {
        if (paths.length > 0) onPaths(paths);
      });
    }
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Reference files"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length > 0) props.onFiles(files);
        }}
      />
      <Menu>
        <MenuTrigger render={props.trigger} />
        <MenuPopup align="start" sideOffset={6}>
          {REFERENCE_KINDS.map((kind) => {
            const Icon = ICONS[kind.id];
            return (
              <MenuItem key={kind.id} onClick={() => choose(kind.accept)}>
                <Icon aria-hidden="true" />
                {kind.label}
              </MenuItem>
            );
          })}
          <MenuItem onClick={() => setSketching(true)}>
            <DraftingCompassIcon aria-hidden="true" />
            New sketch…
          </MenuItem>
          <MenuSeparator />
          <MenuItem onClick={chooseAny}>
            <FolderIcon aria-hidden="true" />
            {bridge === null || onPaths === undefined ? "Other files…" : "Other files or folder…"}
          </MenuItem>
        </MenuPopup>
      </Menu>
      <SketchDialog open={sketching} onOpenChange={setSketching} onAttach={props.onFiles} />
    </>
  );
}
