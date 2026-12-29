import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { isDocumentId } from "@t3tools/client-runtime/state/pluginFollow";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";

import { useComposerHandleContext } from "~/composerHandleContext";
import { buildErrorLine } from "./buildErrorLine";
import { toastManager } from "../ui/toast";
import { buildPart } from "./newPart";
import { partHistory, partHistoryKey, type PartHistory, type RestoreRecord } from "./partHistory";
import type { ProjectModel } from "./projectModels";
import { useViewerWorkingStore } from "./references/viewerWorking";
import { knownModelScript, modelsChanged } from "./useFolderModels";
import { restoreVersion, useCadService, usePartVersions } from "./useVersions";
import { type PartVersion, plainRestoreError, restoredNote } from "./versions";
import { addRestoredNote } from "./viewContext";

const LOG_KEY = "studio:restores";
/** A part's restores kept: far more than anyone steps back through. */
const KEPT = 100;

type Log = Readonly<Record<string, ReadonlyArray<RestoreRecord>>>;

const isRecord = (value: unknown): value is RestoreRecord => {
  const record = value as Partial<RestoreRecord> | null;
  return (
    typeof record?.time === "number" &&
    typeof record.to === "string" &&
    (record.kind === "undo" || record.kind === "redo" || record.kind === "restore")
  );
};

function readLog(): Log {
  try {
    const stored: unknown = JSON.parse(globalThis.localStorage?.getItem(LOG_KEY) ?? "{}");
    if (typeof stored !== "object" || stored === null) return {};
    return Object.fromEntries(
      Object.entries(stored).map(([key, records]) => [
        key,
        Array.isArray(records) ? records.filter(isRecord) : [],
      ]),
    );
  } catch {
    return {};
  }
}

/** The restores of every part, kept on this computer, and whether one is under way. */
const useRestoreLog = create<{
  readonly log: Log;
  readonly restoring: boolean;
  readonly start: () => void;
  readonly add: (key: string, record: RestoreRecord) => void;
  readonly finish: () => void;
}>()((set, get) => ({
  log: readLog(),
  restoring: false,
  start: () => set({ restoring: true }),
  add: (key, record) => {
    const log = { ...get().log, [key]: [...(get().log[key] ?? []), record].slice(-KEPT) };
    set({ log });
    try {
      globalThis.localStorage?.setItem(LOG_KEY, JSON.stringify(log));
    } catch {
      // Storage off: undo works until the app closes.
    }
  },
  finish: () => set({ restoring: false }),
}));

const NONE: ReadonlyArray<RestoreRecord> = [];

/** The file a part's versions are read from, or null for one that has none (a mesh, a document). */
export function historyPath(
  part: string | null,
  models: ReadonlyArray<Pick<ProjectModel, "id" | "script">>,
): string | null {
  if (part === null) return null;
  if (isDocumentId(part)) {
    return models.find((model) => model.id === part)?.script ?? knownModelScript(part) ?? null;
  }
  return /\.(?:step|stp|py)$/i.test(part) ? part : null;
}

export interface UsePartHistory extends PartHistory {
  readonly versions: ReadonlyArray<PartVersion> | null;
  readonly error: string | null;
  /** Not now: the agent is changing the part, or a restore is under way. */
  readonly held: boolean;
  /** Puts the part back to a version, kept as `kind`; false when it could not. */
  readonly restore: (
    to: PartVersion,
    kind: RestoreRecord["kind"],
    label: string,
  ) => Promise<boolean>;
}

/**
 * A part's versions and where it stands among them, and the one way to go to another: the toolbar's
 * Undo, Redo and Versions, a reply's Changes and the Overview's Versions all restore through this,
 * so each sees what the others did and the agent is told once. No question first, since what was on
 * disk is kept as a version.
 */
export function usePartHistory(input: {
  readonly threadRef: ScopedThreadRef;
  readonly folder: string;
  readonly path: string | null;
  readonly mutationId: string | null;
}): UsePartHistory {
  const { threadRef, folder, path } = input;
  const post = useCadService(threadRef);
  const composerRef = useComposerHandleContext();
  const key = path === null ? "" : partHistoryKey(folder, path);
  const records = useRestoreLog((store) => store.log[key] ?? NONE);
  const restoring = useRestoreLog((store) => store.restoring);
  const working = useViewerWorkingStore(
    (store) => store.working[scopedThreadKey(threadRef)] === true,
  );
  const listed = usePartVersions({
    post,
    folder,
    path,
    // Read again after a restore, and when a turn ends, which is when its version is made.
    mutationId: `${input.mutationId ?? ""}\n${records.length}\n${records.at(-1)?.time ?? ""}\n${working}`,
  });
  const versions = listed?.versions ?? null;
  const restore: UsePartHistory["restore"] = async (to, kind, label) => {
    const log = useRestoreLog.getState();
    if (post === null || path === null || log.restoring) return false;
    const putBack = async () => {
      const result = await restoreVersion(post, { folder, path, version: to.id });
      if ("error" in result) {
        toastManager.add({
          type: "error",
          title: `Cannot restore ${label}`,
          description: plainRestoreError(result.error),
        });
        return false;
      }
      log.add(key, { time: Date.now() / 1000, to: to.id, kind });
      const note = restoredNote(label, result.restored, kind);
      if (note !== null) addRestoredNote(composerRef?.current ?? null, note);
      // The 3D view shows the script's last build. The CAD service builds a script it sees change,
      // but not one that changes back before that build ends, so the build is asked for here.
      const script = result.restored.find((file) => /\.py$/i.test(file));
      const built =
        script === undefined
          ? null
          : await buildPart({ post, script: `${folder.replace(/[\\/]+$/, "")}/${script}` });
      modelsChanged();
      // Where it went is on screen: the part, the buttons and the lists.
      if (built !== null && "error" in built) {
        toastManager.add({
          type: "error",
          title: `Restored ${label}, but the 3D view was not updated`,
          description: buildErrorLine(built.error),
        });
      }
      return true;
    };
    log.start();
    return putBack().finally(log.finish);
  };
  return {
    ...partHistory(versions ?? [], records),
    versions,
    error: listed?.error ?? null,
    held: working || restoring || post === null,
    restore,
  };
}
