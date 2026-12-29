import { WS_METHODS, type EnvironmentId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { Atom, type AtomRegistry } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import {
  createAtomCommandScheduler,
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
} from "./runtime.ts";

/** Bumped after every save so the list re-reads. */
const studioProjectsRevision = Atom.family((environmentId: EnvironmentId) =>
  Atom.make(0).pipe(
    Atom.keepAlive,
    Atom.withLabel(`environment-data:studio-projects:revision:${environmentId}`),
  ),
);

/** Bumped after every change of the parts library or of a project's library parts. */
const studioLibraryRevision = Atom.family((environmentId: EnvironmentId) =>
  Atom.make(0).pipe(
    Atom.keepAlive,
    Atom.withLabel(`environment-data:studio-library:revision:${environmentId}`),
  ),
);

/** Bumped after every send so a folder's Synced or Not synced re-reads. */
const studioSyncRevision = Atom.family((environmentId: EnvironmentId) =>
  Atom.make(0).pipe(
    Atom.keepAlive,
    Atom.withLabel(`environment-data:studio-sync:revision:${environmentId}`),
  ),
);

/**
 * An environment's Studio projects (one folder and repository each on that
 * machine), the save that writes or renames one, Trash, which takes one out, and the send of a
 * folder to its online copy with whether that copy is up to date. Each client binds them to its
 * own connection runtime.
 */
export function createStudioProjectsEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  const libraryQuery = {
    // Short: an agent changes the library too, and no client is told.
    staleTimeMs: 5_000,
    refreshTrigger: ({ environmentId }: { readonly environmentId: EnvironmentId }) =>
      studioLibraryRevision(environmentId),
  };
  // The server runs the library's changes one at a time, so the clients leave the order to it.
  const libraryCommand = {
    scheduler: createAtomCommandScheduler(),
    onSettled: (
      { environmentId }: { readonly environmentId: EnvironmentId },
      registry: AtomRegistry.AtomRegistry,
    ) =>
      Effect.sync(() =>
        registry.update(studioLibraryRevision(environmentId), (value) => value + 1),
      ),
  };
  return {
    /** The parts library: every part with its versions and where it is used. */
    library: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:studio-library:list",
      tag: WS_METHODS.studioLibraryList,
      ...libraryQuery,
    }),
    /** The library parts a project's folder holds. */
    libraryLinks: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:studio-library:links",
      tag: WS_METHODS.studioLibraryLinks,
      ...libraryQuery,
    }),
    /** What changing a part to a version and sizes would change; it can build that version first. */
    libraryCompare: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:studio-library:compare",
      tag: WS_METHODS.studioLibraryCompare,
      ...libraryQuery,
    }),
    libraryRelease: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-library:release",
      tag: WS_METHODS.studioLibraryRelease,
      ...libraryCommand,
    }),
    libraryImport: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-library:import",
      tag: WS_METHODS.studioLibraryImport,
      ...libraryCommand,
    }),
    libraryHardware: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-library:hardware",
      tag: WS_METHODS.studioLibraryHardware,
      ...libraryCommand,
    }),
    libraryEdit: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-library:edit",
      tag: WS_METHODS.studioLibraryEdit,
      ...libraryCommand,
    }),
    libraryFile: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-library:file",
      tag: WS_METHODS.studioLibraryFile,
      ...libraryCommand,
    }),
    libraryInsert: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-library:insert",
      tag: WS_METHODS.studioLibraryInsert,
      ...libraryCommand,
    }),
    libraryChange: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-library:change",
      tag: WS_METHODS.studioLibraryChange,
      ...libraryCommand,
    }),
    list: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:studio-projects:list",
      tag: WS_METHODS.studioProjectsList,
      staleTimeMs: 30_000,
      refreshTrigger: ({ environmentId }) => studioProjectsRevision(environmentId),
    }),
    /** Saves one project whole; saves run in order per environment. */
    save: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-projects:save",
      tag: WS_METHODS.studioProjectsSave,
      scheduler: createAtomCommandScheduler(),
      concurrency: { mode: "serial", key: ({ environmentId }) => environmentId },
      onSettled: ({ environmentId }, registry) =>
        Effect.sync(() =>
          registry.update(studioProjectsRevision(environmentId), (value) => value + 1),
        ),
    }),
    /** Moves a project to Trash, restores it, or deletes its record there forever; in turn with saves. */
    trash: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-projects:trash",
      tag: WS_METHODS.studioProjectsTrash,
      scheduler: createAtomCommandScheduler(),
      concurrency: { mode: "serial", key: ({ environmentId }) => environmentId },
      onSettled: ({ environmentId }, registry) =>
        Effect.sync(() =>
          registry.update(studioProjectsRevision(environmentId), (value) => value + 1),
        ),
    }),
    /** Whether a folder's online copy holds everything here. */
    syncStatus: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:studio-sync:status",
      tag: WS_METHODS.studioSyncStatus,
      staleTimeMs: 30_000,
      refreshTrigger: ({ environmentId }) => studioSyncRevision(environmentId),
    }),
    /** Sends a folder and every Version; one at a time per folder, as a first send takes a while. */
    syncSend: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-sync:send",
      tag: WS_METHODS.studioSyncSend,
      scheduler: createAtomCommandScheduler(),
      concurrency: {
        mode: "serial",
        key: ({ environmentId, input }) => `${environmentId}:${input.cwd}`,
      },
      onSettled: ({ environmentId }, registry) =>
        Effect.sync(() => registry.update(studioSyncRevision(environmentId), (value) => value + 1)),
    }),
    /** Brings a backup back as a new folder; a restore can take as long as a first send. */
    syncRestore: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-sync:restore",
      tag: WS_METHODS.studioSyncRestore,
      scheduler: createAtomCommandScheduler(),
    }),
    /** Writes a project's deliverables package; one at a time per folder, as each runs the CAD tools. */
    deliverablesPack: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-deliverables:pack",
      tag: WS_METHODS.studioDeliverablesPack,
      scheduler: createAtomCommandScheduler(),
      concurrency: {
        mode: "serial",
        key: ({ environmentId, input }) => `${environmentId}:${input.cwd}`,
      },
    }),
    /** Gets the code a person enters at GitHub for Sign in with GitHub. */
    gitHubSignInStart: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-github:sign-in-start",
      tag: WS_METHODS.studioGitHubSignInStart,
      scheduler: createAtomCommandScheduler(),
    }),
    /** Checks once whether the code was entered; on yes the server has saved the token. */
    gitHubSignInCheck: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-github:sign-in-check",
      tag: WS_METHODS.studioGitHubSignInCheck,
      scheduler: createAtomCommandScheduler(),
    }),
    /** Files a problem report as an issue on Stark's tracker. */
    problemReportFile: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:studio-problem-report:file",
      tag: WS_METHODS.studioProblemReportFile,
      scheduler: createAtomCommandScheduler(),
    }),
  };
}
