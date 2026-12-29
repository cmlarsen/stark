// @effect-diagnostics nodeBuiltinImport:off -- real folders on disk, as the library keeps its parts.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { StudioLibraryReleaseInput, StudioPartFacts } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { failureLine } from "../plugins/modelPictures.ts";
import { makeStudioLibrary, usersOf } from "./StudioLibrary.ts";
import { differences, linkedScript, readLinkedScript } from "./studioLibraryLink.ts";

const facts = (more: Partial<StudioPartFacts> = {}): StudioPartFacts => ({
  bounds: [40, 30, 5],
  volume: 6000,
  weight: null,
  materials: [],
  sizes: [{ name: "width", value: 40, whole: false, min: 20, max: 80, unit: "mm" }],
  connections: [{ name: "bolt", position: [10, 0, 2.5], rotation: [0, 0, 0] }],
  holes: [{ diameter: 5.5, position: [10, 0, 0] }],
  ...more,
});

const PLATE = `import build123d as bd
from cad import model
from sizes import BOLT

@model
def plate():
    return bd.Box(40, 30, 5)
`;
const ASSEMBLY = `from cad import model
from lib_plate import lib_plate, lib_plate_at

@model
def asm():
    return lib_plate_at("bolt") * lib_plate().shape
`;
const OUTER =
  "from cad import model\nfrom asm import asm\n\n@model\ndef outer():\n    return asm().shape\n";

/** A library over a new folder, with a stand-in for the CAD tools that "builds" from the script's text. */
async function setup() {
  const base = await NodeFSP.realpath(
    await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "studio-library-")),
  );
  const design = NodePath.join(base, "design");
  const project = NodePath.join(base, "project");
  const write = async (path: string, text: string) => {
    await NodeFSP.mkdir(NodePath.dirname(NodePath.join(base, path)), { recursive: true });
    await NodeFSP.writeFile(NodePath.join(base, path), text);
  };
  await write("design/parts/plate.py", PLATE);
  await write("design/parts/sizes.py", "BOLT = 5.5\n");
  await write("project/parts/asm.py", ASSEMBLY);
  await write("project/parts/outer.py", OUTER);
  const state = {
    ran: [] as string[],
    breaks: "",
    reads: (root: string) => [
      NodePath.join(root, "parts/plate.py"),
      NodePath.join(root, "parts/sizes.py"),
    ],
  };
  const cad = async (args: ReadonlyArray<string>) => {
    if (args[0] !== "run") return;
    const text = await NodeFSP.readFile(args[1]!, "utf8");
    const job = /^JOB = json\.loads\((".*")\)$/m.exec(text)?.[1];
    if (job === undefined) {
      const script = NodePath.relative(project, args[1]!);
      state.ran.push(script);
      if (script === state.breaks) throw new Error("ValueError: no connection point 'bolt'");
      return;
    }
    const { script, sizes, step, root, facts: out } = JSON.parse(JSON.parse(job));
    const source = await NodeFSP.readFile(script, "utf8");
    const height = source.includes("30, 8)") ? 8 : 5;
    const width = sizes.width ?? 40;
    if (step !== null) await NodeFSP.writeFile(step, `STEP ${width} ${height}`);
    const built = facts({
      bounds: [width, 30, height],
      volume: width * 30 * height,
      sizes: facts().sizes.map((size) => ({ ...size, value: width })),
    });
    await NodeFSP.writeFile(out, JSON.stringify({ reads: state.reads(root), facts: built }));
  };
  const library = makeStudioLibrary({
    root: async () => NodePath.join(base, "projects"),
    projects: async () => [{ id: "rover", name: "Rover", folders: [project] }],
    cad,
    now: async () => "2026-12-28T00:00:00.000Z",
  });
  const release = (more: Partial<StudioLibraryReleaseInput> = {}) =>
    library.release({
      id: null,
      cwd: design,
      script: "parts/plate.py",
      model: "plate",
      name: "Plate",
      kind: "own",
      purchasing: { maker: "", partNumber: "", supplier: "", price: null },
      links: [],
      weightGrams: null,
      notes: "",
      ...more,
    });
  const linked = async () => (await library.links({ cwd: project })).links[0]!;
  const change = async (
    to: Parameters<typeof library.change>[0]["change"],
    hash?: string,
    module = "lib_plate",
  ) => library.change({ cwd: project, module, hash: hash ?? (await linked()).hash, change: to });
  const insert = (id: string, sizes = {}) =>
    library.insert({ cwd: project, id, version: 1, sizes });
  const parts = async () => (await library.list()).parts;
  return {
    [Symbol.asyncDispose]: () => NodeFSP.rm(base, { recursive: true, force: true }),
    base,
    design,
    project,
    write,
    state,
    library,
    release,
    linked,
    change,
    insert,
    parts,
  };
}

