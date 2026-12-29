import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { studioFolderName } from "@t3tools/shared/studioProjects";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { toastManager } from "../ui/toast";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { newProjectId } from "~/lib/utils";
import { readProject, waitForProject } from "~/state/entities";
import { projectEnvironment } from "~/state/projects";
import { useAtomCommand } from "~/state/use-atom-command";
import { buildThreadRouteParams } from "~/threadRoutes";
import { readOpened, rememberOpened, threadToOpen } from "./openedThreads";
import { showProjectOverview } from "./projectTabs";
import { waitingChat } from "./recentActivity";
import { foldSidebarForPart } from "./sidebarFold";

/** Remembers the thread on screen as the one last open in its project. */
export function useRememberOpened(threadRef: ScopedThreadRef | null): void {
  const threadKey = threadRef === null ? null : scopedThreadKey(threadRef);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records the thread on screen in this device's opened-threads store whenever it changes
  useEffect(() => {
    if (threadKey !== null) rememberOpened(threadKey, new Date().toISOString());
  }, [threadKey]);
}

/** The first cause of an error: the server wraps why a folder was refused in what it was doing. */
function rootReason(error: unknown): string | null {
  let reason: string | null = null;
  for (let at = error; at instanceof Error; at = at.cause) reason = at.message;
  return reason;
}

/** What Stark says when it cannot open a project: its folder is gone, or the reason it was given. */
export function cannotOpenNotice(
  project: Parameters<typeof missingFolderNotice>[0],
  error: unknown,
): { readonly title: string; readonly description: string } {
  const reason = rootReason(error);
  // The server's own words for a folder that is not on disk (`WorkspacePaths.ts`).
  if (reason === null || /^Workspace root (?:does not exist|is not a directory)/.test(reason))
    return missingFolderNotice(project);
  return { title: `Cannot open ${project?.name.trim() || "project"}`, description: reason };
}

/** What Studio says when a project's folder is not where the project says (moved, renamed, deleted). */
export function missingFolderNotice(
  project: {
    readonly name: string;
    readonly folders: ReadonlyArray<string>;
  } | null,
): { readonly title: string; readonly description: string } {
  const name = project?.name.trim() || "this project";
  const where = project?.folders[0];
  return {
    title: `Cannot find folder for ${name}`,
    description: where
      ? `Move the folder back to ${where}, then open the project again.`
      : "The folder was moved or deleted. Move it back, then open the project again.",
  };
}

/**
 * Opens Overview with the project's saved tabs. An explicit file selection can supply its own
 * view. The project uses a waiting chat when available, then a recent chat or a draft. Every Stark
 * on a computer lists the same projects, so a folder this one has not met yet is added first.
 */
export function useOpenProject(environmentId: EnvironmentId | null) {
  const register = useAtomCommand(projectEnvironment.create, { reportFailure: false });
  const navigate = useNavigate();
  const handleNewThread = useNewThreadHandler();
  return async (
    knownFolder: EnvironmentProject | null,
    threads: ReadonlyArray<EnvironmentThreadShell>,
    show?: (ref: ScopedThreadRef) => void,
    project: { readonly name: string; readonly folders: ReadonlyArray<string> } | null = null,
  ) => {
    const asking = show === undefined ? waitingChat(threads) : null;
    const thread = asking ?? threadToOpen(threads, readOpened());
    if (thread !== null) {
      foldSidebarForPart();
      const ref = scopeThreadRef(thread.environmentId, thread.id);
      if (show !== undefined) show(ref);
      else {
        const owner = readProject(scopeProjectRef(thread.environmentId, thread.projectId));
        showProjectOverview(ref, thread.worktreePath ?? owner?.workspaceRoot ?? null);
      }
      await navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
      return;
    }
    let folder = knownFolder;
    const path = project?.folders[0];
    let error: unknown = null;
    if (folder === null && environmentId !== null && path !== undefined) {
      const projectId = newProjectId();
      const added = await register({
        environmentId,
        input: {
          projectId,
          title: studioFolderName(path),
          workspaceRoot: path,
          createWorkspaceRootIfMissing: false,
          defaultModelSelection: null,
        },
      });
      if (added._tag === "Success") {
        folder = await waitForProject(scopeProjectRef(environmentId, projectId)).catch(
          (cause: unknown) => {
            error = cause;
            return null;
          },
        );
      } else error = squashAtomCommandFailure(added);
    }
    if (folder === null) {
      toastManager.add({ type: "error", ...cannotOpenNotice(project, error) });
      return;
    }
    const { environmentId: folderEnvironmentId, workspaceRoot } = folder;
    const projectRef = scopeProjectRef(folderEnvironmentId, folder.id);
    const showView = show ?? ((ref: ScopedThreadRef) => showProjectOverview(ref, workspaceRoot));
    // A project with only a chat not sent yet opens in it, with what was written in it.
    const unsent = unsentChat(
      useComposerDraftStore.getState().getDraftThreadByProjectRef(projectRef),
    );
    if (unsent !== null) {
      foldSidebarForPart();
      showView(scopeThreadRef(unsent.environmentId, unsent.threadId));
      await navigate({ to: "/draft/$draftId", params: { draftId: unsent.draftId } });
      return;
    }
    const draft = await handleNewThread(projectRef);
    if (draft !== null) {
      foldSidebarForPart();
      showView(scopeThreadRef(folderEnvironmentId, draft.threadId));
    }
  };
}

/** A project's chat not sent yet, to open it in; null once it was sent (it is a thread then). */
export function unsentChat<Session extends { readonly promotedTo?: unknown }>(
  session: Session | null,
): Session | null {
  return session !== null && session.promotedTo == null ? session : null;
}
