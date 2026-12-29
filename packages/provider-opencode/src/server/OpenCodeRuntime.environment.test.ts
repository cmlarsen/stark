import type { OpencodeClient } from "@opencode-ai/sdk/v2";
import { it as effectIt } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { describe, expect, it } from "vite-plus/test";

import * as OpenCodeRuntime from "./OpenCodeRuntime.ts";
import { openCodePermissionRules } from "./adapter.ts";

describe("resolveOpenCodeServerPassword", () => {
  it("uses the settings password when local settings and environment differ", () => {
    expect(
      OpenCodeRuntime.resolveOpenCodeServerPassword(
        {
          external: false,
          serverPassword: "settings-password",
          environment: { OPENCODE_SERVER_PASSWORD: "environment-password" },
        },
        {},
      ),
    ).toBe("settings-password");
  });

  it("does not send an inherited local password to an external server", () => {
    expect(
      OpenCodeRuntime.resolveOpenCodeServerPassword(
        { external: true, environment: { OPENCODE_SERVER_PASSWORD: "local-secret" } },
        { OPENCODE_SERVER_PASSWORD: "inherited-secret" },
      ),
    ).toBeUndefined();
  });
});

function makeHealthClient(
  result: (options?: { readonly signal?: AbortSignal }) => Promise<unknown>,
): OpencodeClient {
  return {
    global: {
      health: result,
    },
  } as unknown as OpencodeClient;
}

describe("verifyOpenCodeServerVersion", () => {
  effectIt.effect("rejects a server below the supported version", () =>
    Effect.gen(function* () {
      const error = yield* OpenCodeRuntime.verifyOpenCodeServerVersion(
        makeHealthClient(() => Promise.resolve({ data: { healthy: true, version: "1.14.18" } })),
      ).pipe(Effect.flip);
      expect(error).toBeInstanceOf(OpenCodeRuntime.OpenCodeRuntimeError);
      expect(error.detail).toContain("v1.14.18 is too old");
    }),
  );
});

describe("withOpenCodeSkillPaths", () => {
  it("merges plugin skill paths into OPENCODE_CONFIG_CONTENT without dropping existing config", () => {
    const empty = OpenCodeRuntime.withOpenCodeSkillPaths({}, ["/plugins/cad/skills"]);
    expect(JSON.parse(empty.OPENCODE_CONFIG_CONTENT ?? "")).toEqual({
      skills: { paths: ["/plugins/cad/skills"] },
    });

    const merged = OpenCodeRuntime.withOpenCodeSkillPaths(
      {
        OPENCODE_CONFIG_CONTENT: JSON.stringify({
          model: "google/gemini-2.5-pro",
          skills: { paths: ["/user/skills", "/plugins/cad/skills"] },
        }),
      },
      ["/plugins/cad/skills", "/plugins/jobs/skills"],
    );
    expect(JSON.parse(merged.OPENCODE_CONFIG_CONTENT ?? "")).toEqual({
      model: "google/gemini-2.5-pro",
      skills: { paths: ["/user/skills", "/plugins/cad/skills", "/plugins/jobs/skills"] },
    });

    const unchanged = OpenCodeRuntime.withOpenCodeSkillPaths({ FOO: "bar" }, []);
    expect(unchanged).toEqual({ FOO: "bar" });

    const invalid = OpenCodeRuntime.withOpenCodeSkillPaths(
      { OPENCODE_CONFIG_CONTENT: "// jsonc comment\n{}" },
      ["/plugins/cad/skills"],
    );
    expect(invalid.OPENCODE_CONFIG_CONTENT).toBe("// jsonc comment\n{}");
  });

  it("allows external_directory rules for runtimePolicy.additionalDirectories", () => {
    const rules = openCodePermissionRules({
      runtimeMode: "approval-required",
      interactionMode: "default",
      cwd: "/workspace",
      additionalDirectories: ["/workspace-cad/", "/stark-projects/rig"],
    });
    expect(rules).toContainEqual({
      permission: "external_directory",
      pattern: "/workspace-cad",
      action: "allow",
    });
    expect(rules).toContainEqual({
      permission: "external_directory",
      pattern: "/workspace-cad/*",
      action: "allow",
    });
    expect(rules).toContainEqual({
      permission: "external_directory",
      pattern: "/stark-projects/rig/*",
      action: "allow",
    });
  });
});
