import { describe, expect, it } from "vite-plus/test";

import { cannotOpenNotice, missingFolderNotice, unsentChat } from "./useOpenProject";

describe("opening a project with no thread yet", () => {
  it("opens its chat not sent yet, and none once that chat was sent", () => {
    const session = { draftId: "d1", threadId: "t1", promotedTo: null };
    expect(unsentChat(session)).toBe(session);
    expect(unsentChat({ ...session, promotedTo: undefined })).not.toBeNull();
    expect(
      unsentChat({ ...session, promotedTo: { environmentId: "e", threadId: "t1" } }),
    ).toBeNull();
    expect(unsentChat(null)).toBeNull();
  });
});

describe("opening a project whose folder is gone", () => {
  it("names the project and where its folder should be, instead of doing nothing", () => {
    expect(
      missingFolderNotice({ name: "Untitled part", folders: ["~/Documents/Stark/untitled-part"] }),
    ).toEqual({
      title: "Cannot find folder for Untitled part",
      description:
        "Move the folder back to ~/Documents/Stark/untitled-part, then open the project again.",
    });
    const project = { name: "Vambrace", folders: ["/p/vambrace"] };
    const refused = (why: string) =>
      new Error("Failed to mutate project.", { cause: new Error(why) });
    expect(
      cannotOpenNotice(project, refused("Workspace root does not exist: /p/vambrace")),
    ).toEqual(missingFolderNotice(project));
    expect(cannotOpenNotice(project, refused("Permission denied"))).toEqual({
      title: "Cannot open Vambrace",
      description: "Permission denied",
    });
    expect(missingFolderNotice(null).title).toBe("Cannot find folder for this project");
  });
});
