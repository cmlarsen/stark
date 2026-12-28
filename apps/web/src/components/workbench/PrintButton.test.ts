import { describe, expect, it } from "vite-plus/test";

import { needsSetup, printPlan, setupPrompt } from "./PrintButton";

const MODEL = "e1583e71-9801-51ee-8932-367cba35ce8f";
const none = () => undefined;

describe("asking the agent to set a part up", () => {
  it("is only on the server's word", () => {
    expect(needsSetup({ structuredContent: { ask: true } })).toBe(true);
    expect(needsSetup({ structuredContent: { ask: false } })).toBe(false);
    expect(needsSetup({ isError: true, content: [] })).toBe(false);
    expect(needsSetup(null)).toBe(false);
  });
  it("names the file, not its folder", () => {
    expect(setupPrompt("/p/hook/parts/hook.stl")).toBe(
      "Set up hook.stl for printing. Choose the orientation and supports.",
    );
  });
});

describe("what Print slices", () => {
  it("is a mesh as it is, in full, and an STL of a STEP under a name of its own", () => {
    expect(printPlan("/p/hook/", "./parts/hook.STEP", none)).toEqual({
      file: "/p/hook/parts/hook-from-step.stl",
      source: "/p/hook/parts/hook.STEP",
    });
    expect(printPlan("/p/hook", "/p/hook/a.3mf", none)?.file).toBe("/p/hook/a.3mf");
  });
  it("is a fresh STL of a model, never a STEP left beside it", () => {
    expect(printPlan("/p/hook", MODEL, () => "/p/hook/parts/hook.py")).toEqual({
      file: "/p/hook/parts/hook.stl",
      source: MODEL,
    });
  });
  it("is nothing for a model not read yet, or a document", () => {
    expect(printPlan("/p/hook", MODEL, none)).toBeNull();
    expect(printPlan("/p/hook", "docs/print.md", none)).toBeNull();
  });
});
