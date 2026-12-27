/** `node --test`: the server against a pretend slicer and a pretend printer. Nothing real is touched. */
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeReadline from "node:readline";
import * as NodeTest from "node:test";

import { readPath, readStats } from "./gcode.mjs";
import { qualityFits, readWarnings } from "./slicers.mjs";

const GCODE = `G90\nM83\n;TYPE:Skirt/Brim\nG1 X10 Y10 Z0.2\nG1 X60 Y10 E1\n;TYPE:External perimeter\nG1 X20 Y20\nG1 X40 Y20 E1\nG3 X20 Y20 I-10 J0 E1\nG1 Z0.4\nG1 X40 Y20 E1\n; filament used [g] = 1.23\n; estimated printing time (normal mode) = 4m 5s\n; gcode_flavor = FLAVOR\n; nozzle_diameter = 0.4\n`;

const { after, before, test } = NodeTest;
const assert = NodeAssert.default;

test("reads lines, arcs, layers and extent", () => {
  const p = readPath(GCODE);
  assert.deepEqual(
    p.layers.map((l) => l.z),
    [0.2, 0.4],
  );
  assert.equal(p.layers.at(-1).end, p.kinds.length);
  assert.deepEqual(p.part.min.map(Math.round), [20, 20, 0]);
  assert.ok(Math.abs(p.part.max[1] - 30) < 0.1, "the arc bulges to Y30");
  assert.equal(p.bounds.max[0], 60);
  assert.equal(p.lines.length, p.kinds.length * 4);
});
test("absolute extrusion: retracts and resets draw nothing", () => {
  const p = readPath("M82\nG1 X0 Y0 Z1 E5\nG1 X5 E6\nG1 E4\nG1 X9 E4\nG92 E0\nG1 X10 E1\n");
  assert.equal(p.kinds.length, 2);
});
test("a figure the slicer left out is null", () => {
  assert.deepEqual(readStats("; nothing"), { time: null, grams: null, flavor: null, nozzle: null });
});

test("keeps the whole warning block", () => {
  const said =
    "69 => Alert\nprint warning: Detected print stability issues:\n\nhook.stl\nLow bed adhesion\n\nConsider enabling supports.\n88 => Generating skirt\nmore";
  assert.deepEqual(readWarnings(said, "hook.stl"), [
    "Low bed adhesion",
    "Consider enabling supports.",
  ]);
});

const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "print-test-"));
const seen = [];
let state = "standby",
  reach = [250, 210, 210],
  sizeOff = 0,
  afterUpload = null,
  uploaded = 0;
let web, server, call, model;

