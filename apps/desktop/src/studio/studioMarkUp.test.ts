import { describe, expect, it, vi } from "vite-plus/test";

import { markUp } from "./studioMarkUp.ts";

const frame = (url: string, answer: unknown = true) => ({
  url,
  executeJavaScript: vi.fn(async () => answer),
});

describe("markUp", () => {
  it("presses Draw in the view asked for, and in no other", async () => {
    const other = frame("mcp-app://a/index.html");
    const view = frame("mcp-app://b/index.html");
    expect(await markUp([other, view], view.url)).toBe(true);
    expect(view.executeJavaScript).toHaveBeenCalledOnce();
    expect(other.executeJavaScript).not.toHaveBeenCalled();
  });

  it("never runs in a page that is not a plug-in's view", async () => {
    const page = frame("http://127.0.0.1/");
    expect(await markUp([page], page.url)).toBe(false);
    expect(await markUp([page], undefined)).toBe(false);
    expect(page.executeJavaScript).not.toHaveBeenCalled();
  });

  it("says when the view has no drawing tool", async () => {
    const view = frame("mcp-app://b/index.html", false);
    expect(await markUp([view], view.url)).toBe(false);
    expect(await markUp([], view.url)).toBe(false);
  });
});
