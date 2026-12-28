#!/usr/bin/env node
/**
 * The print plug-in's MCP server, one process per thread, shared by the agent and the Print page.
 * The agent can prepare a print and look; only the page has the tools that start or stop one, and the
 * host refuses those to the agent. Usage: server.mjs --data DIR (settings, sliced files).
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeReadline from "node:readline";
import * as NodeURL from "node:url";

import { KINDS, readPath, readStats } from "./gcode.mjs";
import { meshOf, orientations, turn as turnMesh, writeStl } from "./orient.mjs";
import { PRINTERS } from "./printers.mjs";
import { SLICERS } from "./slicers.mjs";

const here = NodePath.dirname(NodeURL.fileURLToPath(import.meta.url));
const PAGE_URI = "ui://print/page";
const PAGE_MIME = "text/html;profile=mcp-app";
const PAGE_FILE = NodePath.join(here, "..", "editor", "editor.html");
const PAGE_META = {
  ui: {
    prefersBorder: false,
    csp: { connectDomains: ["data:", "blob:"], resourceDomains: ["data:", "blob:"] },
  },
};
/** More lines than this and the page gets outlines only, and says so. */
const MAX_LINES = 600_000;
const SUPPORT = KINDS.indexOf("support");

const flag = process.argv.indexOf("--data");
const data = flag > 0 ? process.argv[flag + 1] : NodePath.join(NodeOS.homedir(), ".cad-to-print");
NodeFS.mkdirSync(data, { recursive: true });
const settingsFile = NodePath.join(data, "print-settings.json");
const scratch = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "print-"));
process.on("exit", () => NodeFS.rmSync(scratch, { recursive: true, force: true }));

const readSettings = () => {
  try {
    return JSON.parse(NodeFS.readFileSync(settingsFile, "utf8"));
  } catch {
    return {};
  }
};
const saveSettings = (change) => {
  const next = { ...readSettings(), ...change };
  NodeFS.writeFileSync(`${settingsFile}.${process.pid}`, JSON.stringify(next, null, 2));
  NodeFS.renameSync(`${settingsFile}.${process.pid}`, settingsFile);
};

let revision = 0;
let model = null;
/** The one print that is ready: only this can be started, so nothing older than the screen is sent. */
let job = null;
let slicing = false;
let problem = null;
let starting = false;
let turn = 0;

const installed = () => SLICERS.filter((each) => each.find());
/** What was last sliced with, kept apart for each slicer: their presets have different names. */
const lastPresets = (slicer) => readSettings().presets?.[slicer.id] ?? {};
/** The printer preset on the page: the ready print's, else the last one sliced with. */
const shownPreset = () => {
  const { slicer, presets } = readSettings();
  return job?.printer ?? presets?.[slicer]?.printerPreset ?? null;
};
/** Each printer preset has its own printer, so a print never goes to one it was not sliced for. */
const connectionOf = (preset) => {
  const saved = readSettings().connections ?? {};
  return preset !== null && Object.hasOwn(saved, preset) ? saved[preset] : null;
};
const printer = () => {
  const saved = connectionOf(shownPreset());
  return saved ? PRINTERS[saved.kind].connect(saved.address) : null;
};
/** The printer the person was looking at when they pressed a button, or an error if it is another now. */
const printerSeen = (address) => {
  const machine = printer();
  if (!machine) throw new Error("Connect a printer first.");
  if (machine.base !== address)
    throw new Error("Selected printer changed. Verify the printer and try again.");
  return machine;
};

const optionsCache = new Map();
async function options(slicer, printerPreset) {
  const key = `${slicer.id}/${printerPreset ?? ""}`;
  if (optionsCache.has(key)) return optionsCache.get(key);
  const list = await slicer.options(printerPreset);
  if (!list.printer) throw new Error(`No printer configured in ${slicer.name}.`);
  optionsCache.set(key, list);
  return list;
}