before(async () => {
  web = NodeHttp.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const url = req.url;
      seen.push(`${req.method} ${url.split("?")[0]}`);
      const ok = (result) => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ result }));
      };
      if (url === "/server/info") return ok({ klippy_state: "ready" });
      if (url.startsWith("/printer/objects/query"))
        return ok({
          status: {
            print_stats: { state },
            virtual_sdcard: { progress: 0 },
            toolhead: { axis_minimum: [0, 0, 0, 0], axis_maximum: [...reach, 0] },
          },
        });
      if (url === "/server/files/upload") {
        const body = Buffer.concat(chunks).toString();
        uploaded = body.slice(
          body.indexOf("G90"),
          body.lastIndexOf("\r\n--", body.length - 6),
        ).length;
        if (afterUpload) state = afterUpload;
        return ok({});
      }
      if (url.startsWith("/server/files/metadata")) return ok({ size: uploaded + sizeOff });
      if (url.startsWith("/printer/print/")) return ok("ok");
      res.statusCode = 404;
      res.end();
    });
  });
  await new Promise((r) => web.listen(0, "127.0.0.1", r));
  const bin = NodePath.join(dir, "slicer");
  NodeFS.writeFileSync(NodePath.join(dir, "out.gcode"), GCODE.replace("FLAVOR", "klipper"));
  NodeFS.writeFileSync(
    bin,
    `#!/bin/sh
if [ "$1" = "--query-print-filament-profiles" ]; then echo '{"print_profiles":[{"name":"Fine","filament_profiles":["PLA","PETG"]}]}'; exit 0; fi
case "$*" in *--info*) printf "size_x = 30.0\\nsize_y = 35.04\\nsize_z = 1.0\\n"; exit 0;; esac
echo "$@" >> "${dir}/args"
while [ $# -gt 0 ]; do [ "$1" = "--output" ] && out="$2"; shift; done
echo "print warning: Low bed adhesion"
cp "${dir}/out.gcode" "$out"\n`,
    { mode: 0o755 },
  );
  NodeFS.mkdirSync(NodePath.join(dir, "presets/printer"), { recursive: true });
  NodeFS.writeFileSync(NodePath.join(dir, "presets/printer/Mine.ini"), "");
  NodeFS.writeFileSync(
    NodePath.join(dir, "presets/PrusaSlicer.ini"),
    "[presets]\nprinter = Mine\nprint = Fine\nfilament = PETG\n",
  );
  // OrcaSlicer: a built-in printer with one of the person's own qualities on top.
  const orcaBin = NodePath.join(dir, "orcaslicer");
  NodeFS.writeFileSync(
    orcaBin,
    `#!/bin/sh
case "$*" in *--info*) printf "size_x = 30.0\\nsize_y = 35.0\\nsize_z = 9.0\\n"; exit 0;; esac
echo "$@" > "${dir}/orca-args"
while [ $# -gt 0 ]; do [ "$1" = "--outputdir" ] && out="$2"; [ "$1" = "--logfile" ] && log="$2"; shift; done
cp "$out/user/default/process/"*.json "${dir}/orca-process.json"
echo "plate 1: found NON_CRITICAL slicing warnings: It has a floating cantilever." > "$log"
cp "${dir}/out.gcode" "$out/plate_1.gcode"\n`,
    { mode: 0o755 },
  );
  const put = (file, value) => {
    const at = NodePath.join(dir, "orca", file);
    NodeFS.mkdirSync(NodePath.dirname(at), { recursive: true });
    NodeFS.writeFileSync(at, `${JSON.stringify(value)}\n# checksum`);
  };
  put("OrcaSlicer.conf", {
    models: [{ vendor: "Prusa", model: "Prusa MK3S", nozzle_diameter: '"0.4"' }],
    filaments: ["PLA @Prusa"],
    presets: { machine: "Prusa MK3S 0.4 nozzle", process: "0.20mm @MK3S", filament: "PLA @Prusa" },
  });
  const process_ = (name) => ({ name, sub_path: `/x/Prusa/process/${name}.json` });
  const filament = (name) => ({ name, models: "[Prusa MK3S++0.4]" });
  put("cache/wizard_profile_data.json", {
    profile: {
      machine: {
        "Prusa MK3S 0.4 nozzle": { model: "Prusa MK3S", nozzle: "0.4" },
        "Prusa MK3S 0.6 nozzle": { model: "Prusa MK3S", nozzle: "0.6" },
      },
      model: [{ model: "Prusa MK3S", vendor: "Prusa" }],
      process: [process_("0.20mm @MK3S"), process_("0.30mm @MK3S 0.6")],
      filament: { a: filament("PLA @Prusa"), b: filament("PETG @Prusa") },
    },
  });
  put("user/default/process/Strong.json", {
    name: "Strong",
    inherits: "0.20mm @MK3S",
    wall_loops: "5",
  });
  model = NodePath.join(dir, "hook.stl");
  NodeFS.writeFileSync(model, "solid x\nendsolid x\n");
  server = NodeChildProcess.spawn(
    process.execPath,
    [NodePath.join(import.meta.dirname, "server.mjs"), "--data", NodePath.join(dir, "data")],
    {
      env: {
        ...process.env,
        PRUSASLICER_BIN: bin,
        PRUSASLICER_DATA: NodePath.join(dir, "presets"),
        ORCASLICER_BIN: orcaBin,
        ORCASLICER_DATA: NodePath.join(dir, "orca"),
      },
      stdio: ["pipe", "pipe", "inherit"],
    },
  );
  const waiting = new Map();
  let next = 0;
  NodeReadline.createInterface({ input: server.stdout }).on("line", (l) => {
    const m = JSON.parse(l);
    waiting.get(m.id)(m);
  });
  const ask = (method, params) =>
    new Promise((r) => {
      const id = (next += 1);
      waiting.set(id, r);
      server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  call = async (name, args = {}) => {
    if (name === "tools/list") return (await ask(name)).result;
    const { result } = await ask("tools/call", { name, arguments: args });
    if (result.isError) throw new Error(result.content[0].text);
    return result.structuredContent;
  };
});
after(() => {
  server.kill();
  web.close();
  NodeFS.rmSync(dir, { recursive: true, force: true });
});

const started = () => seen.filter((s) => s === "POST /printer/print/start").length;
const prepare = async (changes = {}) => {
  await call("print_open", { part: model });
  return call("print_prepare", changes);
};
const go = async (more = {}) => {
  const j = await prepare();
  return call("panel_start", { job: j.id, material: j.material, plateClear: true, ...more });
};

