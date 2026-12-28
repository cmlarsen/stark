/**
 * The parts library for an agent: it finds a part, puts one in its chat's project, and adds one it
 * sourced. Updating, removing and trashing a part stay with the person, so no tool does them.
 */
import type {
  StudioLibraryPart,
  StudioLinkedPart,
  StudioPartKind as PartKind,
} from "@t3tools/contracts";
import { StudioPartKind, StudioPartLink, StudioPartPrice } from "@t3tools/contracts";
import { appName } from "@t3tools/shared/appName";
import { findHardware, HARDWARE, materialLabel } from "@t3tools/shared/studioHardware";
import { matchesPart } from "@t3tools/shared/studioLibrarySearch";
import type { McpServer } from "effect/ai";
import { McpSchema, Tool } from "effect/ai";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import * as PluginService from "../../../plugins/PluginService.ts";
import * as StudioLibrary from "../../../studio/StudioLibrary.ts";
import { advertisedJsonSchema } from "../../advertisedJsonSchema.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

type AddTool = McpServer.McpServer["Service"]["addTool"];

const MAX_FOUND = 20;
const text = (description: string) => Schema.optional(Schema.String.annotate({ description }));

const SearchInput = Schema.Struct({
  query: Schema.optional(
    Schema.String.check(Schema.isMaxLength(200)).annotate({
      description:
        'Words and sizes in mm, such as "nema 17" or "pulley 5 mm bore". Omit to list all.',
    }),
  ),
  kind: Schema.optional(StudioPartKind),
});
const InsertInput = Schema.Struct({
  id: Schema.String.annotate({ description: "The part's id from library_search." }),
  version: Schema.optional(Schema.Int.annotate({ description: "Defaults to the newest." })),
  sizes: Schema.optional(
    Schema.Record(Schema.String, Schema.Finite).annotate({
      description: "Sizes to set, by the names library_search gives. The rest keep their value.",
    }),
  ),
});
const HardwareInput = Schema.Struct({
  standard: Schema.String.annotate({
    description: `One of: ${HARDWARE.map(({ id, noun }) => `${id} (${noun})`).join("; ")}.`,
  }),
  size: Schema.String.annotate({
    description:
      "As the standard writes it: M3, 1/4-20, #10-32, 608-2Z for a bearing, 10 mm for a retaining ring, 025 for an O-ring.",
  }),
  length: Schema.optional(
    Schema.Finite.annotate({
      description: "A screw's length in mm, or in inches for ASME. Omit for the rest.",
    }),
  ),
  material: text(
    "Material and grade: Steel 12.9, Stainless steel A2-70, Brass. Defaults to the usual one.",
  ),
});
const AddInput = Schema.Struct({
  script: Schema.String.annotate({
    description: "The part's script in the project, such as parts/imported/nema17.py.",
  }),
  model: text("The model's function in the script. Defaults to the script's name."),
  name: Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty()).annotate({
    description: "What a person calls it, such as NEMA 17 motor, 40 mm.",
  }),
  kind: Schema.optional(StudioPartKind.annotate({ description: "Defaults to third-party." })),
  maker: text("As the source page gives it."),
  partNumber: text("As the source page gives it."),
  supplier: text("Who sells it."),
  price: Schema.optional(
    Schema.Struct(Struct.omit(StudioPartPrice.fields, ["date"])).annotate({
      description: "Only a price you read on the supplier's page this turn.",
    }),
  ),
  weightGrams: Schema.optional(
    Schema.Finite.check(Schema.isGreaterThan(0)).annotate({
      description: "Only from its datasheet or page. Omit to keep the model's.",
    }),
  ),
  links: Schema.optional(
    Schema.Array(StudioPartLink).annotate({
      description: "Its source page, product page and datasheet.",
    }),
  ),
});

