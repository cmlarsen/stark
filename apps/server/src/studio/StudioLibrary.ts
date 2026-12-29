// @effect-diagnostics nodeBuiltinImport:off -- keeps parts and their versions as plain files.
/**
 * The parts library, as files beside the projects: `<projects>/.library/parts/<id>/part.json`, a
 * folder for each released version that never changes once written, and `files/` for its datasheets
 * and images. A version is a copy of the script and all it reads, so it builds without the project
 * it came from. Projects hold versions as `studioLibraryLink.ts` writes them.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import {
  STUDIO_PART_FILE,
  STUDIO_PART_FILE_MAX_BYTES,
  type StudioHardwareSpec,
  type StudioLibraryChangeInput,
  type StudioLibraryChangeResult,
  type StudioLibraryCompareInput,
  type StudioLibraryCompareResult,
  type StudioLibraryEditInput,
  StudioLibraryError,
  type StudioLibraryFileInput,
  type StudioLibraryImportInput,
  type StudioLibraryInsertInput,
  type StudioLibraryLinksResult,
  type StudioLibraryListResult,
  type StudioLibraryPart,
  type StudioLibraryReleaseInput,
  type StudioLibraryVersion,
  type StudioLinkedPart,
  type StudioPartFacts,
} from "@t3tools/contracts";
import { findHardware, sameHardware } from "@t3tools/shared/studioHardware";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as PluginService from "../plugins/PluginService.ts";
import { hardwareModule, hardwareScript } from "./studioHardwareScript.ts";
import { driverScript } from "./studioLibraryDriver.ts";
import {
  differences,
  LINKED_FOLDER,
  linkedScript,
  type PartLinkRecord,
  readLinkedScript,
  sha256,
  unlinkedScript,
} from "./studioLibraryLink.ts";
import * as StudioProjects from "./StudioProjects.ts";

export interface StudioLibraryPlaces {
  /** The folder the projects are in. */
  readonly root: () => Promise<string>;
  readonly projects: () => Promise<
    ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly folders: ReadonlyArray<string>;
    }>
  >;
  /** Runs a CAD command in a folder, rejecting with its last words. */
  readonly cad: (args: ReadonlyArray<string>, cwd: string) => Promise<void>;
  readonly now: () => Promise<string>;
}

type Sizes = Readonly<Record<string, number>>;
type PartRecord = Omit<
  StudioLibraryPart,
  "versions" | "uses" | "folder" | "home" | "files" | "imported"
>;
interface VersionRecord extends StudioLibraryVersion {
  /** The script in `source/`, and the model in it. */
  readonly script: string;
  readonly model: string;
  /** Each file of `source/` and its hash. */
  readonly files: Readonly<Record<string, string>>;
  readonly enteredGrams: number | null;
}

const PART_ID = /^[a-z0-9-]{1,48}-[0-9a-f]{8}$/;
const MODULE = /^lib_[a-z0-9_]{1,60}$/;
const IDENTIFIER = /^[A-Za-z_]\w*$/;
const PREVIOUS = ".studio/library/previous";
const REBUILD = ".studio/library/rebuild.json";
/** Folders that hold no script of the project's own. */
const SKIPPED = new Set(["node_modules", "exports", "__pycache__", "venv", "site-packages"]);

/** Python's keywords and what a STEP's script imports: a function called one of these breaks it. */
const RESERVED = new Set(
  "and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with bd build123d cad model step".split(
    " ",
  ),
);
/** Python's own modules (`sys.stdlib_module_names`): a script called one of these hides it from the rest. */
const PYTHON_MODULES = new Set(
  `
    abc annotationlib antigravity argparse array ast asyncio atexit base64 bdb binascii bisect
    builtins bz2 calendar cmath cmd code codecs codeop collections colorsys compileall
    compression concurrent configparser contextlib contextvars copy copyreg csv ctypes curses
    dataclasses datetime dbm decimal difflib dis doctest email encodings ensurepip enum errno
    faulthandler fcntl filecmp fileinput fnmatch fractions ftplib functools gc genericpath
    getopt getpass gettext glob graphlib grp gzip hashlib heapq hmac html http idlelib imaplib
    importlib inspect io ipaddress itertools json keyword linecache locale logging lzma mailbox
    marshal math mimetypes mmap modulefinder msvcrt multiprocessing netrc nt ntpath nturl2path
    numbers opcode operator optparse os pathlib pdb pickle pickletools pkgutil platform plistlib
    poplib posix posixpath pprint profile pstats pty pwd py_compile pyclbr pydoc pydoc_data
    pyexpat queue quopri random re readline reprlib resource rlcompleter runpy sched secrets
    select selectors shelve shlex shutil signal site smtplib socket socketserver sqlite3
    sre_compile sre_constants sre_parse ssl stat statistics string stringprep struct subprocess
    symtable sys sysconfig syslog tabnanny tarfile tempfile termios textwrap this threading time
    timeit tkinter token tokenize tomllib trace traceback tracemalloc tty turtle turtledemo
    types typing unicodedata unittest urllib uuid venv warnings wave weakref webbrowser winreg
    winsound wsgiref xml xmlrpc zipapp zipfile zipimport zlib zoneinfo
  `
    .trim()
    .split(/\s+/),
);

