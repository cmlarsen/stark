import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

/**
 * Stark's parts library: parts kept in numbered versions, linked into projects as snapshots. An own
 * design and a third-party part are the same thing with different facts filled in. Lengths are mm,
 * volumes mm³, weights grams.
 */
export const StudioPartKind = Schema.Literals(["own", "third-party"]);
export type StudioPartKind = typeof StudioPartKind.Type;

const Vector = Schema.Tuple([Schema.Finite, Schema.Finite, Schema.Finite]);
const Sizes = Schema.Record(Schema.String, Schema.Finite);

/** What buying one costs, as last looked up: always with its currency, pack and date. */
export const StudioPartPrice = Schema.Struct({
  amount: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  currency: TrimmedNonEmptyString,
  /** How many that price buys. */
  quantity: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  /** The day it was looked up, YYYY-MM-DD. */
  date: TrimmedNonEmptyString,
});
export type StudioPartPrice = typeof StudioPartPrice.Type;

/** Who makes and sells a part. Kept on the part, not its versions: a price changes with no new shape. */
export const StudioPartPurchasing = Schema.Struct({
  maker: Schema.String,
  partNumber: Schema.String,
  supplier: Schema.String,
  price: Schema.NullOr(StudioPartPrice),
});
export type StudioPartPurchasing = typeof StudioPartPurchasing.Type;

/** A web page about a part: its supplier's, its maker's, a drawing kept online. */
export const StudioPartLink = Schema.Struct({
  title: Schema.String,
  url: Schema.String.check(Schema.isPattern(/^https?:\/\/\S+$/i)),
});
export type StudioPartLink = typeof StudioPartLink.Type;

/** What a part's files may be, by their endings: datasheets and drawings as PDF, and images. */
export const STUDIO_PART_FILE = /\.(?:pdf|png|jpe?g|webp|gif)$/i;
export const STUDIO_PART_FILE_MAX_BYTES = 25 * 1024 * 1024;

/** `calculated` from every solid's material, `declared` in the script, or `entered` by the person. */
export const StudioPartWeight = Schema.Struct({
  grams: Schema.Finite,
  source: Schema.Literals(["calculated", "declared", "entered"]),
});
export type StudioPartWeight = typeof StudioPartWeight.Type;

/** A named place on a part that assemblies attach to: a position and its turn about X, Y, Z in degrees. */
export const StudioConnectionPoint = Schema.Struct({
  name: TrimmedNonEmptyString,
  position: Vector,
  rotation: Vector,
});
export type StudioConnectionPoint = typeof StudioConnectionPoint.Type;

/** A size the part's script lets a person choose (`model.param`), with its default. */
export const StudioPartSize = Schema.Struct({
  name: TrimmedNonEmptyString,
  value: Schema.Finite,
  whole: Schema.Boolean,
  min: Schema.NullOr(Schema.Finite),
  max: Schema.NullOr(Schema.Finite),
  unit: Schema.NullOr(Schema.String),
});
export type StudioPartSize = typeof StudioPartSize.Type;

/** A part as built at one version and one set of sizes, measured on the model. */
export const StudioPartFacts = Schema.Struct({
  bounds: Vector,
  volume: Schema.Finite,
  /** Null when it was not checked. */
  weight: Schema.NullOr(StudioPartWeight),
  materials: Schema.Array(Schema.String),
  sizes: Schema.Array(StudioPartSize),
  connections: Schema.Array(StudioConnectionPoint),
  holes: Schema.Array(Schema.Struct({ diameter: Schema.Finite, position: Vector })),
});
export type StudioPartFacts = typeof StudioPartFacts.Type;

export const StudioLibraryVersion = Schema.Struct({
  number: Schema.Int,
  releasedAt: Schema.String,
  notes: Schema.String,
  facts: StudioPartFacts,
});
export type StudioLibraryVersion = typeof StudioLibraryVersion.Type;

/**
 * One piece of standard hardware, by the ids of `@t3tools/shared/studioHardware`: what Stark creates it
 * from, and finds a created one by.
 */
export const StudioHardwareSpec = Schema.Struct({
  standard: TrimmedNonEmptyString,
  size: TrimmedNonEmptyString,
  /** As the standard lists it, in mm or in inches; null for hardware with no length. */
  length: Schema.NullOr(Schema.Finite),
  /** Null where only one is made. */
  material: Schema.NullOr(TrimmedNonEmptyString),
});
export type StudioHardwareSpec = typeof StudioHardwareSpec.Type;

