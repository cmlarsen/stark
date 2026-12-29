/**
 * The standard hardware Stark creates from its standards' tables: what there is, which materials and
 * grades each is commonly sold in, and what each is called. Insert hardware, the agent's
 * `library_hardware` and the server all read it here.
 */
import type { StudioHardwareSpec } from "@t3tools/contracts";

import {
  BUTTON_HEAD_SCREWS,
  CARRIAGE_BOLTS,
  FLAT_HEAD_SCREWS,
  HEX_CAP_SCREWS,
  HEX_NUTS,
  type InchHardware,
  type InchScrew,
  JAM_NUTS,
  MACHINE_SCREW_NUTS,
  SAE_WASHERS,
  SET_SCREWS,
  USS_WASHERS,
} from "./studioHardwareInch.ts";
import { HARDWARE_TABLES } from "./studioHardwareTables.ts";

export interface HardwareMaterial {
  readonly id: string;
  /** What the person picks first, then the grade where there is more than one. */
  readonly material: string;
  readonly grade: string | null;
  /** kg/m³, for its weight; null where compounds differ too much to weigh one. */
  readonly density: number | null;
  /** The look bd_materials gives it. */
  readonly look: "mild_steel" | "stainless" | "brass" | "nylon" | "rubber";
}

export interface HardwareSize {
  /** As bd_warehouse spells it: `M3-0.5`. */
  readonly id: string;
  readonly label: string;
  /** In mm, or in inches for an inch standard. Empty for hardware with no length. */
  readonly lengths: ReadonlyArray<number>;
  /** The published weight, where the table gives one, in the standard's first material. */
  readonly grams: number | null;
  /** What to build it from, where that is Stark's own table and not bd_warehouse's. */
  readonly inch: InchHardware | null;
  /** What bd_warehouse is to draw a screw from, where its own table has no such screw. */
  readonly screw: InchScrew | null;
}

type Shape = "screw" | "nut" | "insert" | "washer" | "bearing" | "ring" | "seal";

export interface HardwareStandard {
  readonly id: string;
  /** The heading it is under: `Socket head cap screws`. */
  readonly type: string;
  readonly noun: string;
  readonly label: string;
  readonly shape: Shape;
  readonly inch: boolean;
  /** bd_warehouse's class, and its name for the standard. Empty for Stark's own tables. */
  readonly className: string;
  readonly table: string;
  readonly sizes: ReadonlyArray<HardwareSize>;
  /** The usual one first. Empty where there is no choice to make. */
  readonly materials: ReadonlyArray<HardwareMaterial>;
}

const steel = (grade: string | null, material = "Steel"): HardwareMaterial => ({
  id: [material, ...(grade === null ? [] : [grade])].join("-").toLowerCase().replaceAll(" ", "-"),
  material,
  grade,
  density: 7850,
  look: "mild_steel",
});
/** A4 and 316 are the molybdenum grades, a little denser than A2 and 18-8. */
const stainless = (grade: string): HardwareMaterial => ({
  id: `stainless-${grade.toLowerCase()}`,
  material: "Stainless steel",
  grade,
  density: grade.startsWith("A4") || grade === "316" ? 8000 : grade === "1.4122" ? 7700 : 7930,
  look: "stainless",
});
const seal = (material: string, grade: string): HardwareMaterial => ({
  id: `${material}-${grade}`.toLowerCase(),
  material,
  grade,
  density: null,
  look: "rubber",
});
const BRASS: HardwareMaterial = {
  id: "brass",
  material: "Brass",
  grade: null,
  density: 8500,
  look: "brass",
};
const NYLON: HardwareMaterial = {
  id: "nylon",
  material: "Nylon",
  grade: null,
  density: 1140,
  look: "nylon",
};
const SPRING = steel(null, "Spring steel");