const refuse = (message: string): never => {
  throw new StudioLibraryError({ message });
};
const isStudioLibraryError = Schema.is(StudioLibraryError);
const reasonOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));
/** At most 40 characters, cut between words where it can be. */
const word = (name: string, joiner: string) => {
  const whole = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, joiner)
    .replace(new RegExp(`^${joiner}+|${joiner}+$`, "g"), "");
  if (whole.length <= 40) return whole || "part";
  const end = whole.lastIndexOf(joiner, 40);
  return whole.slice(0, end > 0 ? end : 40);
};
const slashes = (path: string) => path.split(NodePath.sep).join("/");
const exists = (path: string) =>
  NodeFSP.lstat(path).then(
    () => true,
    () => false,
  );
const readText = (path: string) => NodeFSP.readFile(path, "utf8").catch(() => null);
const names = (path: string) => NodeFSP.readdir(path).catch(() => [] as string[]);
const readJson = async <T>(path: string): Promise<T | null> => {
  const text = await readText(path);
  if (text === null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
};

/** Written beside itself and renamed, so a reader sees the old file or the new one. */
async function put(path: string, data: string | Uint8Array): Promise<void> {
  await NodeFSP.mkdir(NodePath.dirname(path), { recursive: true });
  const beside = `${path}.${NodeCrypto.randomUUID()}.tmp`;
  await NodeFSP.writeFile(beside, data);
  await NodeFSP.rename(beside, path);
}

/** Every Python file of a project, relative to it, but for hidden folders and environments. */
async function scripts(root: string, folder = "", depth = 0): Promise<string[]> {
  if (depth > 8) return [];
  const entries = await NodeFSP.readdir(NodePath.join(root, folder), { withFileTypes: true }).catch(
    () => [],
  );
  const found: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".") || SKIPPED.has(entry.name)) continue;
    const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
    if (entry.isDirectory()) found.push(...(await scripts(root, path, depth + 1)));
    else if (entry.isFile() && entry.name.endsWith(".py")) found.push(path);
  }
  return found.sort();
}

interface Source {
  readonly path: string;
  readonly text: string;
}
const sourcesOf = async (cwd: string): Promise<ReadonlyArray<Source>> =>
  Promise.all(
    (await scripts(cwd)).map(async (path) => ({
      path,
      text: (await readText(NodePath.join(cwd, path))) ?? "",
    })),
  );

/** The scripts that name a module, then those that import them, nearest first. */
export function usersOf(module: string, sources: ReadonlyArray<Source>): ReadonlyArray<string> {
  const found: string[] = [];
  const own = `${LINKED_FOLDER}/${module}.py`;
  let stems = [module];
  while (stems.length > 0) {
    const next: string[] = [];
    for (const stem of stems) {
      // The part's own word is unique; any other script's name counts only where it is imported.
      const named =
        stem === module
          ? new RegExp(`\\b${stem}(?:_at)?\\b`)
          : new RegExp(
              `^\\s*(?:from\\s+[\\w.]*\\b${stem}\\s+import|import\\s.*\\b${stem}\\b|from\\s+\\S+\\s+import\\s.*\\b${stem}\\b)`,
              "m",
            );
      for (const { path, text } of sources) {
        if (path === own || found.includes(path) || !named.test(text)) continue;
        found.push(path);
        next.push(NodePath.posix.basename(path, ".py"));
      }
    }
    stems = next.filter((stem) => IDENTIFIER.test(stem));
  }
  return found;
}

/** Each script with every script of the project it imports, itself or through another, as one hash. */
function inputsHash(script: string, sources: ReadonlyArray<Source>): string {
  const reads = new Set([script]);
  for (const path of reads) {
    const text = sources.find((source) => source.path === path)?.text ?? "";
    const imported = [...text.matchAll(/^\s*(?:from|import)\s[^\n(]*(?:\([^)]*\))?/gm)].join("\n");
    const named = new Set(imported.match(/\w+/g));
    for (const source of sources)
      if (named.has(NodePath.posix.basename(source.path, ".py"))) reads.add(source.path);
  }
  return sha256(
    JSON.stringify(
      sources.filter(({ path }) => reads.has(path)).map(({ path, text }) => [path, sha256(text)]),
    ),
  );
}

const buildsModel = (text: string) =>
  /^\s*(?:from\s+cad\b|import\s+cad\b)/m.test(text) && /^@\w/m.test(text);

/** The scripts that build a model with a library part in it. */
const modelsUsing = (module: string, sources: ReadonlyArray<Source>) =>
  usersOf(module, sources).filter((path) =>
    buildsModel(sources.find((source) => source.path === path)!.text),
  );

const purchasingOf = (input: StudioLibraryEditInput | StudioLibraryReleaseInput) => ({
  name: input.name,
  kind: input.kind,
  purchasing: input.purchasing,
  links: input.links,
});

