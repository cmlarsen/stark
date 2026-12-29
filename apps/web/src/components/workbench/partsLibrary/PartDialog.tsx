import type { EnvironmentId, StudioLibraryPart } from "@t3tools/contracts";
import { useRef, useState } from "react";

import { formatRelativeTimeLabel } from "~/timestampFormat";
import { Button } from "../../ui/button";
import { DialogClose, DialogFooter, DialogHeader, DialogPanel, DialogTitle } from "../../ui/dialog";
import { toastManager } from "../../ui/toast";
import { GROUP_LABEL } from "../studioLayout";
import { useLibraryDialogStore } from "./libraryDialogStore";
import { fieldsOf, linkTitle, readFields } from "./partFields";
import { PartFacts, PartPicture, usePartPictures } from "./PartFacts";
import { PartFieldsForm } from "./PartFieldsForm";
import { PartFiles } from "./PartFiles";
import { PartUses } from "./PartUses";
import { useLibraryActions } from "./useLibrary";

/** One library part: what was measured, its links and files, its versions, and where it is used. */
export function PartDialog(props: {
  readonly environmentId: EnvironmentId;
  readonly part: StudioLibraryPart;
  readonly onClose: () => void;
}) {
  const { environmentId, part } = props;
  const actions = useLibraryActions(environmentId);
  const [fields, setFields] = useState(() => fieldsOf(part, new Date()));
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "files" | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const picture = usePartPictures(environmentId, [part]).get(part.id);
  const newest = part.versions[0]!;
  const trashed = part.trashedAt !== null;

  const save = async (toTrash: boolean) => {
    // Moving to Trash and back leaves what is typed: only Save saves it.
    const read = toTrash === trashed ? readFields(fields) : part;
    if ("problem" in read) return setProblem(read.problem);
    setBusy("save");
    const reason = await actions.edit(
      part.id,
      { name: read.name, kind: read.kind, purchasing: read.purchasing, links: read.links },
      toTrash,
    );
    setBusy(null);
    if (reason !== null) return setProblem(reason);
    if (toTrash !== trashed)
      toastManager.add({
        type: "success",
        title: toTrash ? `Moved ${read.name} to Trash` : `Restored ${read.name}`,
      });
    props.onClose();
  };
  const files = async (work: Promise<string | null>) => {
    setBusy("files");
    setProblem(await work);
    setBusy(null);
  };

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy === null) void save(trashed);
      }}
    >
      <DialogHeader>
        <DialogTitle>{part.name}</DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex min-w-0 gap-4">
            <PartPicture picture={picture} large />
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <PartFacts facts={newest.facts} />
              {part.links.length === 0 ? null : (
                <ul aria-label="Links" className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs">
                  {part.links.map((link) => (
                    <li key={`${link.title}\n${link.url}`} className="min-w-0">
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate text-foreground underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                      >
                        {linkTitle(link)}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <PartFiles
            environmentId={environmentId}
            part={part}
            waiting={[]}
            busy={busy === "files"}
            onAdd={(added) => void files(actions.addFiles(part.id, added))}
            onRemove={(name) => void files(actions.removeFile(part.id, name))}
          />
          <PartFieldsForm fields={fields} onChange={setFields} />
          <div className="flex min-w-0 flex-col gap-2">
            <span className={GROUP_LABEL}>Versions</span>
            <ul className="flex min-w-0 flex-col text-xs">
              {part.versions.map((version) => (
                <li
                  key={version.number}
                  className="flex min-w-0 gap-3 border-t border-border py-1.5"
                >
                  <span className="w-16 shrink-0 text-foreground">{`Version ${version.number}`}</span>
                  <span className="min-w-0 flex-1 break-words text-muted-foreground">
                    {version.notes}
                  </span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {formatRelativeTimeLabel(version.releasedAt)}
                  </span>
                </li>
              ))}
            </ul>
            {part.imported && !trashed ? (
              <div>
                <Button variant="outline" size="sm" onClick={() => picker.current?.click()}>
                  Release from STEP file…
                </Button>
                <input
                  ref={picker}
                  type="file"
                  hidden
                  aria-label="STEP file"
                  accept=".step,.stp"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file !== undefined)
                      useLibraryDialogStore
                        .getState()
                        .show({ kind: "release", id: part.id, source: { kind: "file", file } });
                  }}
                />
              </div>
            ) : null}
          </div>
          <PartUses environmentId={environmentId} uses={part.uses} />
          {problem === null ? null : (
            <p role="alert" className="text-sm text-destructive-foreground">
              {problem}
            </p>
          )}
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button
          variant="outline"
          type="button"
          disabled={busy !== null}
          onClick={() => void save(!trashed)}
        >
          {trashed ? "Restore" : "Move to Trash"}
        </Button>
        <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
        <Button type="submit" disabled={busy !== null}>
          {busy === "save" ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}