// The property classes of ISO 898 (steel) and ISO 3506 (stainless steel) each kind is commonly sold in.
const A2_A4 = [stainless("A2"), stainless("A4")];
const SOCKET = [steel("12.9"), steel("10.9"), steel("8.8"), stainless("A2-70"), stainless("A4-80")];
const BUTTON = [steel("10.9"), steel("12.9"), steel("8.8"), stainless("A2-70"), stainless("A4-70")];
const HEX = [
  steel("8.8"),
  steel("10.9"),
  steel("12.9"),
  stainless("A2-70"),
  stainless("A4-80"),
  BRASS,
  NYLON,
];
const FLANGE = [steel("8.8"), steel("10.9"), stainless("A2-70")];
const TORX = [steel("4.8"), steel("8.8"), stainless("A2-70"), stainless("A4-70")];
const MACHINE = [steel("4.8"), stainless("A2-70"), stainless("A4-70"), BRASS, NYLON];
const SET = [steel("45H"), stainless("A2-21H"), stainless("A4-21H"), BRASS];
const NUT = [
  steel("8"),
  steel("10"),
  steel("12"),
  stainless("A2-70"),
  stainless("A4-80"),
  BRASS,
  NYLON,
];
const HIGH_NUT = [steel("10"), steel("12"), stainless("A2-70"), stainless("A4-80")];
const THIN_NUT = [steel("04"), steel("05"), stainless("A2-035"), stainless("A4-035"), BRASS];
const HARD_WASHER = [steel("200 HV"), steel("300 HV"), ...A2_A4];
const WASHER = [...HARD_WASHER, BRASS, NYLON];
const SOFT_WASHER = [steel("100 HV"), ...A2_A4];
const INCH_SOCKET = [steel("ASTM A574", "Alloy steel"), stainless("18-8"), stainless("316")];
const INCH_HEADED = [steel("ASTM F835", "Alloy steel"), stainless("18-8"), stainless("316")];
const INCH_SET = [steel("ASTM F912", "Alloy steel"), stainless("18-8"), stainless("316"), BRASS];
const INCH_CARRIAGE = [
  steel("Grade 2"),
  steel("Grade 5"),
  steel("Grade 8"),
  stainless("18-8"),
  stainless("316"),
];
const INCH_MACHINE = [steel(null), stainless("18-8"), stainless("316"), BRASS, NYLON];
// The grades of SAE J429 for bolts and J995 for nuts. Grade 5 is the match of class 8.
const INCH_GRADED = [
  steel("Grade 5"),
  steel("Grade 8"),
  steel("Grade 2"),
  stainless("18-8"),
  stainless("316"),
  BRASS,
];
/** Hardened is ASTM F436's 38 HRC and up. */
const INCH_WASHER = [
  steel("unhardened"),
  steel("hardened"),
  stainless("18-8"),
  stainless("316"),
  BRASS,
  NYLON,
];
const RING = [SPRING, stainless("1.4122")];

/** The pitch a bare `M8` means; the tables have fine pitches of these sizes alone. */
const COARSE: Readonly<Record<string, string>> = {
  M8: "1.25",
  M10: "1.5",
  M12: "1.75",
  M14: "2",
  M16: "2",
  M20: "2.5",
};
const threadLabel = (id: string) => {
  const [thread = id, pitch] = id.split("-");
  const coarse = COARSE[thread];
  return coarse === undefined || pitch === undefined || coarse === pitch
    ? thread
    : `${thread} × ${pitch}`;
};
/** `M3-0.5-4.0Voron` is M3 × 4 Voron, and `M2-0.4-Short` M2 short. */
const insertLabel = (id: string) => {
  const [thread, , height = ""] = id.split("-");
  const [, long, style] = /^([\d.]*)(.*)$/.exec(height)!;
  return [thread, ...(long === "" ? [] : [`× ${Number(long)}`]), style]
    .filter(Boolean)
    .join(" ")
    .replace(/ (?:Short|Standard)$/, (word) => word.toLowerCase());
};
const sizeLabel = (shape: Shape, id: string, fields: ReadonlyArray<string>) => {
  if (shape === "bearing") return `${fields[0]} (${id.slice(1).replaceAll("-", " × ")} mm)`;
  if (shape === "seal") return `${id} (${fields[0]} × ${fields[1]} mm)`;
  if (shape === "ring") return `${id} mm`;
  if (shape === "insert") return insertLabel(id);
  if (id.startsWith("M")) return threadLabel(id);
  return id.includes("-") || id.startsWith("#") ? id : `${id} in`;
};

function standard(
  shape: Shape,
  type: string,
  noun: string,
  label: string,
  source: `${string}/${string}`,
  materials: ReadonlyArray<HardwareMaterial>,
): HardwareStandard {
  const listed = HARDWARE_TABLES[source]!;
  const lengths = listed.lengths?.split(" ").map(Number) ?? [];
  const [className = "", table = ""] = source.split("/");
  return {
    id: label.toLowerCase().replace(/[^a-z0-9.]+/g, "-"),
    type,
    noun,
    label,
    shape,
    inch: table.startsWith("asme"),
    className,
    table,
    materials,
    sizes: listed.sizes.split("|").map((row) => {
      const [id = "", ...fields] = row.split(":");
      const [first, second] = fields.map(Number);
      return {
        id,
        label: sizeLabel(shape, id, fields),
        lengths: lengths.filter((length) => length >= first! && length <= second!),
        grams: shape === "bearing" ? second! : shape === "ring" ? first! : null,
        inch: null,
        screw: null,
      };
    }),
  };
}