export const StudioLibraryPart = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
  kind: StudioPartKind,
  createdAt: Schema.String,
  trashedAt: Schema.NullOr(Schema.String),
  /** The script new versions are released from, on this computer. */
  origin: Schema.Struct({
    folder: Schema.String,
    script: Schema.String,
    model: Schema.String,
    /** The STEP that script was written for, where it was added from one. */
    step: Schema.optionalKey(Schema.String),
  }),
  /** The standard hardware it is, where Stark created it from a standard's tables. */
  hardware: Schema.optionalKey(StudioHardwareSpec),
  /** Added from a STEP file in no project, so its next version is one too. */
  imported: Schema.Boolean,
  purchasing: StudioPartPurchasing,
  links: Schema.Array(StudioPartLink),
  /** Its datasheets and images, by name, in `files/` of `home`. */
  files: Schema.Array(Schema.Struct({ name: Schema.String, size: Schema.Int })),
  /** The part's own folder, on the server's machine. */
  home: Schema.String,
  /** The newest first; never empty. */
  versions: Schema.Array(StudioLibraryVersion),
  /** Its newest version's folder, whose `part.step` pictures it. */
  folder: Schema.String,
  /** The projects and library parts that hold it. */
  uses: Schema.Array(
    Schema.Struct({
      /** The project's id, or the library part's. */
      id: Schema.String,
      name: Schema.String,
      in: Schema.Literals(["project", "library"]),
      version: Schema.Int,
      /** The scripts of the project that build with it, nearest first; none when it is only held. */
      scripts: Schema.Array(Schema.String),
    }),
  ),
});
export type StudioLibraryPart = typeof StudioLibraryPart.Type;

export const StudioLibraryListInput = Schema.Struct({});
export const StudioLibraryListResult = Schema.Struct({ parts: Schema.Array(StudioLibraryPart) });
export type StudioLibraryListResult = typeof StudioLibraryListResult.Type;

/** Adds a part from its script, or a STEP with none, or releases the next version of one (`id`). */
export const StudioLibraryReleaseInput = Schema.Struct({
  id: Schema.NullOr(TrimmedNonEmptyString),
  /** The project folder the script and all it reads are in. */
  cwd: TrimmedNonEmptyString,
  /** The part's script, or its STEP, in `cwd`. */
  script: TrimmedNonEmptyString,
  /** The model's name in the script; empty for a STEP. */
  model: Schema.String,
  name: TrimmedNonEmptyString,
  kind: StudioPartKind,
  purchasing: StudioPartPurchasing,
  links: Schema.Array(StudioPartLink),
  /** As weighed or on the datasheet; null keeps the model's. */
  weightGrams: Schema.NullOr(Schema.Finite.check(Schema.isGreaterThan(0))),
  notes: Schema.String,
});
export type StudioLibraryReleaseInput = typeof StudioLibraryReleaseInput.Type;

export const StudioLibraryReleaseResult = Schema.Struct({
  id: Schema.String,
  version: Schema.Int,
  /** The script written beside a STEP that had none, in the project; null otherwise. */
  wroteScript: Schema.NullOr(Schema.String),
});

export const STUDIO_PART_STEP_MAX_BYTES = 50 * 1024 * 1024;

/** Adds a part from a STEP file that is in no project, or the next version of one added so (`id`). */
export const StudioLibraryImportInput = Schema.Struct({
  id: Schema.NullOr(TrimmedNonEmptyString),
  file: Schema.Struct({
    name: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
    /** Base64. */
    data: Schema.String.check(Schema.isMaxLength(Math.ceil(STUDIO_PART_STEP_MAX_BYTES / 3) * 4)),
  }),
  name: TrimmedNonEmptyString,
  kind: StudioPartKind,
  purchasing: StudioPartPurchasing,
  links: Schema.Array(StudioPartLink),
  weightGrams: Schema.NullOr(Schema.Finite.check(Schema.isGreaterThan(0))),
  notes: Schema.String,
});
export type StudioLibraryImportInput = typeof StudioLibraryImportInput.Type;

export const StudioLibraryHardwareResult = Schema.Struct({
  id: Schema.String,
  version: Schema.Int,
  /** False where the library already had it. */
  created: Schema.Boolean,
});

/** Changes what is kept on the part itself; its versions never change. */
export const StudioLibraryEditInput = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
  kind: StudioPartKind,
  purchasing: StudioPartPurchasing,
  links: Schema.Array(StudioPartLink),
  trashed: Schema.Boolean,
});
export type StudioLibraryEditInput = typeof StudioLibraryEditInput.Type;

/** Adds a datasheet or an image to a part (`data`, base64), or takes one off it (null). */
export const StudioLibraryFileInput = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  data: Schema.NullOr(
    Schema.String.check(Schema.isMaxLength(Math.ceil(STUDIO_PART_FILE_MAX_BYTES / 3) * 4)),
  ),
});
export type StudioLibraryFileInput = typeof StudioLibraryFileInput.Type;