/** The slicer asked for, else the last used, else any other here that has a printer set up. */
async function chooseSlicer(id, extension) {
  const here = installed();
  if (here.length === 0) throw new Error("No slicer found. Install PrusaSlicer or OrcaSlicer.");
  if (id !== undefined) {
    const asked = here.find((each) => each.id === id);
    if (!asked) throw new Error(`Slicer "${id}" is not installed.`);
    return asked;
  }
  const last = readSettings().slicer;
  const order = here
    .filter((each) => !extension || each.models.includes(extension))
    .toSorted((a, b) => Number(b.id === last) - Number(a.id === last));
  let why = null;
  for (const slicer of order) {
    try {
      await options(slicer, lastPresets(slicer).printerPreset);
      return slicer;
    } catch (error) {
      why ??= error;
    }
  }
  throw why ?? new Error("Cannot slice this file type. Export the part as STL.");
}

/** How a part was last set up to print, by its shape: a changed part is looked at afresh. */
const shapeOf = (path) =>
  NodeCrypto.createHash("sha256").update(NodeFS.readFileSync(path)).digest("hex").slice(0, 16);
const setupOf = (shape) => readSettings().setups?.[shape] ?? null;
const saveSetup = (shape, setup) => {
  const { [shape]: _old, ...others } = readSettings().setups ?? {};
  const kept = Object.entries(others).slice(-49);
  saveSettings({ setups: Object.fromEntries([...kept, [shape, setup]]) });
};
/** The part the agent was asked to set up, while its answer is awaited. */
let awaited = null;
const stopWaiting = () => {
  if (awaited) clearTimeout(awaited.timer);
  awaited = null;
};

function openModel(path) {
  if (typeof path !== "string" || !NodePath.isAbsolute(path))
    throw new Error("Part path must be absolute.");
  const extension = NodePath.extname(path).toLowerCase();
  const here = installed();
  if (here.length > 0 && !here.some((each) => each.models.includes(extension)))
    throw new Error("Cannot slice this file type. Export the part as STL.");
  if (!NodeFS.existsSync(path)) throw new Error(`File not found: ${path}.`);
  if (model !== path) {
    model = path;
    job = null;
    problem = null;
    revision += 1;
  }
}

const range = (value, name, min, max) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !(value >= min && value <= max))
    throw new Error(`${name} must be a number from ${min} to ${max}.`);
  return value;
};

const SETUP = ["supports", "infill", "brim", "scale", "rotateX", "rotateY"];
/** What the slicer's own warnings ask for, where nobody has decided it. */
function remedy(warnings, changes) {
  const said = warnings.join(" ");
  const more = {};
  if (changes.supports === undefined && /support|overhang|floating|bridg|cantilever/i.test(said))
    more.supports = "auto";
  if (changes.brim === undefined && /adhesion|brim/i.test(said)) more.brim = 5;
  return Object.keys(more).length > 0 ? more : null;
}

