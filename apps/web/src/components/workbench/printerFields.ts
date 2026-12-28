import type { PrinterKind, StudioPrinter } from "@t3tools/contracts";
import { printerLength, printerSize } from "@t3tools/shared/studioPrinting";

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

/** A printer with nothing said of it yet. */
export const NEW_PRINTER: StudioPrinter = {
  name: "",
  kind: "fdm",
  buildSize: "",
  nozzle: "",
  materials: "",
  clearance: "",
  limits: "",
};

/** The printer as its slicer describes it. */
export const printerFrom = (machine: SlicerMachine): StudioPrinter => ({
  ...NEW_PRINTER,
  name: machine.name,
  kind: machine.kind,
  buildSize: machine.size?.join(" x ") ?? "",
  nozzle: machine.nozzle === null ? "" : String(machine.nozzle),
  materials: machine.materials.join(", "),
});

/** What is wrong with a printer as typed, by field; `others` are the names already used. */
export function printerProblems(
  draft: StudioPrinter,
  others: ReadonlyArray<string>,
): Partial<Record<keyof StudioPrinter, string>> {
  const name = draft.name.trim();
  const isLength = (text: string) => text.trim() === "" || printerLength(text) !== null;
  return {
    ...(name === "" ? { name: "Enter a name." } : {}),
    ...(others.includes(name) ? { name: "Another printer has this name." } : {}),
    ...(draft.buildSize.trim() === "" || printerSize(draft.buildSize) !== null
      ? {}
      : { buildSize: "Enter three sizes in mm, such as 250 x 210 x 210." }),
    ...(isLength(draft.nozzle) ? {} : { nozzle: "Enter a size in mm, such as 0.4." }),
    ...(isLength(draft.clearance) ? {} : { clearance: "Enter a size in mm, such as 0.2." }),
  };
}

/** A printer without problems as the settings keep it. */
export const tidyPrinter = (draft: StudioPrinter): StudioPrinter => ({
  name: draft.name.trim(),
  kind: draft.kind,
  buildSize: printerSize(draft.buildSize)?.join(" x ") ?? "",
  nozzle: printerLength(draft.nozzle) ?? "",
  materials: draft.materials.trim(),
  clearance: printerLength(draft.clearance) ?? "",
  limits: draft.limits.trim(),
});

/** A printer in a line: `Filament, 250 x 210 x 210 mm, 0.4 mm nozzle`. */
export const printerSummary = (printer: StudioPrinter): string =>
  [
    printer.kind === "resin" ? "Resin" : "Filament",
    ...(printer.buildSize === "" ? [] : [`${printer.buildSize} mm`]),
    ...(printer.kind === "resin" || printer.nozzle === "" ? [] : [`${printer.nozzle} mm nozzle`]),
    ...(printer.materials === "" ? [] : [printer.materials]),
  ].join(", ");

/** Whether a project's process can be the person's own printer, so its setup shows which one. */
export const printsAtHome = (process: string) =>
  process.trim() === "" || /^(?:Not decided|3D printing \((?:FDM|resin)\))$/.test(process.trim());
