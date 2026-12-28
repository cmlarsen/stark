// @effect-diagnostics nodeBuiltinImport:off - the test builds folders with Node's own APIs.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { addReferences, referenceParts } from "./studioReferences.ts";

let home: string;
let folder: string;

beforeEach(async () => {
  home = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "studio-references-"));
  folder = NodePath.join(home, "project", "brief", "references");
});

afterEach(async () => {
  await NodeFSP.rm(home, { recursive: true, force: true });
});

const bytes = (text: string) => new TextEncoder().encode(text);
const names = async () => (await NodeFSP.readdir(folder)).toSorted();

describe("addReferences", () => {
  it("copies files and writes the ones with no path, never over one there", async () => {
    const source = NodePath.join(home, "bracket.stl");
    await NodeFSP.writeFile(source, "solid");
    const sketch = { name: "sketch.png", bytes: bytes("png") };
    await addReferences(folder, [source], [sketch]);
    const added = await addReferences(folder, [source], [sketch]);
    expect(await names()).toEqual([
      "bracket (2).stl",
      "bracket.stl",
      "sketch (2).png",
      "sketch.png",
    ]);
    expect(added.paths.map((path) => NodePath.basename(path))).toEqual(["bracket (2).stl"]);
    expect(added.files.map((path) => NodePath.basename(path))).toEqual(["sketch (2).png"]);
    expect(await NodeFSP.readFile(source, "utf8")).toBe("solid");
  });

  it("keeps an iPhone's photo as a JPEG, or as it is when it cannot be converted", async () => {
    const source = NodePath.join(home, "IMG_1.HEIC");
    await NodeFSP.writeFile(source, "heic");
    await addReferences(folder, [source], [], (_from, to) => NodeFSP.writeFile(to, "jpeg"));
    expect(await names()).toEqual(["IMG_1.jpg"]);
    await addReferences(folder, [source], [], () => Promise.reject(new Error("no")));
    expect(await names()).toEqual(["IMG_1.HEIC", "IMG_1.jpg"]);
    expect(await NodeFSP.readFile(source, "utf8")).toBe("heic");
  });

  it("writes only inside a project's references", async () => {
    await addReferences(folder, [], [{ name: "../../escape.txt", bytes: bytes("x") }]);
    expect(await names()).toEqual(["escape.txt"]);
    await expect(addReferences(home, [], [])).rejects.toThrow("brief/references");
  });
});

describe("referenceParts", () => {
  it("takes a PDF's sheets and a sketch's sizes with it", async () => {
    await NodeFSP.mkdir(NodePath.join(folder, "plate-pages"), { recursive: true });
    for (const name of ["plate.pdf", "sketch (2).png", "sketch (2).txt", "photo.png", "photo.txt"])
      await NodeFSP.writeFile(NodePath.join(folder, name), "x");
    const parts = async (name: string) =>
      (await referenceParts(NodePath.join(folder, name))).map((path) => NodePath.basename(path));
    expect(await parts("plate.pdf")).toEqual(["plate.pdf", "plate-pages"]);
    expect(await parts("sketch (2).png")).toEqual(["sketch (2).png", "sketch (2).txt"]);
    expect(await parts("photo.png")).toEqual(["photo.png"]);
  });

  it("refuses anything outside the references", async () => {
    await expect(referenceParts(NodePath.join(home, "part.step"))).rejects.toThrow("references");
    await expect(referenceParts(`${folder}/../../parts/a.py`)).rejects.toThrow("references");
  });
});
