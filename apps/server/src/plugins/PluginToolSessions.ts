/**
 * Codex ignores `notifications/tools/list_changed`, so a provider can keep a stale tool list for its
 * whole session. When the plugin tools agents see change, every live provider session is released
 * once idle (`releaseWhenIdle`) and its thread's next turn resumes with the current tools.
 */
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ProviderSessionManager from "../orchestration-v2/ProviderSessionManager.ts";
import * as PluginService from "./PluginService.ts";
import * as PluginStore from "./PluginStore.ts";

/** What an agent sees of the tools and skills: each tool's name and definition, plus skill roots. */
const toolsSignature = (
  tools: ReadonlyArray<PluginService.AgentTool>,
  skillRoots: ReadonlyArray<string>,
) =>
  JSON.stringify([
    tools
      .map((tool) => {
        const { _meta: _ignored, ...definition } = tool.tool;
        return [tool.name, definition] as const;
      })
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    [...skillRoots].toSorted(),
  ]);

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const plugins = yield* PluginService.PluginService;
    const pluginStore = yield* Effect.serviceOption(PluginStore.PluginStore);
    const sessions = yield* ProviderSessionManager.ProviderSessionManagerV2;
    const signature = Effect.all([
      plugins.agentTools,
      PluginStore.pluginSkillRoots(pluginStore),
    ]).pipe(Effect.map(([tools, skillRoots]) => toolsSignature(tools, skillRoots)));
    let seen = yield* signature;
    yield* plugins.changes.pipe(
      Stream.runForEach(() =>
        Effect.gen(function* () {
          const now = yield* signature;
          if (now === seen) return;
          seen = now;
          yield* sessions.releaseWhenIdle;
        }),
      ),
      Effect.forkScoped,
    );
  }),
);
