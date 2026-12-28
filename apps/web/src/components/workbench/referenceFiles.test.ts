import { describe, expect, it } from "vite-plus/test";

import { isSketchWords, REFERENCE_KINDS, referenceFiles } from "./referenceFiles";

describe("referenceFiles", () => {
  it("shows each thing the person gave once, whatever kind it is", () => {
    const shown = referenceFiles([
      "parts/bracket.py",
      "brief/references/plate.pdf",
      "brief/references/plate-pages/page-01.png",
      "brief/references/plate-pages/pages.json",
      "brief/references/sketch.png",
      "brief/references/sketch.txt",
      "brief/references/sketch (2).png",
      "brief/references/sketch (2).txt",
      "brief/references/wall.jpg",
      "brief/references/rod.stl",
      "brief/references/notes.txt",
    ]).map((file) => file.name);
    expect(shown).toEqual([
      "plate.pdf",
      "sketch.png",
      "sketch (2).png",
      "wall.jpg",
      "rod.stl",
      "notes.txt",
    ]);
  });

  it("keeps a sketch and its sizes as one thing", () => {
    const files = ["sketch.txt", "sketch.png", "sketch.txt"].map((name) => ({ name }));
    expect(files.map((_, index) => isSketchWords(files, index))).toEqual([false, false, true]);
  });

  it("offers drawings, photos and models, an iPhone's photo among them", () => {
    expect(REFERENCE_KINDS.map((kind) => kind.id)).toEqual(["drawing", "photo", "model"]);
    expect(REFERENCE_KINDS[1].accept).toContain(".heic");
    expect(REFERENCE_KINDS[2].accept).toContain(".step");
  });
});
