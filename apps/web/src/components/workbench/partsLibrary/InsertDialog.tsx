import type { EnvironmentId, StudioLibraryPart } from "@t3tools/contracts";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../../ui/button";
import { DialogClose, DialogFooter, DialogHeader, DialogPanel, DialogTitle } from "../../ui/dialog";
import { Input } from "../../ui/input";
import { findParts, weightWords } from "./partFields";
import { PartPicture, usePartPictures } from "./PartFacts";
import { insertedToast, useLibraryActions } from "./useLibrary";
import { readSizes, VersionAndSizes } from "./VersionAndSizes";

/** Insert from library: a part, its version and its sizes, put into the project's own files. */
export function InsertDialog(props: {
  readonly environmentId: EnvironmentId;
  readonly parts: ReadonlyArray<StudioLibraryPart>;
  readonly cwd: string;
  /** Asks the chat to put the part in an assembly; null where there is no chat. */
  readonly onPlace: ((module: string) => void) | null;
  readonly onClose: () => void;
}) {
  const actions = useLibraryActions(props.environmentId);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<{ readonly id: string; readonly version: number } | null>(
    null,
  );
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const found = findParts(props.parts, "all", query);
  const pictures = usePartPictures(props.environmentId, found.slice(0, 48));
  const part = props.parts.find(({ id }) => id === picked?.id);
  const version = part?.versions.find(({ number }) => number === picked?.version);

  const insert = async () => {
    if (part === undefined || version === undefined) return;
    const read = readSizes(version.facts.sizes, typed);
    if ("problem" in read) return setProblem(read.problem);
    setBusy(true);
    setProblem(null);
    const result = await actions.insert(props.cwd, part.id, version.number, read.sizes);
    if (result.reason !== undefined) {
      setBusy(false);
      return setProblem(result.reason);
    }
    insertedToast(part.name, result.value.module, props.onPlace);
    props.onClose();
  };

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void insert();
      }}
    >
      <DialogHeader>
        <DialogTitle>Insert from library</DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <div className="flex min-w-0 flex-col gap-4">
          <Input
            size="sm"
            type="search"
            aria-label="Filter"
            placeholder="Filter"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
          {found.length === 0 ? (
            <p className="text-sm text-muted-foreground">No parts</p>
          ) : (
            <div
              role="radiogroup"
              aria-label="Parts"
              className="flex max-h-64 min-w-0 flex-col overflow-y-auto"
            >
              {found.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  role="radio"
                  aria-checked={entry.id === picked?.id}
                  onClick={() => {
                    setPicked({ id: entry.id, version: entry.versions[0]!.number });
                    setTyped({});
                    setProblem(null);
                  }}
                  className={cn(
                    "flex min-w-0 items-center gap-3 rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    entry.id === picked?.id ? "bg-accent" : "hover:bg-accent/50",
                  )}
                >
                  <PartPicture picture={pictures.get(entry.id)} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm text-foreground">{entry.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {[entry.purchasing.maker, entry.purchasing.partNumber]
                        .filter(Boolean)
                        .join(" ") || `Version ${entry.versions[0]!.number}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {weightWords(entry.versions[0]!.facts.weight)}
                  </span>
                </button>
              ))}
            </div>
          )}
          {part === undefined || version === undefined ? null : (
            <VersionAndSizes
              versions={part.versions}
              version={version.number}
              onVersion={(number) => setPicked({ id: part.id, version: number })}
              offered={version.facts.sizes}
              typed={typed}
              onTyped={setTyped}
            />
          )}
          {problem === null ? null : (
            <p role="alert" className="text-sm text-destructive-foreground">
              {problem}
            </p>
          )}
        </div>
      </DialogPanel>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
        <Button type="submit" disabled={busy || version === undefined}>
          {busy ? "Inserting…" : "Insert"}
        </Button>
      </DialogFooter>
    </form>
  );
}