/** Slices with these choices over the part's saved setup; null clears one. `by` is who made them. */
async function prepare(args = {}, by = "person") {
  if (model === null) throw new Error("Open a part first.");
  if (starting) throw new Error("A print is being sent. Wait until it starts.");
  const mine = (turn += 1);
  slicing = true;
  job = null;
  problem = null;
  revision += 1;
  try {
    const source = model;
    const extension = NodePath.extname(source).toLowerCase();
    const slicer = await chooseSlicer(args.slicer, extension);
    if (!slicer.models.includes(extension))
      throw new Error(`${slicer.name} cannot slice this file type. Export the part as STL.`);
    const saved = lastPresets(slicer);
    const list = await options(slicer, args.printer ?? saved.printerPreset);
    const pick = (wanted, from, what) => {
      if (!wanted) return undefined;
      if (!from.includes(wanted))
        throw new Error(`"${wanted}" is not a valid ${what} preset for ${list.printer}.`);
      return wanted;
    };
    const keep = (value, from) => (from.includes(value) ? value : undefined);
    if (args.printer && args.printer !== list.printer)
      throw new Error(`Printer preset "${args.printer}" not found.`);
    const quality =
      pick(args.quality, list.qualities, "quality") ??
      keep(saved.quality, list.qualities) ??
      list.suggested.quality;
    const materials = list.materials[quality] ?? [];
    const material =
      pick(args.material, materials, "material") ??
      keep(saved.material, materials) ??
      (materials.includes(list.suggested.material) ? list.suggested.material : materials[0]);
    if (!list.printer || !quality || !material)
      throw new Error(`No printer configured in ${slicer.name}.`);
    if (args.supports !== undefined && !["preset", "none", "auto"].includes(args.supports))
      throw new Error("Supports must be preset, none, or auto.");
    const shape = shapeOf(source);
    const modelTime = NodeFS.statSync(source).mtimeMs;
    const mesh = meshOf(source);
    const before = setupOf(shape);
    const best = before || !mesh ? null : orientations(mesh, 1)[0];
    const wanted = {
      ...(before?.changes ?? (best ? { rotateX: best.rotateX, rotateY: best.rotateY } : {})),
      ...Object.fromEntries(SETUP.filter((key) => key in args).map((key) => [key, args[key]])),
    };
    let changes = {
      supports: wanted.supports === "preset" ? undefined : wanted.supports,
      infill: range(wanted.infill, "infill", 0, 100),
      brim: range(wanted.brim, "brim", 0, 20),
      scale: range(wanted.scale, "scale", 1, 1000),
      rotateX: range(wanted.rotateX, "rotateX", -360, 360),
      rotateY: range(wanted.rotateY, "rotateY", -360, 360),
    };
    if (!mesh && changes.rotateX && changes.rotateY)
      throw new Error("Cannot rotate this file on two axes. Export the part as STL.");
    const id = NodeCrypto.randomBytes(4).toString("hex");
    const out = NodePath.join(scratch, `${id}.gcode`);
    let sent = source;
    if (mesh && (changes.rotateX || changes.rotateY)) {
      NodeFS.mkdirSync(NodePath.join(scratch, id));
      sent = NodePath.join(scratch, id, NodePath.basename(source));
      writeStl(sent, turnMesh(mesh, changes.rotateX, changes.rotateY));
    }
    const slice = () =>
      slicer.slice({
        model: sent,
        out,
        printer: list.printer,
        quality,
        material,
        changes: sent === source ? changes : { ...changes, rotateX: undefined, rotateY: undefined },
      });
    let result = await slice();
    // Not where a choice was made: "preset" and "none" stand, and so does a brim someone set.
    const more = remedy(result.warnings, { ...changes, supports: wanted.supports ?? undefined });
    if (more && mine === turn) {
      changes = { ...changes, ...more };
      result = await slice();
    }
    NodeFS.rmSync(NodePath.join(scratch, id), { recursive: true, force: true });
    const { warnings: said, size } = result;
    const bytes = NodeFS.readFileSync(out);
    NodeFS.rmSync(out, { force: true });
    if (mine !== turn) return null; // A newer request took over while this one ran.
    const text = bytes.toString("utf8");
    const path = readPath(text);
    if (path.kinds.length === 0) throw new Error("Cannot slice this part. The result is empty.");
    const warnings = [...said];
    const height = path.part?.max[2];
    if (size && height !== undefined && height < size[2] - 1)
      warnings.push(
        `Sliced height (${Math.round(height * 10) / 10} mm) is less than part height (${size[2]} mm); part of the model may be missing.`,
      );
    job = {
      id,
      bytes,
      path,
      warnings,
      source,
      slicer: slicer.name,
      printer: list.printer,
      plate: slicer.machine(list.printer).size,
      quality,
      material,
      changes,
      stats: readStats(text),
      modelTime,
      size,
    };
    const decided = by === "agent" && (args.reason || "rotateX" in args || "rotateY" in args);
    if (decided || before || SETUP.some((key) => key in args)) {
      const turned = "rotateX" in args || "rotateY" in args;
      saveSetup(shape, {
        // "preset" is a choice too, so the slicer's warnings don't undo it next time.
        changes: { ...changes, ...(wanted.supports === "preset" ? { supports: "preset" } : {}) },
        by: decided ? "agent" : (before?.by ?? "automatic"),
        reason: args.reason ?? (turned ? null : (before?.reason ?? null)),
      });
    }
    if (decided && awaited?.shape === shape) stopWaiting();
    job.shape = shape;
    saveSettings({
      slicer: slicer.id,
      presets: {
        ...readSettings().presets,
        [slicer.id]: { printerPreset: list.printer, quality, material },
      },
    });
    return job;
  } catch (error) {
    if (mine === turn) {
      problem = String(error.message ?? error);
      stopWaiting();
    }
    throw error;
  } finally {
    if (mine === turn) slicing = false;
    revision += 1;
  }
}

const changed = () => {
  if (!job) return false;
  try {
    return NodeFS.statSync(job.source).mtimeMs !== job.modelTime;
  } catch {
    return true;
  }
};

