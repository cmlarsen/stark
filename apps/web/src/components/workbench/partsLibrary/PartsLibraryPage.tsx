import type { EnvironmentId } from "@t3tools/contracts";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";

import { usePrimaryEnvironmentId } from "~/state/environments";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { toastManager } from "../../ui/toast";
import { ChatPage } from "../ChatPages";
import { humanName } from "../partNames";
import { LibraryDialogs } from "./LibraryDialogs";
import { useLibraryDialogStore } from "./libraryDialogStore";
import {
  findParts,
  newFields,
  type PartFilter,
  priceWords,
  readFields,
  weightWords,
} from "./partFields";
import { PartPicture, usePartPictures } from "./PartFacts";
import { useLibraryActions, useLibraryParts } from "./useLibrary";

const FILTERS: ReadonlyArray<{ readonly value: PartFilter; readonly label: string }> = [
  { value: "all", label: "All" },
  { value: "own", label: "Own designs" },
  { value: "third-party", label: "Third-party parts" },
  { value: "trash", label: "Trash" },
];
/** Pictured at once; the rest are found by name. */
const PICTURED = 96;

/** Adds several STEP files, each as a part named after its file; one file is asked about first. */
function useAddStepFiles(environmentId: EnvironmentId) {
  const actions = useLibraryActions(environmentId);
  return async (files: ReadonlyArray<File>) => {
    if (files.length === 1)
      return useLibraryDialogStore
        .getState()
        .show({ kind: "release", id: null, source: { kind: "file", file: files[0]! } });
    if (files.length === 0) return;
    const toast = toastManager.add({
      type: "loading",
      title: `Adding ${files.length} parts…`,
      timeout: 0,
    });
    const failed: string[] = [];
    for (const [at, file] of files.entries()) {
      toastManager.update(toast, { description: `${at + 1} of ${files.length}: ${file.name}` });
      const name = humanName(file.name.replace(/\.[^.]+$/, ""));
      const read = readFields(newFields(name, "third-party", new Date()));
      const result =
        "problem" in read
          ? { reason: read.problem }
          : await actions.release(
              { kind: "file", file },
              { ...read, id: null, weightGrams: null, notes: "" },
            );
      if (result.reason !== undefined) failed.push(`${file.name}: ${result.reason}`);
    }
    const added = files.length - failed.length;
    toastManager.update(toast, {
      type: failed.length === 0 ? "success" : "warning",
      title: `Added ${added === 1 ? "1 part" : `${added} parts`}`,
      description: failed.join("\n"),
      timeout: failed.length === 0 ? 5_000 : 0,
    });
  };
}

function PartsLibraryFor(props: { readonly environmentId: EnvironmentId }) {
  const { environmentId } = props;
  const { parts, read, error } = useLibraryParts(environmentId);
  const [filter, setFilter] = useState<PartFilter>("all");
  const [query, setQuery] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const addFiles = useAddStepFiles(environmentId);
  const show = useLibraryDialogStore((store) => store.show);
  const shown = findParts(parts, filter, query);
  const pictures = usePartPictures(environmentId, shown.slice(0, PICTURED));
  return (
    <ChatPage
      title="Parts library"
      count={parts.filter((part) => part.trashedAt === null).length}
      lede="Own designs and third-party parts, kept in versions for use in any project."
      search={
        <Input
          size="sm"
          type="search"
          aria-label="Filter"
          placeholder="Filter"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      }
      action={
        <>
          <Button variant="outline" size="sm" onClick={() => show({ kind: "hardware", cwd: null })}>
            <PlusIcon aria-hidden="true" />
            Add hardware…
          </Button>
          <Button variant="outline" size="sm" onClick={() => picker.current?.click()}>
            <PlusIcon aria-hidden="true" />
            Add STEP files…
          </Button>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            aria-label="STEP files"
            accept=".step,.stp"
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              void addFiles(files);
            }}
          />
        </>
      }
    >
      <ToggleGroup
        aria-label="Show"
        size="sm"
        variant="outline"
        value={[filter]}
        onValueChange={([value]) => {
          const next = FILTERS.find((entry) => entry.value === value);
          if (next !== undefined) setFilter(next.value);
        }}
      >
        {FILTERS.map(({ value, label }) => (
          <Toggle key={value} value={value}>
            {label}
          </Toggle>
        ))}
      </ToggleGroup>
      {error !== null ? (
        <p role="alert" className="py-6 text-sm text-destructive-foreground">
          {error}
        </p>
      ) : !read ? null : shown.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">No parts</p>
      ) : (
        <ul className="flex min-w-0 flex-col border-t border-border">
          {shown.map((part) => {
            const newest = part.versions[0]!;
            const { maker, partNumber, price } = part.purchasing;
            return (
              <li key={part.id} className="border-b border-border">
                <button
                  type="button"
                  onClick={() => show({ kind: "part", id: part.id })}
                  className="flex w-full min-w-0 items-center gap-3 px-3 py-2 text-left outline-none transition-colors duration-150 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <PartPicture picture={pictures.get(part.id)} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">
                      {part.name}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {[maker, partNumber].filter(Boolean).join(" ") ||
                        newest.facts.materials.join(", ")}
                    </span>
                  </span>
                  <span className="hidden w-28 shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:block">
                    {price === null ? null : priceWords(price)}
                  </span>
                  <span className="hidden w-24 shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:block">
                    {weightWords(newest.facts.weight)}
                  </span>
                  <span className="hidden w-20 shrink-0 text-right text-xs text-muted-foreground tabular-nums md:block">
                    {part.uses.length === 0
                      ? "Unused"
                      : `${part.uses.length} ${part.uses.length === 1 ? "use" : "uses"}`}
                  </span>
                  <span className="w-16 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                    {`Version ${newest.number}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <LibraryDialogs environmentId={environmentId} onPlace={null} />
    </ChatPage>
  );
}

/** Every part kept for use in any project (`/parts`). */
export function PartsLibraryPage() {
  const environmentId = usePrimaryEnvironmentId();
  return environmentId === null ? null : <PartsLibraryFor environmentId={environmentId} />;
}
