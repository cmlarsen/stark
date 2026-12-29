import { expect, it } from "vite-plus/test";

import { srcdocPluginViewHtml } from "./pluginViewHost";

it("lets a browser's view run the scripts and workers it builds, and nothing off the page", () => {
  const html = srcdocPluginViewHtml({
    html: "<!doctype html><script>1</script>",
    csp: null,
  } as Parameters<typeof srcdocPluginViewHtml>[0]);
  const policy = /Content-Security-Policy" content="([^"]*)"/.exec(html)![1]!;
  expect(policy).toMatch(/script-src [^;]*blob:/);
  expect(policy).toContain("worker-src blob:");
  expect(policy).toContain("connect-src 'none'");
  expect(html.indexOf("Content-Security-Policy")).toBeLessThan(html.indexOf("<script>"));
});
