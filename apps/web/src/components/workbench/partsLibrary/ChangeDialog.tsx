import type { EnvironmentId, StudioLibraryVersion } from "@t3tools/contracts";
import { useState } from "react";

import { useEnvironmentQuery } from "~/state/query";
import { studioProjectsEnvironment } from "~/state/studioProjects";
import { Button } from "../../ui/button";
import { DialogClose, DialogFooter, DialogHeader, DialogPanel, DialogTitle } from "../../ui/dialog";
import { GROUP_LABEL } from "../studioLayout";
import { useLibraryActions } from "./useLibrary";
import { readSizes, VersionAndSizes } from "./VersionAndSizes";

/** A version and sizes for a part in a project, with what each would change before it is made. */
export function ChangeDialog(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly module: string;
  readonly name: string;
  readonly versions: ReadonlyArray<StudioLibraryVersion>;
  readonly version: number;
  readonly onClose: () => void;
}) {
  const { environmentId, cwd, module } = props;
  const actions = useLibraryActions(environmentId);
  const [version, setVersion] = useState(props.version);
  /** Null compares at the sizes the project chose, as the server carries them over. */
  const [sizes, setSizes] = useState<Readonly<Record<string, number>> | null>(null);
  const [typed, setTyped] = useState<Readonly<Record<string, string>> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const query = useEnvironmentQuery(
    studioProjectsEnvironment.libraryCompare({
      environmentId,
      input: { cwd, module, version, sizes },
    }),
  );
  const compared = query.isPending ? null : query.data;
  const offered = props.versions.find(({ number }) => number === version)?.facts.sizes ?? [];
  const shown =
    typed ??
    Object.fromEntries(
      Object.entries(compared?.sizes ?? {}).map(([name, value]) => [name, String(value)]),
    );

  const compare = () => {
    const read = readSizes(offered, shown);
    if ("problem" in read) return setProblem(read.problem);
    setProblem(null);
    setSizes(read.sizes);
    setTyped(null);
  };
  const update = async () => {
    if (compared === null) return;
    setBusy(true);
    const { hash, sizes: chosen } = compared;
    const input = {
      cwd,
      module,
      hash,
      change: { type: "update", version, sizes: chosen },
    } as const;
    if (await actions.change(props.name, input)) props.onClose();
    else setBusy(false);
  };
  const same = compared !== null && compared.differences.length === 0;

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        if (typed === null) void update();
        else compare();
      }}
    >
      <DialogHeader>
        <DialogTitle>{props.name}</DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <div className="flex min-w-0 flex-col gap-4">
          <VersionAndSizes
            versions={props.versions}
            version={version}
            onVersion={(number) => {
              setVersion(number);
              setSizes(null);
              setTyped(null);
              setProblem(null);
            }}
            offered={offered}
            typed={shown}
            onTyped={setTyped}
          />
          {compared === null ? null : (
            <>
              {compared.notes
                .filter((note) => note.version !== version)
                .map(({ version: number, notes }) => (
                  <p key={number} className="text-sm text-foreground">
                    {`Version ${number}: ${notes}`}
                  </p>
                ))}
              <div className="flex min-w-0 flex-col gap-2">
                <span className={GROUP_LABEL}>Changes</span>
                {same ? (
                  <p className="text-sm text-muted-foreground">No changes to the shape</p>
                ) : (
                  <table className="w-full table-fixed text-left text-xs">
                    <thead className="text-muted-foreground">
                      <tr>
                        <th className="py-1 pr-3 font-normal">Item</th>
                        <th className="py-1 pr-3 font-normal">In project</th>
                        <th className="py-1 font-normal">{`Version ${version}`}</th>
                      </tr>
                    </thead>
                    <tbody className="align-top tabular-nums">
                      {compared.differences.map((row) => (
                        <tr key={row.what} className="border-t border-border">
                          <td className="py-1.5 pr-3 break-words">
                            {row.what}
                            {row.usedBy.length === 0 ? null : (
                              <span className="block text-warning-foreground">
                                {`Used by ${row.usedBy.map((path) => path.split("/").pop()).join(", ")}`}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 pr-3 break-words">{row.before ?? "None"}</td>
                          <td className="py-1.5 break-words">{row.after ?? "None"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Updating builds this part and every part that uses it. The current files are kept.
              </p>
            </>
          )}
          {query.isPending ? <p className="text-sm text-muted-foreground">Comparing…</p> : null}
          {problem === null && (query.isPending || query.error === null) ? null : (
            <p role="alert" className="text-sm text-destructive-foreground">
              {problem ?? query.error}
            </p>
          )}
        </div>
      </DialogPanel>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
        <Button type="submit" disabled={busy || (typed === null && compared === null)}>
          {busy ? "Updating…" : typed === null ? "Update" : "Compare"}
        </Button>
      </DialogFooter>
    </form>
  );
}