/** Who set the part up, and why this way, for the Print page. */
const setupShown = (ready) => {
  const setup = setupOf(ready.shape);
  return {
    by: setup?.by ?? "automatic",
    reason: setup?.reason ?? null,
    waiting: awaited?.shape === ready.shape,
  };
};

const describe = (ready) => ({
  id: ready.id,
  part: NodePath.basename(ready.source),
  slicer: ready.slicer,
  printer: ready.printer,
  quality: ready.quality,
  material: ready.material,
  changes: ready.changes,
  time: ready.stats.time,
  grams: ready.stats.grams,
  layers: ready.path.layers.length,
  supported: ready.path.kinds.includes(SUPPORT),
  size: ready.size,
  plate: ready.plate,
  warnings: ready.warnings,
});

async function panelState(args) {
  if (args.open) openModel(args.open);
  if (job && changed() && !starting) {
    job = null; // The part was redesigned: its old print must not be the one that gets sent.
    revision += 1;
  }
  if (args.revision === revision) return { unchanged: true, revision };
  let choices = null,
    trouble = problem;
  try {
    const slicer = await chooseSlicer(undefined, model && NodePath.extname(model).toLowerCase());
    const {
      printers,
      printer: chosen,
      qualities,
      materials,
    } = await options(slicer, lastPresets(slicer).printerPreset);
    choices = {
      slicer: slicer.id,
      slicers: installed().map(({ id, name }) => ({ id, name })),
      printers,
      printer: chosen,
      qualities,
      materials,
    };
  } catch (error) {
    trouble ??= String(error.message ?? error);
  }
  const preset = shownPreset();
  return {
    unchanged: false,
    revision,
    model: model && NodePath.basename(model),
    slicing,
    problem: trouble,
    choices,
    preset,
    printer: connectionOf(preset),
    connections: Object.entries(readSettings().connections ?? {}).map(([name, { address }]) => ({
      preset: name,
      address,
    })),
    job: job && { ...describe(job), setup: setupShown(job) },
  };
}

function panelPreview(args) {
  if (!job || job.id !== args.job) throw new Error("Preview outdated: a newer slice is available.");
  let { lines, kinds, layers } = job.path;
  const simplified = kinds.length > MAX_LINES;
  if (simplified) {
    const keptLines = [],
      keptKinds = [],
      keptLayers = [];
    let at = 0;
    for (const layer of layers) {
      for (; at < layer.end; at += 1) {
        if (kinds[at] !== 1 && kinds[at] !== 4) continue;
        keptKinds.push(kinds[at]);
        keptLines.push(lines[at * 4], lines[at * 4 + 1], lines[at * 4 + 2], lines[at * 4 + 3]);
      }
      keptLayers.push({ z: layer.z, end: keptKinds.length });
    }
    [lines, kinds, layers] = [keptLines, keptKinds, keptLayers];
  }
  return {
    job: job.id,
    simplified,
    lines: Buffer.from(Int16Array.from(lines).buffer).toString("base64"),
    kinds: Buffer.from(Uint8Array.from(kinds)).toString("base64"),
    layers: layers.map((layer) => [layer.z, layer.end]),
  };
}

/** Why this print must not go to this printer, or null. */
function refusal(status) {
  if (!status.ready)
    return status.busy ? "The printer is busy." : (status.message ?? "The printer is not ready.");
  if (job.stats.flavor && job.stats.flavor !== "klipper") {
    return `This print is for ${job.stats.flavor} firmware. The printer uses Klipper. Select a different printer preset.`;
  }
  const { bounds } = job.path;
  if (status.reach && bounds) {
    const over =
      bounds.max.some((v, i) => v > status.reach.max[i] + 0.5) ||
      bounds.min.some((v, i) => v < status.reach.min[i] - 0.5);
    if (over)
      return "The print does not fit the printer. Select a different printer preset or reduce the scale.";
  }
  return null;
}

async function panelPrinter() {
  const machine = printer();
  if (!machine) return { connected: false, message: null };
  const seen = { address: machine.base, preset: shownPreset() };
  try {
    const status = await machine.status();
    return { connected: true, ...seen, ...status, refusal: job ? refusal(status) : null };
  } catch (error) {
    return { connected: false, ...seen, message: String(error.message ?? error) };
  }
}

