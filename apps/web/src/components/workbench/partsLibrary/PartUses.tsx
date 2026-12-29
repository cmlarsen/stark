import type { EnvironmentId, StudioLibraryPart } from "@t3tools/contracts";

import { Button } from "../../ui/button";
import { GROUP_LABEL } from "../studioLayout";
import { useOpenProject } from "../useOpenProject";
import { useProjectList } from "../useProjectList";
import { useLibraryDialogStore } from "./libraryDialogStore";
import { scriptNames } from "./partFields";

/** The projects and library parts that hold a part, each opening, with what builds with it there. */
export function PartUses(props: {
  readonly environmentId: EnvironmentId;
  readonly uses: StudioLibraryPart["uses"];
}) {
  const { cards } = useProjectList(props.environmentId);
  const openProject = useOpenProject(props.environmentId);
  const { show, close } = useLibraryDialogStore();
  const opens = (use: StudioLibraryPart["uses"][number]) => {
    if (use.in === "library") return () => show({ kind: "part", id: use.id });
    const card = cards.find(({ id }) => id === use.id);
    if (card === undefined) return null;
    return () => {
      close();
      void openProject(card.folder, card.threads, undefined, card.project);
    };
  };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className={GROUP_LABEL}>Uses</span>
      {props.uses.length === 0 ? (
        <p className="text-xs text-muted-foreground">Unused</p>
      ) : (
        <ul className="flex min-w-0 flex-col text-xs">
          {props.uses.map((use, at) => {
            const open = opens(use);
            return (
              <li
                // oxlint-disable-next-line react/no-array-index-key -- one project can hold a part twice
                key={at}
                className="flex min-w-0 items-center gap-3 border-t border-border py-1.5"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-foreground">{use.name}</span>
                  {use.in === "library" ? null : (
                    <span className="break-words text-muted-foreground">
                      {use.scripts.length === 0
                        ? "Not in an assembly"
                        : `In ${scriptNames(use.scripts)}`}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {`${use.in === "library" ? "Library part, version" : "Version"} ${use.version}`}
                </span>
                {open === null ? null : (
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    aria-label={`Open ${use.name}`}
                    onClick={open}
                  >
                    Open
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
