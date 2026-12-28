import type { EnvironmentId, StudioLibraryPart } from "@t3tools/contracts";
import { useState } from "react";

import { Button } from "../../ui/button";
import { DialogClose, DialogFooter, DialogHeader, DialogPanel, DialogTitle } from "../../ui/dialog";
import { Input } from "../../ui/input";
import { toastManager } from "../../ui/toast";
import { humanName } from "../partNames";
import { fieldsOf, newFields, readFields, readWeight } from "./partFields";
import { Field, PartFieldsForm } from "./PartFieldsForm";
import { PartFiles } from "./PartFiles";
import { type ReleaseSource, useLibraryActions } from "./useLibrary";

const nameOf = (source: ReleaseSource) =>
  source.kind === "project" ? source.title : humanName(source.file.name.replace(/\.[^.]+$/, ""));

/** Add to library, and Release version: the part is built from a copy of its files, then kept. */
export function ReleaseDialog(props: {
  readonly environmentId: EnvironmentId;
  readonly source: ReleaseSource;
  /** The part this is the next version of; null adds a part. */
  readonly part: StudioLibraryPart | null;
  readonly onClose: () => void;
}) {
  const { source, part } = props;
  const actions = useLibraryActions(props.environmentId);
  const newest = part?.versions[0];
  const [fields, setFields] = useState(() =>
    part === null
      ? newFields(nameOf(source), source.kind === "file" ? "third-party" : "own", new Date())
      : fieldsOf(part, new Date()),
  );
  const [weight, setWeight] = useState(() =>
    newest?.facts.weight?.source === "entered" ? String(newest.facts.weight.grams) : "",
  );
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<ReadonlyArray<File>>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const release = async () => {
    const read = readFields(fields);
    const weightGrams = readWeight(weight);
    if ("problem" in read) return setProblem(read.problem);
    if (weightGrams === undefined) return setProblem("Enter the weight in grams.");
    setBusy(true);
    setProblem(null);
    const result = await actions.release(source, {
      ...read,
      id: part?.id ?? null,
      weightGrams,
      notes: notes.trim(),
    });
    if (result.reason !== undefined) {
      setBusy(false);
      return setProblem(result.reason);
    }
    const left = await actions.addFiles(result.value.id, files);
    toastManager.add({
      type: left === null ? "success" : "warning",
      title:
        part === null
          ? `Added ${read.name} to library`
          : `Released ${read.name} version ${result.value.version}`,
      ...(left === null ? {} : { description: left }),
    });
    props.onClose();
  };

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void release();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {part === null ? "Add to library" : `Release version ${(newest?.number ?? 0) + 1}`}
        </DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <div className="flex min-w-0 flex-col gap-4">
          {part === null ? null : (
            <Field label="Notes">
              <Input
                size="sm"
                value={notes}
                autoFocus
                onChange={(event) => setNotes(event.currentTarget.value)}
              />
            </Field>
          )}
          {part === null ? <PartFieldsForm fields={fields} onChange={setFields} /> : null}
          <Field label="Weight (g)">
            <Input
              size="sm"
              inputMode="decimal"
              placeholder="From the model"
              value={weight}
              onChange={(event) => setWeight(event.currentTarget.value)}
            />
          </Field>
          {part === null ? (
            <PartFiles
              environmentId={props.environmentId}
              part={null}
              waiting={files}
              busy={false}
              onAdd={(added) => setFiles((held) => [...held, ...added])}
              onRemove={(name) => setFiles((held) => held.filter((file) => file.name !== name))}
            />
          ) : null}
          {problem === null ? null : (
            <p role="alert" className="text-sm text-destructive-foreground">
              {problem}
            </p>
          )}
        </div>
      </DialogPanel>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
        <Button type="submit" disabled={busy}>
          {part === null ? (busy ? "Adding…" : "Add") : busy ? "Releasing…" : "Release"}
        </Button>
      </DialogFooter>
    </form>
  );
}
