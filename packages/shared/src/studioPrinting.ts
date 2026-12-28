import type { PrinterKind } from "@t3tools/contracts";

/**
 * How the agent decides what makes a part, and how it shapes one for the person's own 3D printer
 * (Settings, Engineering, 3D printer). Read every turn, so a new nozzle reaches every project.
 */

/** The printer as the person describes it; an empty field is one they have not said. */
export interface StudioPrinter {
  readonly kind: PrinterKind;
  readonly name: string;
  /** Width, depth and height in mm, as `printerSize` reads it: "250 x 210 x 210". */
  readonly buildSize: string;
  /** In mm. */
  readonly nozzle: string;
  readonly materials: string;
  /** Gap per side in mm between parts that slide together. */
  readonly clearance: string;
  readonly limits: string;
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
    ...(size === null ? [] : [`- Largest part: ${size.join(" x ")} mm (width, depth, height)`]),
    ...(printer.kind === "resin" || printer.nozzle === ""
      ? []
      : [`- Nozzle: ${printer.nozzle} mm`]),
    ...(printer.materials === "" ? [] : [`- Materials they have: ${printer.materials}`]),
    ...(printer.clearance === ""
      ? []
      : [`- Clearance that slides on it: ${printer.clearance} mm per side`]),
    ...(printer.limits === "" ? [] : [`- Limits: ${printer.limits.replace(/\s*\n\s*/g, "; ")}`]),
  ];
  const missing = [
    ...(size === null ? [`a ${UNSET_SIZE.join(" x ")} mm build size`] : []),
    ...(printer.kind === "fdm" && printer.nozzle === "" ? [`a ${UNSET_NOZZLE} mm nozzle`] : []),
  ];
  return [
    "The person's printer, as they describe it in Settings, Engineering, 3D printer:",
    "",
    ...said,
    ...(missing.length === 0
      ? []
      : [
          `- Not set: assume ${missing.join(" and ")}. When the part depends on it, say what you assumed and where it is set.`,
        ]),
    "",
    "Design within these. What the person writes under Limits comes before the rules below.",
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
  "This part is printed by a service or on another machine, not on the printer in Settings. Shape it for that process with the cad skill's rules for it.";

/**
 * "Making the part": how the process is chosen and, for one the person's printer makes, the printer
 * and the rules it sets. `record` is the project's `project.json`.
 */
export function makingThePart(
  process: string,
  printer: StudioPrinter | null,
  record: string | null,
): string {
  const chosen = process.trim();
  const decided = chosen !== "" && chosen !== "Not decided";
  const kind = printer?.kind ?? "fdm";
  const own = kind === "resin" ? "3D printing (resin)" : "3D printing (FDM)";
  const isOwn = chosen === own;
  const decide = decided
    ? [
        `This project's process is ${chosen}. Design every part of it for that. When a part clearly needs another one, say why and recommend it in a question; do not change the process yourself.`,
      ]
    : [
        "Decide how the part is made before you model it, because it decides the shape. In this order:",
        "",
        "- What the person says: a named process, machine, printer, filament or shop.",
        `- What the part is: 3D print it on the person's printer (${own}) unless something rules that out. A bent sheet, a tight bearing or sealing fit, high heat, or a load that plastic will not carry points to another process.`,
        `- When 3D printing is ruled out, design for the process that suits and say why in one sentence. When it is a close call, design for 3D printing and make the process your one question.`,
        "",
        `Say in your reply how the part is made.${
          record === null
            ? ""
            : ` Write the process, and the material once you choose it, in \`${record}\` in the same turn.`
        } Bought parts (screws, bearings, inserts) are not printed.`,
      ];
  if (decided && !isOwn) {
    return (/^3D printing/.test(chosen) ? [...decide, "", OTHER_PRINTING] : decide).join("\n");
  }
  const profile: StudioPrinter = printer ?? {
    kind: "fdm",
    name: "",
    buildSize: "",
    nozzle: "",
    materials: "",
    clearance: "",
    limits: "",
  };
  return [
    ...decide,
    "",
    "### The printer",
    "",
    ...aboutThePrinter(profile),
    "",
    "### Shaping a printed part",
    "",
    ...(decided ? [] : ["When the part is printed on that printer:", ""]),
    ...(kind === "resin" ? resinRules(profile) : filamentRules(profile)),
    "- Size: it must fit the largest part in the way it lies, with about 5 mm to spare. When it does not, split it into parts that locate and fasten to each other, and say so. Never shrink it.",
    profile.materials === ""
      ? "- Material: choose one for the heat, load and place the part is used in, and say why in one sentence."
      : "- Material: choose from what they have, for the heat, load and place the part is used in. When none of it suits, say so and name the one to buy.",
    "- Before you show it, check its size, thinnest wall and overhangs against these rules, and fix what fails when that does not change what the part does.",
  ].join("\n");
}
