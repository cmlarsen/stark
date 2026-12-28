/**
 * Inch bolts, nuts and plain washers, in inches, which bd_warehouse has no tables of. A row is here only when
 * two published tables of the standard agree on it; each list names its own, read on 2026-12-28.
 */
export interface InchHardware {
  readonly id: string;
  /** Across a nut's flats, or a washer's outside diameter. */
  readonly across: number;
  /** A nut's thread, at its major diameter, or a washer's hole. */
  readonly bore: number;
  readonly thickness: number;
  /** Threads per inch; null for a washer. */
  readonly threads: number | null;
}

/** ASME B1.1's coarse and fine series, in threads per inch. */
const THREADS: Readonly<Record<string, ReadonlyArray<number>>> = {
  "#0": [80],
  "#1": [64, 72],
  "#2": [56, 64],
  "#3": [48, 56],
  "#4": [40, 48],
  "#5": [40, 44],
  "#6": [32, 40],
  "#8": [32, 36],
  "#10": [24, 32],
  "#12": [24, 28],
  "1/4": [20, 28],
  "5/16": [18, 24],
  "3/8": [16, 24],
  "7/16": [14, 20],
  "1/2": [13, 20],
  "9/16": [12, 18],
  "5/8": [11, 18],
  "3/4": [10, 16],
  "7/8": [9, 14],
  "1": [8, 12],
  "1 1/8": [7, 12],
  "1 1/4": [7, 12],
  "1 3/8": [6, 12],
  "1 1/2": [6, 12],
};

/** `#10` is 0.190 in, a number's 0.060 and 0.013 for each after it, and `1 1/4` is 1.25. */
const diameter = (size: string): number =>
  size.startsWith("#")
    ? Number((0.06 + 0.013 * Number(size.slice(1))).toFixed(3))
    : size
        .split(" ")
        .map((part) => part.split("/").map(Number))
        .reduce((sum, [over = 0, under = 1]) => sum + over / under, 0);

type Row = readonly [size: string, across: number, thickness: number];

/** Rows of the largest width and thickness the standard allows, as bd_warehouse's metric nuts are. */
const nuts = (rows: ReadonlyArray<Row>): ReadonlyArray<InchHardware> =>
  rows.flatMap(([size, across, thickness]) =>
    THREADS[size]!.map((threads) => ({
      id: `${size}-${threads}`,
      across,
      bore: diameter(size),
      thickness,
      threads,
    })),
  );

/** Rows of the basic outside diameter, hole and thickness. */
const washers = (
  rows: ReadonlyArray<readonly [size: string, across: number, bore: number, thickness: number]>,
): ReadonlyArray<InchHardware> =>
  rows.map(([id, across, bore, thickness]) => ({ id, across, bore, thickness, threads: null }));

/** Fastener Superstore, AFT Fasteners, amesweb.info. */
export const HEX_NUTS = nuts([
  ["1/4", 0.438, 0.226],
  ["5/16", 0.5, 0.273],
  ["3/8", 0.562, 0.337],
  ["7/16", 0.688, 0.385],
  ["1/2", 0.75, 0.448],
  ["9/16", 0.875, 0.496],
  ["5/8", 0.938, 0.559],
  ["3/4", 1.125, 0.665],
  ["7/8", 1.312, 0.776],
  ["1", 1.5, 0.887],
  ["1 1/8", 1.688, 0.999],
  ["1 1/4", 1.875, 1.094],
  ["1 3/8", 2.062, 1.206],
  ["1 1/2", 2.25, 1.317],
]);

/** Fastener Superstore, amesweb.info. */
export const JAM_NUTS = nuts([
  ["1/4", 0.438, 0.163],
  ["5/16", 0.5, 0.195],
  ["3/8", 0.562, 0.227],
  ["7/16", 0.688, 0.26],
  ["1/2", 0.75, 0.323],
  ["9/16", 0.875, 0.324],
  ["5/8", 0.938, 0.387],
  ["3/4", 1.125, 0.446],
  ["7/8", 1.312, 0.51],
  ["1", 1.5, 0.575],
  ["1 1/8", 1.688, 0.639],
  ["1 1/4", 1.875, 0.751],
  ["1 3/8", 2.062, 0.815],
  ["1 1/2", 2.25, 0.88],
]);

