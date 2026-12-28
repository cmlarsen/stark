import { describe, expect, it } from "vite-plus/test";

import {
  makePluginViewDocuments,
  MAX_STAGED_PLUGIN_VIEWS,
  pluginViewNavigationAllowed,
} from "./pluginViewDocuments.ts";

describe("staged plugin views", () => {
  it("serves a staged document with its policy until it is released", async () => {
    let next = 0;
    const documents = makePluginViewDocuments(() => `id${next++}`);
    const url = documents.stage("<p>hi</p>", { connectDomains: ["https://a.test"] });
    expect(url).toBe("mcp-app://id0/index.html");
    const response = documents.serve(url);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<p>hi</p>");
    expect(response.headers.get("content-security-policy")).toContain("connect-src https://a.test");
    // Any path on the origin is the same document.
    expect(documents.serve("mcp-app://id0/other").status).toBe(200);
    expect(documents.release(url)).toBe("mcp-app://id0");
    expect(documents.serve(url).status).toBe(404);
    expect(documents.release("https://example.com/")).toBeNull();
  });

  it("forgets the oldest documents past the cap", () => {
    let next = 0;
    const documents = makePluginViewDocuments(() => `id${next++}`);
    const first = documents.stage("first", null);
    for (let index = 0; index < MAX_STAGED_PLUGIN_VIEWS; index++) documents.stage("x", null);
    expect(documents.serve(first).status).toBe(404);
    expect(documents.serve(`mcp-app://id${MAX_STAGED_PLUGIN_VIEWS}/index.html`).status).toBe(200);
  });
});

describe("plugin view navigation", () => {
  it("keeps a view frame on its own origin", () => {
    expect(pluginViewNavigationAllowed("mcp-app://a/index.html", "mcp-app://a/next")).toBe(true);
    expect(pluginViewNavigationAllowed("mcp-app://a/index.html", "mcp-app://b/index.html")).toBe(
      false,
    );
    expect(pluginViewNavigationAllowed("mcp-app://a/index.html", "https://example.com")).toBe(
      false,
    );
  });

  it("leaves other frames alone", () => {
    expect(pluginViewNavigationAllowed("https://example.com", "mcp-app://a/index.html")).toBe(true);
    expect(pluginViewNavigationAllowed(undefined, "https://example.com")).toBe(true);
  });
});
