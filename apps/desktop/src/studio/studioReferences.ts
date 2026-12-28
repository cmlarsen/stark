// @effect-diagnostics nodeBuiltinImport:off - copies and converts files with Node's own APIs.
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import { copyInto, freeName } from "./studioImportFiles.ts";

/**
 * A project's references (`brief/references`): drawings, sketches, photos and models the person
 * gives the agent. Files on this computer are copied in; one with no path here (a sketch drawn in
 * Stark, a picture dragged from a browser) is written from its bytes. Never over a file there.
 */

export interface ReferenceFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export interface AddedReferences {
  /** Where each of the paths given was put, in their order. */
  readonly paths: ReadonlyArray<string>;
  /** Where each of the files given was put, in their order. */
  readonly files: ReadonlyArray<string>;
}

const REFERENCES = /[\\/]brief[\\/]references$/;
const HEIC = /\.(?:heic|heif)$/i;

const run = NodeUtil.promisify(NodeChildProcess.execFile);

/** macOS's own converter. */
async function sipsToJpeg(source: string, target: string): Promise<void> {
  await run("/usr/bin/sips", ["-s", "format", "jpeg", source, "--out", target]);
}

/** An iPhone's photo as a JPEG, which agents and the page can read; kept as it is if that fails. */
async function readable(
  path: string,
  toJpeg: (source: string, target: string) => Promise<void>,
): Promise<string> {
  if (!HEIC.test(path)) return path;
  const target = await freeName(
    NodePath.dirname(path),
    NodePath.basename(path).replace(HEIC, ".jpg"),
  );
  try {
    await toJpeg(path, target);
    if ((await NodeFSP.stat(target)).size === 0) throw new Error("The photo converted to nothing.");
  } catch {
    await NodeFSP.rm(target, { force: true });
    return path;
  }
  await NodeFSP.rm(path);
  return target;
}

export async function addReferences(
  folder: string,
  sources: ReadonlyArray<string>,
  files: ReadonlyArray<ReferenceFile>,
  toJpeg: (source: string, target: string) => Promise<void> = sipsToJpeg,
): Promise<AddedReferences> {
  if (!NodePath.isAbsolute(folder) || !REFERENCES.test(NodePath.normalize(folder))) {
    throw new Error("Cannot add references: target must be the project's brief/references folder.");
  }
  if (!files.every((file) => typeof file.name === "string" && file.bytes instanceof Uint8Array)) {
    throw new Error("Cannot add reference: file name and contents required.");
  }
  await NodeFSP.mkdir(folder, { recursive: true });
  const paths: string[] = [];
  for (const copied of await copyInto(sources, folder)) paths.push(await readable(copied, toJpeg));
  const written: string[] = [];
  for (const file of files) {
    // Its name alone: a file is written in the folder and nowhere else.
    const name = file.name.split(/[\\/]/).at(-1)?.replace(/^\.+/, "") || "reference";
    const target = await freeName(folder, name);
    await NodeFSP.writeFile(target, file.bytes, { flag: "wx" });
    written.push(await readable(target, toJpeg));
  }
  return { paths, files: written };
}

/** What goes when a reference is removed: the file, and a PDF's drawn sheets beside it. */
export async function referenceParts(path: string): Promise<ReadonlyArray<string>> {
  const normalized = NodePath.normalize(path);
  if (
    !NodePath.isAbsolute(path) ||
    !/[\\/]brief[\\/]references[\\/][^\\/]/.test(normalized) ||
    normalized !== path
  ) {
    throw new Error("Only a file in a project's references can be removed.");
  }
  const stem = path.slice(0, path.length - NodePath.extname(path).length);
  const beside = /\.pdf$/i.test(path)
    ? [`${stem}-pages`]
    : /[\\/]sketch(?: \(\d+\))?\.png$/.test(path)
      ? [`${stem}.txt`]
      : [];
  const present: string[] = [path];
  for (const candidate of beside) {
    if (await NodeFSP.stat(candidate).catch(() => null)) present.push(candidate);
  }
  return present;
}