describe("standard hardware", () => {
  const screw = { standard: "iso-4762", size: "M3-0.5", length: 8, material: "steel-12.9" };

  it("is created once for each specification, and comes back out of Trash", async () => {
    await using at = await setup();
    at.state.reads = () => [];
    const first = await at.library.hardware(screw);
    expect(first).toMatchObject({ version: 1, created: true });
    expect(await at.library.hardware(screw)).toEqual({ ...first, created: false });
    const other = await at.library.hardware({ ...screw, material: "stainless-a2-70" });
    expect(other.id).not.toBe(first.id);
    const [part] = (await at.parts()).filter(({ id }) => id === first.id);
    expect(part).toMatchObject({ hardware: screw, imported: false, kind: "third-party" });
    await at.library.edit({ ...part!, trashed: true });
    expect((await at.library.hardware(screw)).id).toBe(first.id);
    expect((await at.parts()).map(({ trashedAt }) => trashedAt)).toEqual([null, null]);
    expect(await at.insert(first.id)).toEqual({
      module: "lib_iso_4762_m3_8_steel_12_9_socket_head_cap",
    });
  });

  it("is refused where the standard has no such size, and leaves nothing behind", async () => {
    await using at = await setup();
    await expect(at.library.hardware({ ...screw, length: 9 })).rejects.toThrow("no length 9");
    at.state.reads = () => ["/else/shared.py"];
    await expect(at.library.hardware(screw)).rejects.toThrow("Cannot add part");
    expect(await at.parts()).toEqual([]);
    expect(await NodeFSP.readdir(NodePath.join(at.base, "projects/.library/hardware"))).toEqual([]);
  });
});

describe("releasing", () => {
  it("copies what the part reads, keeps versions apart and refuses one with no change", async () => {
    await using at = await setup();
    const { id } = await at.release({ weightGrams: 50 });
    await expect(at.release({ id, weightGrams: 50 })).rejects.toThrow(
      "Nothing changed since version 1",
    );
    await at.write("design/parts/plate.py", PLATE.replace("30, 5)", "30, 8)"));
    expect((await at.release({ id })).version).toBe(2);
    const [part] = await at.parts();
    expect(
      part!.versions.map(({ number, facts: { bounds, weight } }) => [number, bounds[2], weight]),
    ).toEqual([
      [2, 8, null],
      [1, 5, { grams: 50, source: "entered" }],
    ]);
    const first = NodePath.join(part!.home, "versions/1/source/parts");
    expect(await NodeFSP.readFile(NodePath.join(first, "plate.py"), "utf8")).toBe(PLATE);
    expect((await NodeFSP.readdir(first)).sort()).toEqual(["plate.py", "sizes.py"]);
    expect(await NodeFSP.readdir(NodePath.join(part!.home, "../../tmp"))).toEqual([]);
  });

  it("refuses a part that reads outside its project, by its place, a link or a full path", async () => {
    await using at = await setup();
    await at.write("else/shared.py", "X = 1\n");
    const outside = NodePath.join(at.base, "else/shared.py");
    const inside = at.state.reads;
    at.state.reads = (root) => [...inside(root), outside];
    await expect(at.release()).rejects.toThrow("outside the project");
    at.state.reads = (root) => (root === at.design ? inside(root) : inside(at.design));
    await expect(at.release()).rejects.toThrow("by its full path");
    await NodeFSP.symlink(outside, NodePath.join(at.design, "parts/link.py"));
    await expect(at.release({ script: "parts/link.py" })).rejects.toThrow("outside the project");
    expect(await at.parts()).toEqual([]);
  });

  it("writes a script beside a STEP that has none, and never over one", async () => {
    await using at = await setup();
    await at.write("design/parts/motor.step", "STEP");
    await at.write("design/parts/motor.py", "# mine\n");
    at.state.reads = (root) => [NodePath.join(root, "parts/motor.step")];
    const { wroteScript } = await at.release({
      script: "parts/motor.step",
      model: "",
      kind: "third-party",
    });
    expect(wroteScript).toBe("parts/motor_2.py");
    expect(await NodeFSP.readFile(NodePath.join(at.design, "parts/motor.py"), "utf8")).toBe(
      "# mine\n",
    );
  });

  it("releases the next version of a STEP from the script it wrote for it", async () => {
    await using at = await setup();
    const script = "parts/mcmaster_91290A115.step";
    await at.write(`design/${script}`, "STEP a");
    at.state.reads = (root) => [NodePath.join(root, script)];
    const step = { script, model: "", kind: "third-party" } as const;
    const { id, wroteScript } = await at.release(step);
    expect(wroteScript).toBe("parts/mcmaster_91290a115.py");
    expect((await at.parts())[0]!.origin.step).toBe(script);
    await at.write(`design/${script}`, "STEP b");
    expect(await at.release({ ...step, id })).toEqual({ id, version: 2, wroteScript: null });
    expect((await at.parts())[0]!.origin.step).toBe(script);
  });

  it.each(["step", "class", "cad", "json"])(
    "gives %s.step a script Python can run",
    async (name) => {
      await using at = await setup();
      await at.write(`design/parts/${name}.step`, "STEP");
      at.state.reads = (root) => [NodePath.join(root, `parts/${name}.step`)];
      const { wroteScript } = await at.release({ script: `parts/${name}.step`, model: "" });
      expect(wroteScript).toBe(`parts/part_${name}.py`);
      expect(await NodeFSP.readFile(NodePath.join(at.design, wroteScript!), "utf8")).toContain(
        `def part_${name}():`,
      );
    },
  );
});

