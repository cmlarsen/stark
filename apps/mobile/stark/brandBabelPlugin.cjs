"use strict";

const path = require("node:path");
// By path: the package exports these to `import` only, and Babel loads plugins with `require`.
const { nameApp } = require("../../../packages/shared/src/appName.ts");
const { brandCopy } = require("../../../packages/shared/src/studioBrandCopy.ts");
const brand = require("../../../brand/brand.json");

nameApp(brand.name);

const APP_SOURCE = path.resolve(__dirname, "../src") + path.sep;
const PACKAGES = path.resolve(__dirname, "../../../packages") + path.sep;
const APP_NAME_FILE = path.join(PACKAGES, "shared/src/appName.ts");
const TRANSLATION_CALLS = new Set(["gt", "msg", "m"]);
const T3_NAME = /T3\s+Code/g;

const isTranslated = (literal) =>
  literal.find(
    (at) =>
      (at.isJSXElement() && at.get("openingElement.name").isJSXIdentifier({ name: "T" })) ||
      (at.listKey === "arguments" &&
        at.key === 0 &&
        at.parentPath.isCallExpression() &&
        TRANSLATION_CALLS.has(at.parent.callee.name)),
  ) !== null;

/**
 * Puts Stark's name in the phone app's text as it is bundled, so T3's files keep "T3 Code". Shared
 * packages also hold text as keys that must match what the server sends, so there only text on its
 * way to a translation changes.
 */
module.exports = function brandBabelPlugin() {
  return {
    name: "stark-brand-copy",
    visitor: {
      // One pass up front: other plugins turn widgets into strings and JSX into calls.
      Program(program, state) {
        const file = state.filename ?? "";
        const inApp = file.startsWith(APP_SOURCE);
        if (!inApp && !file.startsWith(PACKAGES)) return;
        if (!state.file.code.includes("T3")) return;

        const branded = (text, literal) => {
          const named = text.replace(T3_NAME, "T3 Code");
          const everywhere = file === APP_NAME_FILE || (inApp && named.includes("T3 Code"));
          return everywhere || (named.includes("T3") && isTranslated(literal))
            ? brandCopy(named)
            : text;
        };

        program.traverse({
          "StringLiteral|JSXText"(literal) {
            const next = branded(literal.node.value, literal);
            if (next === literal.node.value) return;
            literal.node.value = next;
            literal.node.extra = undefined;
          },
          TemplateElement(literal) {
            const { raw, cooked } = literal.node.value;
            const next = branded(raw, literal);
            if (next !== raw) literal.node.value = { raw: next, cooked: branded(cooked, literal) };
          },
        });
      },
    },
  };
};