/** A library part as a project holds it: one version at chosen sizes, whole without the library. */
export const StudioLinkedPart = Schema.Struct({
  /** Its module and function in the project's scripts: `lib_bracket`. */
  module: TrimmedNonEmptyString,
  part: Schema.String,
  name: Schema.String,
  kind: StudioPartKind,
  version: Schema.Int,
  /** The library's newest version; null where this computer's library has no such part. */
  latest: Schema.NullOr(Schema.Int),
  state: Schema.Literals(["current", "update", "missing", "trashed"]),
  /** Its files are not as Stark wrote them. */
  modified: Schema.Boolean,
  /** The sizes chosen for it; the rest are the version's defaults. */
  sizes: Sizes,
  facts: StudioPartFacts,
  purchasing: StudioPartPurchasing,
  links: Schema.Array(StudioPartLink),
  /** What the person sees, sent back with a change, which is refused when the files moved on. */
  hash: Schema.String,
  /** Scripts that use it, itself or through another, from the project's folder. */
  usedBy: Schema.Array(Schema.String),
  /** Scripts that did not build with it, and when, until the library builds them again. */
  failed: Schema.Array(
    Schema.Struct({
      script: Schema.String,
      reason: Schema.String,
      at: Schema.String,
      /** It or a script it imports changed since, so whether it builds now is not known. */
      changed: Schema.Boolean,
    }),
  ),
  /** Its files from before the last change are kept. */
  previous: Schema.Boolean,
});
export type StudioLinkedPart = typeof StudioLinkedPart.Type;

export const StudioLibraryLinksInput = Schema.Struct({ cwd: TrimmedNonEmptyString });
export const StudioLibraryLinksResult = Schema.Struct({ links: Schema.Array(StudioLinkedPart) });
export type StudioLibraryLinksResult = typeof StudioLibraryLinksResult.Type;

export const StudioLibraryInsertInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  id: TrimmedNonEmptyString,
  version: Schema.Int,
  sizes: Sizes,
});
export type StudioLibraryInsertInput = typeof StudioLibraryInsertInput.Type;

export const StudioLibraryInsertResult = Schema.Struct({ module: Schema.String });

export const StudioLibraryCompareInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  module: TrimmedNonEmptyString,
  version: Schema.Int,
  /** Null keeps the chosen sizes that still exist. */
  sizes: Schema.NullOr(Sizes),
});
export type StudioLibraryCompareInput = typeof StudioLibraryCompareInput.Type;

/** One thing that differs between the part in the project and the version compared. */
export const StudioLibraryDifference = Schema.Struct({
  what: Schema.String,
  /** Null: not there before, or not there after. */
  before: Schema.NullOr(Schema.String),
  after: Schema.NullOr(Schema.String),
  /** Scripts that name the connection point this is about. */
  usedBy: Schema.Array(Schema.String),
});
export type StudioLibraryDifference = typeof StudioLibraryDifference.Type;

export const StudioLibraryCompareResult = Schema.Struct({
  /** The sizes it would have: the chosen ones the version still offers. */
  sizes: Sizes,
  offered: Schema.Array(StudioPartSize),
  differences: Schema.Array(StudioLibraryDifference),
  notes: Schema.Array(Schema.Struct({ version: Schema.Int, notes: Schema.String })),
  hash: Schema.String,
});
export type StudioLibraryCompareResult = typeof StudioLibraryCompareResult.Type;

/**
 * `update` moves the part to a version and sizes, `restore` puts back its files from before the last
 * change, `unlink` leaves the project its shape with no updates, `remove` takes it out,
 * `rebuild` builds it and what uses it again as they are.
 */
export const StudioLibraryChangeInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  module: TrimmedNonEmptyString,
  hash: Schema.String,
  change: Schema.Union([
    Schema.Struct({ type: Schema.Literal("update"), version: Schema.Int, sizes: Sizes }),
    Schema.Struct({ type: Schema.Literals(["restore", "unlink", "remove", "rebuild"]) }),
  ]),
});
export type StudioLibraryChangeInput = typeof StudioLibraryChangeInput.Type;

export const StudioLibraryChangeResult = Schema.Struct({
  /** Scripts built again with the changed part. */
  built: Schema.Array(Schema.String),
  failed: Schema.Array(Schema.Struct({ script: Schema.String, reason: Schema.String })),
});
export type StudioLibraryChangeResult = typeof StudioLibraryChangeResult.Type;

/** A library step stopped. The message is shown to the person as it is. */
export class StudioLibraryError extends Schema.TaggedError<StudioLibraryError>()(
  "StudioLibraryError",
  { message: Schema.String },
) {}