it("adds a STEP file that is in no project, and its next version", async () => {
  await using at = await setup();
  at.state.reads = (root) => [NodePath.join(root, "nema_17.step")];
  const add = (id: string | null, text: string, name = "NEMA 17.stp") =>
    at.library.import({
      id,
      name: "NEMA 17",
      kind: "third-party",
      links: [],
      weightGrams: 280,
      notes: "",
      purchasing: { maker: "", partNumber: "", supplier: "", price: null },
      file: { name, data: Buffer.from(text).toString("base64") },
    });
  const { id } = await add(null, "ISO-10303-21; a");
  await expect(add(id, "ISO-10303-21; a")).rejects.toThrow("Nothing changed since version 1");
  expect((await add(id, "ISO-10303-21; b")).version).toBe(2);
  await expect(add(null, "solid ascii")).rejects.toThrow("not a STEP file");
  expect((await at.parts()).map((part) => [part.id, part.imported, part.versions.length])).toEqual([
    [id, true, 2],
  ]);
});

describe("a part in a project", () => {
  it("inserts at chosen sizes, once for the same part and sizes, and says where it is used", async () => {
    await using at = await setup();
    const { id } = await at.release();
    expect(await at.insert(id, { width: 60 })).toEqual({ module: "lib_plate" });
    expect(await at.insert(id, { width: 60 })).toEqual({ module: "lib_plate" });
    expect(await at.insert(id)).toEqual({ module: "lib_plate_2" });
    await expect(at.insert(id, { width: 90 })).rejects.toThrow("takes 20 to 80");
    expect(await at.linked()).toMatchObject({
      state: "current",
      modified: false,
      sizes: { width: 60 },
      usedBy: ["parts/asm.py", "parts/outer.py"],
    });
    const use = { id: "rover", name: "Rover", in: "project", version: 1 };
    expect((await at.parts())[0]!.uses).toEqual([
      { ...use, scripts: ["parts/asm.py", "parts/outer.py"] },
      { ...use, scripts: [] },
    ]);
  });

  it("compares, updates, builds what uses it, keeps what failed and restores", async () => {
    await using at = await setup();
    const { id } = await at.release();
    await at.insert(id, { width: 60 });
    await at.write("design/parts/plate.py", PLATE.replace("30, 5)", "30, 8)"));
    await at.release({ id, notes: "Thicker" });
    expect((await at.linked()).state).toBe("update");
    const compared = await at.library.compare({
      cwd: at.project,
      module: "lib_plate",
      version: 2,
      sizes: null,
    });
    expect(compared.sizes).toEqual({ width: 60 });
    expect(compared.notes).toEqual([{ version: 2, notes: "Thicker" }]);
    expect(compared.differences.map(({ what }) => what)).toEqual(["Outside size", "Volume"]);

    at.state.ran = [];
    at.state.breaks = "parts/asm.py";
    const before = await at.linked();
    const failure = { script: "parts/asm.py", reason: "ValueError: no connection point 'bolt'" };
    const result = await at.change(
      { type: "update", version: 2, sizes: { width: 60 } },
      compared.hash,
    );
    expect(at.state.ran).toEqual(["parts/library/lib_plate.py", "parts/asm.py", "parts/outer.py"]);
    expect(result.failed).toEqual([failure]);
    expect(await at.linked()).toMatchObject({
      version: 2,
      state: "current",
      failed: [{ ...failure, changed: false }],
      previous: true,
    });
    // What the person was looking at has moved on.
    await expect(at.change({ type: "restore" }, before.hash)).rejects.toThrow(
      "changed since you opened it",
    );

    at.state.breaks = "";
    expect((await at.change({ type: "restore" })).failed).toEqual([]);
    expect(await at.linked()).toMatchObject({
      version: 1,
      hash: before.hash,
      modified: false,
      failed: [],
    });
    const steps = (await NodeFSP.readdir(NodePath.join(at.project, "parts/library"))).filter(
      (name) => name.endsWith(".step"),
    );
    expect(steps).toHaveLength(1);
  });

  it("writes a missing STEP again when the part is inserted again", async () => {
    await using at = await setup();
    const { id } = await at.release();
    await at.insert(id);
    const folder = NodePath.join(at.project, "parts/library");
    const step = (await NodeFSP.readdir(folder)).find((name) => name.endsWith(".step"))!;
    await NodeFSP.rm(NodePath.join(folder, step));
    expect((await at.linked()).modified).toBe(true);
    expect(await at.insert(id)).toEqual({ module: "lib_plate" });
    expect((await at.linked()).modified).toBe(false);
  });

  it("no longer knows about a failure once an imported script changes, until it is built again", async () => {
    await using at = await setup();
    await at.write("project/parts/lengths.py", "GAP = 1\n");
    await at.write("project/parts/asm.py", `from lengths import GAP\n${ASSEMBLY}`);
    const { id } = await at.release();
    await at.insert(id);
    at.state.breaks = "parts/asm.py";
    await at.change({ type: "rebuild" });
    const changed = async () => (await at.linked()).failed.map((failure) => failure.changed);
    expect(await changed()).toEqual([false]);
    await at.write("project/parts/other.py", "X = 1\n");
    expect(await changed()).toEqual([false]);
    await at.write("project/parts/lengths.py", "GAP = 2\n");
    expect(await changed()).toEqual([true]);
    await at.change({ type: "rebuild" });
    expect(await changed()).toEqual([false]);
    at.state.breaks = "";
    await at.change({ type: "rebuild" });
    expect(await changed()).toEqual([]);
  });

  it("shows a manual edit, keeps it when it is replaced, and unlinks", async () => {
    await using at = await setup();
    const { id } = await at.release();
    await at.insert(id);
    const script = NodePath.join(at.project, "parts/library/lib_plate.py");
    const edited = (await NodeFSP.readFile(script, "utf8")).replace(
      "part.label = NAME",
      'part.label = "x"',
    );
    await NodeFSP.writeFile(script, edited);
    expect((await at.linked()).modified).toBe(true);
    await at.change({ type: "update", version: 1, sizes: {} });
    expect((await at.linked()).modified).toBe(false);
    await at.change({ type: "restore" });
    expect(await NodeFSP.readFile(script, "utf8")).toBe(edited);
    await expect(at.change({ type: "remove" })).rejects.toThrow("parts/asm.py, parts/outer.py");
    await at.change({ type: "unlink" });
    expect(await at.linked()).toBeUndefined();
    expect(await NodeFSP.readFile(script, "utf8")).toContain("def lib_plate():");
  });

  it("reads as not in the library where the library has no such part, and as in Trash", async () => {
    await using at = await setup();
    const { id } = await at.release();
    await at.insert(id);
    const [part] = await at.parts();
    const { name, kind, purchasing, links } = part!;
    await at.library.edit({ id, name, kind, purchasing, links, trashed: true });
    expect((await at.linked()).state).toBe("trashed");
    await expect(at.insert(id)).rejects.toThrow("It is in Trash");
    await NodeFSP.rm(part!.home, { recursive: true });
    expect(await at.linked()).toMatchObject({
      state: "missing",
      latest: null,
      facts: { volume: 6000 },
    });
  });
});

