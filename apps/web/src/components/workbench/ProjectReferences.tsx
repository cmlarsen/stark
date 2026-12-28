import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { PaperclipIcon } from "lucide-react";
import { useState } from "react";

import type { ComposerHandleRef } from "~/composerHandleContext";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { addToReferences } from "./attachToReferences";
import { drawAttachedPages } from "./drawingPages";
import { plainError } from "./importIntoProject";
import { FileCard, OverviewModule, ShowAll } from "./OverviewModules";
import type { ProjectFile } from "./projectFiles";
import { ReferenceMenu } from "./ReferenceMenu";
import { readStudioImport } from "./studioImportBridge";
import { CARD_GRID } from "./studioLayout";
import { usePictures } from "./usePictures";
import { refreshReferences, useReferences } from "./useReferences";

/** Two rows of cards at most widths. */
const FIRST = 8;
const PHOTO = /\.(?:png|jpe?g|webp|gif)$/i;

/**
 * The project's references on its Overview: the drawings, sketches, photos and models the agent
 * works from. What is added here is linked in the chat's box, for the person to say what it is for.
 */
export function ProjectReferences(props: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string;
  /** Every file of the project's own folder. */
  readonly paths: ReadonlyArray<string>;
  readonly mutationId: string | null;
  readonly composerRef: ComposerHandleRef | null;
  readonly folded: boolean;
  readonly onFold: () => void;
  readonly onOpen: (root: string, path: string) => void;
}) {
  const { environmentId, cwd, composerRef } = props;
  const files = useReferences({
    environmentId,
    cwd,
    paths: props.paths,
    mutationId: props.mutationId,
  });
  const [all, setAll] = useState(false);
  const [dragging, setDragging] = useState(false);
  const shown = all ? files : files.slice(0, FIRST);
  const pictures = usePictures({
    environmentId,
    cwd,
    paths: shown.filter((file) => !PHOTO.test(file.path)).map((file) => file.path),
  });
  const bridge = readStudioImport();
  const addFiles = (added: File[]) => composerRef?.current?.addReferences(added);
  const addPaths = async (paths: ReadonlyArray<string>) => {
    const added = await addToReferences(cwd, paths);
    if (added.paths.length === 0) return;
    drawAttachedPages(
      cwd,
      added.paths.map((reference, index) => ({ source: paths[index]!, reference })),
    );
    refreshReferences(environmentId, cwd);
    for (const path of added.paths) {
      composerRef?.current?.insertTextAtEnd(`${serializeComposerFileLink(`${cwd}/${path}`)} `, {
        ensureLeadingBoundary: true,
      });
    }
  };
  const remove = async (file: ProjectFile) => {
    try {
      await bridge?.removeReference?.(`${cwd.replace(/[\\/]+$/, "")}/${file.path}`);
      toastManager.add({ type: "success", title: `Moved ${file.name} to the Trash` });
    } catch (error) {
      toastManager.add({
        type: "error",
        title: `Cannot remove ${file.name}`,
        description: plainError(error),
      });
    }
    refreshReferences(environmentId, cwd);
  };
  if (composerRef === null && files.length === 0) return null;
  return (
    <div
      data-attach-drop=""
      className={cn("rounded-lg", dragging && "ring-2 ring-ring ring-offset-4")}
      onDragOver={(event) => {
        if (composerRef === null || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        if (composerRef === null || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(false);
        addFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <OverviewModule
        title="References"
        {...(files.length === 0 ? {} : { count: files.length })}
        folded={props.folded}
        onFold={props.onFold}
        {...(composerRef === null
          ? {}
          : {
              action: (
                <ReferenceMenu
                  onFiles={addFiles}
                  onPaths={(paths) => void addPaths(paths)}
                  trigger={
                    <Button variant="outline" size="sm">
                      <PaperclipIcon aria-hidden="true" />
                      Add reference
                    </Button>
                  }
                />
              ),
            })}
      >
        {files.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No references. Add drawings, sketches, photos or 3D models for the agent to use.
          </p>
        ) : (
          <div className={CARD_GRID}>
            {shown.map((file) => (
              <FileCard
                key={file.path}
                environmentId={environmentId}
                threadRef={props.threadRef}
                root={cwd}
                file={file}
                picture={pictures.get(file.path)}
                place={undefined}
                onOpen={() => props.onOpen(cwd, file.path)}
                {...(bridge?.removeReference === undefined
                  ? {}
                  : {
                      footer: (
                        <button
                          type="button"
                          aria-label={`Remove ${file.name}`}
                          onClick={() => void remove(file)}
                          className="self-start text-xs text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:underline"
                        >
                          Remove
                        </button>
                      ),
                    })}
              />
            ))}
          </div>
        )}
        {files.length > FIRST ? (
          <ShowAll all={all} count={files.length} onToggle={() => setAll((value) => !value)} />
        ) : null}
      </OverviewModule>
    </div>
  );
}
