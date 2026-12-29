import { expect, it } from "vite-plus/test";

import { findHardware, HARDWARE, lengthLabel } from "./studioHardware.ts";
import {
  CARRIAGE_BOLTS,
  FLAT_HEAD_SCREWS,
  HEX_CAP_SCREWS,
  screwThread,
} from "./studioHardwareInch.ts";

const found = (standard: string, size: string, length?: number, material?: string) => {
  const item = findHardware({ standard, size, length, material });
  return "problem" in item ? item.problem : item.name;
};

it("offers every size with a length to choose, and each specification under one name", () => {
  const names = HARDWARE.flatMap((standard) =>
    standard.sizes.map((size) => {
      if (standard.shape === "screw") expect(size.lengths, size.id).not.toEqual([]);
      return found(standard.id, size.id, size.lengths[0]);
    }),
  );
  expect(new Set(names).size).toBe(names.length);
});

it.each([
  ["ISO 4762", "M3", 8, undefined, "ISO 4762 M3 × 8, steel 12.9, socket head cap screw"],
  [
    "iso4762",
    "M3-0.5",
    8,
    "a2-70",
    "ISO 4762 M3 × 8, stainless steel A2-70, socket head cap screw",
  ],
  // The table's own list starts at 3/4 in, where the thread stops short of the head.
  [
    "asme b18.3",
    "#4-40",
    0.5,
    "316",
    "ASME B18.3 #4-40 × 1/2 in, stainless steel 316, socket head cap screw",
  ],
  // bd_warehouse has 16 to 100 here, M10's row.
  ["iso-4762", "M20", 200, "8.8", "ISO 4762 M20 × 200, steel 8.8, socket head cap screw"],
  ["DIN 6923", "M8x1", undefined, "10", "DIN 6923 M8 × 1, steel 10, hex flange nut"],
  ["din-6923", "M8", undefined, undefined, "DIN 6923 M8, steel 8, hex flange nut"],
  [
    "shielded or sealed",
    "608-2Z",
    undefined,
    undefined,
    "608-2Z shielded ball bearing, 8 × 22 × 7 mm",
  ],
  [
    "iso 3601",
    "025",
    undefined,
    "fkm",
    "ISO 3601 is not offered in fkm. Materials: NBR 70, FKM 75, EPDM 70, Silicone 70.",
  ],
  ["iso 4032", "M5", undefined, "A4-80", "ISO 4032 M5, stainless steel A4-80, hex nut"],
  [
    "asme b18.2.1",
    "1/2-13",
    2.5,
    "grade 8",
    "ASME B18.2.1 1/2-13 × 2 1/2 in, steel Grade 8, hex cap screw",
  ],
  ["asme b18.2.2", "1/4-20", undefined, "grade 8", "ASME B18.2.2 1/4-20, steel Grade 8, hex nut"],
  [
    "ASME B18.2.2 machine screw",
    "10-32",
    undefined,
    "18-8",
    "ASME B18.2.2 machine screw #10-32, stainless steel 18-8, machine screw nut",
  ],
  [
    "asme b18.21.1 sae",
    "1 1/4",
    undefined,
    undefined,
    "ASME B18.21.1 SAE 1 1/4 in, steel unhardened, plain washer",
  ],
])("reads %s %s", (standard, size, length, material, said) =>
  expect(found(standard, size, length, material)).toBe(said),
);

it.each([
  [0.5, "1/2 in"],
  [1.25, "1 1/4 in"],
  [0.1875, "3/16 in"],
  [2, "2 in"],
])("writes %s in as %s", (length, label) => expect(lengthLabel(length, true)).toBe(label));

it("sizes an inch thread from its number or fraction", () => {
  const nut = (standard: string, size: string) => {
    const item = findHardware({ standard, size });
    return "problem" in item ? item.problem : item.size.inch;
  };
  expect(nut("asme-b18.2.2-machine-screw", "#10-32")).toEqual({
    id: "#10-32",
    across: 0.375,
    bore: 0.19,
    thickness: 0.13,
    threads: 32,
  });
  expect(nut("asme-b18.2.2", "1 1/8-7")).toMatchObject({ bore: 1.125, across: 1.688, threads: 7 });
});

// The first length with a plain shank is from Richelieu's Grade 2 sheet.
it.each([
  ["1/4-20", 1.25, 0.75, 1],
  ["5/16-18", 1.375, 0.875, 1.125],
  ["3/8-16", 1.5, 1, 1.25],
  ["7/16-14", 1.75, 1.125, 1.375],
  ["1/2-13", 1.875, 1.25, 1.5],
  ["5/8-11", 2.25, 1.5, 1.75],
  ["3/4-10", 2.625, 1.75, 2],
])("threads a %s bolt to its head below %s in", (id, partly, thread, long) => {
  const bolt = HEX_CAP_SCREWS.find((each) => each.id === id)!;
  expect(screwThread(bolt, partly - 0.125)).toBe(partly - 0.125);
  expect([partly, 6, 6.5].map((length) => screwThread(bolt, length))).toEqual([
    thread,
    thread,
    long,
  ]);
});

it("threads a flat head and a carriage bolt as their standards do", () => {
  const flat = FLAT_HEAD_SCREWS.filter(({ id }) => /-(?:40|32|24|20|18|16|14|13|11|10)$/.test(id));
  // The standard's least thread for each, from Tanner Bolt's sheet.
  expect(Object.fromEntries(flat.map(({ id, thread }) => [id.split("-")[0], thread]))).toEqual({
    "#4": 0.75,
    "#5": 0.75,
    "#6": 0.75,
    "#8": 0.875,
    "#10": 0.875,
    "1/4": 1,
    "5/16": 1.125,
    "3/8": 1.25,
    "7/16": 1.375,
    "1/2": 1.5,
    "5/8": 1.75,
    "3/4": 2,
  });
  const half = CARRIAGE_BOLTS.find(({ id }) => id === "1/2-13")!;
  expect([1, 3, 8].map((length) => screwThread(half, length))).toEqual([0.719, 1.25, 1.5]);
});
