import { describe, expect, it } from "vite-plus/test";

import { problemBody, problemDetails, problemTitle, type ProblemScreen } from "./reportProblem";

const screen: ProblemScreen = {
  route: "/env/thread",
  folder: "/Users/alice/Documents/Stark/Lamp",
  part: "/Users/alice/Documents/Stark/Lamp/parts/base.py",
  level: "engineering",
  theme: "dark",
  window: "1280 × 800 at 2x",
  runsIn: "Desktop app",
};
const details = (over: Partial<ProblemScreen> = {}) =>
  problemDetails({
    appName: "Stark",
    version: "0.1.5",
    textToCadVersion: "0.10.3",
    platform: { os: "darwin", arch: "arm64" },
    screen: { ...screen, ...over },
  });

describe("problem reports", () => {
  it("names the version, the machine, the project and the part", () => {
    expect(details()).toEqual([
      "Version: Stark 0.1.5",
      "text-to-cad: 0.10.3",
      "Machine: macOS (arm64)",
      "Runs in: Desktop app",
      "Screen: /env/thread",
      "Project: Lamp",
      "Part: parts/base.py",
      "Interface: engineering",
      "Theme: dark",
      "Window: 1280 × 800 at 2x",
    ]);
  });

  it("holds no full path: the issue is public", () => {
    for (const part of ["/Users/alice/other/base.py", "C:\\Users\\alice\\base.py", "base.py"]) {
      const text = details({ part }).join("\n");
      expect(text).not.toContain("alice");
      expect(text).toContain("Part: base.py");
    }
  });

  it("takes its title from the description when none is given", () => {
    expect(problemTitle(" Crash ", "More")).toBe("Crash");
    expect(problemTitle("", "\n  The slicer stops \nat 40%")).toBe("The slicer stops");
    expect(problemTitle("", "x".repeat(100))).toHaveLength(80);
    expect(problemTitle(" ", "\n")).toBe("");
  });

  it("puts the description over the details", () => {
    expect(problemBody(" It stops ", ["Version: 1"])).toBe(
      "It stops\n\n````text\nVersion: 1\n````",
    );
  });
});