const inchStandard = (
  shape: "nut" | "washer",
  type: string,
  noun: string,
  label: string,
  sizes: ReadonlyArray<InchHardware>,
  materials: ReadonlyArray<HardwareMaterial>,
): HardwareStandard => ({
  id: label.toLowerCase().replace(/[^a-z0-9.]+/g, "-"),
  type,
  noun,
  label,
  shape,
  inch: true,
  className: "",
  table: "",
  materials,
  sizes: sizes.map((inch) => ({
    id: inch.id,
    label: sizeLabel(shape, inch.id, []),
    lengths: [],
    grams: null,
    inch,
    screw: null,
  })),
});

/** In inches; each size is offered those between its shortest and longest. */
const INCH_LENGTHS = [
  0.125, 0.1875, 0.25, 0.3125, 0.375, 0.4375, 0.5, 0.625, 0.75, 0.875, 1, 1.25, 1.5, 1.75, 2, 2.25,
  2.5, 2.75, 3, 3.25, 3.5, 3.75, 4, 4.25, 4.5, 4.75, 5, 5.25, 5.5, 5.75, 6, 6.5, 7, 7.5, 8, 8.5, 9,
  9.5, 10, 11, 12,
];

const inchScrews = (
  type: string,
  noun: string,
  label: string,
  screws: ReadonlyArray<InchScrew>,
  materials: ReadonlyArray<HardwareMaterial>,
): HardwareStandard => ({
  id: label.toLowerCase().replace(/[^a-z0-9.]+/g, "-"),
  type,
  noun,
  label,
  shape: "screw",
  inch: true,
  className: "",
  table: "",
  materials,
  sizes: screws.map((screw) => ({
    id: screw.id,
    label: screw.id,
    lengths: INCH_LENGTHS.filter((each) => each >= screw.shortest && each <= screw.longest),
    grams: null,
    inch: null,
    screw,
  })),
});

const CAP = "Socket head cap screws";
const BUTTONS = "Button head screws";
const HEXES = "Hex head screws";
const FLANGES = "Hex flange screws";
const SUNK = "Countersunk screws";
const RAISED = "Raised countersunk screws";
const PAN = "Pan head screws";
const CHEESE = "Cheese head screws";
const SETS = "Set screws";
const NUTS = "Hex nuts";
const INSERTS = "Heat-set inserts";
const WASHERS = "Plain washers";
const LOCK = "Lock washers";
const BEARINGS = "Ball bearings";
const RINGS = "Retaining rings";

