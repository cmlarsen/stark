import type { StudioPrinter } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { makingThePart, printerLength, printerSize, projectPrinters } from "./studioPrinting.ts";

const mk3: StudioPrinter = {
  kind: "fdm",
  name: "Prusa MK3S+",
  buildSize: "250 x 210 x 210",
  nozzle: "0.6",
  materials: "PLA, PETG, TPU",
  clearance: "0.25",
  limits: "No enclosure\nNo ABS",
};

describe("the person's printer", () => {
  it("reads lengths and sizes as people type them", () => {
    expect(printerSize("250x210X210 mm")).toEqual([250, 210, 210]);
    expect(printerSize(" 250 × 210 × 210.5 ")).toEqual([250, 210, 210.5]);
    for (const wrong of ["", "250 x 210", "250 x 0 x 210", "big", "1 x 2 x 3 x 4"])
      expect(printerSize(wrong)).toBeNull();
    expect(printerLength("0,4 mm")).toBe("0.4");
    expect(printerLength("none")).toBeNull();
  });

  it("has the agent decide the process first, 3D printing unless something rules it out", () => {
    const told = makingThePart({ process: "Not decided" }, [mk3], "/studio/hook/project.json");
    expect(told).toContain("Decide how the part is made before you model it");
    expect(told).toContain("3D print it on the person's printer (3D printing (FDM)) unless");
    expect(told).toContain(
      "Write the process, and the material once you choose it, in `/studio/hook/project.json`",
    );
    expect(told).toContain("When the part is printed on that printer:");
    expect(makingThePart({ process: "" }, [mk3], null)).not.toContain("project.json");
  });

  it("gives the printer's figures and the rules they set", () => {
    const told = makingThePart({ process: "3D printing (FDM)" }, [mk3], null);
    expect(told).toContain("- Printer: Prusa MK3S+");
    expect(told).toContain("- Build volume: 250 x 210 x 210 mm");
    expect(told).toContain("- Constraints: No enclosure; No ABS");
    // Two and four lines of a 0.6 mm nozzle.
    expect(told).toContain(
      "Make every wall at least 1.35 mm, a wall that carries load at least 2.7 mm",
    );
    expect(told).toContain("leave 0.25 mm per side");
    expect(told).toContain("choose from what they have");
    expect(told).not.toContain("Not set: assume");
  });

  it("says what it assumes of a printer nobody described", () => {
    const told = makingThePart({ process: "3D printing (FDM)" }, [], null);
    expect(told).toContain("Not set: assume a 200 x 200 x 200 mm build volume and a 0.4 mm nozzle");
    expect(told).toContain("Make every wall at least 0.9 mm");
  });

  it("leaves the printer out of a part it does not make", () => {
    for (const process of ["CNC machining", "3D printing (metal)", "3D printing (resin)"]) {
      const told = makingThePart({ process }, [mk3], null);
      expect(told).toContain(`This project's process is ${process}.`);
      expect(told).not.toContain("Prusa");
      expect(told).not.toContain("45 degrees");
    }
    expect(makingThePart({ process: "3D printing (resin)" }, [], null)).toContain(
      "printed by a service",
    );
  });

  it("designs for resin on a resin printer", () => {
    const told = makingThePart(
      { process: "3D printing (resin)" },
      [{ ...mk3, kind: "resin" }],
      null,
    );
    expect(told).toContain("drain holes");
    expect(told).not.toContain("Nozzle");
    expect(told).not.toContain("teardrop");
  });

  const mini: StudioPrinter = {
    ...mk3,
    name: "MINI",
    buildSize: "180 x 180 x 180",
    nozzle: "0.4",
    limits: "",
  };
  const resin: StudioPrinter = { ...mk3, name: "Mars", kind: "resin", materials: "Tough" };

  it("uses the project's printer, else the default, of the kind its process needs", () => {
    const all = [mk3, resin, mini];
    const names = (process: string, printer?: string) =>
      projectPrinters({ process, ...(printer === undefined ? {} : { printer }) }, all).map(
        ({ name }) => name,
      );
    expect(names("Not decided")).toEqual(["Prusa MK3S+", "Mars", "MINI"]);
    expect(names("3D printing (FDM)", "MINI")).toEqual(["MINI", "Prusa MK3S+"]);
    expect(names("3D printing (resin)", "MINI")).toEqual(["Mars"]);
    expect(names("CNC machining", "MINI")).toEqual([]);
  });

  it("names the other printers and when to use one", () => {
    const record = "/studio/hook/project.json";
    const fdm = { process: "3D printing (FDM)", printer: "MINI" };
    const told = makingThePart(fdm, [mk3, mini], record);
    expect(told).toContain("- Printer: MINI");
    expect(told).toContain("- Prusa MK3S+: filament (FDM), build volume 250 x 210 x 210 mm");
    expect(told).toContain("Use MINI unless the person names another one");
    expect(told).toContain("When it fits none of their printers, split it");
    // Already kept, so there is nothing to write.
    expect(told).not.toContain("as `printer` under `brief`");
    const open = makingThePart({ process: "Not decided" }, [mk3, resin], record);
    expect(open).toContain("(3D printing (FDM) or 3D printing (resin))");
    expect(open).toContain(`as \`printer\` under \`brief\` in \`${record}\``);
    expect(open).toContain("On a resin printer the shaping rules are these instead:");
    expect(makingThePart(fdm, [mini], record)).not.toContain("Their other printers");
  });

  it("says so when the project's printer was removed from Settings", () => {
    const told = makingThePart({ process: "3D printing (FDM)", printer: "Old one" }, [mini], null);
    expect(told).toContain('"Old one", which is no longer in Settings');
    expect(told).toContain("- Printer: MINI");
  });
});
