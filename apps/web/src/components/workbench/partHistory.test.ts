import { describe, expect, it } from "vite-plus/test";

import { partHistory, partHistoryKey, type RestoreRecord } from "./partHistory";
import type { PartVersion } from "./versions";

const version = (id: string, time: number, blob = id): PartVersion => ({
  id,
  ref: id === "now" ? null : `ref/${id}`,
  time,
  blob,
});
const at = (versions: PartVersion[], records: RestoreRecord[] = []) => {
  const { current, undo, redo } = partHistory(versions, records);
  return [current?.id ?? null, undo?.id ?? null, redo?.id ?? null];
};
const A = version("a", 10);
const B = version("b", 20);
const C = version("c", 30);

describe("partHistory", () => {
  it("undoes the last change, and nothing before the first version", () => {
    expect(at([])).toEqual([null, null, null]);
    expect(at([A])).toEqual(["a", null, null]);
    expect(at([A, B, C])).toEqual(["c", "b", null]);
  });

  it("steps back and forward again", () => {
    const undone: RestoreRecord[] = [{ time: 40, to: "b", kind: "undo" }];
    expect(at([A, B, C, version("now", 40, "b")], undone)).toEqual(["b", "a", "c"]);
    const twice: RestoreRecord[] = [...undone, { time: 41, to: "a", kind: "undo" }];
    expect(at([A, B, C, version("now", 41, "a")], twice)).toEqual(["a", null, "b"]);
    const again: RestoreRecord[] = [...twice, { time: 42, to: "b", kind: "redo" }];
    expect(at([A, B, C, version("now", 42, "b")], again)).toEqual(["b", "a", "c"]);
  });

  it("undoes a change made after an undo to where the part was, not to what was undone", () => {
    const undone: RestoreRecord[] = [{ time: 25, to: "a", kind: "undo" }];
    expect(at([A, B, C], undone)).toEqual(["c", "a", null]);
  });

  it("undoes a restore", () => {
    const restored: RestoreRecord[] = [{ time: 40, to: "a", kind: "restore" }];
    expect(at([A, B, C, version("now", 40, "a")], restored)).toEqual(["a", "c", null]);
  });

  it("undoes a change made by hand, which the version kept first brings back", () => {
    expect(at([A, version("now", 20)])).toEqual(["now", "a", null]);
    const kept = version("kept", 21, "hand");
    expect(at([A, kept, version("now", 21, "a")], [{ time: 21.4, to: "a", kind: "undo" }])).toEqual(
      ["a", null, "kept"],
    );
  });

  it("keeps redo through a turn that changed nothing", () => {
    const undone: RestoreRecord[] = [{ time: 25, to: "a", kind: "undo" }];
    expect(at([A, B, version("same", 30, "a")], undone)).toEqual(["same", null, "b"]);
  });

  it("goes by the file on disk when a restore is not on record", () => {
    expect(at([A, B, version("now", 40, "a")])).toEqual(["now", "b", null]);
    expect(at([A, B], [{ time: 40, to: "gone", kind: "undo" }])).toEqual(["b", "a", null]);
  });

  it("takes a script and its STEP file for one part, however its path is written", () => {
    expect(partHistoryKey("/p", "parts/hook.py")).toBe(partHistoryKey("/p/", "./parts/hook.step"));
    expect(partHistoryKey("/p", "/p/parts/hook.step")).toBe(partHistoryKey("/p", "parts/hook.py"));
    expect(partHistoryKey("/p", "parts/hook.py")).not.toBe(partHistoryKey("/p", "parts/clip.py"));
  });
});