async function panelStart(args) {
  if (args.plateClear !== true) throw new Error("Confirm that the plate is empty.");
  if (!job || slicing || job.id !== args.job)
    throw new Error("Sliced print changed. Review the settings and try again.");
  if (args.material !== job.material) throw new Error("Confirm that the filament is loaded.");
  if (changed()) throw new Error("The part has changed since it was sliced. Slice it again.");
  if (starting) throw new Error("The print is already being sent.");
  const machine = printerSeen(args.address);
  starting = true;
  const sending = job;
  try {
    const check = async () => {
      const stop = refusal(await machine.status());
      if (stop) throw new Error(stop);
    };
    await check();
    const base =
      NodePath.parse(sending.source)
        .name.replace(/[^\w-]+/g, "_")
        .slice(0, 60) || "part";
    const name = `${base}_${sending.id}.gcode`;
    await machine.send(name, sending.bytes);
    await check(); // Someone may have started another print during the upload.
    await machine.begin(name);
    return { started: true, name };
  } finally {
    starting = false;
  }
}

const page = { ui: { visibility: ["app"] } };
const object = (properties = {}, required = []) => ({
  type: "object",
  properties,
  ...(required.length > 0 ? { required } : {}),
});
const string = (description) => ({ type: "string", description });
const number = (description) => ({ type: "number", description });
const CHANGES = {
  slicer: string("Slicer id from print_options, when the person asks for another one"),
  printer: string("Printer preset, exactly as print_options lists it"),
  quality: string("Quality preset, exactly as listed"),
  material: string(
    "Filament preset, exactly as listed. It must match what is loaded, so ask the person",
  ),
  supports: {
    type: "string",
    enum: ["preset", "none", "auto"],
    description:
      "Your decision, not the person's: none, or auto to let the slicer place them where needed. preset leaves the quality preset's own setting",
  },
  infill: number("Infill, percent"),
  brim: number("Brim width in mm, 0 for none"),
  scale: number("Size, percent"),
  rotateX: number("Turn the part about X, degrees"),
  rotateY: number("Turn the part about Y, degrees, after X"),
};
const REASON = string(
  'Shown on the Print page: why the part lies this way, in at most 12 plain words, such as "On its side, for strength along the hook." Leave out supports',
);

