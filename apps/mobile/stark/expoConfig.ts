import { nameApp } from "@t3tools/shared/appName";
import { brandCopy } from "@t3tools/shared/studioBrandCopy";
import type { ExpoConfig } from "expo/config";

import brand from "../../../brand/brand.json" with { type: "json" };

nameApp(brand.name);

const BRAND_FILES = "../../brand/mobile";
const ICON_BACKGROUND = "#f4f6f6";

const STARK_ASSETS = {
  appIcon: `${BRAND_FILES}/icon.png`,
  iosIcon: `${BRAND_FILES}/app-icon.icon`,
  splashIcon: `${BRAND_FILES}/splash.png`,
  androidAdaptiveForeground: `${BRAND_FILES}/android-foreground.png`,
  androidAdaptiveBackgroundColor: ICON_BACKGROUND,
  androidAdaptiveBackgroundImage: undefined,
  androidSplashIcon: `${BRAND_FILES}/android-splash.png`,
  androidMonochromeIcon: `${BRAND_FILES}/android-monochrome.png`,
  androidNotificationIcon: `${BRAND_FILES}/android-notification.png`,
  androidNotificationColor: "#1ba396",
} as const;

/** T3's build variant with Stark's icons. Its identifiers stay: signing and pairing use them. */
export function starkVariant<V extends { readonly assets: object }>(
  variant: V,
): Omit<V, "assets"> & { readonly assets: typeof STARK_ASSETS } {
  return { ...variant, assets: STARK_ASSETS };
}

function brandDeep<T>(value: T): T;
function brandDeep(value: unknown): unknown {
  if (typeof value === "string") return brandCopy(value);
  if (Array.isArray(value)) return value.map((entry) => brandDeep(entry));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, brandDeep(entry)]));
}

/** T3's app config with Stark's name in every string a person reads. */
export function starkConfig(config: ExpoConfig): ExpoConfig {
  return {
    ...brandDeep(config),
    // The inherited channel is T3's: its updates would replace Stark's code with T3 Code's.
    updates: { enabled: false },
    // Expo runs these file steps last to first, so the first one listed has the last word.
    plugins: ["./stark/withStarkWidgetMark.cjs", ...brandDeep(config.plugins ?? [])],
  };
}
