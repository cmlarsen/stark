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

import { readPath, readStats } from "./gcode.mjs";
import { PRINTERS } from "./printers.mjs";
import { SLICERS, slicerById } from "./slicers.mjs";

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
const chosenSlicer = (id = readSettings().slicer) => {
  const slicer = installed().find((each) => each.id === id) ?? installed()[0];
  if (!slicer)
    throw new Error(
      "No slicer found. Install PrusaSlicer or OrcaSlicer in Applications, then try again.",
    );
  return slicer;
};
/** What was last sliced with, kept apart for each slicer: their presets have different names. */
const lastPresets = (slicer) => readSettings().presets?.[slicer.id] ?? {};
const printer = () => {
  const saved = readSettings().printer;
  return saved ? PRINTERS[saved.kind].connect(saved.address) : null;
};

const optionsCache = new Map();
async function options(slicer, printerPreset) {
  const key = `${slicer.id}/${printerPreset ?? ""}`;
  if (!optionsCache.has(key)) optionsCache.set(key, await slicer.options(printerPreset));
  return optionsCache.get(key);
}

function openModel(path) {
  if (typeof path !== "string" || !NodePath.isAbsolute(path))
    throw new Error("Give the part's full path.");
  const extension = NodePath.extname(path).toLowerCase();
  const { name, models } = chosenSlicer();
  if (!models.includes(extension))
    throw new Error(
      `${name} can't slice ${extension || "this file"} here. Export the part as STL.`,
    );
  if (!NodeFS.existsSync(path)) throw new Error(`There is no file at ${path}.`);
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

async function prepare(args = {}) {
  if (model === null) throw new Error("Open a part first.");
  if (starting) throw new Error("A print is being sent. Wait for it to start.");
  const mine = (turn += 1);
  slicing = true;
  job = null;
  problem = null;
  revision += 1;
  try {
    if (args.slicer !== undefined && !slicerById(args.slicer)?.find())
      throw new Error(`There is no slicer "${args.slicer}" on this computer.`);
    const slicer = chosenSlicer(args.slicer);
    if (!slicer.models.includes(NodePath.extname(model).toLowerCase()))
      throw new Error(`${slicer.name} can't slice this kind of file here. Export the part as STL.`);
    const saved = lastPresets(slicer);
    const list = await options(slicer, args.printer ?? saved.printerPreset);
    const pick = (wanted, from, what) => {
      if (!wanted) return undefined;
      if (!from.includes(wanted))
        throw new Error(`"${wanted}" is not a ${what} preset that fits ${list.printer}.`);
      return wanted;
    };
    const keep = (value, from) => (from.includes(value) ? value : undefined);
    if (args.printer && args.printer !== list.printer)
      throw new Error(`There is no printer preset "${args.printer}".`);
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
      throw new Error(`Set up a printer in ${slicer.name} first, then try again.`);
    if (args.supports !== undefined && !["preset", "none", "auto"].includes(args.supports))
      throw new Error("supports is preset, none or auto.");
    const changes = {
      supports: args.supports === "preset" ? undefined : args.supports,
      infill: range(args.infill, "infill", 0, 100),
      brim: range(args.brim, "brim", 0, 20),
      scale: range(args.scale, "scale", 1, 1000),
      rotateX: range(args.rotateX, "rotateX", -360, 360),
      rotateY: range(args.rotateY, "rotateY", -360, 360),
    };
    const id = NodeCrypto.randomBytes(4).toString("hex");
    const out = NodePath.join(scratch, `${id}.gcode`);
    const source = model;
    const { warnings: said, size } = await slicer.slice({
      model: source,
      out,
      printer: list.printer,
      quality,
      material,
      changes,
    });
    const bytes = NodeFS.readFileSync(out);
    NodeFS.rmSync(out, { force: true });
    if (mine !== turn) return null; // A newer request took over while this one ran.
    const text = bytes.toString("utf8");
    const path = readPath(text);
    if (path.kinds.length === 0) throw new Error("The slicer made a print with nothing in it.");
    const warnings = [...said];
    const height = path.part?.max[2];
    if (size && height !== undefined && height < size[2] - 1)
      warnings.push(
        `The print is ${Math.round(height * 10) / 10} mm tall but the part is ${size[2]} mm, so some of it would be missing.`,
      );
    job = {
      id,
      bytes,
      path,
      warnings,
      source,
      slicer: slicer.name,
      printer: list.printer,
      quality,
      material,
      changes,
      stats: readStats(text),
      modelTime: NodeFS.statSync(source).mtimeMs,
      size,
    };
    saveSettings({
      slicer: slicer.id,
      presets: {
        ...readSettings().presets,
        [slicer.id]: { printerPreset: list.printer, quality, material },
      },
    });
    return job;
  } catch (error) {
    if (mine === turn) problem = String(error.message ?? error);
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
  size: ready.size,
  warnings: ready.warnings,
});

async function panelState(args) {
  if (args.open) openModel(args.open);
  if (job && changed() && !starting) {
    job = null; // The part was redesigned: its old print must not be the one that gets sent.
    revision += 1;
  }
  if (args.revision === revision) return { unchanged: true, revision };
  const saved = readSettings();
  let choices = null,
    trouble = problem;
  try {
    const slicer = chosenSlicer();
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
  return {
    unchanged: false,
    revision,
    model: model && NodePath.basename(model),
    slicing,
    problem: trouble,
    choices,
    printer: saved.printer
      ? { ...saved.printer, kindName: PRINTERS[saved.printer.kind].name }
      : null,
    job: job && describe(job),
  };
}

function panelPreview(args) {
  if (!job || job.id !== args.job) throw new Error("That print was replaced by a newer one.");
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
    return status.busy
      ? "The printer is already printing."
      : (status.message ?? "The printer is not ready.");
  if (job.stats.flavor && job.stats.flavor !== "klipper") {
    return `This was sliced for ${job.stats.flavor} firmware, and the printer runs Klipper. Choose this printer's own preset.`;
  }
  const { bounds } = job.path;
  if (status.reach && bounds) {
    const over =
      bounds.max.some((v, i) => v > status.reach.max[i] + 0.5) ||
      bounds.min.some((v, i) => v < status.reach.min[i] - 0.5);
    if (over)
      return "This print reaches past where the printer can move. Choose this printer's own preset, or make the part smaller.";
  }
  return null;
}

async function panelPrinter() {
  const machine = printer();
  if (!machine) return { connected: false, message: null };
  try {
    const status = await machine.status();
    return { connected: true, ...status, refusal: job ? refusal(status) : null };
  } catch (error) {
    return { connected: false, message: String(error.message ?? error) };
  }
}

async function panelStart(args) {
  if (args.plateClear !== true) throw new Error("Check that the plate is empty first.");
  if (!job || slicing || job.id !== args.job)
    throw new Error("The print changed. Look at it again before starting.");
  if (args.material !== job.material)
    throw new Error("Check that the right filament is loaded first.");
  if (changed()) throw new Error("The part changed after it was sliced. Slice it again.");
  if (starting) throw new Error("It is already being sent.");
  const machine = printer();
  if (!machine) throw new Error("Connect a printer first.");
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
    description: "Leave as the preset has it, turn off, or let the slicer place them",
  },
  infill: number("Infill, percent"),
  brim: number("Brim width in mm, 0 for none"),
  scale: number("Size, percent"),
  rotateX: number("Turn the part about X, degrees"),
  rotateY: number("Turn the part about Y, degrees"),
};

const TOOLS = {
  print_open: {
    title: "Print",
    description:
      "Opens the Print page beside the chat on a part (STL, 3MF or STEP), where the person sees its layers, picks the filament and starts the print. Call it when they want to print something. It slices the part with their usual presets.",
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
      const slicer = chosenSlicer(args.slicer);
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
  print_prepare: {
    description:
      "Slices the part print_open opened and shows it on the Print page: gives the slicer's own time, filament weight, size and warnings. Does not send anything to the printer. Starting is the person's own button.",
    inputSchema: object(CHANGES),
    async run(args) {
      const ready = await prepare(args);
      return { data: ready ? describe(ready) : { replaced: true } };
    },
  },
  print_status: {
    description:
      "What the printer is doing now: state, progress, layer and temperatures. Read-only.",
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
  panel_preview: {
    description: "Print page: the lines to draw.",
    inputSchema: object({ job: { type: "string" } }, ["job"]),
    _meta: page,
    run: async (args) => ({ data: panelPreview(args) }),
  },
  panel_connect: {
    description: "Print page: the person connects their printer, or removes it with no address.",
    inputSchema: object({ kind: { type: "string" }, address: { type: "string" } }),
    _meta: page,
    async run(args) {
      if (!args.address) saveSettings({ printer: undefined });
      else {
        const kind = args.kind ?? "moonraker";
        if (!Object.hasOwn(PRINTERS, kind)) throw new Error(`Unknown kind of printer ${kind}.`);
        const machine = PRINTERS[kind].connect(args.address);
        await machine.status(); // Saved only once it answers.
        saveSettings({ printer: { kind, address: machine.base } });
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
    inputSchema: object(),
    _meta: page,
    run: async () => ({ data: { photo: (await printer()?.photo()) ?? null } }),
  },
  panel_start: {
    description: "Print page: the person checked the plate and the filament, and pressed Start.",
    inputSchema: object(
      { job: { type: "string" }, material: { type: "string" }, plateClear: { type: "boolean" } },
      ["job", "material", "plateClear"],
    ),
    _meta: page,
    run: async (args) => ({ data: await panelStart(args) }),
  },
  panel_control: {
    description: "Print page: the person pauses, resumes or cancels.",
    inputSchema: object({ action: { type: "string", enum: ["pause", "resume", "cancel"] } }, [
      "action",
    ]),
    _meta: page,
    async run(args) {
      const machine = printer();
      if (!machine) throw new Error("Connect a printer first.");
      await machine.control(args.action);
      return { data: { ok: true } };
    },
  },
};

const INSTRUCTIONS =
  "Prints parts on the person's own 3D printer. Export the part as STL or STEP, then call print_open so they can see it, or print_prepare to change how it prints. You cannot start a print: the person checks the plate and the loaded filament on the Print page and presses Start there. Never start or control the printer another way, such as its web address from a terminal. Give only the figures these tools return.";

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