test("only the page can start, stop or connect", async () => {
  const { tools } = await call("tools/list");
  const agent = tools.filter((t) => !t._meta?.ui?.visibility).map((t) => t.name);
  assert.deepEqual(agent.sort(), ["print_open", "print_options", "print_prepare", "print_status"]);
});
test("slices with the last used presets and keeps the slicer's warning", async () => {
  const j = await prepare({ infill: 20, supports: "auto" });
  assert.equal(j.material, "PETG");
  assert.equal(j.grams, 1.23);
  assert.equal(j.time, "4m 5s");
  assert.deepEqual(j.size, [30, 35, 1]);
  assert.deepEqual(j.warnings, ["Low bed adhesion"]);
  assert.match(
    NodeFS.readFileSync(NodePath.join(dir, "args"), "utf8"),
    /--support-material=1 .*--fill-density=20%/,
  );
  await assert.rejects(call("print_prepare", { infill: 200 }), /0 to 100/);
  await assert.rejects(call("print_prepare", { material: "--load=evil" }), /not a material preset/);
});
test("starts only when every check passes", async () => {
  await assert.rejects(go(), /Connect a printer/);
  await call("panel_connect", { address: `127.0.0.1:${web.address().port}` });
  await assert.rejects(go({ plateClear: false }), /plate is empty/);
  await assert.rejects(go({ material: "PLA" }), /filament/);
  await assert.rejects(go({ job: "old" }), /changed/);
  state = "printing";
  await assert.rejects(go(), /already printing/);
  state = "standby";
  reach = [50, 50, 50];
  await assert.rejects(go(), /reaches past/);
  reach = [250, 210, 210];
  sizeOff = 1;
  await assert.rejects(go(), /doesn't match/);
  sizeOff = 0;
  afterUpload = "printing";
  await assert.rejects(go(), /already printing/);
  afterUpload = null;
  state = "standby";
  const j = await prepare();
  NodeFS.utimesSync(model, 2_000_000_000, 2_000_000_000);
  await assert.rejects(
    call("panel_start", { job: j.id, material: j.material, plateClear: true }),
    /changed after/,
  );
  assert.equal(started(), 0);
  assert.equal((await go()).started, true);
  assert.equal(started(), 1);
});
test("refuses a print sliced for other firmware", async () => {
  NodeFS.writeFileSync(NodePath.join(dir, "out.gcode"), GCODE.replace("FLAVOR", "marlin2"));
  await assert.rejects(go(), /marlin2/);
  assert.equal(started(), 1);
});

test("a built-in Orca quality is matched to the printer by its name", () => {
  const mk3 = "Prusa MK3S 0.4 nozzle";
  assert.equal(qualityFits("0.20mm Standard @MK3S", mk3, "0.4"), true);
  assert.equal(qualityFits("0.20mm Standard @MK3S 0.4", mk3, "0.4"), true);
  assert.equal(qualityFits("0.40mm Quality @MK3S 0.8", mk3, "0.4"), false);
  assert.equal(qualityFits("0.20mm Standard @MK3.5", mk3, "0.4"), false);
  assert.equal(qualityFits("0.20mm Standard @MK3S", "Prusa MK3S 0.6 nozzle", "0.6"), false);
});
test("OrcaSlicer: the person's presets, on a copy of their settings", async () => {
  await call("print_open", { part: model });
  const list = await call("print_options", { slicer: "orcaslicer" });
  assert.deepEqual(list.printers, ["Prusa MK3S 0.4 nozzle"]);
  assert.deepEqual(list.qualities, ["Strong", "0.20mm @MK3S"]);
  assert.deepEqual(list.materials.Strong, ["PLA @Prusa"]);
  const j = await call("print_prepare", {
    slicer: "orcaslicer",
    quality: "Strong",
    infill: 40,
    scale: 150,
    rotateX: 90,
  });
  assert.equal(j.slicer, "OrcaSlicer");
  assert.equal(j.warnings[0], "It has a floating cantilever.");
  assert.match(j.warnings[1], /0.4 mm tall but the part is 9 mm/);
  const sent = JSON.parse(NodeFS.readFileSync(NodePath.join(dir, "orca-process.json"), "utf8"));
  assert.equal(sent.inherits, "0.20mm @MK3S");
  assert.equal(sent.wall_loops, "5");
  assert.equal(sent.sparse_infill_density, "40%");
  const args = NodeFS.readFileSync(NodePath.join(dir, "orca-args"), "utf8");
  assert.match(args, /--scale 1.5 --rotate-x 90 --ensure-on-bed --arrange 1/);
  assert.ok(!args.includes(NodePath.join(dir, "orca/")), "their own settings folder is only read");
  // Each slicer remembers its own presets, and the last one used stays chosen.
  assert.equal((await call("print_prepare")).quality, "Strong");
  assert.equal((await call("print_prepare", { slicer: "prusaslicer" })).material, "PETG");
  await assert.rejects(call("print_prepare", { slicer: "other" }), /no slicer/);
});
