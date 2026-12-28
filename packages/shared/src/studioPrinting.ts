import type { PrinterKind, StudioPrinter } from "@t3tools/contracts";

/**
 * How the agent decides what makes a part, and how it shapes one for the person's own 3D printers
 * (Settings, Engineering, 3D printers). Read every turn, so a new nozzle reaches every project.
 */

/** What makes a part, as a project's brief says. */
interface Making {
  readonly process: string;
  readonly printer?: string;
}

const NO_PRINTER: StudioPrinter = {
  name: "",
  kind: "fdm",
  buildSize: "",
  nozzle: "",
  materials: "",
  clearance: "",
  limits: "",
};

/** The process that a printer of this kind does, as a brief names it. */
const processOf = (kind: PrinterKind) =>
  kind === "resin" ? "3D printing (resin)" : "3D printing (FDM)";

const isDecided = (process: string) => process !== "" && process !== "Not decided";

/**
 * The person's printers that can make a project's parts, the one it uses first: the one its brief
 * names, else their default (the first). Empty when its process is not one of theirs.
 */
export function projectPrinters(
  making: Making,
  printers: ReadonlyArray<StudioPrinter>,
): ReadonlyArray<StudioPrinter> {
  const process = making.process.trim();
  const able = isDecided(process)
    ? printers.filter((printer) => processOf(printer.kind) === process)
    : printers;
  const named = able.find((printer) => printer.name === making.printer?.trim());
  return named === undefined ? able : [named, ...able.filter((printer) => printer !== named)];
}

const UNSET_SIZE = [200, 200, 200] as const;
const UNSET_NOZZLE = 0.4;
/** The gap per side that usually slides, by kind of printer. */
export const USUAL_CLEARANCE: Readonly<Record<PrinterKind, string>> = {
  fdm: "0.2",
  resin: "0.1",
};

const positive = (text: string): number | null => {
  const value = Number(
    text
      .trim()
      .replace(/\s*mm$/i, "")
      .replace(",", "."),
  );
  return Number.isFinite(value) && value > 0 ? value : null;
};

/** A length in mm as typed ("0.4", "0,4 mm") as the settings keep it; null when it is not one. */
export function printerLength(text: string): string | null {
  const value = positive(text);
  return value === null ? null : String(value);
}

/** Three lengths in mm as typed ("250x210x210", "250 × 210 × 210 mm"); null when they are not. */
export function printerSize(text: string): readonly [number, number, number] | null {
  const [x, y, z, ...rest] = text.split(/\s*[x×*]\s*/i).map(positive);
  return x == null || y == null || z == null || rest.length > 0 ? null : [x, y, z];
}

const mm = (value: number) => String(Math.round(value * 100) / 100);

function aboutThePrinter(printer: StudioPrinter): string[] {
  const size = printerSize(printer.buildSize);
  const said = [
    ...(printer.name === "" ? [] : [`- Printer: ${printer.name}`]),
    `- Type: ${printer.kind === "resin" ? "resin" : "filament (FDM)"}`,
    ...(size === null ? [] : [`- Build volume: ${size.join(" x ")} mm (width, depth, height)`]),
    ...(printer.kind === "resin" || printer.nozzle === ""
      ? []
      : [`- Nozzle diameter: ${printer.nozzle} mm`]),
    ...(printer.materials === "" ? [] : [`- Materials: ${printer.materials}`]),
    ...(printer.clearance === "" ? [] : [`- Fit clearance: ${printer.clearance} mm per side`]),
    ...(printer.limits === ""
      ? []
      : [`- Constraints: ${printer.limits.replace(/\s*\n\s*/g, "; ")}`]),
  ];
  const missing = [
    ...(size === null ? [`a ${UNSET_SIZE.join(" x ")} mm build volume`] : []),
    ...(printer.kind === "fdm" && printer.nozzle === "" ? [`a ${UNSET_NOZZLE} mm nozzle`] : []),
  ];
  return [
    "The printer for this project, as the person describes it in Settings, Engineering, 3D printers:",
    "",
    ...said,
    ...(missing.length === 0
      ? []
      : [
          `- Not set: assume ${missing.join(" and ")}. When the part depends on it, say what you assumed and where it is set.`,
        ]),
    "",
    "Design within these. What the person writes under Constraints comes before the rules below.",
  ];
}

