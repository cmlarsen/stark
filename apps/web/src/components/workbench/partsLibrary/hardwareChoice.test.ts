import { HARDWARE } from "@t3tools/shared/studioHardware";
import { expect, it } from "vite-plus/test";

import { chooseHardware, FIRST_HARDWARE, standardOfType } from "./hardwareChoice";

const from = (change: Parameters<typeof chooseHardware>[1]) =>
  chooseHardware({ standard: "iso-4762", size: "M5-0.8", length: 20, material: "brass" }, change);

it("keeps the thread, the nearest length and the grade where the next standard has them", () => {
  expect(from({ standard: "iso-4032" }).spec).toEqual({
    standard: "iso-4032",
    size: "M5-0.8",
    length: null,
    material: "brass",
  });
  expect(from({ standard: "iso-7089" }).spec.size).toBe("M5");
  const stainless = from({ material: "stainless-a4-80" }).spec;
  const next = (standard: string) => chooseHardware(stainless, { standard }).spec.material;
  expect(next("iso-7089")).toBe("stainless-a4");
  expect(next("en-1662")).toBe("stainless-a2-70");
  const inch = from({ standard: "asme-b18.3", size: "1/4-20" }).spec;
  expect(inch.length).toBe(0.75);
  expect(chooseHardware(inch, { length: 2 }).spec.length).toBe(2);
  expect(chooseHardware(inch, { standard: "iso-4762" }).spec.length).toBe(16);
  expect(from({ size: "M20-2.5" }).spec).toMatchObject({ length: 30, material: "steel-12.9" });
});

it("comes back from hardware with no length, and has a choice for every standard", () => {
  const nut = from({ standard: "iso-4032" }).spec;
  expect(chooseHardware(nut, { standard: "iso-4762" }).spec.length).toBe(FIRST_HARDWARE.length);
  for (const { id } of HARDWARE) expect(from({ standard: id }).spec.standard).toBe(id);
});

it.each([
  ["asme-b18.3", "#10-32", "Hex nuts", "asme-b18.2.2-machine-screw", "#10-32"],
  ["asme-b18.3", "1/2-20", "Hex nuts", "asme-b18.2.2", "1/2-20"],
  ["asme-b18.3", "#10-32", "Plain washers", "asme-b18.21.1-sae", "#10"],
  ["asme-b18.2.2-jam", "1 1/8-7", "Plain washers", "asme-b18.21.1-sae", "1 1/8"],
  ["iso-4762", "M5-0.8", "Hex nuts", "iso-4032", "M5-0.8"],
  ["asme-b18.21.1-uss", "1 1/2", "Socket head cap screws", "asme-b18.3", "#3-48"],
])("goes from %s %s to its %s", (standard, size, type, next, nextSize) => {
  const before = { standard, size, length: null, material: null };
  const { spec } = chooseHardware(before, { standard: standardOfType(before, type) });
  expect([spec.standard, spec.size]).toEqual([next, nextSize]);
});