/** A part as an agent chooses one: its newest version's facts, and where it already is. */
function foundPart(part: StudioLibraryPart, links: ReadonlyArray<StudioLinkedPart>) {
  const { number, facts } = part.versions[0]!;
  return {
    id: part.id,
    name: part.name,
    kind: part.kind,
    version: number,
    ...part.purchasing,
    outsideSizeMm: facts.bounds,
    weightGrams: facts.weight?.grams ?? "not checked",
    materials: facts.materials,
    sizes: facts.sizes,
    connectionPoints: facts.connections.map(({ name }) => name),
    holeDiametersMm: [...new Set(facts.holes.map(({ diameter }) => diameter))],
    links: part.links,
    files: part.files.map(({ name }) => `${part.home}/files/${name}`),
    inThisProject: links
      .filter((link) => link.part === part.id)
      .map(({ module, version, sizes }) => ({ module, version, sizes })),
    usedIn: part.uses.map(({ name, version, scripts }) => ({ name, version, scripts })),
  };
}

const bare = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The part already kept from this script, or with this part number from the same maker. */
export const alreadyKept = (
  parts: ReadonlyArray<StudioLibraryPart>,
  added: {
    readonly cwd: string;
    readonly script: string;
    readonly model: string;
    readonly maker: string;
    readonly partNumber: string;
  },
) =>
  parts.find(({ trashedAt, origin, purchasing }) => {
    if (trashedAt !== null) return false;
    if (
      origin.folder === added.cwd &&
      origin.script === added.script &&
      origin.model === added.model
    )
      return true;
    const [kept, maker] = [bare(purchasing.maker), bare(added.maker)];
    return (
      bare(added.partNumber) !== "" &&
      bare(purchasing.partNumber) === bare(added.partNumber) &&
      (kept === "" || maker === "" || kept === maker)
    );
  });

const refused = (message: string) =>
  new McpSchema.CallToolResult({ isError: true, content: [{ type: "text", text: message }] });
const answered = (value: unknown) =>
  new McpSchema.CallToolResult({ content: [{ type: "text", text: JSON.stringify(value) }] });