/** Fastener Superstore, amesweb.info: under B18.6.3, the standard that had them before B18.2.2. */
export const MACHINE_SCREW_NUTS = nuts([
  ["#0", 0.156, 0.05],
  ["#1", 0.156, 0.05],
  ["#2", 0.188, 0.066],
  ["#3", 0.188, 0.066],
  ["#4", 0.25, 0.098],
  ["#5", 0.312, 0.114],
  ["#6", 0.312, 0.114],
  ["#8", 0.344, 0.13],
  ["#10", 0.375, 0.13],
  ["#12", 0.438, 0.161],
  ["1/4", 0.438, 0.193],
  ["5/16", 0.562, 0.225],
  ["3/8", 0.625, 0.257],
]);

/**
 * Type A narrow; the one series below 1/4 is sold as SAE. Brighton-Best, amesweb.info. Fastener
 * Superstore's sheet has other limits for the 3/8 hole and the 1-3/8 and 1-1/2 thickness.
 */
export const SAE_WASHERS = washers([
  ["#2", 0.25, 0.094, 0.02],
  ["#4", 0.312, 0.125, 0.032],
  ["#6", 0.375, 0.156, 0.049],
  ["#8", 0.438, 0.188, 0.049],
  ["#10", 0.5, 0.219, 0.049],
  ["#12", 0.562, 0.25, 0.065],
  ["1/4", 0.625, 0.281, 0.065],
  ["5/16", 0.688, 0.344, 0.065],
  ["3/8", 0.812, 0.406, 0.065],
  ["7/16", 0.922, 0.469, 0.065],
  ["1/2", 1.062, 0.531, 0.095],
  ["9/16", 1.156, 0.594, 0.095],
  ["5/8", 1.312, 0.656, 0.095],
  ["3/4", 1.469, 0.812, 0.134],
  ["7/8", 1.75, 0.938, 0.134],
  ["1", 2, 1.062, 0.134],
  ["1 1/8", 2.25, 1.25, 0.134],
  ["1 1/4", 2.5, 1.375, 0.165],
  ["1 3/8", 2.75, 1.5, 0.165],
  ["1 1/2", 3, 1.625, 0.165],
]);

/** Type A wide. Brighton-Best, Fastener Superstore. */
export const USS_WASHERS = washers([
  ["1/4", 0.734, 0.312, 0.065],
  ["5/16", 0.875, 0.375, 0.083],
  ["3/8", 1, 0.438, 0.083],
  ["7/16", 1.25, 0.5, 0.083],
  ["1/2", 1.375, 0.562, 0.109],
  ["9/16", 1.469, 0.625, 0.109],
  ["5/8", 1.75, 0.688, 0.134],
  ["3/4", 2, 0.812, 0.148],
  ["7/8", 2.25, 0.938, 0.165],
  ["1", 2.5, 1.062, 0.165],
  ["1 1/8", 2.75, 1.25, 0.165],
  ["1 1/4", 3, 1.375, 0.165],
  ["1 3/8", 3.25, 1.5, 0.18],
  ["1 1/2", 3.5, 1.625, 0.18],
]);

export interface InchScrew {
  readonly id: string;
  /** What bd_warehouse is to draw: one of its own screws, or a carriage bolt, which it has none of. */
  readonly shape: "hex" | "button" | "flat" | "set" | "carriage";
  /** The sizes bd_warehouse asks of that shape, by its names for them. */
  readonly row: Readonly<Record<string, number>>;
  /** The usual length of thread up to 6 in; a longer bolt has 1/4 in more. */
  readonly thread: number;
  /** One up to this long is threaded all the way. */
  readonly threadedTo: number;
  readonly shortest: number;
  readonly longest: number;
}

/** The thread on a screw this long, in inches. A carriage bolt has none on its square neck. */
export const screwThread = ({ thread, threadedTo, row }: InchScrew, length: number): number =>
  length <= threadedTo ? length - (row.neck ?? 0) : length > 6 ? thread + 0.25 : thread;

const screws = (
  size: string,
  threads: ReadonlyArray<number>,
  screw: Omit<InchScrew, "id">,
): ReadonlyArray<InchScrew> => threads.map((each) => ({ id: `${size}-${each}`, ...screw }));