const TOOLS = {
  print_open: {
    title: "Print",
    description:
      "Opens the Print page beside the chat on a part (STL or 3MF), where the person sees its layers, picks the filament and starts the print. Call it when they want to print something. It slices the part with their usual presets.",
    // Named `part`, not `path`: Studio keeps one tab per `path`, and this tab stands beside the model's.
    inputSchema: object({ part: string("The part file's full path") }, ["part"]),
    _meta: { ui: { resourceUri: PAGE_URI }, "openai/ui": { entrypoints: [{ type: "thread" }] } },
    async run(args) {
      if (args.part) openModel(args.part);
      return {
        text: model
          ? `Showing ${NodePath.basename(model)} on the Print page.`
          : "The Print page is open. No part is chosen yet.",
        data: { path: model },
      };
    },
  },
  print_file: {
    title: "Print",
    description: "The Print page, opened on a part file.",
    inputSchema: object({
      file: object({ name: { type: "string" }, resourceUri: { type: "string" } }),
    }),
    _meta: {
      ui: { resourceUri: PAGE_URI, visibility: ["app"] },
      "openai/ui": { entrypoints: [{ type: "file", extensions: ["stl", "3mf"] }] },
    },
    async run(args, meta) {
      const uri = args.file?.resourceUri;
      openModel(
        meta?.["openai/resource"]?.path ??
          (uri?.startsWith("file://") ? NodeURL.fileURLToPath(uri) : undefined),
      );
      return { data: { path: model } };
    },
  },
  print_options: {
    description:
      "The slicer, and the printer, quality and filament presets the person has. Read-only.",
    inputSchema: object({
      slicer: string("Look in this slicer, by its id, instead of the usual one"),
      printer: string("List the presets that fit this printer preset instead of the usual one"),
    }),
    async run(args) {
      const slicer = await chooseSlicer(args.slicer);
      const saved = lastPresets(slicer);
      const list = await options(slicer, args.printer ?? saved.printerPreset);
      return {
        data: {
          slicer: slicer.id,
          slicers: installed().map(({ id, name }) => ({ id, name })),
          ...list,
          inUse: { quality: saved.quality ?? null, material: saved.material ?? null },
        },
      };
    },
  },
  print_orientations: {
    description:
      "The ways the open part can lie on the plate, measured on its shape, best guess first. sideDown is the side on the plate as a direction in the part's own axes; the layers stack along it, and the part is weakest pulled that way. overhang is the area that needs supports and comes out rough; steppedSurface is the sloped or curved area that shows layer lines. Areas in mm², height in mm. Read-only.",
    inputSchema: object({ part: string("The STL's full path, if it is not open yet") }),
    async run(args) {
      if (args.part) openModel(args.part);
      if (model === null) throw new Error("Open a part first.");
      const mesh = meshOf(model);
      if (!mesh) throw new Error("Cannot measure this file. Export the part as STL.");
      return { data: { part: NodePath.basename(model), orientations: orientations(mesh) } };
    },
  },
  print_prepare: {
    description:
      "Sets how the open part prints and slices it. You choose the orientation, for strength and surface finish, and the supports; do not ask the person to. What you leave out stays as it was. Slices the part print_open opened and shows it on the Print page: gives the slicer's own time, filament weight, size and warnings. Does not send anything to the printer. Starting is the person's own button.",
    inputSchema: object({ ...CHANGES, reason: REASON }),
    async run(args) {
      const ready = await prepare(args, "agent");
      return { data: ready ? describe(ready) : { replaced: true } };
    },
  },
  print_status: {
    description:
      "What the printer for the selected printer preset is doing now: state, progress, layer and temperatures. Read-only.",
    inputSchema: object(),
    async run() {
      return { data: await panelPrinter() };
    },
  },
  panel_state: {
    description: "Print page: the part, its print and the choices.",
    inputSchema: object({ revision: { type: "number" }, open: { type: "string" } }),
    _meta: page,
    run: async (args) => ({ data: await panelState(args) }),
  },
  panel_slice: {
    description: "Print page: slice with these choices.",
    inputSchema: object(CHANGES),
    _meta: page,
    run: async (args) => ({ data: { ok: (await prepare(args)) !== null } }),
  },
  panel_ask: {
    description:
      "The Print button: whether the agent still has to set this part up. True once for each shape.",
    inputSchema: object({ part: { type: "string" } }, ["part"]),
    _meta: page,
    async run(args) {
      openModel(args.part);
      const shape = shapeOf(model);
      const ask =
        setupOf(shape)?.by !== "agent" && awaited?.shape !== shape && meshOf(model) !== null;
      if (ask) {
        stopWaiting();
        // An agent that never answers stops being waited for.
        const timer = setTimeout(() => {
          awaited = null;
          revision += 1;
        }, 300_000);
        timer.unref();
        awaited = { shape, timer };
        revision += 1;
      }
      return { data: { ask } };
    },
  },
  panel_machine: {
    description:
      "Settings, 3D printer: the printers set up in the slicers here, each with its size, nozzle and filaments.",
    inputSchema: object(),
    _meta: page,
    async run() {
      const machines = [];
      for (const slicer of installed()) {
        // A slicer with no printer set up has none to list.
        const { printers = [] } = await options(slicer).catch(() => ({}));
        for (const name of printers)
          machines.push({ slicer: slicer.name, name, ...slicer.machine(name) });
      }
      return { data: { machines } };
    },
  },
  panel_preview: {
    description: "Print page: the lines to draw.",
    inputSchema: object({ job: { type: "string" } }, ["job"]),
    _meta: page,
    run: async (args) => ({ data: panelPreview(args) }),
  },
  panel_connect: {
    description:
      "Print page: the person connects the printer for a printer preset, or removes it with no address.",
    inputSchema: object(
      { preset: { type: "string" }, kind: { type: "string" }, address: { type: "string" } },
      ["preset"],
    ),
    _meta: page,
    async run(args) {
      if (starting) throw new Error("A print is being sent. Wait until it starts.");
      if (!args.preset) throw new Error("Select a printer preset first.");
      const { [args.preset]: _old, ...others } = readSettings().connections ?? {};
      if (!args.address) saveSettings({ connections: others });
      else {
        const kind = args.kind ?? "moonraker";
        if (!Object.hasOwn(PRINTERS, kind)) throw new Error(`Unknown printer type: ${kind}.`);
        const machine = PRINTERS[kind].connect(args.address);
        await machine.status(); // Saved only once it answers.
        const { connections } = readSettings();
        saveSettings({
          connections: { ...connections, [args.preset]: { kind, address: machine.base } },
        });
      }
      revision += 1;
      return { data: { ok: true } };
    },
  },
  panel_printer: {
    description: "Print page: the printer now.",
    inputSchema: object(),
    _meta: page,
    run: async () => ({ data: await panelPrinter() }),
  },
  panel_photo: {
    description: "Print page: one webcam picture.",
    inputSchema: object({ address: { type: "string" } }, ["address"]),
    _meta: page,
    run: async (args) => ({ data: { photo: (await printerSeen(args.address).photo()) ?? null } }),
  },
  panel_start: {
    description: "Print page: the person checked the plate and the filament, and pressed Start.",
    inputSchema: object(
      {
        job: { type: "string" },
        material: { type: "string" },
        plateClear: { type: "boolean" },
        address: { type: "string" },
      },
      ["job", "material", "plateClear", "address"],
    ),
    _meta: page,
    run: async (args) => ({ data: await panelStart(args) }),
  },
  panel_control: {
    description: "Print page: the person pauses, resumes or cancels.",
    inputSchema: object(
      {
        action: { type: "string", enum: ["pause", "resume", "cancel"] },
        address: { type: "string" },
      },
      ["action", "address"],
    ),
    _meta: page,
    async run(args) {
      await printerSeen(args.address).control(args.action);
      return { data: { ok: true } };
    },
  },
};

