import { assert, describe, it } from "@effect/vitest";
import {
  EnvironmentId,
  ProviderInstanceId,
  type StudioLibraryPart,
  type StudioLibraryReleaseInput,
  ThreadId,
} from "@t3tools/contracts";
import { McpSchema } from "effect/ai";
import type { McpServer } from "effect/ai";
import * as Effect from "effect/Effect";

import * as PluginService from "../../../plugins/PluginService.ts";
import * as StudioLibrary from "../../../studio/StudioLibrary.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import { alreadyKept, register } from "./tools.ts";

type Registration = Parameters<McpServer.McpServer["Service"]["addTool"]>[0];

const part = (more: object = {}) =>
  ({
    id: "nema-17-0000000a",
    name: "NEMA 17",
    kind: "third-party",
    trashedAt: null,
    origin: { folder: "/work/rover", script: "parts/imported/nema17.py", model: "nema17" },
    purchasing: { maker: "StepperOnline", partNumber: "17HS-19", supplier: "", price: null },
    links: [],
    files: [],
    home: "/library/nema",
    uses: [],
    versions: [
      {
        number: 2,
        facts: {
          bounds: [42.3, 42.3, 40],
          weight: null,
          materials: [],
          sizes: [],
          connections: [{ name: "shaft" }],
          holes: [],
        },
      },
    ],
    ...more,
  }) as unknown as StudioLibraryPart;

const thread: McpInvocationContext.McpInvocationScope = {
  environmentId: EnvironmentId.make("environment"),
  capabilities: new Set(),
  issuedAt: 0,
  requestNamespace: "test",
  thread: {
    threadId: ThreadId.make("thread-1"),
    providerSessionId: "session",
    providerInstanceId: ProviderInstanceId.make("claude"),
  },
  client: undefined,
};

/** The tools over a library that holds `parts`, called as a chat that works in /work/rover. */
const setup = Effect.fnUntraced(function* (parts: ReadonlyArray<StudioLibraryPart>) {
  const tools = new Map<string, Registration>();
  const released: StudioLibraryReleaseInput[] = [];
  const inserted: unknown[] = [];
  const created: unknown[] = [];
  yield* register((tool) => Effect.sync(() => void tools.set(tool.tool.name, tool))).pipe(
    Effect.provideService(StudioLibrary.StudioLibrary, {
      list: () => Effect.succeed({ parts }),
      links: () => Effect.succeed({ links: [] }),
      release: (input: StudioLibraryReleaseInput) =>
        Effect.sync(() => {
          released.push(input);
          return { id: "new", version: 1, wroteScript: null };
        }),
      hardware: (spec: unknown) =>
        Effect.sync(() => {
          created.push(spec);
          return { id: "screw-0000000b", version: 1, created: true };
        }),
      insert: (input: unknown) =>
        Effect.sync(() => {
          inserted.push(input);
          return { module: "lib_nema_17" };
        }),
    } as unknown as StudioLibrary.StudioLibrary["Service"]),
    Effect.provideService(PluginService.PluginService, {
      workspace: () => Effect.succeed("/work/rover"),
    } as unknown as PluginService.PluginService["Service"]),
  );
  const call = (name: string, input: unknown, scope = thread) =>
    tools
      .get(name)!
      .handle(input)
      .pipe(
        Effect.provideService(McpInvocationContext.McpInvocationContext, scope),
        Effect.provideService(
          McpSchema.McpRequestContext,
          {} as McpSchema.McpRequestContext["Service"],
        ),
        Effect.map((result) => {
          const { content, isError } = result as McpSchema.CallToolResult;
          const said = content[0]?.type === "text" ? content[0].text : "";
          return { failed: isError === true, said };
        }),
      );
  return { tools, call, released, inserted, created };
});

describe("the parts library's tools", () => {
  it.effect("offers no tool that updates, removes or trashes a part", () =>
    Effect.gen(function* () {
      const { tools } = yield* setup([]);
      assert.deepEqual(
        [...tools.keys()],
        ["library_search", "library_insert", "library_hardware", "library_add"],
      );
    }),
  );

  it.effect("finds a part with what was not checked said so, and leaves out Trash", () =>
    Effect.gen(function* () {
      const { call } = yield* setup([part(), part({ id: "old", trashedAt: "2026" })]);
      const { said } = yield* call("library_search", { query: "nema 42.3 mm" });
      const { found, parts } = JSON.parse(said);
      assert.strictEqual(found, 1);
      assert.strictEqual(parts[0].weightGrams, "not checked");
      assert.strictEqual(JSON.parse((yield* call("library_search", {})).said).found, 1);
    }),
  );

  it.effect("inserts the newest version into the calling chat's project", () =>
    Effect.gen(function* () {
      const { call, inserted } = yield* setup([part()]);
      yield* call("library_insert", { id: "nema-17-0000000a" });
      assert.deepEqual(inserted, [
        { cwd: "/work/rover", id: "nema-17-0000000a", version: 2, sizes: {} },
      ]);
      assert.isTrue((yield* call("library_insert", { id: "none" })).failed);
      const outside = { ...thread, thread: undefined };
      assert.isTrue((yield* call("library_insert", { id: "nema-17-0000000a" }, outside)).failed);
      assert.lengthOf(inserted, 1);
    }),
  );

  it.effect("creates standard hardware from an agent's words, and says what there is instead", () =>
    Effect.gen(function* () {
      const { call, created, inserted } = yield* setup([]);
      const screw = { standard: "ISO 4762", size: "M3", length: 8, material: "A2-70" };
      const { said } = yield* call("library_hardware", screw);
      assert.deepEqual(created, [
        { standard: "iso-4762", size: "M3-0.5", length: 8, material: "stainless-a2-70" },
      ]);
      assert.deepEqual(inserted, [
        { cwd: "/work/rover", id: "screw-0000000b", version: 1, sizes: {} },
      ]);
      assert.include(JSON.parse(said).otherMaterials, "Steel 12.9");
      const long = yield* call("library_hardware", { ...screw, length: 9 });
      assert.isTrue(long.failed);
      assert.include(long.said, "5, 6, 8, 10");
      assert.lengthOf(created, 1);
    }),
  );

  it.effect("adds a sourced part as a new third-party part, and not one already kept", () =>
    Effect.gen(function* () {
      const { call, released } = yield* setup([part()]);
      const bearing = {
        script: "parts/imported/bearing_608.py",
        name: "608 bearing",
        price: { amount: 1.2, currency: "USD", quantity: 1 },
      };
      assert.isFalse((yield* call("library_add", bearing)).failed);
      assert.strictEqual(released[0]!.id, null);
      assert.strictEqual(released[0]!.model, "bearing_608");
      assert.strictEqual(released[0]!.kind, "third-party");
      assert.match(released[0]!.purchasing.price!.date, /^\d{4}-\d{2}-\d{2}$/);
      const again = yield* call("library_add", { ...bearing, partNumber: "17hs19" });
      assert.include(again.said, "nema-17-0000000a");
      assert.lengthOf(released, 1);
    }),
  );
});

it("knows a kept part by its script, or its number from the same maker", () => {
  const added = { cwd: "/w", script: "a.py", model: "a", maker: "", partNumber: "" };
  const kept = (more: object) => alreadyKept([part()], { ...added, ...more }) !== undefined;
  assert.isFalse(kept({}));
  assert.isTrue(kept({ cwd: "/work/rover", script: "parts/imported/nema17.py", model: "nema17" }));
  assert.isTrue(kept({ partNumber: "17HS 19", maker: "stepperonline" }));
  assert.isFalse(kept({ partNumber: "17HS-19", maker: "Moons" }));
});
