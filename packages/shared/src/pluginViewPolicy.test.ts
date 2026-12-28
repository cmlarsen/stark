import { describe, expect, it } from "vite-plus/test";

import { pluginViewContentSecurityPolicy } from "./pluginViewPolicy.ts";

const directives = (policy: string) =>
  Object.fromEntries(
    policy.split("; ").map((directive) => {
      const [name, ...values] = directive.split(" ");
      return [name, values];
    }),
  );

describe("plugin view policy", () => {
  it("allows inline code and blob workers but no network by default", () => {
    const policy = directives(pluginViewContentSecurityPolicy(null));
    expect(policy["script-src"]).toEqual(["'unsafe-inline'", "'wasm-unsafe-eval'", "blob:"]);
    expect(policy["worker-src"]).toEqual(["blob:"]);
    expect(policy["connect-src"]).toEqual(["'none'"]);
    expect(policy["frame-src"]).toEqual(["'none'"]);
    expect(policy["default-src"]).toEqual(["'none'"]);
  });

  it("adds declared domains and drops anything that could widen the policy", () => {
    const policy = directives(
      pluginViewContentSecurityPolicy({
        connectDomains: ["https://api.example.com", "blob:", "'unsafe-eval'", "* 'self'"],
        resourceDomains: ["https://cdn.example.com", 42, "https://x.test; script-src *"],
      }),
    );
    expect(policy["connect-src"]).toEqual(["https://api.example.com", "blob:"]);
    expect(policy["script-src"]).toContain("https://cdn.example.com");
    expect(policy["script-src"]).not.toContain("*");
    expect(policy["img-src"]).toEqual(["data:", "blob:", "https://cdn.example.com"]);
  });

  it("takes a wildcard only in front of a real host", () => {
    const policy = directives(
      pluginViewContentSecurityPolicy({
        connectDomains: [
          "*",
          "https://*",
          "wss://*:443",
          "*.",
          "*.*",
          "https://*.example.com",
          "localhost:*",
        ],
      }),
    );
    expect(policy["connect-src"]).toEqual(["https://*.example.com", "localhost:*"]);
  });
});