describe("datasheets and images", () => {
  it("adds without replacing, removes, and refuses other files and paths", async () => {
    await using at = await setup();
    const { id } = await at.release();
    const file = (name: string, data: string | null) =>
      at.library
        .file({ id, name, data })
        .then(({ parts }) => parts[0]!.files.map((entry) => entry.name));
    const data = Buffer.from("sheet").toString("base64");
    expect(await file("sheet.pdf", data)).toEqual(["sheet.pdf"]);
    expect(await file("sheet.pdf", data)).toEqual(["sheet (2).pdf", "sheet.pdf"]);
    expect(await file("sheet.pdf", null)).toEqual(["sheet (2).pdf"]);
    // One still being written, and one gone since the folder was read.
    const files = NodePath.join((await at.parts())[0]!.home, "files");
    await NodeFSP.symlink("gone", NodePath.join(files, "a.pdf.0.tmp"));
    await NodeFSP.symlink("gone", NodePath.join(files, "gone.pdf"));
    expect((await at.parts())[0]!.files.map((entry) => entry.name)).toEqual(["sheet (2).pdf"]);
    for (const name of ["page.html", "../part.pdf", ".hidden.pdf"])
      await expect(file(name, data)).rejects.toThrow(`Cannot add ${name}`);
  });
});