/** The library over its places. One change runs at a time; reading never waits. */
export function makeStudioLibrary(places: StudioLibraryPlaces) {
  let last: Promise<unknown> = Promise.resolve();
  const alone = <T>(work: () => Promise<T>): Promise<T> => {
    const next = last.then(work, work);
    last = next.catch(() => undefined);
    return next;
  };

  const library = async () => {
    const root = NodePath.join(await places.root(), ".library");
    await NodeFSP.mkdir(NodePath.join(root, "parts"), { recursive: true });
    return NodeFSP.realpath(root);
  };
  const homeOf = async (id: string) => {
    if (!PART_ID.test(id)) refuse("Cannot open part. It is not in the library.");
    return NodePath.join(await library(), "parts", id);
  };
  const versionFolder = (home: string, number: number) =>
    NodePath.join(home, "versions", String(number));
  const readPart = async (id: string): Promise<PartRecord> =>
    (await readJson<PartRecord>(NodePath.join(await homeOf(id), "part.json"))) ??
    refuse("Cannot open part. It is not in the library.");
  const readVersion = async (id: string, number: number): Promise<VersionRecord> =>
    (await readJson<VersionRecord>(
      NodePath.join(versionFolder(await homeOf(id), number), "version.json"),
    )) ?? refuse(`Cannot open version ${number}. It is not in the library.`);
  const versionsOf = async (home: string): Promise<ReadonlyArray<VersionRecord>> => {
    const numbers = (await names(NodePath.join(home, "versions")))
      .filter((name) => /^[1-9]\d*$/.test(name))
      .map(Number)
      .sort((a, b) => b - a);
    const read = await Promise.all(
      numbers.map((number) =>
        readJson<VersionRecord>(NodePath.join(versionFolder(home, number), "version.json")),
      ),
    );
    return read.filter((version) => version !== null);
  };

  /** A folder of its own for a build, gone after, with the CAD records of what was built in it. */
  const staged = async <T>(work: (stage: string) => Promise<T>): Promise<T> => {
    const stage = NodePath.join(await library(), "tmp", NodeCrypto.randomUUID());
    await NodeFSP.mkdir(stage, { recursive: true });
    try {
      return await work(stage);
    } finally {
      // One at a time: a script with no record would refuse the rest.
      for (const { path, text } of await sourcesOf(stage))
        if (path.startsWith("source/") && buildsModel(text))
          await places
            .cad(["delete", NodePath.join(stage, path), "--yes"], stage)
            .catch(() => undefined);
      await NodeFSP.rm(stage, { recursive: true, force: true });
    }
  };

  const build = async (input: {
    readonly stage: string;
    readonly root: string;
    readonly script: string;
    readonly model: string;
    readonly sizes?: Sizes;
    readonly step?: string;
  }): Promise<{ readonly reads: ReadonlyArray<string>; readonly facts: StudioPartFacts }> => {
    const script = NodePath.join(input.root, input.script);
    const out = NodePath.join(input.stage, `${NodeCrypto.randomUUID()}.json`);
    const driver = NodePath.join(input.stage, "stark_library_build.py");
    await NodeFSP.writeFile(
      driver,
      driverScript(await NodeFSP.readFile(script, "utf8"), {
        script,
        model: input.model,
        root: input.root,
        sizes: input.sizes ?? {},
        step: input.step ?? null,
        facts: out,
      }),
    );
    await places.cad(["run", driver], input.root);
    const answer = await readJson<{ reads: string[]; facts: StudioPartFacts }>(out);
    return answer ?? refuse("Cannot read the built part. The CAD tools wrote no result.");
  };

  /** A version's STEP and facts at chosen sizes, built once for each set of sizes and kept. */
  const buildOf = async (id: string, version: VersionRecord, sizes: Sizes) => {
    const folder = versionFolder(await homeOf(id), version.number);
    const chosen = Object.fromEntries(
      Object.entries(sizes)
        .filter(([name, value]) => {
          const size = version.facts.sizes.find((entry) => entry.name === name);
          if (size === undefined)
            return refuse(`Cannot set ${name}. Version ${version.number} has no such size.`);
          if ((size.min !== null && value < size.min) || (size.max !== null && value > size.max))
            refuse(
              `Cannot set ${name} to ${value}. Version ${version.number} takes ${size.min ?? "any"} to ${size.max ?? "any"}.`,
            );
          if (size.whole && !Number.isInteger(value))
            refuse(`Cannot set ${name} to ${value}. It takes a whole number.`);
          return value !== size.value;
        })
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    );
    const standard = Object.keys(chosen).length === 0;
    const kept = standard
      ? folder
      : NodePath.join(folder, "builds", sha256(JSON.stringify(chosen)).slice(0, 12));
    if (standard)
      return { sizes: chosen, step: NodePath.join(folder, "part.step"), facts: version.facts };
    const facts = await readJson<StudioPartFacts>(NodePath.join(kept, "facts.json"));
    if (facts !== null) return { sizes: chosen, step: NodePath.join(kept, "part.step"), facts };
    return staged(async (stage) => {
      const root = NodePath.join(stage, "source");
      const out = NodePath.join(stage, "out");
      await NodeFSP.mkdir(out);
      await NodeFSP.cp(NodePath.join(folder, "source"), root, { recursive: true });
      const built = await build({
        stage,
        root,
        script: version.script,
        model: version.model,
        sizes: chosen,
        step: NodePath.join(out, "part.step"),
      });
      await put(NodePath.join(out, "facts.json"), JSON.stringify(built.facts));
      await NodeFSP.mkdir(NodePath.dirname(kept), { recursive: true });
      await NodeFSP.rename(out, kept);
      return { sizes: chosen, step: NodePath.join(kept, "part.step"), facts: built.facts };
    });
  };

  const linksIn = async (cwd: string) => {
    const folder = NodePath.join(cwd, LINKED_FOLDER);
    const found = [];
    for (const name of (await names(folder)).sort()) {
      const module = name.replace(/\.py$/, "");
      if (module === name || !MODULE.test(module)) continue;
      const text = await readText(NodePath.join(folder, name));
      const read = text === null ? null : readLinkedScript(text);
      if (text !== null && read !== null) found.push({ module, text, ...read });
    }
    return found;
  };

  const list = async (_input: object = {}): Promise<StudioLibraryListResult> => {
    const root = NodePath.join(await library(), "parts");
    const parts: Array<Omit<StudioLibraryPart, "uses">> = [];
    const uses = new Map<string, Array<StudioLibraryPart["uses"][number]>>();
    const use = (part: string, entry: StudioLibraryPart["uses"][number]) =>
      uses.set(part, [...(uses.get(part) ?? []), entry]);
    for (const id of (await names(root)).filter((name) => PART_ID.test(name))) {
      const home = NodePath.join(root, id);
      const record = await readJson<PartRecord>(NodePath.join(home, "part.json"));
      const versions = await versionsOf(home);
      if (record === null || versions.length === 0) continue;
      const folder = versionFolder(home, versions[0]!.number);
      const files = [];
      for (const name of (await names(NodePath.join(home, "files"))).sort()) {
        // A file still being written has another name, and one just removed is no longer there.
        if (!STUDIO_PART_FILE.test(name)) continue;
        const stat = await NodeFSP.stat(NodePath.join(home, "files", name)).catch(() => null);
        if (stat !== null) files.push({ name, size: stat.size });
      }
      parts.push({
        ...record,
        imported: record.origin.folder.startsWith(NodePath.join(root, "../imports")),
        home,
        folder,
        files,
        versions,
      });
      for (const { link } of await linksIn(NodePath.join(folder, "source")))
        use(link.part, {
          id,
          name: record.name,
          in: "library",
          version: link.version,
          scripts: [],
        });
    }
    for (const project of await places.projects())
      for (const folder of new Set(project.folders)) {
        const found = await linksIn(folder);
        if (found.length === 0) continue;
        const sources = await sourcesOf(folder);
        for (const { module, link } of found)
          use(link.part, {
            id: project.id,
            name: project.name,
            in: "project",
            version: link.version,
            scripts: modelsUsing(module, sources),
          });
      }
    return {
      parts: parts
        .map((part) => ({ ...part, uses: uses.get(part.id) ?? [] }))
        .sort((a, b) => a.name.localeCompare(b.name, "en")),
    };
  };

  /** A STEP with no script gets a small one beside it, never over a file that is there. */
  const scriptFor = async (root: string, step: string) => {
    const folder = NodePath.posix.dirname(step);
    const stem = word(NodePath.posix.basename(step).replace(/\.[^.]+$/, ""), "_");
    const model =
      /^\d/.test(stem) || RESERVED.has(stem) || PYTHON_MODULES.has(stem) ? `part_${stem}` : stem;
    let name = model;
    for (let count = 2; await exists(NodePath.join(root, folder, `${name}.py`)); count++)
      name = `${model}_${count}`;
    const script = NodePath.posix.join(folder, `${name}.py`);
    const text = `from pathlib import Path

import build123d as bd
from cad import model, step


@model
def ${model}():
    part = step.read(Path(__file__).resolve().parent / ${JSON.stringify(NodePath.posix.basename(step))})
    part.label = ${JSON.stringify(model)}
    return part


if __name__ == "__main__":
    ${model}()
`;
    await NodeFSP.writeFile(NodePath.join(root, script), text, { flag: "wx" });
    return { script, model };
  };

  const release = async (
    input: StudioLibraryReleaseInput,
    hardware = null as StudioHardwareSpec | null,
  ) => {
    const root = await NodeFSP.realpath(input.cwd);
    const relative = slashes(
      NodePath.relative(
        root,
        await NodeFSP.realpath(NodePath.resolve(root, input.script)).catch(() =>
          refuse(`Cannot add part. ${input.script} is missing.`),
        ),
      ),
    );
    if (relative.startsWith("../") || NodePath.isAbsolute(relative))
      refuse("Cannot add part. Its script is outside the project.");
    if (relative.startsWith(`${LINKED_FOLDER}/`))
      refuse("Cannot add part. It already comes from the library.");
    const isStep = /\.(?:step|stp)$/i.test(relative);
    if (!isStep && (!relative.endsWith(".py") || !IDENTIFIER.test(input.model)))
      refuse("Cannot add part. A library part needs a part script or a STEP file.");
    const previous = input.id === null ? null : await readPart(input.id);
    // The next version of a part added from this STEP comes from the script written for it then.
    const origin = previous?.origin;
    const written =
      isStep && origin?.step === relative && (await exists(NodePath.join(root, origin.script)))
        ? origin
        : null;
    const wrote = isStep && written === null ? await scriptFor(root, relative) : null;
    const { script, model } = written ?? wrote ?? { script: relative, model: input.model };
    const step = isStep ? relative : origin?.script === script ? origin.step : undefined;
    const released = staged(async (stage) => {
      // The run in place says which files the part reads; what is published comes from the copy alone.
      // Hardware's script is Stark's own and reads nothing else, so it is spared that run.
      const inPlace = hardware === null ? await build({ stage, root, script, model }) : null;
      const files: Record<string, string> = {};
      const source = NodePath.join(stage, "source");
      const reads = [...new Set([NodePath.join(root, script), ...(inPlace?.reads ?? [])])];
      for (const path of reads) {
        const at = slashes(NodePath.relative(root, path));
        if (at.startsWith("../") || NodePath.isAbsolute(at))
          refuse(`Cannot add part. It reads ${path}, which is outside the project.`);
        const data = await NodeFSP.readFile(path);
        files[at] = sha256(data);
        await NodeFSP.mkdir(NodePath.dirname(NodePath.join(source, at)), { recursive: true });
        await NodeFSP.writeFile(NodePath.join(source, at), data);
      }
      const out = NodePath.join(stage, "version");
      await NodeFSP.mkdir(out);
      const built = await build({
        stage,
        root: source,
        script,
        model,
        step: NodePath.join(out, "part.step"),
      });
      const strays = built.reads.filter((path) => !path.startsWith(`${source}${NodePath.sep}`));
      if (strays.length > 0)
        refuse(
          `Cannot add part. It reads ${strays[0]} by its full path. Use a path from the script.`,
        );
      for (const [at, hash] of Object.entries(files))
        if (sha256(await NodeFSP.readFile(NodePath.join(root, at))) !== hash)
          refuse(`Cannot add part. ${at} changed while it was being copied. Try again.`);
      const [a, b] = [inPlace?.facts, built.facts];
      if (
        a !== undefined &&
        (Math.abs(a.volume - b.volume) > 0.01 ||
          a.bounds.some((side, i) => Math.abs(side - b.bounds[i]!) > 0.001))
      )
        refuse("Cannot add part. It builds differently outside its project.");

      const id =
        previous?.id ?? `${word(input.name, "-")}-${NodeCrypto.randomBytes(4).toString("hex")}`;
      const home = await homeOf(id);
      const newest = (await versionsOf(home))[0];
      if (
        newest !== undefined &&
        newest.script === script &&
        newest.model === model &&
        newest.enteredGrams === input.weightGrams &&
        sha256(JSON.stringify(Object.entries(newest.files).sort())) ===
          sha256(JSON.stringify(Object.entries(files).sort()))
      )
        refuse(`Cannot release version. Nothing changed since version ${newest.number}.`);
      const now = await places.now();
      const number = (newest?.number ?? 0) + 1;
      const version: VersionRecord = {
        number,
        releasedAt: now,
        notes: input.notes,
        script,
        model,
        files,
        enteredGrams: input.weightGrams,
        facts:
          input.weightGrams === null
            ? built.facts
            : { ...built.facts, weight: { grams: input.weightGrams, source: "entered" } },
      };
      await put(NodePath.join(out, "version.json"), JSON.stringify(version, null, 2));
      await NodeFSP.cp(source, NodePath.join(out, "source"), { recursive: true });
      await NodeFSP.mkdir(NodePath.join(home, "versions"), { recursive: true });
      await NodeFSP.rename(out, versionFolder(home, number));
      const part: PartRecord = {
        id,
        ...purchasingOf(input),
        createdAt: previous?.createdAt ?? now,
        trashedAt: null,
        origin: { folder: input.cwd, script, model, ...(step === undefined ? {} : { step }) },
        ...(hardware === null ? {} : { hardware }),
      };
      await put(NodePath.join(home, "part.json"), JSON.stringify(part, null, 2));
      return { id, version: number, wroteScript: wrote?.script ?? null };
    });
    return released.catch(async (cause: unknown) => {
      if (wrote !== null) await NodeFSP.rm(NodePath.join(root, wrote.script), { force: true });
      throw cause;
    });
  };

  /** A STEP in no project is kept in a folder of its own, which its versions are released from. */
  const importStep = async ({ file: given, ...input }: StudioLibraryImportInput) => {
    if (!/\.(?:step|stp)$/i.test(given.name))
      refuse(`Cannot add ${given.name}. It is not a STEP file.`);
    const data = Buffer.from(given.data, "base64");
    if (!data.subarray(0, 1024).toString("latin1").includes("ISO-10303-21"))
      refuse(`Cannot add ${given.name}. It is not a STEP file.`);
    const imports = NodePath.join(await library(), "imports");
    if (input.id !== null) {
      const { origin } = await readPart(input.id);
      if (!origin.folder.startsWith(`${imports}${NodePath.sep}`))
        refuse(`Cannot release version. ${input.name} is released from its project.`);
      const step = (await names(origin.folder)).find((name) => /\.step$/i.test(name));
      if (step === undefined)
        return refuse("Cannot release version. The part's files are missing.");
      const path = NodePath.join(origin.folder, step);
      const before = await NodeFSP.readFile(path);
      await put(path, data);
      return release({
        ...input,
        cwd: origin.folder,
        script: origin.script,
        model: origin.model,
      }).catch(async (cause: unknown) => {
        await put(path, before);
        throw cause;
      });
    }
    const folder = NodePath.join(imports, NodeCrypto.randomUUID());
    const step = `${word(NodePath.parse(given.name).name, "_")}.step`;
    await put(NodePath.join(folder, step), data);
    return release({ ...input, cwd: folder, script: step, model: "" }).catch(
      async (cause: unknown) => {
        await NodeFSP.rm(folder, { recursive: true, force: true });
        throw cause;
      },
    );
  };

  /**
   * Standard hardware, created from its standard's table the first time it is asked for and kept: the
   * same one asked for again is that part, out of Trash if it was there.
   */
  const hardware = async (wanted: StudioHardwareSpec) => {
    const item = findHardware(wanted);
    if ("problem" in item) return refuse(`Cannot create hardware. ${item.problem}`);
    const root = await library();
    for (const id of (await names(NodePath.join(root, "parts"))).filter((name) =>
      PART_ID.test(name),
    )) {
      const home = NodePath.join(root, "parts", id);
      const record = await readJson<PartRecord>(NodePath.join(home, "part.json"));
      if (!record?.hardware || !sameHardware(record.hardware, item.spec)) continue;
      const newest = (await versionsOf(home))[0];
      if (newest === undefined) continue;
      if (record.trashedAt !== null)
        await put(
          NodePath.join(home, "part.json"),
          JSON.stringify({ ...record, trashedAt: null } satisfies PartRecord, null, 2),
        );
      return { id, version: newest.number, created: false };
    }
    const folder = NodePath.join(root, "hardware", NodeCrypto.randomUUID());
    const model = hardwareModule(item);
    await put(NodePath.join(folder, `${model}.py`), hardwareScript(item));
    const maker = item.standard.shape === "insert" ? item.standard.label : "";
    const { id, version } = await release(
      {
        id: null,
        cwd: folder,
        script: `${model}.py`,
        model,
        name: item.name,
        kind: "third-party",
        purchasing: { maker, partNumber: "", supplier: "", price: null },
        links: [],
        weightGrams: null,
        notes: "",
      },
      item.spec,
    ).catch(async (cause: unknown) => {
      await NodeFSP.rm(folder, { recursive: true, force: true });
      throw cause;
    });
    return { id, version, created: true };
  };

  const edit = async (input: StudioLibraryEditInput) => {
    const part = await readPart(input.id);
    await put(
      NodePath.join(await homeOf(input.id), "part.json"),
      JSON.stringify(
        {
          ...part,
          ...purchasingOf(input),
          trashedAt: input.trashed ? (part.trashedAt ?? (await places.now())) : null,
        } satisfies PartRecord,
        null,
        2,
      ),
    );
    return list();
  };

  const file = async (input: StudioLibraryFileInput) => {
    await readPart(input.id);
    const folder = NodePath.join(await homeOf(input.id), "files");
    const { name } = input;
    if (/[\\/\u0000-\u001f]/.test(name) || name.startsWith(".") || !STUDIO_PART_FILE.test(name))
      refuse(`Cannot add ${name}. A part takes PDF, PNG, JPEG, WebP and GIF files.`);
    if (input.data === null) {
      await NodeFSP.rm(NodePath.join(folder, name), { force: true });
      return list();
    }
    const data = Buffer.from(input.data, "base64");
    if (data.length === 0 || data.length > STUDIO_PART_FILE_MAX_BYTES)
      refuse(
        `Cannot add ${name}. ${data.length === 0 ? "The file is empty." : "The limit is 25 MB."}`,
      );
    // A taken name becomes "name (2)", as an import into a project does.
    const { name: stem, ext } = NodePath.parse(name);
    let free = name;
    for (let count = 2; await exists(NodePath.join(folder, free)); count++)
      free = `${stem} (${count})${ext}`;
    await put(NodePath.join(folder, free), data);
    return list();
  };

  const stepIntact = async (cwd: string, step: string) => {
    const data = await NodeFSP.readFile(NodePath.join(cwd, LINKED_FOLDER, step)).catch(() => null);
    return data !== null && step.endsWith(`.${sha256(data).slice(0, 12)}.step`);
  };
  /** What did not build, when, and the hash of what it was built from. */
  type Rebuilds = Record<
    string,
    { readonly inputs: string; readonly at: string; readonly reason: string }
  >;
  const rebuildsOf = async (cwd: string) =>
    (await readJson<Rebuilds>(NodePath.join(cwd, REBUILD))) ?? {};

  const links = async (cwd: string): Promise<StudioLibraryLinksResult> => {
    const found = await linksIn(cwd);
    if (found.length === 0) return { links: [] };
    const sources = await sourcesOf(cwd);
    const rebuilds = await rebuildsOf(cwd);
    const linked: StudioLinkedPart[] = [];
    for (const { module, text, link, modified } of found) {
      const home = PART_ID.test(link.part) ? await homeOf(link.part) : null;
      const part =
        home === null ? null : await readJson<PartRecord>(NodePath.join(home, "part.json"));
      const latest = home === null || !part ? null : ((await versionsOf(home))[0]?.number ?? null);
      const usedBy = usersOf(module, sources);
      linked.push({
        module,
        part: link.part,
        name: part?.name ?? link.name,
        kind: part?.kind ?? link.kind,
        version: link.version,
        latest,
        state:
          !part || latest === null
            ? "missing"
            : part.trashedAt !== null
              ? "trashed"
              : latest > link.version
                ? "update"
                : "current",
        modified: modified || !(await stepIntact(cwd, link.step)),
        sizes: link.sizes,
        facts: link.facts,
        purchasing: part?.purchasing ?? link.purchasing,
        links: part?.links ?? link.links,
        hash: sha256(text),
        usedBy,
        failed: usedBy.flatMap((script) => {
          const failure = rebuilds[script];
          if (failure === undefined) return [];
          const { at, reason, inputs } = failure;
          return [{ script, reason, at, changed: inputsHash(script, sources) !== inputs }];
        }),
        previous: await exists(NodePath.join(cwd, PREVIOUS, module, `${module}.py`)),
      });
    }
    return { links: linked };
  };

  const linkRecord = async (id: string, number: number, sizes: Sizes, module: string) => {
    const part = await readPart(id);
    const version = await readVersion(id, number);
    const built = await buildOf(id, version, sizes);
    const step = await NodeFSP.readFile(built.step);
    const link: PartLinkRecord = {
      part: id,
      name: part.name,
      kind: part.kind,
      version: number,
      sizes: built.sizes,
      step: `${module}.${sha256(step).slice(0, 12)}.step`,
      facts: built.facts,
      purchasing: part.purchasing,
      links: part.links,
    };
    return { link, step };
  };
  /** The STEP first, then the script that names it, by one rename. */
  const place = async (
    cwd: string,
    module: string,
    { link, step }: Awaited<ReturnType<typeof linkRecord>>,
  ) => {
    const folder = NodePath.join(cwd, LINKED_FOLDER);
    await put(NodePath.join(folder, link.step), step);
    await put(NodePath.join(folder, `${module}.py`), linkedScript(module, link));
  };

  const insert = async (input: StudioLibraryInsertInput) => {
    const part = await readPart(input.id);
    if (part.trashedAt !== null) refuse(`Cannot insert ${part.name}. It is in Trash.`);
    const cwd = await NodeFSP.realpath(input.cwd);
    const wanted = await linkRecord(input.id, input.version, input.sizes, "lib_part");
    const same = (await linksIn(cwd)).find(
      ({ link, modified }) =>
        !modified &&
        link.part === input.id &&
        link.version === input.version &&
        JSON.stringify(link.sizes) === JSON.stringify(wanted.link.sizes),
    );
    if (same !== undefined && (await stepIntact(cwd, same.link.step)))
      return { module: same.module };
    const base = `lib_${word(part.name, "_")}`;
    // One whose STEP is missing or changed is written again in its place.
    let module = same?.module ?? base;
    for (
      let count = 2;
      same === undefined && (await exists(NodePath.join(cwd, LINKED_FOLDER, `${module}.py`)));
      count++
    )
      module = `${base}_${count}`;
    await place(cwd, module, await linkRecord(input.id, input.version, input.sizes, module));
    // Its own document, so it opens as any part does. The files are right without it.
    await places
      .cad(["run", NodePath.join(cwd, LINKED_FOLDER, `${module}.py`)], cwd)
      .catch(() => undefined);
    return { module };
  };

  const linkedIn = async (cwd: string, module: string) =>
    (await linksIn(cwd)).find((found) => found.module === module) ??
    refuse("Cannot open part. It is not in this project.");

  const compare = async (input: StudioLibraryCompareInput): Promise<StudioLibraryCompareResult> => {
    const { text, link } = await linkedIn(input.cwd, input.module);
    const version = await readVersion(link.part, input.version);
    // A chosen size carries over where the version still takes it; one that does not shows as a change.
    const carried = Object.fromEntries(
      Object.entries(link.sizes).filter(([name, value]) => {
        const size = version.facts.sizes.find((entry) => entry.name === name);
        return (
          size !== undefined &&
          (size.min === null || value >= size.min) &&
          (size.max === null || value <= size.max) &&
          (!size.whole || Number.isInteger(value))
        );
      }),
    );
    const built = await buildOf(link.part, version, input.sizes ?? carried);
    const sources = await sourcesOf(input.cwd);
    const direct = sources.filter(
      ({ path, text: script }) =>
        path !== `${LINKED_FOLDER}/${input.module}.py` && script.includes(`${input.module}_at`),
    );
    const between = (number: number) =>
      number > Math.min(link.version, input.version) &&
      number <= Math.max(link.version, input.version);
    return {
      sizes: built.sizes,
      offered: version.facts.sizes,
      differences: differences(link.facts, built.facts, (name) =>
        direct
          .filter(
            ({ text: script }) => script.includes(`"${name}"`) || script.includes(`'${name}'`),
          )
          .map(({ path }) => path),
      ),
      notes: (await versionsOf(await homeOf(link.part)))
        .filter(({ number, notes }) => between(number) && notes !== "")
        .map(({ number, notes }) => ({ version: number, notes })),
      hash: sha256(text),
    };
  };

  /** Builds the part again, then each script that uses it, one at a time, and keeps what failed. */
  const rebuild = async (cwd: string, module: string): Promise<StudioLibraryChangeResult> => {
    const sources = await sourcesOf(cwd);
    const targets = [`${LINKED_FOLDER}/${module}.py`, ...modelsUsing(module, sources)];
    const kept = await rebuildsOf(cwd);
    const built: string[] = [];
    const failed: Array<{ script: string; reason: string }> = [];
    for (const script of targets) {
      const text = sources.find((source) => source.path === script)?.text;
      if (text === undefined) continue;
      try {
        await places.cad(["run", NodePath.join(cwd, script)], cwd);
        built.push(script);
        delete kept[script];
      } catch (cause) {
        const reason = reasonOf(cause);
        failed.push({ script, reason });
        kept[script] = { inputs: inputsHash(script, sources), at: await places.now(), reason };
      }
    }
    await put(NodePath.join(cwd, REBUILD), JSON.stringify(kept, null, 2));
    return { built, failed };
  };

  const change = async (input: StudioLibraryChangeInput): Promise<StudioLibraryChangeResult> => {
    const { module } = input;
    const cwd = await NodeFSP.realpath(input.cwd);
    const folder = NodePath.join(cwd, LINKED_FOLDER);
    const script = NodePath.join(folder, `${module}.py`);
    const kept = NodePath.join(cwd, PREVIOUS, module);
    const { text, link } = await linkedIn(cwd, module);
    if (sha256(text) !== input.hash)
      refuse(`Cannot change ${link.name}. Its files changed since you opened it. Try again.`);
    if (input.change.type === "rebuild") return rebuild(cwd, module);
    const wanted =
      input.change.type === "update"
        ? await linkRecord(link.part, input.change.version, input.change.sizes, module)
        : null;
    // Read before the current files take its place.
    const before =
      input.change.type === "restore" ? await readText(NodePath.join(kept, `${module}.py`)) : null;
    const beforeLink = before === null ? null : readLinkedScript(before)?.link;
    const beforeStep = beforeLink
      ? await NodeFSP.readFile(NodePath.join(kept, NodePath.basename(beforeLink.step))).catch(
          () => null,
        )
      : null;
    if (input.change.type === "restore" && !(beforeLink && beforeStep))
      refuse(`Cannot restore ${link.name}. No previous files are kept.`);
    if (input.change.type === "remove") {
      const used = usersOf(module, await sourcesOf(cwd));
      if (used.length > 0) refuse(`Cannot remove ${link.name}. ${used.join(", ")} uses it.`);
    }
    // The build above can take a minute, in which the person may have edited the file.
    if ((await readText(script)) !== text)
      refuse(`Cannot change ${link.name}. Its files changed meanwhile. Try again.`);

    const stepName = NodePath.basename(link.step);
    const step = await NodeFSP.readFile(NodePath.join(folder, stepName)).catch(() => null);
    await NodeFSP.rm(kept, { recursive: true, force: true });
    await put(NodePath.join(kept, `${module}.py`), text);
    if (step !== null) await put(NodePath.join(kept, stepName), step);

    if (input.change.type === "unlink") {
      await put(script, unlinkedScript(text));
      return { built: [], failed: [] };
    }
    if (wanted !== null) await place(cwd, module, wanted);
    else if (before !== null && beforeLink && beforeStep) {
      await put(NodePath.join(folder, NodePath.basename(beforeLink.step)), beforeStep);
      await put(script, before);
    } else await NodeFSP.rm(script, { force: true });
    // STEPs this part no longer names, one left by an interrupted update included.
    const current = wanted?.link.step ?? beforeLink?.step;
    for (const name of await names(folder))
      if (new RegExp(`^${module}\\.[0-9a-f]{12}\\.step$`).test(name) && name !== current)
        await NodeFSP.rm(NodePath.join(folder, name), { force: true });
    if (input.change.type === "remove") {
      await places.cad(["delete", script, "--yes"], cwd).catch(() => undefined);
      return { built: [], failed: [] };
    }
    return rebuild(cwd, module);
  };

  return {
    list,
    links: (input: { readonly cwd: string }) => links(input.cwd),
    release: (input: StudioLibraryReleaseInput) => alone(() => release(input)),
    import: (input: StudioLibraryImportInput) => alone(() => importStep(input)),
    hardware: (input: StudioHardwareSpec) => alone(() => hardware(input)),
    edit: (input: StudioLibraryEditInput) => alone(() => edit(input)),
    file: (input: StudioLibraryFileInput) => alone(() => file(input)),
    insert: (input: StudioLibraryInsertInput) => alone(() => insert(input)),
    compare: (input: StudioLibraryCompareInput) => alone(() => compare(input)),
    change: (input: StudioLibraryChangeInput) => alone(() => change(input)),
  };
}

