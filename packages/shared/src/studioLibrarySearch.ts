import type { StudioLibraryPart } from "@t3tools/contracts";

const NUMBER = /^\d+(?:\.\d+)?$/;

/** The words of a search, with "42x42" and "5mm" taken apart and the unit left out. */
const wordsOf = (query: string) => {
  const words = query
    .toLowerCase()
    .replaceAll("×", "x")
    .replace(/(\d)\s*x\s*(?=\d)/g, "$1 ")
    .replace(/(\d)mm\b/g, "$1")
    .split(/\s+/)
    .filter(Boolean);
  return words.some((word) => NUMBER.test(word)) ? words.filter((word) => word !== "mm") : words;
};

/**
 * Whether a library part has every word of a search, as the library's own filter and the agent's
 * `library_search` find it: by name, maker, part number, supplier, material, links and files, and by
 * its newest version's sizes. A number beside a size's name must be that size: "5 mm bore" leaves
 * out a part whose bore is 8.
 */
export function matchesPart(part: StudioLibraryPart, query: string): boolean {
  const { maker, partNumber, supplier } = part.purchasing;
  const { materials, sizes, holes, bounds, connections } = part.versions[0]!.facts;
  const measured = [
    ...sizes.map(({ name, value }) => ({ name: name.toLowerCase().replaceAll("_", " "), value })),
    ...holes.map(({ diameter }) => ({ name: "hole bore", value: diameter })),
    ...bounds.map((value) => ({ name: "", value })),
  ];
  const text = [
    part.name,
    maker,
    partNumber,
    supplier,
    ...materials,
    ...part.links.map(({ title, url }) => `${title} ${url}`),
    ...part.files.map(({ name }) => name),
    ...connections.map(({ name }) => name.replaceAll("_", " ")),
    ...measured.map(({ name }) => name),
  ]
    .join("\n")
    .toLowerCase();
  const words = wordsOf(query);
  return words.every((word, at) => {
    if (!NUMBER.test(word)) return text.includes(word);
    const named = [words[at - 1], words[at + 1]].filter(
      (near) => near !== undefined && measured.some(({ name }) => name.includes(near)),
    );
    return (
      (named.length === 0 && text.includes(word)) ||
      measured.some(
        ({ name, value }) =>
          Math.abs(value - Number(word)) < 0.02 &&
          (named.length === 0 || named.some((near) => name.includes(near!))),
      )
    );
  });
}
