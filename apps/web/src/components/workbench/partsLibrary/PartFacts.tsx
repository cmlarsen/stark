import type { EnvironmentId, StudioLibraryPart, StudioPartFacts } from "@t3tools/contracts";

import { cn } from "~/lib/utils";
import { fileTint, KIND_ICONS } from "../kinds";
import { usePictures } from "../usePictures";
import { weightWords } from "./partFields";

/** Every part's STEP under the library's one folder, so a page's pictures come in batches. */
const pictureOf = (part: StudioLibraryPart) => {
  const parts = part.home.replace(/[\\/][^\\/]+$/, "");
  return { parts, path: part.folder.slice(parts.length + 1).replaceAll("\\", "/") + "/part.step" };
};

/** Pictures of the parts' newest versions, by the part's id. */
export function usePartPictures(
  environmentId: EnvironmentId,
  parts: ReadonlyArray<StudioLibraryPart>,
): ReadonlyMap<string, string> {
  const placed = parts.map((part) => ({ id: part.id, ...pictureOf(part) }));
  const pictures = usePictures({
    environmentId,
    cwd: placed[0]?.parts ?? "",
    paths: placed.map(({ path }) => path),
  });
  return new Map(
    placed.flatMap(({ id, path }) => {
      const picture = pictures.get(path);
      return picture === undefined ? [] : [[id, picture] as const];
    }),
  );
}

export function PartPicture(props: {
  readonly picture: string | undefined;
  readonly large?: boolean;
  readonly small?: boolean;
}) {
  const Icon = KIND_ICONS.CAD;
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-(--model-ground)",
        props.large ? "aspect-4/3 w-40" : props.small ? "size-8" : "size-10",
      )}
    >
      {props.picture === undefined ? (
        <Icon aria-hidden="true" className={cn("size-4", fileTint("CAD"))} />
      ) : (
        <img src={props.picture} alt="" className="size-full object-cover" />
      )}
    </span>
  );
}

const WEIGHT_SOURCE = {
  calculated: "from materials",
  declared: "set in the script",
  entered: "entered",
} as const;

/** What was measured on a part, one fact a row. */
export function PartFacts(props: { readonly facts: StudioPartFacts }) {
  const { facts } = props;
  const rows = [
    ["Outside size", `${facts.bounds.map((side) => Math.round(side * 100) / 100).join(" × ")} mm`],
    [
      "Weight",
      facts.weight === null
        ? "Not checked"
        : `${weightWords(facts.weight)} (${WEIGHT_SOURCE[facts.weight.source]})`,
    ],
    ["Material", facts.materials.join(", ") || "Not set"],
    ["Connection points", facts.connections.map(({ name }) => name).join(", ") || "None"],
    ...(facts.sizes.length === 0
      ? []
      : [
          [
            "Sizes",
            facts.sizes
              .map(({ name, value, unit }) => `${name} ${value}${unit === null ? "" : ` ${unit}`}`)
              .join(", "),
          ],
        ]),
  ];
  return (
    <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words text-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
