// @effect-diagnostics nodeBuiltinImport:off -- hashes the generated script to tell a manual edit.
/**
 * A library part as a project holds it: one generated script in `parts/library/` that reads a STEP
 * named by its content. The script is the whole record, so it is right even where the library is not
 * on this computer, and replacing that one file is the whole update.
 */
import * as NodeCrypto from "node:crypto";

import type {
  StudioLibraryDifference,
  StudioPartFacts,
  StudioPartKind,
  StudioPartLink,
  StudioPartPurchasing,
} from "@t3tools/contracts";

export const LINKED_FOLDER = "parts/library";

export interface PartLinkRecord {
  readonly part: string;
  readonly name: string;
  readonly kind: StudioPartKind;
  readonly version: number;
  readonly sizes: Readonly<Record<string, number>>;
  readonly step: string;
  readonly facts: StudioPartFacts;
  readonly purchasing: StudioPartPurchasing;
  readonly links: ReadonlyArray<StudioPartLink>;
}

export const sha256 = (data: string | Uint8Array) =>
  NodeCrypto.createHash("sha256").update(data).digest("hex");

const WRITTEN = "# Written by Stark: ";
/** JSON in ASCII: a name may hold a line separator, which would end the line `readLinkedScript` finds. */
const python = (value: unknown) => {
  const ascii = JSON.stringify(value).replace(
    /[\u007f-\uffff]/g,
    (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  return `json.loads(${JSON.stringify(ascii)})`;
};

/** The generated script. What builds reads its own constants, so a new price rebuilds nothing. */
export function linkedScript(module: string, link: PartLinkRecord): string {
  const { weight, connections } = link.facts;
  const points = Object.fromEntries(
    connections.map(({ name, position, rotation }) => [name, [position, rotation]]),
  );
  const body = `"""${link.name.replaceAll(/["\\\s]+/g, " ")}, version ${link.version}, from the parts library.

Stark writes this file. Change the part in the library and update it here, on the Overview.
Place it by a connection point: target * ${module}_at("name").inverse() * ${module}().shape
"""

import json
from pathlib import Path

import build123d as bd
from cad import model, step
from cad.build123d import frame, mass

LINK = ${python(link)}
STEP = Path(__file__).resolve().parent / ${JSON.stringify(link.step)}
NAME = ${JSON.stringify(link.name)}
GRAMS = ${weight === null ? "None" : weight.grams}
CONNECTIONS = ${python(points)}


def ${module}_at(name):
    """Where the connection point is on the part."""
    if name not in CONNECTIONS:
        raise ValueError(f"{NAME} has no connection point {name!r}; it has {', '.join(CONNECTIONS) or 'none'}")
    position, rotation = CONNECTIONS[name]
    return bd.Location(tuple(position), tuple(rotation))


@model
def ${module}():
    part = step.read(STEP)
    part.label = NAME
    if GRAMS is not None:
        mass(part, GRAMS)
    if not part.children:
        for name in CONNECTIONS:
            frame(part, name, ${module}_at(name))
    return part


if __name__ == "__main__":
    ${module}()
`;
  return `${body}${WRITTEN}${sha256(body)}\n`;
}

/** The record in a generated script and whether the script is as written; null for any other script. */
export function readLinkedScript(
  text: string,
): { readonly link: PartLinkRecord; readonly modified: boolean } | null {
  const line = /^LINK = json\.loads\((".*")\)\r?$/m.exec(text)?.[1];
  if (line === undefined) return null;
  try {
    const link = JSON.parse(JSON.parse(line)) as PartLinkRecord;
    if (typeof link.part !== "string" || typeof link.facts !== "object") return null;
    const mark = text.lastIndexOf(WRITTEN);
    const modified =
      mark === -1 || text.slice(mark + WRITTEN.length).trim() !== sha256(text.slice(0, mark));
    return { link, modified };
  } catch {
    return null;
  }
}

/** The same script with its link taken out: the shape stays, and nothing updates it. */
export const unlinkedScript = (text: string) =>
  text
    .replace(/^LINK = .*\r?\n/m, "")
    .replace(
      "Stark writes this file. Change the part in the library and update it here, on the Overview.",
      "Unlinked from the parts library.",
    )
    .replace(/^# Written by Stark: .*\r?\n?/m, "");

const said = (value: number) => String(Math.round(value * 1000) / 1000);
const mm = (value: number) => `${said(value)} mm`;
const place = (values: ReadonlyArray<number>) => values.map(said).join(", ");
const apart = (a: ReadonlyArray<number>, b: ReadonlyArray<number>) =>
  Math.hypot(...a.map((value, index) => value - b[index]!));

/** What differs between two builds of a part, in rows a person can check. */
export function differences(
  before: StudioPartFacts,
  after: StudioPartFacts,
  usersOf: (connection: string) => ReadonlyArray<string> = () => [],
): ReadonlyArray<StudioLibraryDifference> {
  const rows: StudioLibraryDifference[] = [];
  const row = (
    what: string,
    a: string | null,
    b: string | null,
    usedBy: ReadonlyArray<string> = [],
  ) => {
    if (a !== b) rows.push({ what, before: a, after: b, usedBy });
  };
  const size = (facts: StudioPartFacts, name: string) => {
    const found = facts.sizes.find((entry) => entry.name === name);
    return found === undefined
      ? null
      : `${said(found.value)}${found.unit === null ? "" : ` ${found.unit}`}`;
  };
  const names = (key: "sizes" | "connections") =>
    new Set([...before[key], ...after[key]].map(({ name }) => name));
  for (const name of names("connections")) {
    const [a, b] = [before, after].map((facts) =>
      facts.connections.find((point) => point.name === name),
    );
    const what = `Connection point ${name}`;
    if (a === undefined || b === undefined) {
      row(what, a ? place(a.position) : null, b ? place(b.position) : null, usersOf(name));
    } else if (apart(a.position, b.position) > 0.001) {
      row(what, place(a.position), place(b.position), usersOf(name));
    } else if (apart(a.rotation, b.rotation) > 0.01) {
      row(`${what}, rotation`, place(a.rotation), place(b.rotation), usersOf(name));
    }
  }
  for (const name of names("sizes")) row(`Size ${name}`, size(before, name), size(after, name));
  row(
    "Outside size",
    `${before.bounds.map(said).join(" × ")} mm`,
    `${after.bounds.map(said).join(" × ")} mm`,
  );
  for (const diameter of new Set([...before.holes, ...after.holes].map((hole) => hole.diameter))) {
    const [a, b] = [before, after].map((facts) =>
      facts.holes.filter((hole) => hole.diameter === diameter).map((hole) => hole.position),
    );
    const moved = a!.filter((from) => !b!.some((to) => apart(from, to) <= 0.001)).length;
    const what = `Holes, ${mm(diameter)}`;
    if (a!.length === b!.length && moved > 0) row(what, String(a!.length), `${moved} moved`);
    else
      row(
        what,
        a!.length === 0 ? null : String(a!.length),
        b!.length === 0 ? null : String(b!.length),
      );
  }
  row("Volume", `${said(before.volume)} mm³`, `${said(after.volume)} mm³`);
  const grams = (facts: StudioPartFacts) =>
    facts.weight === null ? "not checked" : `${said(facts.weight.grams)} g`;
  row("Weight", grams(before), grams(after));
  row("Material", before.materials.join(", ") || null, after.materials.join(", ") || null);
  return rows;
}
