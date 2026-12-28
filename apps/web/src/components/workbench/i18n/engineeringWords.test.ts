import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("../studioInterface", () => ({ isEngineeringInterface: () => true }));

const { engineeringWords } = await import("./engineeringWords");

describe("T3's words in the engineering interface", () => {
  it("names a project's chats Chats, as the Overview does", () => {
    expect(engineeringWords("Threads")).toBe("Chats");
    expect(engineeringWords("Edit from here")).toBe("Edit message");
    expect(engineeringWords("Settings")).toBe("Settings");
  });

  it("uses Enable, Disable and AI agent", () => {
    expect(engineeringWords("Turn on")).toBe("Enable");
    expect(engineeringWords("Turn off")).toBe("Disable");
    expect(engineeringWords("Open provider setup to sign in.")).toBe(
      "Open agent settings to sign in.",
    );
    expect(engineeringWords("Preparing worktree")).toBe("Preparing project");
  });
});
