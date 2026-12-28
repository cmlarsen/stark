import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import { expect, it, vi } from "vite-plus/test";

vi.mock("../../../scripts/lib/public-config.ts", () => ({ loadRepoEnv: () => ({}) }));

const { transformSync } = NodeModule.createRequire(import.meta.url)("@babel/core") as {
  transformSync: (code: string, options: object) => { readonly code: string };
};

const MOBILE = NodePath.resolve(import.meta.dirname, "..");
const APP_FILE = "apps/mobile/src/Example.tsx";
const PACKAGE_FILE = "packages/client-runtime/src/example.tsx";

const brand = (code: string, file: string) =>
  transformSync(code, {
    babelrc: false,
    configFile: false,
    filename: NodePath.resolve(MOBILE, "../..", file),
    parserOpts: { plugins: ["jsx"] },
    plugins: [NodePath.join(MOBILE, "stark/brandBabelPlugin.cjs")],
  }).code;

it.each([
  ["names Stark in the app's own text", APP_FILE, `f({ product: "T3 Code" });`, "Stark"],
  ["reads text wrapped over lines", APP_FILE, "<Text>to T3\n  Code now</Text>;", "to Stark now"],
  ["rewords translated package text", PACKAGE_FILE, `msg("Read a T3 thread");`, "a Stark thread"],
  ["fills templates", PACKAGE_FILE, "gt(`Open T3 Code`);", "Open Stark"],
])("%s", (_name, file, code, expected) => {
  expect(brand(code, file)).toContain(expected);
});

it("keeps the package keys that match what the server sends", () => {
  expect(brand(`[["Read a T3 thread", msg("Read a T3 thread")]];`, PACKAGE_FILE)).toBe(
    `[["Read a T3 thread", msg("Read a Stark thread")]];`,
  );
});

it("leaves other people's packages alone", () => {
  const code = `msg("T3 Code");`;
  expect(brand(code, "node_modules/x/index.js")).toBe(code);
});

it("builds an app named Stark that takes no updates from T3", async () => {
  const { default: config } = await import("../app.config.ts");
  expect(config.name).toBe("Stark");
  expect(JSON.stringify(config)).not.toContain("T3 Code");
  expect(config.updates).toEqual({ enabled: false });
});
