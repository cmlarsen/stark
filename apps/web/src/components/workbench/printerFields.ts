import type { PrinterKind } from "@t3tools/contracts";

/** A printer set up in a slicer here, as the print plug-in's `panel_machine` lists it. */
export interface SlicerMachine {
  readonly slicer: string;
  readonly name: string;
  readonly kind: PrinterKind;
  readonly size: ReadonlyArray<number> | null;
  readonly nozzle: number | null;
  readonly materials: ReadonlyArray<string>;
}

/** The printers in `panel_machine`'s answer. */
export function readMachines(result: unknown): ReadonlyArray<SlicerMachine> {
  const reply = result as { readonly structuredContent?: { readonly machines?: unknown } } | null;
  const machines = reply?.structuredContent?.machines;
  return Array.isArray(machines) ? (machines as SlicerMachine[]) : [];
}

/** What copying a printer changes: only what its slicer says, so nothing typed is emptied. */
export const machineSettings = (machine: SlicerMachine) => ({
  printerName: machine.name,
  printerKind: machine.kind,
  ...(machine.size === null ? {} : { printerBuildSize: machine.size.join(" x ") }),
  ...(machine.nozzle === null ? {} : { printerNozzle: String(machine.nozzle) }),
  ...(machine.materials.length === 0 ? {} : { printerMaterials: machine.materials.join(", ") }),
});

/** Whether a project's process can be the person's own printer, so its setup shows which one. */
export const printsAtHome = (process: string) =>
  process.trim() === "" || /^(?:Not decided|3D printing \((?:FDM|resin)\))$/.test(process.trim());