export const HARDWARE: ReadonlyArray<HardwareStandard> = [
  standard("screw", CAP, "socket head cap screw", "ISO 4762", "SocketHeadCapScrew/iso4762", SOCKET),
  standard(
    "screw",
    CAP,
    "socket head cap screw",
    "ASME B18.3",
    "SocketHeadCapScrew/asme_b18.3",
    INCH_SOCKET,
  ),
  standard(
    "screw",
    BUTTONS,
    "button head screw",
    "ISO 7380-1",
    "ButtonHeadScrew/iso7380_1",
    BUTTON,
  ),
  standard(
    "screw",
    BUTTONS,
    "button head screw with collar",
    "ISO 7380-2",
    "ButtonHeadWithCollarScrew/iso7380_2",
    BUTTON,
  ),
  inchScrews(
    BUTTONS,
    "button head screw",
    "ASME B18.3 button head",
    BUTTON_HEAD_SCREWS,
    INCH_HEADED,
  ),
  standard("screw", HEXES, "hex head screw, full thread", "ISO 4017", "HexHeadScrew/iso4017", HEX),
  standard("screw", HEXES, "hex head screw, part thread", "ISO 4014", "HexHeadScrew/iso4014", HEX),
  standard("screw", HEXES, "hex head screw, part thread", "DIN 931", "HexHeadScrew/din931", HEX),
  inchScrews(HEXES, "hex cap screw", "ASME B18.2.1", HEX_CAP_SCREWS, INCH_GRADED),
  standard(
    "screw",
    FLANGES,
    "hex flange screw",
    "EN 1662",
    "HexHeadWithFlangeScrew/din1662",
    FLANGE,
  ),
  standard(
    "screw",
    FLANGES,
    "hex flange screw, heavy series",
    "EN 1665",
    "HexHeadWithFlangeScrew/din1665",
    FLANGE,
  ),
  standard(
    "screw",
    SUNK,
    "hex socket countersunk screw",
    "ISO 10642",
    "CounterSunkScrew/iso10642",
    BUTTON,
  ),
  standard("screw", SUNK, "Torx countersunk screw", "ISO 14581", "CounterSunkScrew/iso14581", TORX),
  standard(
    "screw",
    SUNK,
    "Torx countersunk screw, high head",
    "ISO 14582",
    "CounterSunkScrew/iso14582",
    TORX,
  ),
  standard(
    "screw",
    SUNK,
    "slotted countersunk screw",
    "ISO 2009",
    "CounterSunkScrew/iso2009",
    MACHINE,
  ),
  standard(
    "screw",
    SUNK,
    "cross recess countersunk screw",
    "ISO 7046",
    "CounterSunkScrew/iso7046",
    MACHINE,
  ),
  inchScrews(
    SUNK,
    "hex socket countersunk screw, 82°",
    "ASME B18.3 flat head",
    FLAT_HEAD_SCREWS,
    INCH_HEADED,
  ),
  standard(
    "screw",
    RAISED,
    "Torx raised countersunk screw",
    "ISO 14584",
    "RaisedCounterSunkOvalHeadScrew/iso14584",
    TORX,
  ),
  standard(
    "screw",
    RAISED,
    "slotted raised countersunk screw",
    "ISO 2010",
    "RaisedCounterSunkOvalHeadScrew/iso2010",
    MACHINE,
  ),
  standard(
    "screw",
    RAISED,
    "cross recess raised countersunk screw",
    "ISO 7047",
    "RaisedCounterSunkOvalHeadScrew/iso7047",
    MACHINE,
  ),
  standard(
    "screw",
    PAN,
    "cross recess pan head screw",
    "ISO 7045",
    "RaisedCheeseHeadScrew/iso7045",
    MACHINE,
  ),
  standard("screw", PAN, "Torx pan head screw", "ISO 14583", "PanHeadScrew/iso14583", TORX),
  standard("screw", PAN, "slotted pan head screw", "ISO 1580", "PanHeadScrew/iso1580", MACHINE),
  standard(
    "screw",
    PAN,
    "pan head screw with collar",
    "DIN 967",
    "PanHeadWithCollarScrew/din967",
    MACHINE,
  ),
  standard(
    "screw",
    PAN,
    "pan head screw",
    "ASME B18.6.3",
    "PanHeadScrew/asme_b_18.6.3",
    INCH_MACHINE,
  ),
  standard(
    "screw",
    CHEESE,
    "Torx cheese head screw",
    "ISO 14580",
    "CheeseHeadScrew/iso14580",
    TORX,
  ),
  standard(
    "screw",
    CHEESE,
    "slotted cheese head screw",
    "ISO 1207",
    "CheeseHeadScrew/iso1207",
    MACHINE,
  ),
  standard(
    "screw",
    CHEESE,
    "cross recess cheese head screw",
    "ISO 7048",
    "CheeseHeadScrew/iso7048",
    MACHINE,
  ),
  standard("screw", SETS, "hex socket set screw", "ISO 4026", "SetScrew/iso4026", SET),
  inchScrews(SETS, "cup point set screw", "ASME B18.3 set screw", SET_SCREWS, INCH_SET),
  inchScrews("Carriage bolts", "carriage bolt", "ASME B18.5", CARRIAGE_BOLTS, INCH_CARRIAGE),
  standard("screw", "Shoulder screws", "shoulder screw", "ISO 7379", "ShoulderScrew/iso7379", [
    steel("12.9"),
    stainless("A2"),
  ]),
  standard("nut", NUTS, "hex nut", "ISO 4032", "HexNut/iso4032", NUT),
  standard("nut", NUTS, "high hex nut", "ISO 4033", "HexNut/iso4033", HIGH_NUT),
  standard("nut", NUTS, "thin hex nut", "ISO 4035", "HexNut/iso4035", THIN_NUT),
  standard("nut", NUTS, "thin hex nut, unchamfered", "ISO 4036", "UnchamferedHexagonNut/iso4036", [
    steel(null),
    stainless("A2"),
    BRASS,
  ]),
  inchStandard("nut", NUTS, "hex nut", "ASME B18.2.2", HEX_NUTS, INCH_GRADED),
  inchStandard("nut", NUTS, "hex jam nut", "ASME B18.2.2 jam", JAM_NUTS, INCH_GRADED),
  inchStandard(
    "nut",
    NUTS,
    "machine screw nut",
    "ASME B18.2.2 machine screw",
    MACHINE_SCREW_NUTS,
    INCH_MACHINE,
  ),
  // bd_warehouse names this table after a screw's standard, DIN 1665; its sizes are DIN 6923's.
  standard("nut", "Flange nuts", "hex flange nut", "DIN 6923", "HexNutWithFlange/din1665", [
    steel("8"),
    steel("10"),
    stainless("A2-70"),
  ]),
  standard("nut", "Cap nuts", "domed cap nut", "DIN 1587", "DomedCapNut/din1587", [
    steel("6"),
    ...A2_A4,
    BRASS,
  ]),
  standard("nut", "Square nuts", "square nut", "DIN 557", "SquareNut/din557", [
    steel("5"),
    stainless("A2"),
  ]),
  standard("insert", INSERTS, "heat-set insert", "ruthex", "HeatSetNut/ruthex", [BRASS]),
  standard("insert", INSERTS, "heat-set insert", "CNC Kitchen", "HeatSetNut/CNCKitchen", [BRASS]),
  standard("insert", INSERTS, "heat-set insert", "Hilitchi", "HeatSetNut/Hilitchi", [BRASS]),
  standard("insert", INSERTS, "heat-set insert", "McMaster-Carr", "HeatSetNut/McMaster-Carr", [
    BRASS,
  ]),
  standard("washer", WASHERS, "plain washer", "ISO 7089", "PlainWasher/iso7089", WASHER),
  standard(
    "washer",
    WASHERS,
    "chamfered washer",
    "ISO 7090",
    "ChamferedWasher/iso7090",
    HARD_WASHER,
  ),
  standard(
    "washer",
    WASHERS,
    "plain washer, product grade C",
    "ISO 7091",
    "PlainWasher/iso7091",
    SOFT_WASHER,
  ),
  standard("washer", WASHERS, "small washer", "ISO 7092", "CheeseHeadWasher/iso7092", WASHER),
  standard("washer", WASHERS, "large washer", "ISO 7093", "PlainWasher/iso7093", WASHER),
  standard("washer", WASHERS, "extra large washer", "ISO 7094", "PlainWasher/iso7094", SOFT_WASHER),
  inchStandard("washer", WASHERS, "plain washer", "ASME B18.21.1 SAE", SAE_WASHERS, INCH_WASHER),
  inchStandard("washer", WASHERS, "plain washer", "ASME B18.21.1 USS", USS_WASHERS, INCH_WASHER),
  standard(
    "washer",
    LOCK,
    "internal tooth lock washer",
    "DIN 6797",
    "InternalToothLockWasher/din6797",
    [SPRING, stainless("A2")],
  ),
  standard(
    "washer",
    LOCK,
    "internal tooth lock washer",
    "ASME B18.21.1",
    "InternalToothLockWasher/asme_b18.21.1",
    [SPRING, stainless("18-8")],
  ),
  standard(
    "bearing",
    BEARINGS,
    "ball bearing",
    "Shielded or sealed",
    "SingleRowCappedDeepGrooveBallBearing/SKT",
    [],
  ),
  standard("bearing", BEARINGS, "ball bearing", "Open", "SingleRowDeepGrooveBallBearing/SKT", []),
  standard("ring", RINGS, "external retaining ring", "DIN 471", "ExternalSnapRing/", RING),
  standard("ring", RINGS, "internal retaining ring", "DIN 472", "InternalSnapRing/", RING),
  standard("seal", "O-rings", "O-ring", "ISO 3601", "ORing/iso3601", [
    seal("NBR", "70"),
    seal("FKM", "75"),
    seal("EPDM", "70"),
    seal("Silicone", "70"),
  ]),
];