const INSTRUCTIONS =
  "Prints parts on the person's own 3D printer. Export the part as STL and call print_open, then print_orientations, then print_prepare with the orientation and supports you choose. Orientation and supports are your job: choose them for strength under the part's real load and for surface finish, and never leave them to the person. You cannot start a print: the person checks the plate and the loaded filament on the Print page and presses Print there. Never start or control the printer another way, such as its web address from a terminal. Give only the figures these tools return.";

async function respond(method, params = {}) {
  switch (method) {
    case "initialize":
      return {
        protocolVersion: params.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "print", version: "0.1.0" },
        instructions: INSTRUCTIONS,
      };
    case "ping":
      return {};
    case "tools/list":
      return {
        tools: Object.entries(TOOLS).map(([name, { run: _run, ...tool }]) => ({ name, ...tool })),
      };
    case "resources/list":
      return {
        resources: [{ uri: PAGE_URI, name: "Print", mimeType: PAGE_MIME, _meta: PAGE_META }],
      };
    case "resources/templates/list":
      return { resourceTemplates: [] };
    case "resources/read": {
      if (params.uri !== PAGE_URI)
        throw Object.assign(new Error(`no resource ${params.uri}`), { code: -32002 });
      return {
        contents: [
          {
            uri: PAGE_URI,
            mimeType: PAGE_MIME,
            text: NodeFS.readFileSync(PAGE_FILE, "utf8"),
            _meta: PAGE_META,
          },
        ],
      };
    }
    case "tools/call": {
      if (!Object.hasOwn(TOOLS, params.name))
        throw Object.assign(new Error(`unknown tool ${params.name}`), { code: -32602 });
      try {
        const { text, data: structuredContent } = await TOOLS[params.name].run(
          params.arguments ?? {},
          params._meta,
        );
        const quiet = params.name.startsWith("panel_");
        return {
          content: quiet ? [] : [{ type: "text", text: text ?? JSON.stringify(structuredContent) }],
          structuredContent,
        };
      } catch (error) {
        return { content: [{ type: "text", text: String(error.message ?? error) }], isError: true };
      }
    }
    default:
      throw Object.assign(new Error(`unknown method ${method}`), { code: -32601 });
  }
}

const lines = NodeReadline.createInterface({ input: process.stdin });
lines.on("line", async (line) => {
  if (line.trim() === "") return;
  const { id, method, params } = JSON.parse(line);
  if (id === undefined || method === undefined) return;
  let reply;
  try {
    reply = { result: await respond(method, params) };
  } catch (error) {
    reply = { error: { code: error.code ?? -32603, message: String(error.message ?? error) } };
  }
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, ...reply })}\n`);
});
lines.on("close", () => process.exit(0));
