/**
 * The slicers on this computer behind one shape: `find`, `options`, `slice`. A slicer runs as its own
 * program with the person's own presets; nothing of it ships here.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const run = (command, args, timeout) =>
  new Promise((resolve, reject) => {
    NodeChildProcess.execFile(
      command,
      args,
      { timeout, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error?.killed) reject(new Error(`Slicer timed out after ${timeout / 1000} seconds.`));
        else resolve({ code: error ? (error.code ?? 1) : 0, stdout, stderr });
      },
    );
  });

/** Values of one section of PrusaSlicer.ini. */
function iniSection(text, name) {
  const values = {};
  let current = "";
  for (const line of text.split(/\r?\n/)) {
    const section = /^\[(.+)\]$/.exec(line);
    if (section) current = section[1];
    else if (current === name) {
      const at = line.indexOf("=");
      if (at > 0) values[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
  }
  return values;
}

/** The room a bed's corners ("0x0", "250x210") and a height leave a part, in whole mm; null if unsaid. */
export function buildSize(corners, height) {
  const points = corners.map((corner) => corner.split("x").map(Number));
  const across = (axis) => {
    const along = points.map((point) => point[axis]);
    return Math.floor(Math.max(...along) - Math.min(...along));
  };
  const size = [across(0), across(1), Math.floor(Number(height))];
  return size.every((each) => Number.isFinite(each) && each > 0) ? size : null;
}

/** Filament types as people say them, each once. */
const typeNames = (types) => [
  ...new Set(
    types
      .filter(Boolean)
      .map((type) => (type === "FLEX" ? "TPU" : type === "NYLON" ? "Nylon" : type)),
  ),
];

/** PrusaSlicer's warnings: a "warning:" line and the block under it, up to its next progress line. */
export function readWarnings(said, modelName) {
  const warnings = [];
  let inside = false;
  for (const line of said.split("\n").map((each) => each.trim())) {
    const first = /warning:\s*(.*)$/i.exec(line);
    if (first) inside = true;
    else if (/^\d+ =>|^Slicing result/i.test(line)) inside = false;
    if (!inside) continue;
    const text = first ? first[1] : line;
    // The heading and the file's own name say nothing the person can use.
    if (text !== "" && text !== modelName && !text.endsWith(":")) warnings.push(text);
  }
  return [...new Set(warnings)];
}

/** The part's own size, as the slicer reads it: the layers' lines run half a line inside its walls. */
async function modelSize(app, turned, model) {
  const info = await run(app, [...turned, "--info", model], 60_000);
  const sizes = ["x", "y", "z"].map((axis) =>
    Number(new RegExp(`^size_${axis} = ([\\d.]+)`, "m").exec(info.stdout)?.[1]),
  );
  return sizes.every((each) => each > 0) ? sizes.map((each) => Math.round(each * 10) / 10) : null;
}

const prusa = {
  id: "prusaslicer",
  name: "PrusaSlicer",
  models: [".stl", ".3mf", ".obj", ".step", ".stp"],
  app: process.env.PRUSASLICER_BIN || "/Applications/PrusaSlicer.app/Contents/MacOS/PrusaSlicer",
  data:
    process.env.PRUSASLICER_DATA ||
    NodePath.join(NodeOS.homedir(), "Library/Application Support/PrusaSlicer"),
  find() {
    return NodeFS.existsSync(this.app);
  },
  /** Every printer preset, the presets that go with the chosen one, and what was last used in the app. */
  async options(printerPreset) {
    let last = {};
    try {
      last = iniSection(
        NodeFS.readFileSync(NodePath.join(this.data, "PrusaSlicer.ini"), "utf8"),
        "presets",
      );
    } catch {
      // Never opened: there are no presets to suggest.
    }
    let own = [];
    try {
      own = NodeFS.readdirSync(NodePath.join(this.data, "printer"))
        .filter((file) => file.endsWith(".ini") && !file.startsWith("."))
        .map((file) => file.slice(0, -4));
    } catch {
      // No printers of their own yet.
    }
    const printers = [...new Set([...own, last.printer].filter(Boolean))].sort();
    const printer =
      printerPreset && printers.includes(printerPreset)
        ? printerPreset
        : (last.printer ?? printers[0] ?? null);
    let qualities = [],
      materials = {};
    if (printer) {
      const asked = await run(
        this.app,
        ["--query-print-filament-profiles", "--printer-profile", printer],
        30_000,
      );
      const start = asked.stdout.indexOf("{");
      if (start < 0) throw new Error(`Cannot read the presets for ${printer} from PrusaSlicer.`);
      const listed = JSON.parse(asked.stdout.slice(start, asked.stdout.lastIndexOf("}") + 1));
      // User presets are listed apart from the built-in ones; theirs go first.
      const all = [...(listed.user_print_profiles ?? []), ...(listed.print_profiles ?? [])];
      qualities = all.map((entry) => entry.name);
      materials = Object.fromEntries(
        all.map((entry) => [
          entry.name,
          [...(entry.user_filament_profiles ?? []), ...(entry.filament_profiles ?? [])],
        ]),
      );
    }
    const quality = qualities.includes(last.print) ? last.print : (qualities[0] ?? null);
    const fits = materials[quality] ?? [];
    return {
      printers,
      printer,
      qualities,
      materials,
      suggested: {
        quality,
        material: fits.includes(last.filament) ? last.filament : (fits[0] ?? null),
      },
    };
  },
  /** What a printer preset says of the machine, and the types of the filaments the person has saved. */
  machine(printer) {
    const text = (file) => {
      try {
        return NodeFS.readFileSync(file, "utf8");
      } catch {
        return "";
      }
    };
    const own = (type) => {
      const dir = NodePath.join(this.data, type);
      return NodeFS.existsSync(dir)
        ? NodeFS.readdirSync(dir)
            .filter((file) => file.endsWith(".ini"))
            .map((file) => text(NodePath.join(dir, file)))
        : [];
    };
    const value = (saved, key) =>
      new RegExp(`^${key} = (.+)$`, "m").exec(saved)?.[1].trim() ?? undefined;
    const saved = text(NodePath.join(this.data, "printer", `${printer}.ini`));
    // One of the person's own holds every value; a built-in one is not read, and leaves them unsaid.
    return {
      kind: value(saved, "printer_technology") === "SLA" ? "resin" : "fdm",
      size: buildSize(
        (value(saved, "bed_shape") ?? "").split(","),
        value(saved, "max_print_height"),
      ),
      nozzle: Number(value(saved, "nozzle_diameter")?.split(",")[0]) || null,
      materials: typeNames(own("filament").map((each) => value(each, "filament_type"))),
    };
  },
  async slice({ model, out, printer, quality, material, changes = {} }) {
    const extra = [];
    if (changes.supports === "none") extra.push("--support-material=0");
    if (changes.supports === "auto")
      extra.push("--support-material=1", "--support-material-auto=1");
    if (changes.infill !== undefined) extra.push(`--fill-density=${changes.infill}%`);
    if (changes.brim !== undefined)
      extra.push(
        `--brim-width=${changes.brim}`,
        `--brim-type=${changes.brim > 0 ? "outer_only" : "no_brim"}`,
      );
    const turned = [];
    if (changes.scale !== undefined) turned.push(`--scale=${changes.scale}%`);
    if (changes.rotateX) turned.push(`--rotate-x=${changes.rotateX}`);
    if (changes.rotateY) turned.push(`--rotate-y=${changes.rotateY}`);
    const result = await run(
      this.app,
      [
        "--printer-profile",
        printer,
        "--print-profile",
        quality,
        "--material-profile",
        material,
        ...extra,
        ...turned,
        "--export-gcode",
        "--output",
        out,
        model,
      ],
      600_000,
    );
    const said = `${result.stdout}\n${result.stderr}`;
    if (result.code !== 0 || !NodeFS.existsSync(out)) {
      const why = said
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && !/^\d+ =>/.test(l))
        .slice(-6)
        .join(" ");
      throw new Error(`PrusaSlicer cannot slice this part. ${why}`.trim());
    }
    const size = await modelSize(this.app, turned, model);
    return { size, warnings: readWarnings(said, NodePath.basename(model)) };
  },
};

/** A JSON file's value, or null. Orca writes a checksum line after the last brace of its settings. */
function readJson(file) {
  try {
    const text = NodeFS.readFileSync(file, "utf8");
    return JSON.parse(text.slice(0, text.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}

const words = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9.+]+/)
    .filter(Boolean);

/**
 * Whether a built-in quality is for this printer, by the "@MK3S 0.6" its name ends in; one without a
 * nozzle size is for 0.4. Orca itself refuses a pair that doesn't fit, so this only shortens a list.
 */
export function qualityFits(quality, printer, nozzle) {
  const at = quality.lastIndexOf("@");
  if (at < 0) return false;
  const wanted = words(quality.slice(at + 1)).filter((word) => word !== "nozzle");
  const has = new Set(words(printer));
  const sized = wanted.some((word) => /^\d*\.\d+$/.test(word));
  return wanted.every((word) => has.has(word)) && (sized || nozzle === "0.4");
}

/**
 * OrcaSlicer's command line takes presets only as files in its settings folder. So each run gets a
 * folder of its own holding copies, and the person's OrcaSlicer settings are only ever read.
 */
const orca = {
  id: "orcaslicer",
  name: "OrcaSlicer",
  models: [".stl", ".3mf", ".obj"],
  app: process.env.ORCASLICER_BIN || "/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer",
  data:
    process.env.ORCASLICER_DATA ||
    NodePath.join(NodeOS.homedir(), "Library/Application Support/OrcaSlicer"),
  find() {
    return NodeFS.existsSync(this.app);
  },
  settings() {
    return readJson(NodePath.join(this.data, "OrcaSlicer.conf")) ?? {};
  },
  /** The person's own presets of one type, by name. */
  own(type) {
    const found = new Map();
    for (const folder of new Set(["default", this.settings().app?.preset_folder || "default"])) {
      const dir = NodePath.join(this.data, "user", folder, type);
      let files = [];
      try {
        files = NodeFS.readdirSync(dir).filter((file) => file.endsWith(".json"));
      } catch {
        // None saved.
      }
      for (const file of files) {
        const preset = readJson(NodePath.join(dir, file));
        if (preset) found.set(preset.name ?? file.slice(0, -5), preset);
      }
    }
    return found;
  },
  /** The built-in preset one of the person's own is based on, or the name itself. */
  base(own, name) {
    let at = name;
    for (let i = 0; i < 10 && own.get(at)?.inherits; i += 1) at = own.get(at).inherits;
    return at;
  },
  /** One of the person's own presets with whatever it takes from others of theirs filled in. */
  whole(own, name) {
    const chain = [];
    for (let at = name; own.has(at) && chain.length < 10; at = own.get(at).inherits)
      chain.unshift(own.get(at));
    return chain.length === 0
      ? { inherits: name }
      : { ...Object.assign({}, ...chain), inherits: chain[0].inherits ?? "" };
  },
  async options(printerPreset) {
    const settings = this.settings();
    const catalog =
      readJson(NodePath.join(this.data, "cache/wizard_profile_data.json"))?.profile ?? {};
    const last = settings.presets ?? {};
    const machines = this.own("machine");
    const switchedOn = Object.entries(catalog.machine ?? {})
      .filter(([, { model, nozzle }]) =>
        (settings.models ?? []).some(
          (each) =>
            each.model === model && (each.nozzle_diameter ?? "").match(/[\d.]+/g)?.includes(nozzle),
        ),
      )
      .map(([name]) => name);
    const lastPrinter = last.machine === "Default Printer" ? undefined : last.machine;
    const printers = [
      ...new Set([...machines.keys(), ...switchedOn, lastPrinter].filter(Boolean)),
    ].sort();
    const printer = printers.includes(printerPreset)
      ? printerPreset
      : (lastPrinter ?? printers[0] ?? null);
    if (!printer)
      throw new Error("No printer configured in OrcaSlicer. Open OrcaSlicer and add a printer.");

    const system = this.base(machines, printer);
    const { model, nozzle } = catalog.machine?.[system] ?? {};
    const vendor = (catalog.model ?? []).find((each) => each.model === model)?.vendor;
    const used = [
      ...(settings.orca_presets ?? []).filter((each) => each.machine === printer),
      ...(last.machine === printer ? [{ process: last.process, filament: last.filament }] : []),
    ].at(-1);

    const processes = this.own("process");
    const builtIn = (catalog.process ?? [])
      .filter((each) => each.sub_path?.includes(`/${vendor}/process/`))
      .map((each) => each.name)
      .filter((name) => qualityFits(name, system, nozzle));
    const mine = [...processes.keys()].filter(
      (name) =>
        builtIn.includes(this.base(processes, name)) ||
        [processes.get(name).compatible_printers].flat().includes(system),
    );
    const qualities = [...new Set([...mine, used?.process, ...builtIn].filter(Boolean))];

    const filaments = this.own("filament");
    const chosen = Array.isArray(settings.filaments)
      ? settings.filaments
      : Object.keys(settings.filaments ?? {});
    const fit = Object.values(catalog.filament ?? {})
      .filter((each) => each.models?.includes(`[${model}++${nozzle}]`))
      .map((each) => each.name);
    const switchedOnToo = fit.filter((name) => chosen.includes(name));
    const mineToo = [...filaments.keys()].filter((name) =>
      fit.includes(this.base(filaments, name)),
    );
    const fits = [
      ...new Set(
        [...mineToo, used?.filament, ...(switchedOnToo.length > 0 ? switchedOnToo : fit)].filter(
          Boolean,
        ),
      ),
    ];
    return {
      printers,
      printer,
      qualities,
      materials: Object.fromEntries(qualities.map((name) => [name, fits])),
      suggested: {
        quality: used?.process ?? qualities.find((name) => /standard/i.test(name)) ?? qualities[0],
        material: used?.filament ?? fits[0] ?? null,
      },
    };
  },
  /** The run's own settings folder: installed vendors, their presets, and the three chosen ones. */
  makeFolder(folder, chosen) {
    const system = NodePath.join(folder, "system");
    NodeFS.mkdirSync(system, { recursive: true });
    const clone = { recursive: true, mode: NodeFS.constants.COPYFILE_FICLONE };
    const installed = NodePath.join(this.data, "system");
    if (NodeFS.existsSync(installed)) NodeFS.cpSync(installed, system, clone);
    const files = {};
    for (const [type, { name, changes }] of Object.entries(chosen)) {
      const dir = NodePath.join(folder, "user/default", type);
      NodeFS.mkdirSync(dir, { recursive: true });
      const preset = {
        version: "1.0.0.0",
        ...this.whole(this.own(type), name),
        ...changes,
        type,
        from: "User",
        name: `This print's ${type}`,
      };
      files[type] = NodePath.join(dir, `${preset.name}.json`);
      NodeFS.writeFileSync(files[type], JSON.stringify(preset));
    }
    return files;
  },
  /** What a printer preset says of the machine, and the types of the filaments the person has saved. */
  machine(printer) {
    const machines = this.own("machine");
    const said = this.whole(machines, printer);
    // The rest is in the built-in presets it is based on, each beside the next.
    const folders = [
      NodePath.join(this.data, "system"),
      NodePath.join(NodePath.dirname(this.app), "../Resources/profiles"),
    ].flatMap((root) =>
      NodeFS.existsSync(root)
        ? NodeFS.readdirSync(root).map((vendor) => NodePath.join(root, vendor, "machine"))
        : [],
    );
    const chain = [said];
    for (let at = said.inherits, i = 0; at && i < 10; i += 1) {
      const file = folders
        .map((folder) => NodePath.join(folder, `${at}.json`))
        .find((each) => NodeFS.existsSync(each));
      const preset = file ? readJson(file) : null;
      if (preset) chain.unshift(preset);
      at = preset?.inherits;
    }
    const values = Object.assign({}, ...chain);
    const filaments = [...this.own("filament").values()];
    return {
      kind: "fdm",
      size: buildSize([values.printable_area ?? ""].flat(), values.printable_height),
      nozzle: Number([values.nozzle_diameter].flat()[0]) || null,
      materials: typeNames(filaments.flatMap((each) => each.filament_type ?? [])),
    };
  },
  async slice({ model, out, printer, quality, material, changes = {} }) {
    const quick = {};
    if (changes.supports === "none") quick.enable_support = "0";
    if (changes.supports === "auto")
      Object.assign(quick, { enable_support: "1", support_type: "normal(auto)" });
    if (changes.infill !== undefined) quick.sparse_infill_density = `${changes.infill}%`;
    if (changes.brim !== undefined)
      Object.assign(quick, {
        brim_width: String(changes.brim),
        brim_type: changes.brim > 0 ? "outer_only" : "no_brim",
      });
    const turned = [];
    if (changes.scale !== undefined) turned.push("--scale", String(changes.scale / 100));
    if (changes.rotateX) turned.push("--rotate-x", String(changes.rotateX));
    if (changes.rotateY) turned.push("--rotate-y", String(changes.rotateY));
    const folder = `${out}-orca`;
    try {
      const files = this.makeFolder(folder, {
        machine: { name: printer },
        process: { name: quality, changes: quick },
        filament: { name: material },
      });
      const log = NodePath.join(folder, "log.txt");
      const result = await run(
        this.app,
        [
          "--datadir",
          folder,
          "--debug",
          "2",
          "--logfile",
          log,
          "--load-settings",
          `${files.machine};${files.process}`,
          "--load-filaments",
          files.filament,
          ...turned,
          // Without these a turned part stays partly under the plate and is cut off there.
          "--ensure-on-bed",
          "--arrange",
          "1",
          "--slice",
          "0",
          "--outputdir",
          folder,
          model,
        ],
        600_000,
      );
      const sliced = NodeFS.readdirSync(folder).filter((file) => file.endsWith(".gcode"));
      if (sliced.length > 1) throw new Error("This part does not fit on one plate.");
      if (result.code !== 0 || sliced.length === 0) {
        if (result.code === 239)
          throw new Error(
            `"${quality}" is not compatible with ${printer}. Select a different quality.`,
          );
        const why = `${result.stdout}\n${result.stderr}`
          .split("\n")
          .map((line) => line.replace(/^operator\(\): ?/, "").trim())
          .filter((line) => line && !/^run found error/.test(line))
          .slice(-3)
          .join(" ")
          .replaceAll(`${folder}/`, "");
        throw new Error(`OrcaSlicer cannot slice this part. ${why}`.trim());
      }
      NodeFS.renameSync(NodePath.join(folder, sliced[0]), out);
      let said = "";
      try {
        said = NodeFS.readFileSync(log, "utf8");
      } catch {
        // Nothing logged.
      }
      const warnings = [...said.matchAll(/slicing warnings: (.+)$/gm)].map((found) =>
        found[1].replace(/, no_check=.*$/, "").trim(),
      );
      return { size: await modelSize(this.app, turned, model), warnings: [...new Set(warnings)] };
    } finally {
      NodeFS.rmSync(folder, { recursive: true, force: true });
    }
  },
};

export const SLICERS = [prusa, orca];
export const slicerById = (id) => SLICERS.find((slicer) => slicer.id === id);