/**
 * Hex cap screws at their basic width and head height, as bd_warehouse's metric ones are. Tanner Bolt,
 * amesweb.info, Richelieu. FreeCAD's table is of the standard's hex bolts (A307), whose head is taller.
 */
export const HEX_CAP_SCREWS = (
  [
    ["1/4", 7 / 16, 5 / 32],
    ["5/16", 1 / 2, 13 / 64],
    ["3/8", 9 / 16, 15 / 64],
    ["7/16", 5 / 8, 9 / 32],
    ["1/2", 3 / 4, 5 / 16],
    ["9/16", 13 / 16, 23 / 64],
    ["5/8", 15 / 16, 25 / 64],
    ["3/4", 1.125, 15 / 32],
    ["7/8", 1.3125, 35 / 64],
    ["1", 1.5, 39 / 64],
    ["1 1/8", 1.6875, 11 / 16],
    ["1 1/4", 1.875, 25 / 32],
    ["1 3/8", 2.0625, 27 / 32],
    ["1 1/2", 2.25, 15 / 16],
  ] satisfies ReadonlyArray<Row>
).flatMap(([size, s, k]) => {
  const thread = 2 * diameter(size) + 0.25;
  return screws(size, THREADS[size]!, {
    shape: "hex",
    row: { s, k },
    thread,
    // Five coarse threads run out into the shank, and half as many again are left under the head.
    threadedTo: thread + 7.5 / THREADS[size]![0]!,
    shortest: diameter(size),
    longest: 12,
  });
});

/**
 * Button heads at their largest, and the longest length the standard lists, threaded to the head.
 * Tanner Bolt, Misumi, fasten.it, which disagree on a #1. No table has the dome's curve: it is drawn as
 * a sphere, flat on top as wide as the thread, as bd_warehouse's metric ones are.
 */
export const BUTTON_HEAD_SCREWS = (
  [
    ["#2", 0.164, 0.046, 0.05, 0.028, 0.5],
    ["#3", 0.188, 0.052, 1 / 16, 0.035, 0.5],
    ["#4", 0.213, 0.059, 1 / 16, 0.035, 0.5],
    ["#5", 0.238, 0.066, 5 / 64, 0.044, 0.5],
    ["#6", 0.262, 0.073, 5 / 64, 0.044, 0.625],
    ["#8", 0.312, 0.087, 3 / 32, 0.052, 0.75],
    ["#10", 0.361, 0.101, 1 / 8, 0.07, 1],
    ["1/4", 0.437, 0.132, 5 / 32, 0.087, 1],
    ["5/16", 0.547, 0.166, 3 / 16, 0.105, 1],
    ["3/8", 0.656, 0.199, 7 / 32, 0.122, 1.25],
    ["1/2", 0.875, 0.265, 5 / 16, 0.175, 2],
    ["5/8", 1, 0.331, 3 / 8, 0.21, 2],
  ] as const
).flatMap(([size, dk, k, s, t, longest]) => {
  const dl = diameter(size);
  const centre = ((dl / 2) ** 2 + k ** 2 - (dk / 2) ** 2) / (2 * k);
  return screws(size, THREADS[size]!, {
    shape: "button",
    row: { dk, dl, k, s, t, rf: Math.hypot(dk / 2, centre) },
    thread: longest,
    threadedTo: longest,
    shortest: dl,
    longest,
  });
});

/**
 * Flat heads from the sharp diameter and its height, the largest a countersink has to take; bd_warehouse
 * rounds the edge, within the standard's limits. `partly` is the shortest with a plain shank. Tanner
 * Bolt, SC Fastening, fasten.it.
 */
