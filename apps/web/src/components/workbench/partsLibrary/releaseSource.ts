import { isDocumentId } from "@t3tools/client-runtime/state/pluginFollow";

import { humanName } from "../partNames";
import type { ProjectModel } from "../projectModels";
import { knownModel, knownModelOf } from "../useFolderModels";
import type { ReleaseSource } from "./useLibrary";

type Found = { readonly root: string; readonly model: ProjectModel } | undefined;

/**
 * What a tab's part is released from: the script that makes it, a STEP's own script where it has
 * one, else the STEP. Null for any other file, and for a part that came from the library.
 */
export function releaseSource(
  folder: string,
  file: string,
  models: {
    readonly byId: (id: string) => Found;
    readonly byScript: (folder: string, script: string) => Found;
  } = { byId: knownModel, byScript: knownModelOf },
): Extract<ReleaseSource, { kind: "project" }> | null {
  const path = file.replaceAll("\\", "/");
  const isStep = /\.(?:step|stp)$/i.test(path) && !/^(?:\/|[A-Za-z]:|\.\.\/)/.test(path);
  const found = isDocumentId(file)
    ? models.byId(file)
    : isStep
      ? models.byScript(folder, path.replace(/\.[^.]+$/, ".py"))
      : undefined;
  const script = found?.model.script ?? (isStep ? path : null);
  if (script === null || script.startsWith("parts/library/")) return null;
  return {
    kind: "project",
    cwd: found?.root ?? folder,
    script,
    model: found?.model.name ?? "",
    title: humanName(
      found?.model.name ??
        path
          .split("/")
          .pop()!
          .replace(/\.[^.]+$/, ""),
    ),
  };
}