type Steps = ReturnType<typeof makeStudioLibrary>;

/** A step of the library as an Effect: a refusal keeps its words, anything else says what stopped. */
const libraryStep =
  <Input, Output>(what: string, run: (input: Input) => Promise<Output>) =>
  (input: Input) =>
    Effect.tryPromise({
      try: () => run(input),
      catch: (cause) =>
        isStudioLibraryError(cause)
          ? cause
          : new StudioLibraryError({ message: `Cannot ${what}. ${reasonOf(cause)}` }),
    });

/** The parts library, one for the server: its changes wait for each other whichever client asks. */
export class StudioLibrary extends Context.Service<
  StudioLibrary,
  {
    readonly [Step in keyof Steps]: (
      input: Parameters<Steps[Step]>[0],
    ) => Effect.Effect<Awaited<ReturnType<Steps[Step]>>, StudioLibraryError>;
  }
>()("t3/studio/StudioLibrary") {}

const make = Effect.gen(function* () {
  const plugins = yield* PluginService.PluginService;
  const projects = yield* StudioProjects.StudioProjects;
  const run = Effect.runPromiseWith(yield* Effect.context<never>());
  const library = makeStudioLibrary({
    root: () => run(projects.list).then(({ folder }) => folder),
    projects: () =>
      run(projects.list).then((listed) =>
        Object.entries(listed.projects).map(([id, { name, folders }]) => ({ id, name, folders })),
      ),
    cad: (args, cwd) => run(plugins.cad(args, cwd)),
    now: () => run(DateTime.now).then(DateTime.formatIso),
  });
  return StudioLibrary.of({
    list: libraryStep("read the library", library.list),
    links: libraryStep("read the linked parts", library.links),
    release: libraryStep("add part", library.release),
    import: libraryStep("add part", library.import),
    hardware: libraryStep("create hardware", library.hardware),
    edit: libraryStep("save part", library.edit),
    file: libraryStep("change files", library.file),
    insert: libraryStep("insert part", library.insert),
    compare: libraryStep("compare versions", library.compare),
    change: libraryStep("change part", library.change),
  });
});

export const layer = Layer.effect(StudioLibrary, make);
