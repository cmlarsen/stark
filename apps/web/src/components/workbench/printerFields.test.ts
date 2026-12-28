import { describe, expect, it } from "vite-plus/test";

import {
  NEW_PRINTER,
  printerFrom,
  printerProblems,
  printerSummary,
  printsAtHome,
  readMachines,
  type SlicerMachine,
  tidyPrinter,
} from "./printerFields";

const machine: SlicerMachine = {
  slicer: "PrusaSlicer",
  name: "MK3S+ Klipper 0.4",
  kind: "fdm",
  size: [250, 210, 210],
  nozzle: 0.4,
  materials: ["PLA", "TPU"],
};

describe("the person's printers", () => {
  it("copies what a slicer says of one", () => {
    expect(readMachines({ structuredContent: { machines: [machine] } })).toEqual([machine]);
    expect(readMachines(null)).toEqual([]);
    const copied = printerFrom(machine);
    expect(copied).toEqual({
      name: "MK3S+ Klipper 0.4",
      kind: "fdm",
      buildSize: "250 x 210 x 210",
      nozzle: "0.4",
      materials: "PLA, TPU",
      clearance: "",
      limits: "",
    });
    expect(printerSummary(copied)).toBe("Filament, 250 x 210 x 210 mm, 0.4 mm nozzle, PLA, TPU");
    expect(printerFrom({ ...machine, size: null, nozzle: null, materials: [] })).toEqual({
      ...NEW_PRINTER,
      name: "MK3S+ Klipper 0.4",
    });
  });

  it("takes sizes as typed and says what is wrong", () => {
    const typed = { ...NEW_PRINTER, name: " MINI ", buildSize: "180x180x180", nozzle: "0,4 mm" };
    expect(printerProblems(typed, ["MK3S+"])).toEqual({});
    expect(tidyPrinter(typed)).toEqual({
      ...NEW_PRINTER,
      name: "MINI",
      buildSize: "180 x 180 x 180",
      nozzle: "0.4",
    });
    expect(Object.keys(printerProblems({ ...typed, buildSize: "big", nozzle: "x" }, []))).toEqual([
      "buildSize",
      "nozzle",
    ]);
    expect(printerProblems(typed, ["MINI"]).name).toContain("Another printer");
    expect(printerProblems(NEW_PRINTER, []).name).toBe("Enter a name.");
  });

  it("names the printer only on a project it can make", () => {
    expect(["", "Not decided", "3D printing (FDM)"].every(printsAtHome)).toBe(true);
    expect(["CNC machining", "3D printing (metal)"].some(printsAtHome)).toBe(false);
  });
});