/** The headings hardware is found under, in order. */
export const HARDWARE_TYPES: ReadonlyArray<string> = [...new Set(HARDWARE.map(({ type }) => type))];

/** 1.25 inches as a drawing writes it, `1 1/4 in`, and 8 as `8 mm`. */
export function lengthLabel(length: number, inch: boolean): string {
  if (!inch) return `${length} mm`;
  const sixteenths = Math.round(length * 16);
  const whole = Math.floor(sixteenths / 16);
  let [over, under] = [sixteenths % 16, 16];
  while (over > 0 && over % 2 === 0) [over, under] = [over / 2, under / 2];
  return `${[...(whole === 0 ? [] : [whole]), ...(over === 0 ? [] : [`${over}/${under}`])].join(" ")} in`;
}

export const materialLabel = ({ material, grade }: HardwareMaterial): string =>
  grade === null ? material : `${material} ${grade}`;

export interface HardwareItem {
  readonly spec: StudioHardwareSpec;
  readonly standard: HardwareStandard;
  readonly size: HardwareSize;
  readonly material: HardwareMaterial | null;
  readonly name: string;
}

/** The standard, size, length and grade first: what tells two apart, and what a drawing calls it by. */
function nameOf(
  { label, noun, shape, inch }: HardwareStandard,
  size: HardwareSize,
  length: number | null,
  material: HardwareMaterial | null,
): string {
  if (shape === "bearing") {
    const [designation = "", bore] = size.label.replace(")", "").split(" (");
    const closed = /R[SZ]/.test(designation) ? "sealed " : /Z/.test(designation) ? "shielded " : "";
    return `${designation} ${closed}${noun}, ${bore}`;
  }
  const long = length === null ? "" : ` × ${inch ? lengthLabel(length, true) : length}`;
  // Brass is a word; NBR is not.
  const said =
    material === null
      ? ""
      : `, ${materialLabel(material).replace(/^[A-Z](?=[a-z])/, (first) => first.toLowerCase())}`;
  return `${label} ${size.label}${long}${said}, ${noun}`;
}

