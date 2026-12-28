import type { ExecutionEnvironmentPlatform } from "@t3tools/contracts";

const OS_NAMES = { darwin: "macOS", windows: "Windows", linux: "Linux", unknown: "Unknown OS" };
const TITLE_MAX = 80;

/** What the app was showing when the person asked to report a problem. */
export interface ProblemScreen {
  readonly route: string;
  /** The open project's folder and the part on screen, each null with none. */
  readonly folder: string | null;
  readonly part: string | null;
  readonly level: string;
  readonly theme: string;
  readonly window: string;
  readonly runsIn: string;
}

/** The issue's title: the one given, else the first line of the description. */
export function problemTitle(title: string, description: string): string {
  const line =
    [title, ...description.split("\n")].map((text) => text.trim()).find((text) => text !== "") ??
    "";
  return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1)}…` : line;
}

const lastName = (path: string) => path.split(/[\\/]/).findLast((name) => name !== "") ?? path;

/** Inside its project; elsewhere the name alone. */
const partInProject = (part: string, folder: string | null) => {
  if (folder !== null && part.startsWith(`${folder}/`)) return part.slice(folder.length + 1);
  return /^([\\/]|[A-Za-z]:)/.test(part) ? lastName(part) : part;
};

/**
 * What a fix needs to know about the app, a line each. The tracker is public, so no full path,
 * which names the person's account on this computer, and never the usage id.
 */
export function problemDetails(input: {
  readonly appName: string;
  readonly version: string;
  readonly textToCadVersion: string | null;
  readonly platform: Pick<ExecutionEnvironmentPlatform, "os" | "arch"> | null;
  readonly screen: ProblemScreen;
}): ReadonlyArray<string> {
  const { platform, screen } = input;
  const machine =
    platform === null
      ? "Unknown"
      : `${OS_NAMES[platform.os]}${platform.arch === "other" ? "" : ` (${platform.arch})`}`;
  return [
    `Version: ${input.appName} ${input.version}`,
    ...(input.textToCadVersion === null ? [] : [`text-to-cad: ${input.textToCadVersion}`]),
    `Machine: ${machine}`,
    `Runs in: ${screen.runsIn}`,
    `Screen: ${screen.route}`,
    ...(screen.folder === null ? [] : [`Project: ${lastName(screen.folder)}`]),
    ...(screen.part === null ? [] : [`Part: ${partInProject(screen.part, screen.folder)}`]),
    `Interface: ${screen.level}`,
    `Theme: ${screen.theme}`,
    `Window: ${screen.window}`,
  ];
}

export function problemBody(description: string, details: ReadonlyArray<string>): string {
  // A longer fence than any in the details, so a project's name cannot end the block.
  return [description.trim(), ["````text", ...details, "````"].join("\n")]
    .filter((part) => part !== "")
    .join("\n\n");
}
