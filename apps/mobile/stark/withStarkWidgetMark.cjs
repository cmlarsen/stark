"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

/** Puts Stark's mark where `withWidgetLogoAsset.cjs` put T3's; builds without widgets have neither. */
module.exports = function withStarkWidgetMark(config) {
  return withDangerousMod(config, [
    "ios",
    (cfg) => {
      const target = path.join(
        cfg.modRequest.platformProjectRoot,
        "ExpoWidgetsTarget/Assets.xcassets/T3Mark.imageset/T3Mark.svg",
      );
      const mark = path.join(__dirname, "../../../brand/mobile/widget-mark.svg");
      if (fs.existsSync(target)) fs.copyFileSync(mark, target);
      return cfg;
    },
  ]);
};
