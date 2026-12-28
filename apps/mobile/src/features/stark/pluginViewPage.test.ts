import { describe, expect, it } from "vite-plus/test";

import { pluginViewPage } from "./pluginViewPage";

describe("pluginViewPage", () => {
  it("keeps the view's own markup from ending the outer script", () => {
    const page = pluginViewPage(
      { html: "<!doctype html><script>1</script><!-- x -->", csp: null },
      "s",
    );
    expect(page.match(/<\/script>/g)).toHaveLength(1);
    expect(page).not.toContain("<!-- x");
  });

  it("puts the view's policy before its first script, after the doctype", () => {
    const page = pluginViewPage({ html: "<!doctype html><script>1</script>", csp: null }, "s");
    const source = /frame\.srcdoc=(".*");\}\)\(\);/.exec(page)![1]!;
    const html = JSON.parse(source) as string;
    expect(html).toMatch(/^<!doctype html><meta http-equiv="Content-Security-Policy"/);
    expect(html).toContain("connect-src 'none'");
  });
});