const bare = (value: string) =>
  value
    .toLowerCase()
    .replaceAll("×", "x")
    .replace(/[^a-z0-9.#/]/g, "");

/**
 * What a specification names, reading the words a person or an agent writes ("ISO 4762", "M3",
 * "A2-70") as the catalog's own; or why there is no such thing, with what there is instead.
 */
export function findHardware(
  wanted: Omit<StudioHardwareSpec, "material" | "length"> & {
    readonly length?: number | null | undefined;
    readonly material?: string | null | undefined;
  },
): HardwareItem | { readonly problem: string } {
  const found = HARDWARE.find(({ id, label }) =>
    [bare(id), bare(label)].includes(bare(wanted.standard)),
  );
  if (found === undefined)
    return {
      problem: `There is no ${wanted.standard}. Standards: ${HARDWARE.map(({ id }) => id).join(", ")}.`,
    };
  const { label, sizes, materials, inch } = found;
  const asked = bare(wanted.size);
  const size =
    sizes.find(({ id }) => bare(id) === asked) ??
    sizes.find((each) => [each.label, each.label.split(" (")[0]!].map(bare).includes(asked)) ??
    // A 10-32 is the numbered size; 1-8 is found above, as the inch it is.
    sizes.find(({ id }) => bare(id) === `#${asked}`);
  if (size === undefined)
    return {
      problem: `${label} has no size ${wanted.size}. Sizes: ${sizes.map((each) => each.label).join(", ")}.`,
    };
  const length = size.lengths.length === 0 ? null : (wanted.length ?? null);
  if (size.lengths.length > 0 && (length === null || !size.lengths.includes(length)))
    return {
      problem: `${label} ${size.label} ${length === null ? "requires a length" : `has no length ${length}`}. Lengths in ${inch ? "inches" : "mm"}: ${size.lengths.join(", ")}.`,
    };
  const named = wanted.material ?? null;
  const material =
    named === null || materials.length === 0
      ? (materials[0] ?? null)
      : materials.find((each) =>
          [each.id, materialLabel(each), each.grade ?? each.material]
            .map(bare)
            .includes(bare(named)),
        );
  if (material === undefined)
    return {
      problem: `${label} is not offered in ${named}. Materials: ${materials.map(materialLabel).join(", ")}.`,
    };
  return {
    spec: { standard: found.id, size: size.id, length, material: material?.id ?? null },
    standard: found,
    size,
    material,
    name: nameOf(found, size, length, material),
  };
}

export const sameHardware = (a: StudioHardwareSpec, b: StudioHardwareSpec): boolean =>
  a.standard === b.standard &&
  a.size === b.size &&
  a.length === b.length &&
  a.material === b.material;