function filamentRules(printer: StudioPrinter): string[] {
  const line = (positive(printer.nozzle) ?? UNSET_NOZZLE) * 1.125;
  const clearance = printer.clearance || USUAL_CLEARANCE.fdm;
  return [
    "- Choose how the part lies on the plate before you model it, and shape it for that. Layers pull apart under load, so put the main pull and bending along the layers. Give it a flat side to lie on. When you set up the print, use the same orientation.",
    "- Make it print without supports where you can: slopes no more than 45 degrees from vertical, chamfers in place of rounded edges on undersides, bridges no longer than about 10 mm. Where a support cannot be avoided, keep it off faces that show or fit.",
    `- Walls: a printed line is about ${mm(line)} mm wide. Make every wall at least ${mm(line * 2)} mm, a wall that carries load at least ${mm(line * 4)} mm, and raised or cut text at least ${mm(line * 2)} mm thick in its strokes.`,
    `- Fits: leave ${clearance} mm per side between parts that slide together and about half that for a press fit. Holes print small: add about 0.2 mm to the diameter of a hole a screw passes through.`,
    "- A sideways hole over about 8 mm sags at the top: give it a teardrop or flat top, unless it must be round.",
    "- Edges on the plate: a chamfer of about 0.5 mm, not a rounded edge. Inside corners that carry load: a radius.",
    "- Threads: a heat-set insert or a trapped nut for a screw that comes out again. Print a thread only from about M8 up.",
  ];
}

const resinRules = (printer: StudioPrinter): string[] => [
  "- Shape it to be tilted on supports: keep faces that show or fit away from the supported side.",
  "- Hollow a thick part to walls of 2 mm or more, with two drain holes of at least 3 mm. Never leave a closed cavity.",
  "- Walls at least 1 mm, and 2 mm where they carry load. Avoid large flat faces parallel to the plate.",
  `- Fits: leave ${printer.clearance || USUAL_CLEARANCE.resin} mm per side between parts that slide together.`,
  "- Standard resin is brittle and weakens in sunlight. Say so when the part takes knocks or lives outdoors.",
];

const OTHER_PRINTING =
  "This part is printed by a service or on another machine, not on a printer in Settings. Shape it for that process with the cad skill's rules for it.";

/** One of the person's other printers in a line. */
function otherPrinter(printer: StudioPrinter): string {
  const size = printerSize(printer.buildSize);
  return `- ${[
    `${printer.name}: ${printer.kind === "resin" ? "resin" : "filament (FDM)"}`,
    ...(size === null ? [] : [`build volume ${size.join(" x ")} mm`]),
    ...(printer.kind === "resin" || printer.nozzle === ""
      ? []
      : [`nozzle diameter ${printer.nozzle} mm`]),
    ...(printer.materials === "" ? [] : [`materials ${printer.materials}`]),
    ...(printer.clearance === "" ? [] : [`fit clearance ${printer.clearance} mm per side`]),
    ...(printer.limits === "" ? [] : [`constraints: ${printer.limits.replace(/\s*\n\s*/g, "; ")}`]),
  ].join(", ")}`;
}