export const FLAT_HEAD_SCREWS = (
  [
    ["#4", 0.255, 0.083, 1 / 16, 0.055, 1.25],
    ["#5", 0.281, 0.09, 5 / 64, 0.061, 1.25],
    ["#6", 0.307, 0.097, 5 / 64, 0.066, 1.25],
    ["#8", 0.359, 0.112, 3 / 32, 0.076, 1.25],
    ["#10", 0.411, 0.127, 1 / 8, 0.087, 1.5],
    ["1/4", 0.531, 0.161, 5 / 32, 0.111, 1.75],
    ["5/16", 0.656, 0.198, 3 / 16, 0.135, 2],
    ["3/8", 0.781, 0.234, 7 / 32, 0.159, 2.25],
    ["7/16", 0.844, 0.234, 1 / 4, 0.159, 2.5],
    ["1/2", 0.938, 0.251, 5 / 16, 0.172, 2.5],
    ["5/8", 1.188, 0.324, 3 / 8, 0.22, 3.5],
    ["3/4", 1.438, 0.396, 1 / 2, 0.22, 3.5],
  ] as const
).flatMap(([size, dk, k, s, t, partly]) =>
  screws(size, THREADS[size]!, {
    shape: "flat",
    row: { dk, k, s, t },
    // 2D + 1/2, which the standard rounds up to an eighth: 0.75 for a #4 to #6, 0.875 for a #8 and #10.
    thread: Math.ceil((2 * diameter(size) + 0.5) * 8 - 0.3) / 8,
    threadedTo: partly - 0.125,
    shortest: Math.max(diameter(size), 2 * k),
    longest: 6,
  }),
);

/**
 * Cup point set screws, from the shortest that has room for the whole socket. `cup` is its largest
 * diameter. Tanner Bolt, Brighton-Best, AFT Fasteners.
 */
export const SET_SCREWS = (
  [
    ["#0", 0.028, 0.05, 0.033, 0.125, 1.5],
    ["#1", 0.035, 0.06, 0.04, 0.125, 1.5],
    ["#2", 0.035, 0.06, 0.047, 0.125, 2.5],
    ["#3", 0.05, 0.07, 0.054, 0.1875, 2.5],
    ["#4", 0.05, 0.07, 0.061, 0.1875, 4],
    ["#5", 1 / 16, 0.08, 0.067, 0.1875, 4],
    ["#6", 1 / 16, 0.08, 0.074, 0.1875, 4],
    ["#8", 5 / 64, 0.09, 0.087, 0.1875, 4],
    ["#10", 3 / 32, 0.1, 0.102, 0.1875, 4],
    ["1/4", 1 / 8, 0.125, 0.132, 0.25, 4],
    ["5/16", 5 / 32, 0.156, 0.172, 0.3125, 4],
    ["3/8", 3 / 16, 0.188, 0.212, 0.375, 4],
    ["7/16", 7 / 32, 0.219, 0.252, 0.4375, 4],
    ["1/2", 1 / 4, 0.25, 0.291, 0.5, 4],
    ["5/8", 5 / 16, 0.312, 0.371, 0.625, 4],
    ["3/4", 3 / 8, 0.375, 0.45, 0.75, 4],
    ["7/8", 1 / 2, 0.5, 0.53, 0.875, 4],
    ["1", 9 / 16, 0.562, 0.609, 1, 4],
  ] as const
).flatMap(([size, s, t, cup, shortest, longest]) =>
  screws(size, THREADS[size]!, {
    shape: "set",
    row: { s, t, cup },
    thread: longest,
    threadedTo: longest,
    shortest,
    longest,
  }),
);

/** Carriage bolts at their largest head and neck, in coarse threads. Tanner Bolt, AFT Fasteners. */
export const CARRIAGE_BOLTS = (
  [
    ["#10", 0.469, 0.114, 0.199, 0.125],
    ["1/4", 0.594, 0.145, 0.26, 0.156],
    ["5/16", 0.719, 0.176, 0.324, 0.187],
    ["3/8", 0.844, 0.208, 0.388, 0.219],
    ["7/16", 0.969, 0.239, 0.452, 0.25],
    ["1/2", 1.094, 0.27, 0.515, 0.281],
    ["5/8", 1.344, 0.344, 0.642, 0.344],
    ["3/4", 1.594, 0.406, 0.768, 0.406],
  ] as const
).flatMap(([size, dk, k, square, neck]) => {
  const thread = 2 * diameter(size) + 0.25;
  return screws(size, THREADS[size]!.slice(0, 1), {
    shape: "carriage",
    row: { dk, k, square, neck },
    thread,
    threadedTo: thread + neck,
    shortest: Math.max(0.5, 2 * neck),
    longest: 12,
  });
});
