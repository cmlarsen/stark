import type {
  StudioLibraryPart,
  StudioLinkedPart,
  StudioPartKind,
  StudioPartLink,
  StudioPartPurchasing,
  StudioPartWeight,
} from "@t3tools/contracts";
import { matchesPart } from "@t3tools/shared/studioLibrarySearch";

import { humanName } from "../partNames";
import type { ProjectModel } from "../projectModels";

/** What a person fills in about a part, as typed. */
export interface PartFields {
  readonly name: string;
  readonly kind: StudioPartKind;
  readonly maker: string;
  readonly partNumber: string;
  readonly supplier: string;
  readonly amount: string;
  readonly currency: string;
  readonly quantity: string;
  readonly date: string;
  readonly links: ReadonlyArray<{ readonly title: string; readonly url: string }>;
}

export const KIND_LABELS: Readonly<Record<StudioPartKind, string>> = {
  own: "Own design",
  "third-party": "Third-party part",
};

const day = (now: Date) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

export const newFields = (name: string, kind: StudioPartKind, now: Date): PartFields => ({
  name,
  kind,
  maker: "",
  partNumber: "",
  supplier: "",
  amount: "",
  currency: "USD",
  quantity: "1",
  date: day(now),
  links: [],
});

export function fieldsOf(
  part: Pick<StudioLibraryPart, "name" | "kind" | "purchasing" | "links">,
  now: Date,
): PartFields {
  const { price, ...purchasing } = part.purchasing;
  return {
    ...newFields(part.name, part.kind, now),
    ...purchasing,
    ...(price === null
      ? {}
      : {
          amount: String(price.amount),
          currency: price.currency,
          quantity: String(price.quantity),
          date: price.date,
        }),
    links: part.links,
  };
}

/** The fields as the library keeps them, or what is wrong with one. */
export function readFields(fields: PartFields):
  | {
      readonly name: string;
      readonly kind: StudioPartKind;
      readonly purchasing: StudioPartPurchasing;
      readonly links: ReadonlyArray<StudioPartLink>;
    }
  | { readonly problem: string } {
  const name = fields.name.replace(/\s+/g, " ").trim();
  if (name === "") return { problem: "Enter a name." };
  const typed = fields.amount.trim();
  const amount = Number(typed);
  const quantity = Number(fields.quantity);
  if (typed !== "") {
    if (!Number.isFinite(amount) || amount < 0) return { problem: "Enter the price as a number." };
    if (!Number.isInteger(quantity) || quantity < 1)
      return { problem: "Enter how many the price buys as a whole number." };
    if (fields.currency.trim() === "") return { problem: "Enter the currency of the price." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.date))
      return { problem: "Enter the date of the price." };
  }
  const links: StudioPartLink[] = [];
  for (const link of fields.links) {
    const typedUrl = link.url.trim();
    if (typedUrl === "") continue;
    const url = /^[a-z][a-z0-9+.-]*:/i.test(typedUrl) ? typedUrl : `https://${typedUrl}`;
    if (!/^https?:\/\/[^\s.]+\.\S+$/i.test(url))
      return { problem: `Cannot use ${typedUrl}. Enter a web address.` };
    links.push({ title: link.title.trim(), url });
  }
  return {
    name,
    kind: fields.kind,
    purchasing: {
      maker: fields.maker.trim(),
      partNumber: fields.partNumber.trim(),
      supplier: fields.supplier.trim(),
      price:
        typed === ""
          ? null
          : { amount, currency: fields.currency.trim().toUpperCase(), quantity, date: fields.date },
    },
    links,
  };
}

/** A weight as typed: null for none, undefined for no weight a part can have. */
export function readWeight(typed: string): number | null | undefined {
  if (typed.trim() === "") return null;
  const grams = Number(typed);
  return Number.isFinite(grams) && grams > 0 ? grams : undefined;
}

/** A link's own title, else the site it is on. */
export const linkTitle = (link: StudioPartLink): string => {
  if (link.title !== "") return link.title;
  try {
    return new URL(link.url).hostname.replace(/^www\./, "");
  } catch {
    return link.url;
  }
};

const rounded = (value: number, digits: number) => String(Number(value.toPrecision(digits)));
export const weightWords = (weight: StudioPartWeight | null): string =>
  weight === null
    ? "Weight not checked"
    : weight.grams >= 1000
      ? `${rounded(weight.grams / 1000, 4)} kg`
      : `${rounded(weight.grams, 3)} g`;

/** As entered, with cents: a washer may cost less than one. */
const amountWords = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 20,
  useGrouping: false,
});
export const priceWords = (price: StudioPartPurchasing["price"]): string | null =>
  price === null
    ? null
    : `${amountWords.format(price.amount)} ${price.currency}${price.quantity === 1 ? "" : ` per ${price.quantity}`}`;

export const sizeWords = (sizes: Readonly<Record<string, number>>): string =>
  Object.entries(sizes)
    .map(([name, value]) => `${name} ${value}`)
    .join(", ");

/** Scripts by the parts they make: "Gearbox, Rover assembly". */
export const scriptNames = (scripts: ReadonlyArray<string>): string =>
  scripts.map((script) => humanName(script.replace(/^.*\/|\.py$/g, ""))).join(", ");

/** What a person should know about a library part in a project; null when there is nothing. */
export function linkBadges(
  link: Pick<StudioLinkedPart, "state" | "modified">,
): ReadonlyArray<{ readonly label: string; readonly variant: "info" | "outline" }> {
  const state = {
    current: null,
    update: { label: "Update available", variant: "info" },
    missing: { label: "Not in library", variant: "outline" },
    trashed: { label: "In Trash", variant: "outline" },
  } as const;
  return [
    ...(state[link.state] === null ? [] : [state[link.state]!]),
    ...(link.modified ? [{ label: "Modified", variant: "outline" as const }] : []),
  ];
}

export type PartFilter = "all" | StudioPartKind | "trash";

/** The parts a filter and the typed words leave (`matchesPart`). */
export function findParts(
  parts: ReadonlyArray<StudioLibraryPart>,
  filter: PartFilter,
  query: string,
): ReadonlyArray<StudioLibraryPart> {
  return parts.filter(
    (part) =>
      (part.trashedAt !== null) === (filter === "trash") &&
      (filter === "all" || filter === "trash" || part.kind === filter) &&
      matchesPart(part, query),
  );
}

/** The library part a script's next version belongs to, if it was added from that script. */
export const releasedFrom = (
  parts: ReadonlyArray<StudioLibraryPart>,
  folder: string,
  script: string,
  model: string,
): StudioLibraryPart | null =>
  parts.find(
    ({ origin, trashedAt }) =>
      trashedAt === null &&
      origin.folder.replace(/[\\/]+$/, "") === folder.replace(/[\\/]+$/, "") &&
      (origin.step === script || (origin.script === script && origin.model === model)),
  ) ?? null;

/** What still did not build, as far as is known: a script the engine has built since is left out. */
export const stillFailed = (
  failed: StudioLinkedPart["failed"],
  models: ReadonlyArray<Pick<ProjectModel, "script" | "updated">>,
): StudioLinkedPart["failed"] =>
  failed.filter(
    ({ script, at }) =>
      !models.some(
        (model) => model.script === script && Number(model.updated ?? 0) * 1000 > Date.parse(at),
      ),
  );

/** What the chat is asked, to put a part just inserted where it goes. */
export const placeRequest = (module: string) =>
  `Place the library part \`${module}\` (\`parts/library/${module}.py\`) in this project's assembly by its connection points. If it is not clear what it attaches to, ask me.`;
