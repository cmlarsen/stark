import type { StudioHardwareSpec, StudioLibraryPart } from "@t3tools/contracts";
import {
  findHardware,
  HARDWARE,
  type HardwareItem,
  sameHardware,
} from "@t3tools/shared/studioHardware";

/** What Insert hardware opens on, until something else was created. */
export const FIRST_HARDWARE: StudioHardwareSpec = {
  standard: HARDWARE[0]!.id,
  size: "M3-0.5",
  length: 8,
  material: null,
};

const thread = (size: string) => size.split("-")[0];

/** The standard a type opens on: one with the size already chosen, else one in the same units. */
export function standardOfType(before: StudioHardwareSpec, type: string): string {
  const ofType = HARDWARE.filter((each) => each.type === type);
  const inch = HARDWARE.find(({ id }) => id === before.standard)?.inch;
  const found =
    ofType.find(({ sizes }) => sizes.some(({ id }) => id === before.size)) ??
    ofType.find(({ sizes }) => sizes.some(({ id }) => thread(id) === thread(before.size))) ??
    ofType.find((each) => each.inch === inch) ??
    ofType[0]!;
  return found.id;
}

const materialOf = (standard: string, material: string | null) =>
  HARDWARE.find(({ id }) => id === standard)?.materials.find(({ id }) => id === material)?.material;

/**
 * The choice after one field changes. The rest stays as near as the new standard has it: an M5 nut
 * after an M5 screw, the length closest to the one chosen, and the same grade where it is sold.
 */
export function chooseHardware(
  before: StudioHardwareSpec,
  change: Partial<StudioHardwareSpec>,
): HardwareItem {
  const wanted = { ...before, ...change };
  const standard = HARDWARE.find(({ id }) => id === wanted.standard) ?? HARDWARE[0]!;
  const size =
    standard.sizes.find(({ id }) => id === wanted.size) ??
    standard.sizes.find(({ id }) => thread(id) === thread(wanted.size)) ??
    standard.sizes[0]!;
  const inches = (id: string) => HARDWARE.find((each) => each.id === id)?.inch === true;
  // The length kept is in the units of the standard it was chosen for.
  const mm =
    (wanted.length ?? FIRST_HARDWARE.length!) *
    (wanted.length !== null && inches(before.standard) ? 25.4 : 1);
  const near = standard.inch ? mm / 25.4 : mm;
  const length = size.lengths.reduce<number | null>(
    (best, each) => (best === null || Math.abs(each - near) < Math.abs(best - near) ? each : best),
    null,
  );
  // A washer's A4 goes with a screw's A4-80; else any grade of the same material.
  const material =
    standard.materials.find(({ id }) => id === wanted.material) ??
    standard.materials.find(({ id }) => wanted.material?.startsWith(`${id}-`)) ??
    standard.materials.find(
      (each) => each.material === materialOf(before.standard, wanted.material),
    );
  const item = findHardware({
    standard: standard.id,
    size: size.id,
    length,
    material: material?.id ?? null,
  });
  if ("problem" in item) throw new Error(item.problem);
  return item;
}

/** The library part that is this hardware already. */
export const keptHardware = (
  parts: ReadonlyArray<StudioLibraryPart>,
  spec: StudioHardwareSpec,
): StudioLibraryPart | null =>
  parts.find(
    ({ hardware, trashedAt }) =>
      hardware !== undefined && trashedAt === null && sameHardware(hardware, spec),
  ) ?? null;