/** The person's other printers, and when the agent uses one instead. */
function aboutTheOthers(
  printer: StudioPrinter,
  others: ReadonlyArray<StudioPrinter>,
  making: Making,
  record: string | null,
): string[] {
  if (others.length === 0) return [];
  const otherKind = others.find((other) => other.kind !== printer.kind);
  return [
    "",
    "### Their other printers",
    "",
    ...others.map(otherPrinter),
    "",
    `Use ${printer.name} unless the person names another one, the part does not fit it in one piece but fits another, or only another has the material or the detail the part needs. Then design for that one, with walls and gaps from its own nozzle and clearance, and say which printer and why in one sentence.`,
    ...(record === null || (making.printer?.trim() === printer.name && isDecided(making.process))
      ? []
      : [
          `When a part is printed, write the name of its printer, exactly as it is here, as \`printer\` under \`brief\` in \`${record}\`, so the project keeps it.`,
        ]),
    ...(otherKind === undefined
      ? []
      : [
          "",
          `On a ${otherKind.kind === "resin" ? "resin" : "filament"} printer the shaping rules are these instead:`,
          "",
          ...(otherKind.kind === "resin" ? resinRules(otherKind) : filamentRules(otherKind)),
        ]),
  ];
}

/**
 * "Making the part": how the process is chosen and, for one the person's printers make, the printer
 * and the rules it sets. `record` is the project's `project.json`.
 */
export function makingThePart(
  making: Making,
  printers: ReadonlyArray<StudioPrinter>,
  record: string | null,
): string {
  const process = making.process.trim();
  const decided = isDecided(process);
  const [first, ...others] = projectPrinters(making, printers);
  const printer = first ?? NO_PRINTER;
  const own = processOf(printer.kind);
  const kinds = [...new Set([printer, ...others].map(({ kind }) => processOf(kind)))].join(" or ");
  const decide = decided
    ? [
        `This project's process is ${process}. Design every part of it for that. When a part clearly needs another one, say why and recommend it in a question; do not change the process yourself.`,
      ]
    : [
        "Decide how the part is made before you model it, because it decides the shape. In this order:",
        "",
        "- What the person says: a named process, machine, printer, filament or shop.",
        `- What the part is: 3D print it on the person's printer (${kinds}) unless something rules that out. A bent sheet, a tight bearing or sealing fit, high heat, or a load that plastic will not carry points to another process.`,
        `- When 3D printing is ruled out, design for the process that suits and say why in one sentence. When it is a close call, design for 3D printing and make the process your one question.`,
        "",
        `Say in your reply how the part is made.${
          record === null
            ? ""
            : ` Write the process, and the material once you choose it, in \`${record}\` in the same turn.`
        } Bought parts (screws, bearings, inserts) are not printed.`,
      ];
  // Without a printer described, a filament one is assumed; any other process is made elsewhere.
  if (decided && (process !== own || (first === undefined && printers.length > 0))) {
    return (/^3D printing/.test(process) ? [...decide, "", OTHER_PRINTING] : decide).join("\n");
  }
  const named = making.printer?.trim() ?? "";
  const gone = named !== "" && !printers.some(({ name }) => name === named);
  return [
    ...decide,
    "",
    "### The printer",
    "",
    ...(gone
      ? [
          `The project names the printer "${named}", which is no longer in Settings. Say so, and use the one below.`,
          "",
        ]
      : []),
    ...aboutThePrinter(printer),
    ...(printer.name === ""
      ? []
      : [
          "When you slice a part, use the slicer's printer preset for the printer it is designed for, not the last one used.",
        ]),
    ...aboutTheOthers(printer, others, making, record),
    "",
    "### Shaping a printed part",
    "",
    ...(decided ? [] : ["When the part is printed on that printer:", ""]),
    ...(printer.kind === "resin" ? resinRules(printer) : filamentRules(printer)),
    others.length === 0
      ? "- Size: it must fit the build volume in the way it lies, with about 5 mm to spare. When it does not, split it into parts that locate and fasten to each other, and say so. Never shrink it."
      : "- Size: it must fit the build volume in the way it lies, with about 5 mm to spare. When it fits none of their printers, split it into parts that locate and fasten to each other, and say so. Never shrink it.",
    printer.materials === ""
      ? "- Material: choose one for the heat, load and place the part is used in, and say why in one sentence."
      : "- Material: choose from what they have, for the heat, load and place the part is used in. When none of it suits, say so and name the one to buy.",
    "- Before you show it, check its size, thinnest wall and overhangs against these rules, and fix what fails when that does not change what the part does.",
  ].join("\n");
}
