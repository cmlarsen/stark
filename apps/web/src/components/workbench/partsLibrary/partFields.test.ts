import type { StudioLibraryPart } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  fieldsOf,
  findParts,
  linkBadges,
  newFields,
  priceWords,
  readFields,
  readWeight,
  releasedFrom,
  stillFailed,
} from "./partFields";

const NOW = new Date(2026, 11, 28);
const blank = newFields("Motor", "third-party", NOW);

describe("readFields", () => {
  it("keeps a price with its currency, pack and date, and reads back what it kept", () => {
    const kept = readFields({
      ...blank,
      name: "  NEMA  17 ",
      amount: "12.5",
      currency: "eur",
      quantity: "4",
    });
    expect(kept).toMatchObject({
      name: "NEMA 17",
      purchasing: { price: { amount: 12.5, currency: "EUR", quantity: 4, date: "2026-12-28" } },
    });
    if ("problem" in kept) throw new Error(kept.problem);
    expect(readFields(fieldsOf(kept, NOW))).toEqual(kept);
  });

  it("has no price until one is typed", () => {
    expect(readFields({ ...blank, quantity: "x" })).toMatchObject({ purchasing: { price: null } });
  });

  it.each([
    ["mcmaster.com/91290A115", "https://mcmaster.com/91290A115"],
    ["http://a.example/x", "http://a.example/x"],
    ["javascript:alert(1)", null],
    ["file:///etc/passwd", null],
    ["not a link", null],
  ])("reads the link %s as %s", (url, kept) => {
    const read = readFields({
      ...blank,
      links: [
        { title: "", url },
        { title: "x", url: " " },
      ],
    });
    expect("problem" in read ? null : read.links.map((link) => link.url)).toEqual(
      kept === null ? null : [kept],
    );
  });

  it.each([
    { name: " " },
    { amount: "ten" },
    { amount: "-1" },
    { amount: "1", quantity: "0" },
    { amount: "1", date: "" },
  ])("refuses %o", (wrong) => expect(readFields({ ...blank, ...wrong })).toHaveProperty("problem"));
});

it("reads a weight, none, or no weight", () => {
  expect(["", "280", "0", "x"].map(readWeight)).toEqual([null, 280, undefined, undefined]);
});

it.each([
  [12.5, 1, "12.50 USD"],
  [0.004, 1, "0.004 USD"],
  [0.015, 100, "0.015 USD per 100"],
])("says a price of %d for %d as entered", (amount, quantity, words) =>
  expect(priceWords({ amount, quantity, currency: "USD", date: "2026-12-28" })).toBe(words),
);

it("finds the part a STEP was added as, whatever its script is called", () => {
  const part = {
    trashedAt: null,
    origin: { folder: "/w", script: "p/m_9a.py", model: "m_9a", step: "p/M_9A.step" },
  } as unknown as StudioLibraryPart;
  expect(releasedFrom([part], "/w/", "p/M_9A.step", "")).toBe(part);
  expect(releasedFrom([part], "/w", "p/m_9a.py", "m_9a")).toBe(part);
  expect(releasedFrom([part], "/w", "p/other.step", "")).toBeNull();
});

it("leaves out a failure the script was built after", () => {
  const failed = [
    { script: "asm.py", reason: "x", at: "2026-12-28T00:00:00.000Z", changed: false },
  ];
  const built = (time: string) => [
    { script: "asm.py", updated: String(Date.parse(time) / 1000) },
    { script: "other.py", updated: null },
  ];
  expect(stillFailed(failed, built("2026-12-27T23:59:00Z"))).toEqual(failed);
  expect(stillFailed(failed, built("2026-12-28T00:01:00Z"))).toEqual([]);
});

it("marks an update and a manual edit together, and nothing on a current part", () => {
  expect(linkBadges({ state: "current", modified: false })).toEqual([]);
  expect(linkBadges({ state: "update", modified: true }).map((badge) => badge.label)).toEqual([
    "Update available",
    "Modified",
  ]);
});

it("finds parts by every word, with Trash apart", () => {
  const part = (name: string, kind: "own" | "third-party", trashedAt: string | null = null) =>
    ({
      name,
      kind,
      trashedAt,
      purchasing: { maker: "Acme", partNumber: "", supplier: "", price: null },
      links: [],
      files: [],
      versions: [
        { facts: { materials: [], sizes: [], holes: [], bounds: [1, 1, 1], connections: [] } },
      ],
    }) as unknown as StudioLibraryPart;
  const parts = [
    part("Bracket", "own"),
    part("Motor", "third-party"),
    part("Old motor", "own", "2026"),
  ];
  const named = (...args: [Parameters<typeof findParts>[1], string]) =>
    findParts(parts, ...args).map(({ name }) => name);
  expect(named("all", "acme mot")).toEqual(["Motor"]);
  expect(named("own", "")).toEqual(["Bracket"]);
  expect(named("trash", "")).toEqual(["Old motor"]);
});
