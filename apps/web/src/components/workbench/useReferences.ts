import type { EnvironmentId } from "@t3tools/contracts";

import { useRefreshOnReturn } from "~/hooks/useRefreshOnReturn";
import { useStableCallback } from "~/hooks/useStableCallback";
import { useWorkspaceMutationRefresh } from "~/hooks/useWorkspaceMutationRefresh";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { useEnvironmentQuery } from "~/state/query";
import { BRIEF_REFERENCES } from "./briefFolder";
import type { ProjectFile } from "./projectFiles";
import { referenceFiles } from "./referenceFiles";

/** The folder read as it is now: the project's whole listing trails what was just added or removed. */
const folder = (environmentId: EnvironmentId, cwd: string) =>
  projectEnvironment.listEntries({
    environmentId,
    input: { cwd, directoryPath: BRIEF_REFERENCES },
  });

/** Reads a project's references again, after Stark itself added or removed one. */
export const refreshReferences = (environmentId: EnvironmentId, cwd: string) =>
  appAtomRegistry.refresh(folder(environmentId, cwd));

/** The project's references, read again when its agent changes files or the person comes back. */
export function useReferences(input: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  /** The project's whole listing, for the files of a folder added as a reference. */
  readonly paths: ReadonlyArray<string>;
  readonly mutationId: string | null;
}): ReadonlyArray<ProjectFile> {
  const { environmentId, cwd } = input;
  const entries = useEnvironmentQuery(folder(environmentId, cwd)).data?.entries ?? [];
  const refresh = useStableCallback(() => refreshReferences(environmentId, cwd));
  useWorkspaceMutationRefresh({
    mutationId: input.mutationId,
    refresh,
    resourceKey: `project-references:${environmentId}:${cwd}`,
  });
  useRefreshOnReturn(refresh);
  const folders = entries.filter((entry) => entry.kind === "directory").map((entry) => entry.path);
  return referenceFiles([
    ...entries.filter((entry) => entry.kind === "file").map((entry) => entry.path),
    ...input.paths.filter((path) => folders.some((parent) => path.startsWith(`${parent}/`))),
  ]);
}
