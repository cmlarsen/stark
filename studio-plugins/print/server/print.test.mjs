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
import { meshOf, orientations, turn, turnsFor, writeStl } from "./orient.mjs";
import { buildSize, qualityFits, readWarnings } from "./slicers.mjs";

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

/** A box from the origin, as the triangles of an STL. */
function box(x, y, z, at = [0, 0, 0]) {
  const corner = (i) => [i & 1 ? x : 0, i & 2 ? y : 0, i & 4 ? z : 0].map((n, k) => n + at[k]);
  const quads = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ];
  return quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(corner));
}
const span = (mesh) =>
  [0, 1, 2].map((axis) => {
    const along = [...mesh].filter((_, i) => i % 3 === axis);
    return Math.max(...along) - Math.min(...along);
  });

test("turns any side of a part down onto the plate", () => {
  for (const side of [
    [0, 0, -1],
    [0, 0, 1],
    [1, 0, 0],
    [0, -1, 0],
    [0.6, 0, 0.8],
    [0.48, -0.6, 0.64],
  ]) {
    const { rotateX, rotateY } = turnsFor(side);
    // The far end of a line along that side must land below where it starts.
    const line = turn(Float64Array.from([0, 0, 0, ...side.map((n) => n * 10)]), rotateX, rotateY);
    [0, 0, 10, 0, 0, 0].forEach((n, i) => assert.ok(Math.abs(line[i] - n) < 0.01, `${side}`));
  }
});
test("a hook lies on its side: flat, stable and with nothing to support", () => {
  // Back plate, arm and lip, all 14 mm wide along Y.
  const hook = Float64Array.from([
    ...box(4, 14, 60),
    ...box(20, 14, 4, [4, 0, 0]),
    ...box(4, 14, 14, [24, 0, 0]),
  ]);
  const ways = orientations(hook);
  assert.deepEqual(ways[0].sideDown.map(Math.abs), [0, 1, 0]);
  assert.equal(ways[0].height, 14);
  assert.equal(ways[0].overhang, 0);
  assert.equal(ways[0].stable, true);
  const { rotateX, rotateY } = ways[0];
  assert.deepEqual(span(turn(hook, rotateX, rotateY)).map(Math.round), [28, 60, 14]);
  const onItsBack = ways.find((way) => way.sideDown[0] === -1);
  assert.ok(onItsBack.overhang >= 140, "the lip hangs over the arm");
});
test("a part whose middle is past its foot is not stable", () => {
  const tee = Float64Array.from([...box(4, 4, 20), ...box(60, 4, 4, [4, 0, 16])]);
  assert.equal(orientations(tee, 9).find((way) => way.sideDown[2] === -1).stable, false);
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
while [ $# -gt 0 ]; do [ "$1" = "--output" ] && out="$2"; last="$1"; shift; done
cp "$last" "${dir}/sent.stl"
echo "print warning: Low bed adhesion"
cp "${dir}/out.gcode" "$out"\n`,
    { mode: 0o755 },
  );
  NodeFS.mkdirSync(NodePath.join(dir, "presets/printer"), { recursive: true });
  NodeFS.writeFileSync(
    NodePath.join(dir, "presets/printer/Mine.ini"),
    "bed_shape = 0x0,250x0,250x210,0x210\nmax_print_height = 210\nnozzle_diameter = 0.6\nprinter_technology = FFF\n",
  );
  NodeFS.mkdirSync(NodePath.join(dir, "presets/filament"));
  for (const [name, type] of Object.entries({ Soft: "FLEX", Blue: "PETG", Red: "PETG" }))
    NodeFS.writeFileSync(
      NodePath.join(dir, `presets/filament/${name}.ini`),
      `filament_type = ${type}\n`,
    );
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
  // Built-in machines hold their figures up the presets they are based on.
  put("system/Prusa/machine/Prusa MK3S 0.4 nozzle.json", {
    inherits: "fdm_common",
    printable_area: ["0x0", "250x0", "250x210", "0x210"],
    nozzle_diameter: ["0.4"],
  });
  put("system/Prusa/machine/fdm_common.json", { printable_height: "210", nozzle_diameter: ["9"] });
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

const address = () => `http://127.0.0.1:${web.address().port}`;
const started = () => seen.filter((s) => s === "POST /printer/print/start").length;
const prepare = async (changes = {}) => {
  await call("print_open", { part: model });
  return call("print_prepare", changes);
};
const go = async (more = {}) => {
  const j = await prepare();
  return call("panel_start", {
    job: j.id,
    material: j.material,
    plateClear: true,
    address: address(),
    ...more,
  });
};

test("only the page can start, stop or connect", async () => {
  const { tools } = await call("tools/list");
  const agent = tools.filter((t) => !t._meta?.ui?.visibility).map((t) => t.name);
  assert.deepEqual(agent.sort(), [
    "print_open",
    "print_options",
    "print_orientations",
    "print_prepare",
    "print_status",
  ]);
});
test("slices with the last used presets and keeps the slicer's warning", async () => {
  const j = await prepare({ infill: 20, supports: "auto" });
  assert.equal(j.material, "PETG");
  assert.equal(j.grams, 1.23);
  assert.equal(j.time, "4m 5s");
  assert.deepEqual(j.size, [30, 35, 1]);
  assert.deepEqual(j.plate, [250, 210, 210]);
  assert.deepEqual(j.warnings, ["Low bed adhesion"]);
  assert.match(
    NodeFS.readFileSync(NodePath.join(dir, "args"), "utf8"),
    /--support-material=1 .*--fill-density=20%/,
  );
  await assert.rejects(call("print_prepare", { infill: 200 }), /0 to 100/);
  await assert.rejects(
    call("print_prepare", { material: "--load=evil" }),
    /not a valid material preset/,
  );
});
test("starts only when every check passes", async () => {
  await assert.rejects(go(), /Connect a printer/);
  await call("panel_connect", {
    preset: "Mine",
    address: `127.0.0.1:${web.address().port}`,
  });
  await assert.rejects(go({ address: "http://other.local" }), /Selected printer changed/);
  await assert.rejects(go({ plateClear: false }), /plate is empty/);
  await assert.rejects(go({ material: "PLA" }), /filament/);
  await assert.rejects(go({ job: "old" }), /Sliced print changed/);
  state = "printing";
  await assert.rejects(go(), /printer is busy/);
  state = "standby";
  reach = [50, 50, 50];
  await assert.rejects(go(), /does not fit the printer/);
  reach = [250, 210, 210];
  sizeOff = 1;
  await assert.rejects(go(), /size mismatch/);
  sizeOff = 0;
  afterUpload = "printing";
  await assert.rejects(go(), /printer is busy/);
  afterUpload = null;
  state = "standby";
  const j = await prepare();
  NodeFS.utimesSync(model, 2_000_000_000, 2_000_000_000);
  await assert.rejects(
    call("panel_start", {
      job: j.id,
      material: j.material,
      plateClear: true,
      address: address(),
    }),
    /changed since/,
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
test("a slicer with no printer set up is passed over for one that has", async () => {
  const [orca, away] = [NodePath.join(dir, "orca"), NodePath.join(dir, "orca-away")];
  NodeFS.renameSync(orca, away);
  await prepare();
  const file = NodePath.join(dir, "data/print-settings.json");
  const settings = JSON.parse(NodeFS.readFileSync(file, "utf8"));
  NodeFS.writeFileSync(file, JSON.stringify({ ...settings, slicer: "orcaslicer" }));
  assert.equal((await prepare()).slicer, "PrusaSlicer");
  // Asked for by name, it says what is missing, and the page still has the other to go back to.
  await assert.rejects(
    call("print_prepare", { slicer: "orcaslicer" }),
    /No printer configured in Orca/,
  );
  const { choices, job } = await call("panel_state", { revision: -1 });
  assert.equal(choices.slicer, "prusaslicer");
  assert.equal(job, null);
  NodeFS.renameSync(away, orca);
});

test("tells Settings what each slicer says of its printers", async () => {
  assert.deepEqual(buildSize(["-90x-90", "90x90"], "180.5"), [180, 180, 180]);
  assert.equal(buildSize([""], undefined), null);
  const { machines } = await call("panel_machine");
  assert.deepEqual(machines, [
    {
      slicer: "PrusaSlicer",
      name: "Mine",
      kind: "fdm",
      size: [250, 210, 210],
      nozzle: 0.6,
      materials: ["PETG", "TPU"],
    },
    {
      slicer: "OrcaSlicer",
      name: "Prusa MK3S 0.4 nozzle",
      kind: "fdm",
      size: [250, 210, 210],
      nozzle: 0.4,
      materials: [],
    },
  ]);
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
  assert.match(j.warnings[1], /Sliced height \(0\.4 mm\) is less than part height \(9 mm\)/);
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
  await assert.rejects(call("print_prepare", { slicer: "other" }), /is not installed/);
});

test("a print goes only to the printer connected for its own preset", async () => {
  const before = started();
  await call("print_open", { part: model });
  const j = await call("print_prepare", { slicer: "orcaslicer" });
  assert.equal(j.printer, "Prusa MK3S 0.4 nozzle");
  const page = await call("panel_state", { revision: -1 });
  assert.equal(page.preset, j.printer);
  assert.equal(page.printer, null);
  assert.deepEqual(page.connections, [{ preset: "Mine", address: address() }]);
  assert.equal((await call("panel_printer")).connected, false);
  const ask = { job: j.id, material: j.material, plateClear: true, address: address() };
  await assert.rejects(call("panel_start", ask), /Connect a printer/);
  await assert.rejects(
    call("panel_control", { action: "cancel", address: address() }),
    /Connect a printer/,
  );
  assert.equal(started(), before);
  // One printer can have several presets, and removing one leaves the other.
  await call("panel_connect", { preset: j.printer, address: address() });
  assert.equal((await call("panel_printer")).connected, true);
  await call("panel_connect", { preset: j.printer });
  assert.equal((await call("panel_printer")).connected, false);
  await call("print_prepare", { slicer: "prusaslicer" });
  assert.equal((await call("panel_printer")).address, address());
});

test("the agent sets a part up once, and its choice is used until the shape changes", async () => {
  NodeFS.writeFileSync(NodePath.join(dir, "out.gcode"), GCODE.replace("FLAVOR", "klipper"));
  model = NodePath.join(dir, "bar.stl");
  writeStl(model, Float64Array.from(box(10, 20, 60)));
  const printArgs = () =>
    NodeFS.readFileSync(NodePath.join(dir, "args"), "utf8").trim().split("\n").at(-1);
  const page = () => call("panel_state", { revision: -1 });

  // Print pressed: the agent is asked once, and meanwhile the bar lies flat with a brim it was warned to need.
  assert.deepEqual(await call("panel_ask", { part: model }), { ask: true });
  assert.deepEqual(await call("panel_ask", { part: model }), { ask: false });
  await call("panel_slice", {});
  assert.deepEqual(
    span(meshOf(NodePath.join(dir, "sent.stl")))
      .map(Math.round)
      .toSorted(),
    [10, 20, 60].toSorted(),
  );
  assert.equal(Math.round(span(meshOf(NodePath.join(dir, "sent.stl")))[2]), 10);
  assert.match(printArgs(), /--brim-width=5/);
  assert.ok(!printArgs().includes("--rotate"), "Stark turns the part, not the slicer");
  assert.deepEqual((await page()).job.setup, { by: "automatic", reason: null, waiting: true });

  const { orientations: ways } = await call("print_orientations");
  assert.ok(ways.length > 1);
  const reason = "Upright, so the holes print round.";
  await call("print_prepare", { rotateX: 0, rotateY: 0, supports: "none", brim: 3, reason });
  assert.equal(Math.round(span(meshOf(model))[2]), 60);
  assert.deepEqual((await page()).job.setup, { by: "agent", reason, waiting: false });
  assert.deepEqual(await call("panel_ask", { part: model }), { ask: false });

  // The person changes one thing: the rest of the setup stays, and null puts one back.
  await call("panel_slice", { infill: 30 });
  assert.match(printArgs(), /--support-material=0 --fill-density=30% --brim-width=3/);
  await call("panel_slice", { infill: null });
  assert.ok(!printArgs().includes("--fill-density"));
  assert.equal((await page()).job.setup.reason, reason);

  writeStl(model, Float64Array.from(box(10, 20, 50)));
  assert.deepEqual(await call("panel_ask", { part: model }), { ask: true });
});
