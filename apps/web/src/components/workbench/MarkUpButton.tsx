import { PencilIcon } from "lucide-react";

import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { readStudioImport } from "./studioImportBridge";
import { useViewerEditState } from "./viewerEditState";

/**
 * Mark up: takes up the drawing tool of the CAD view in front (its Draw), to draw on the part and
 * send the drawing with a note. The view has no message for this, so the desktop app presses its
 * button (`studioMarkUp.ts`). Not shown over anything but a CAD view, or outside the desktop app.
 */
export function MarkUpButton(props: { readonly view: string | null }) {
  const { view } = props;
  const cad = useViewerEditState((store) => view !== null && store.byView[view] !== undefined);
  const markUp = readStudioImport()?.markUp;
  if (view === null || !cad || markUp === undefined) return null;
  const press = async () => {
    const frame = document.querySelector<HTMLIFrameElement>(
      `iframe[data-view-key="${CSS.escape(view)}"]`,
    );
    const pressed = frame !== null && (await markUp(frame.src).catch(() => false));
    if (pressed) frame.focus();
    else {
      toastManager.add({
        type: "error",
        title: "Cannot mark up the part",
        description: "The 3D view is not ready.",
      });
    }
  };
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="outline" size="sm" onClick={() => void press()}>
            <PencilIcon aria-hidden="true" />
            Mark up
          </Button>
        }
      />
      <TooltipPopup side="bottom">Draw on the part and describe the change</TooltipPopup>
    </Tooltip>
  );
}
