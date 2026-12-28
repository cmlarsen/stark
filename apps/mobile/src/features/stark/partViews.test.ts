import type { InstalledPlugin, OrchestrationV2TurnItem } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { partViews } from "./partViews";

const plugin = (id: string, tool: string, title: string) =>
  ({
    id,
    displayName: id,
    enabled: true,
    views: [
      { server: id, tool, title, resourceUri: `ui://${id}`, entrypoints: [{ type: "thread" }] },
    ],
  }) as unknown as InstalledPlugin;

const PLUGINS = [plugin("text-to-cad", "cad_open", "CAD"), plugin("print", "print_open", "Print")];

const call = (toolName: string, input: unknown, status = "completed") => ({
  item: {
    type: "dynamic_tool",
    toolName,
    input,
    status,
    completedAt: null,
  } as unknown as OrchestrationV2TurnItem,
});

const MODEL = "e8035767-8809-5dbe-9f01-5bd17cbbbda6";

describe("partViews", () => {
  it("lists each part once per page, newest first, from Claude's and Codex's tool names", () => {
    const views = partViews(PLUGINS, [
      call("t3-code.text-to-cad__cad_open", { source: "/p/parts/hook.step" }),
      call("mcp__t3-code__print__print_open", { part: "/p/parts/hook.stl" }),
      call("t3-code.text-to-cad__cad_open", { source: MODEL }),
      call("t3-code.text-to-cad__cad_open", { source: "/p/parts/hook.step" }),
    ]);
    expect(views.map((view) => [view.viewTitle, view.title])).toEqual([
      ["CAD", "hook.step"],
      ["CAD", "CAD"],
      ["Print", "hook.stl"],
    ]);
    expect(views[2]!.arguments).toEqual({ part: "/p/parts/hook.stl" });
  });

  it("leaves out other tools and calls still running", () => {
    expect(
      partViews(PLUGINS, [
        call("t3-code.print__print_prepare", {}),
        call("t3-code.text-to-cad__cad_open", { source: MODEL }, "running"),
      ]),
    ).toEqual([]);
  });
});
