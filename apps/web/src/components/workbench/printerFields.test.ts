import { describe, expect, it } from "vite-plus/test";

import { machineSettings, printsAtHome, readMachines, type SlicerMachine } from "./printerFields";

const machine: SlicerMachine = {
  slicer: "PrusaSlicer",
  name: "MK3S+ Klipper 0.4",
  kind: "fdm",
  size: [250, 210, 210],
  nozzle: 0.4,
  materials: ["PLA", "TPU"],
};

describe("copying a printer from a slicer", () => {
  it("fills in what the slicer says", () => {
    expect(readMachines({ structuredContent: { machines: [machine] } })).toEqual([machine]);
    expect(machineSettings(machine)).toEqual({
      printerName: "MK3S+ Klipper 0.4",
      printerKind: "fdm",
      printerBuildSize: "250 x 210 x 210",
      printerNozzle: "0.4",
      printerMaterials: "PLA, TPU",
    });
  });

  it("leaves what the slicer does not say as it was", () => {
    expect(machineSettings({ ...machine, size: null, nozzle: null, materials: [] })).toEqual({
      printerName: "MK3S+ Klipper 0.4",
      printerKind: "fdm",
    });
    expect(readMachines(null)).toEqual([]);
  });

  it("names the printer only on a project it can make", () => {
    expect(["", "Not decided", "3D printing (FDM)"].every(printsAtHome)).toBe(true);
    expect(["CNC machining", "3D printing (metal)"].some(printsAtHome)).toBe(false);
  });
});