/** Registers the library's tools, where the server has a library. */
export const register = Effect.fn("PartsLibraryTools.register")(function* (addTool: AddTool) {
  // Absent from test servers that do not run Studio's services.
  const services = yield* Effect.all([
    Effect.serviceOption(StudioLibrary.StudioLibrary),
    Effect.serviceOption(PluginService.PluginService),
  ]);
  const [foundLibrary, foundPlugins] = services;
  if (Option.isNone(foundLibrary) || Option.isNone(foundPlugins)) return;
  const library = foundLibrary.value;
  const plugins = foundPlugins.value;

  const add = <P extends Schema.Codec<unknown, unknown> & Schema.Struct<Schema.Struct.Fields>>(
    name: string,
    description: string,
    parameters: P,
    readOnly: boolean,
    run: (
      input: P["Type"],
      cwd: string,
    ) => Effect.Effect<McpSchema.CallToolResult, { readonly message: string }>,
  ) =>
    addTool({
      tool: new McpSchema.Tool({
        name,
        description,
        inputSchema: advertisedJsonSchema(Tool.make(name, { description, parameters })),
        annotations: { readOnlyHint: readOnly, destructiveHint: false },
      }),
      annotations: Context.make(
        McpSchema.EnabledWhen,
        McpInvocationContext.hiddenFromOutsideClients,
      ),
      handle: Effect.fn("PartsLibraryTools.handle")(
        function* (payload: unknown) {
          const scope = yield* Effect.serviceOption(McpInvocationContext.McpInvocationContext);
          const thread = Option.isSome(scope) ? scope.value.thread : undefined;
          if (thread === undefined)
            return refused(
              `Library tools run inside a ${appName()} chat; this MCP client has no chat.`,
            );
          const input = yield* Schema.decodeUnknownEffect(parameters)(payload ?? {});
          return yield* run(input, yield* plugins.workspace(thread.threadId));
        },
        Effect.catch((error) => Effect.succeed(refused(error.message))),
      ),
    });

  yield* add(
    "library_search",
    "Search the person's parts library: their own designs and third-party parts (motors, bearings, fasteners, connectors), kept for any project. Search it before you source or draw such a part. Gives each part's sizes, weight, price, connection points, files, and where it is used.",
    SearchInput,
    true,
    ({ query = "", kind }, cwd) =>
      Effect.gen(function* () {
        const { parts } = yield* library.list({});
        const { links } = yield* library.links({ cwd });
        const found = parts.filter(
          (part) =>
            part.trashedAt === null &&
            (kind === undefined || part.kind === kind) &&
            matchesPart(part, query),
        );
        return answered({
          found: found.length,
          parts: found.slice(0, MAX_FOUND).map((part) => foundPart(part, links)),
          ...(found.length > MAX_FOUND ? { next: "Add a word to see the rest." } : {}),
        });
      }),
  );
  yield* add(
    "library_insert",
    "Put a parts library part in this project, as parts/library/<module>.py and its STEP. It changes no other file: place it in the assembly yourself. A part already in the project at that version and sizes is reused.",
    InsertInput,
    false,
    ({ id, version, sizes = {} }, cwd) =>
      Effect.gen(function* () {
        const part = (yield* library.list({})).parts.find((each) => each.id === id);
        if (part === undefined)
          return refused(
            "Cannot insert part. It is not in the library. Use an id from library_search.",
          );
        const number = version ?? part.versions[0]!.number;
        const { module } = yield* library.insert({ cwd, id, version: number, sizes });
        return answered({
          script: `parts/library/${module}.py`,
          version: number,
          use: `from ${module} import ${module}, ${module}_at`,
          connectionPoints:
            part.versions
              .find((each) => each.number === number)
              ?.facts.connections.map(({ name }) => name) ?? [],
        });
      }),
  );
  yield* add(
    "library_hardware",
    "Put standard hardware in this project: screws, nuts, washers, heat-set inserts, ball bearings, retaining rings and O-rings, at the standard's sizes and in a chosen material and grade. The first use creates the part and keeps it in the person's parts library; later uses reuse it. Use this instead of drawing or sourcing such a part. A size or material that is not offered is refused with what is.",
    HardwareInput,
    false,
    ({ length = null, material = null, ...wanted }, cwd) =>
      Effect.gen(function* () {
        const item = findHardware({ ...wanted, length, material });
        if ("problem" in item) return refused(`Cannot create hardware. ${item.problem}`);
        const { id, version } = yield* library.hardware(item.spec);
        const { module } = yield* library.insert({ cwd, id, version, sizes: {} });
        return answered({
          name: item.name,
          script: `parts/library/${module}.py`,
          use: `from ${module} import ${module}, ${module}_at`,
          connectionPoints: item.standard.shape === "screw" ? ["seat", "tip"] : ["bottom", "top"],
          material: item.material === null ? "not a choice" : materialLabel(item.material),
          otherMaterials: item.standard.materials
            .filter((each) => each !== item.material)
            .map(materialLabel),
        });
      }),
  );
  yield* add(
    "library_add",
    "Keep a part of this project in the person's parts library, for use in any project. Only when the person asked for it or said yes. Builds the part from its script, so the script must run. It adds new parts only: the person releases versions and edits parts.",
    AddInput,
    false,
    (input, cwd) =>
      Effect.gen(function* () {
        const { script, maker = "", partNumber = "", supplier = "", price, links = [] } = input;
        const kind: PartKind = input.kind ?? "third-party";
        const model = input.model ?? script.replace(/^.*\//, "").replace(/\.py$/, "");
        const kept = alreadyKept((yield* library.list({})).parts, {
          cwd,
          script,
          model,
          maker,
          partNumber,
        });
        if (kept !== undefined)
          return refused(`Cannot add part. The library has it as ${kept.name} (id ${kept.id}).`);
        const today = DateTime.formatIsoDate(
          DateTime.setZone(yield* DateTime.now, DateTime.zoneMakeLocal()),
        );
        const { id, version } = yield* library.release({
          id: null,
          cwd,
          script,
          model,
          name: input.name,
          kind,
          purchasing: {
            maker,
            partNumber,
            supplier,
            price: price === undefined ? null : { ...price, date: today },
          },
          links,
          weightGrams: input.weightGrams ?? null,
          notes: "",
        });
        return answered({ id, version, name: input.name });
      }),
  );
});