describe("differences", () => {
  it("names moved, turned, renamed and missing points, sizes and holes", () => {
    const point = (name: string, x: number, turn = 0) =>
      ({ name, position: [x, 0, 0], rotation: [0, 0, turn] }) as const;
    const hole = (x: number) => ({ diameter: 5.5, position: [x, 0, 0] }) as const;
    const before = facts({
      connections: [point("a", 0), point("b", 0), point("c", 0)],
      holes: [hole(0), hole(5)],
    });
    const after = facts({
      connections: [point("a", 2), point("b", 0, 90), point("d", 0)],
      holes: [hole(0), hole(6)],
      weight: { grams: 12, source: "calculated" },
      sizes: [],
    });
    expect(
      differences(before, after, (name) => (name === "c" ? ["asm.py"] : [])).map((row) => [
        row.what,
        row.before,
        row.after,
        row.usedBy.length,
      ]),
    ).toEqual([
      ["Connection point a", "0, 0, 0", "2, 0, 0", 0],
      ["Connection point b, rotation", "0, 0, 0", "0, 0, 90", 0],
      ["Connection point c", "0, 0, 0", null, 1],
      ["Connection point d", null, "0, 0, 0", 0],
      ["Size width", "40 mm", null, 0],
      ["Holes, 5.5 mm", "2", "1 moved", 0],
      ["Weight", "not checked", "12 g", 0],
    ]);
    expect(differences(before, before)).toEqual([]);
  });
});

it("reads back what it wrote, whatever the name holds", () => {
  const link = {
    part: "p-00000000",
    name: `5" \\ plate """ {x}\u2028é`,
    kind: "own" as const,
    version: 1,
    sizes: {},
    step: "lib_p.000000000000.step",
    facts: facts(),
    links: [],
    purchasing: { maker: "", partNumber: "", supplier: "", price: null },
  };
  expect(readLinkedScript(linkedScript("lib_p", link))).toEqual({ link, modified: false });
});

it("follows imports from a part to every script above it, not names that look like it", () => {
  const source = (path: string, text: string) => ({ path, text });
  expect(
    usersOf("lib_plate", [
      source("parts/library/lib_plate.py", "def lib_plate(): ..."),
      source("parts/library/lib_plate_2.py", "def lib_plate_2(): ..."),
      source("parts/a.py", "import lib_plate as p"),
      source("parts/b.py", "from parts import a"),
      source("parts/c.py", "a = 1  # a"),
    ]),
  ).toEqual(["parts/a.py", "parts/b.py"]);
});

it("says a script's own error over the CAD tools' last words", () => {
  expect(
    failureLine(
      "  raise ValueError(x)\nValueError: no point 'a'\nfailed a.py::a\nthe run stopped at a\n",
    ),
  ).toBe("ValueError: no point 'a'");
  expect(failureLine("cad: no server\n")).toBe("cad: no server");
});
