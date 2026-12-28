import { toastManager } from "../ui/toast";
import { BRIEF_REFERENCES } from "./briefFolder";
import { plainError } from "./importIntoProject";
import { referencePaths } from "./startProject";
import { readStudioImport } from "./studioImportBridge";

/**
 * Attach in a project: a PRD or a data sheet goes in References for every chat; a picture goes
 * with its message and a copy in References too, so a drawing check can show where on a sketch it
 * read each size. One way, as Import: a copy, never over a file there.
 */
export function splitForReferences<File extends { readonly type: string }>(
  files: ReadonlyArray<File>,
  pathOf: (file: File) => string | null,
  /** The Brief's own Attach: its sketches and photos are references only. */
  pictures: "chat" | "references" = "chat",
): {
  /** Files with a path on this computer, to copy in; `inChat` ones go with the message as well. */
  readonly copied: ReadonlyArray<{
    readonly file: File;
    readonly path: string;
    readonly inChat: boolean;
  }>;
  /** Files with no path, which the agent files from the chat. */
  readonly filedByAgent: ReadonlyArray<File>;
  readonly chat: ReadonlyArray<File>;
} {
  const copied: Array<{ readonly file: File; readonly path: string; readonly inChat: boolean }> =
    [];
  const filedByAgent: File[] = [];
  const chat: File[] = [];
  for (const file of files) {
    const path = pathOf(file);
    const inChat = pictures === "chat" && file.type.startsWith("image/");
    if (inChat) chat.push(file);
    if (path !== null) copied.push({ file, path, inChat });
    else if (!inChat) filedByAgent.push(file);
  }
  return { copied, filedByAgent, chat };
}

/** What was added, by its path in the project's folder, in the order given; empty where it failed. */
export interface AddedReferences {
  readonly paths: ReadonlyArray<string>;
  readonly files: ReadonlyArray<string>;
}

const NONE: AddedReferences = { paths: [], files: [] };

/**
 * Adds files and folders to a project folder's References (`brief/references`), never over a file
 * there: `paths` are copied, and `files`, which have no path on this computer (a sketch drawn here),
 * are written. An iPhone's photo becomes a JPEG. Outside the desktop app nothing is added; a failure
 * says so, and the work goes on.
 */
export async function addToReferences(
  folder: string,
  paths: ReadonlyArray<string>,
  files: ReadonlyArray<File> = [],
): Promise<AddedReferences> {
  const bridge = readStudioImport();
  if (bridge === null || paths.length + files.length === 0) return NONE;
  const into = `${folder.replace(/[\\/]+$/, "")}/${BRIEF_REFERENCES}`;
  try {
    if (bridge.addReferences === undefined) {
      return { paths: referencePaths(await bridge.copy(paths, into)), files: [] };
    }
    const added = await bridge.addReferences(
      into,
      paths,
      await Promise.all(
        files.map(async (file) => ({
          name: file.name,
          bytes: new Uint8Array(await file.arrayBuffer()),
        })),
      ),
    );
    return { paths: referencePaths(added.paths), files: referencePaths(added.files) };
  } catch (error) {
    toastManager.add({
      type: "error",
      title: "Cannot add the files to References",
      description: plainError(error),
    });
    return NONE;
  }
}
