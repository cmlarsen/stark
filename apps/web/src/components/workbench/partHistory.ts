import { studioFolderKey } from "@t3tools/shared/studioProjects";

import type { PartVersion } from "./versions";

/** One time the person went to another version of a part, by the version's commit. */
export interface RestoreRecord {
  /** Seconds since 1970, as a version's. */
  readonly time: number;
  readonly to: string;
  readonly kind: "undo" | "redo" | "restore";
}

export interface PartHistory {
  /** The version the file on disk is, whether it is the newest or one gone back to. */
  readonly current: PartVersion | null;
  readonly undo: PartVersion | null;
  readonly redo: PartVersion | null;
}

const NOW = "now";

/**
 * Where a part stands among its versions, as an editor's undo has it. Checkpoints do not say that a
 * version was gone back to, so the restores (`useRestoreLog`) are played in order with them. The
 * file on disk has the last word: a state nothing here explains is a change made by hand.
 */
export function partHistory(
  versions: ReadonlyArray<PartVersion>,
  records: ReadonlyArray<RestoreRecord>,
): PartHistory {
  const undo: PartVersion[] = [];
  const redo: PartVersion[] = [];
  let current: PartVersion | null = null;
  const change = (to: PartVersion) => {
    if (current !== null && current.blob !== to.blob) {
      undo.push(current);
      redo.length = 0;
    }
    current = to;
  };
  const step = (from: PartVersion[], onto: PartVersion[], to: PartVersion) => {
    if (!from.some((version) => version.id === to.id)) return change(to);
    while (current?.id !== to.id) {
      if (current !== null) onto.push(current);
      current = from.pop()!;
    }
  };

  const byId = new Map(versions.map((version) => [version.id, version]));
  // A tie is a version kept just before the restore that put it aside.
  const events = [
    ...versions
      .filter((version) => version.id !== NOW)
      .map((version) => ({ time: version.time, order: 0, to: version, kind: "change" as const })),
    ...records.flatMap((record) => {
      const to = byId.get(record.to);
      return to === undefined ? [] : [{ time: record.time, order: 1, to, kind: record.kind }];
    }),
  ].toSorted((a, b) => a.time - b.time || a.order - b.order);
  for (const { kind, to } of events) {
    if (kind === "undo") step(undo, redo, to);
    else if (kind === "redo") step(redo, undo, to);
    else change(to);
  }
  // The last one listed is what is on disk.
  const disk = versions.at(-1);
  if (disk !== undefined && disk.blob !== (current as PartVersion | null)?.blob) change(disk);
  return { current, undo: undo.at(-1) ?? null, redo: redo.at(-1) ?? null };
}

/**
 * A part by its folder and name, however its path is written: in full or in the folder, its script
 * or the STEP file made from it.
 */
export function partHistoryKey(folder: string, path: string): string {
  const root = studioFolderKey(folder);
  const file = path.replaceAll("\\", "/");
  const inside = file.startsWith(`${root}/`) ? file.slice(root.length + 1) : file;
  return `${root}\n${inside.replace(/^(?:\.\/)+/, "").replace(/\.[^./]+$/, "")}`;
}
