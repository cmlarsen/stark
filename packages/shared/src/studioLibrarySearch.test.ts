import type { StudioLibraryPart } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { matchesPart } from "./studioLibrarySearch.ts";

const size = (name: string, value: number) => ({ name, value });
const pulley = {
  name: "GT2 pulley",
  purchasing: { maker: "Acme", partNumber: "91290A115", supplier: "", price: null },
  links: [{ title: "Drawing", url: "https://acme.example/p" }],
  files: [{ name: "gt2 datasheet.pdf", size: 1 }],
  versions: [
    {
      facts: {
        materials: ["Aluminum"],
        sizes: [size("bore", 5), size("belt_width", 8)],
        holes: [{ diameter: 3.2, position: [0, 0, 0] }],
        bounds: [16, 16, 14.5],
        connections: [],
      },
    },
  ],
} as unknown as StudioLibraryPart;

it.each([
  ["acme pul", true],
  ["9129", true],
  ["datasheet", true],
  ["5 mm bore", true],
  ["pulley bore 5mm belt width 8", true],
  ["16x16x14.5", true],
  ["3.2 hole", true],
  // The part has an 8, but not as its bore.
  ["8 mm bore", false],
  ["7", false],
  ["acme motor", false],
])("searches %s", (query, found) => expect(matchesPart(pulley, query)).toBe(found));
