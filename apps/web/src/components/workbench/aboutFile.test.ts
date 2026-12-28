import { describe, expect, it } from "vite-plus/test";

import { aboutFile, fileChipWords, isPlainText, openLabel } from "./aboutFile";

describe("about a file", () => {
  it("says what a file with no viewer is, as an engineer would", () => {
    expect(aboutFile("cam/bracket.nc")).toMatch(/^G-code/);
    expect(aboutFile("fab/board-F_Cu.gbr")).toMatch(/Gerber/);
    expect(aboutFile("electronics/main.kicad_sch")).toMatch(/KiCad schematic/);
    expect(aboutFile("bom/parts.xlsx")).toBe("Spreadsheet.");
    expect(aboutFile("project.json")).toMatch(/^Project settings/);
    expect(aboutFile("results/bracket.fea.json")).toBe("Data file.");
    expect(aboutFile("notes/thing.bin")).toBe("Project file.");
  });

  it("reads plain text as a document", () => {
    expect(isPlainText("docs/notes.txt")).toBe(true);
    expect(isPlainText("cam/bracket.nc")).toBe(false);
  });

  it("names opening a file in its own app by what it is, and never offers to run one", () => {
    expect(openLabel("bom/parts.xlsx")).toBe("Open spreadsheet");
    expect(openLabel("electronics/main.kicad_sch")).toBe("Open in KiCad");
    expect(openLabel("cam/bracket.nc")).toBe("Open");
    expect(openLabel("tools/run.command")).toBeNull();
    expect(openLabel("parts/bracket.py")).toBeNull();
  });

  it("says on a chip what a file is and where, not its path and line", () => {
    expect(fileChipWords("drawings/clip_drawing.pdf:3")).toBe("Drawing, in drawings");
    expect(fileChipWords("README.md")).toBe("Document");
  });
});
