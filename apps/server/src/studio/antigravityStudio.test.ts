// @effect-diagnostics nodeBuiltinImport:off - inspects skill symlinks in temp folders.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { discoverAntigravitySkills } from "../provider/Drivers/AntigravitySkills.ts";
import * as AntigravityStudio from "./antigravityStudio.ts";

describe("A Stark project's Antigravity thread", () => {
  it("merges attachments and Stark project folders for runtime and client file reads", () => {
    assert.deepEqual(
      AntigravityStudio.additionalDirectories("/attachments", {
        additionalDirectories: ["/workspace-cad", "/attachments", "/stark-projects/rig"],
      }),
      ["/attachments", "/workspace-cad", "/stark-projects/rig"],
    );
    assert.deepEqual(
      AntigravityStudio.clientFileRoots("/workspace", "/attachments", [
        "/workspace-cad",
        "/workspace",
      ]),
      ["/workspace", "/attachments", "/workspace-cad"],
    );
  });

  it.effect("syncs Stark plugin skills alongside user skills without modifying ~/.gemini", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const platform = yield* HostProcess.Platform;
      const root = yield* fs.makeTempDirectoryScoped({ prefix: "stark-antigravity-" });
      const profileDirectory = path.join(root, "profile");
      const userHome = path.join(root, "home");
      const pluginSkills = path.join(root, "plugin-skills");

      const userSkillDir = path.join(userHome, ".gemini", "config", "skills", "personal");
      const userShadowedDir = path.join(userHome, ".gemini", "config", "skills", "cad");
      const starkCadDir = path.join(pluginSkills, "cad");
      const starkFdmDir = path.join(pluginSkills, "fdm");

      for (const [dir, name] of [
        [userSkillDir, "personal"],
        [userShadowedDir, "cad"],
        [starkCadDir, "cad"],
        [starkFdmDir, "fdm"],
      ] as const) {
        yield* fs.makeDirectory(dir, { recursive: true });
        yield* fs.writeFileString(
          path.join(dir, "SKILL.md"),
          `---\nname: ${name}\ndescription: ${name} skill\n---\n`,
        );
      }

      // Empty extraSkillRoots leaves upstream directory-symlink behavior untouched.
      assert.isFalse(
        yield* AntigravityStudio.syncPluginSkills({
          profileDirectory,
          userHome,
          platform,
          extraSkillRoots: [],
        }),
      );

      // Simulate an earlier launch where config/skills was a direct symlink to ~/.gemini/config/skills.
      const profileConfigDir = path.join(profileDirectory, "config");
      const profileConfigSkills = path.join(profileConfigDir, "skills");
      yield* fs.makeDirectory(profileConfigDir, { recursive: true });
      NodeFS.symlinkSync(
        path.join(userHome, ".gemini", "config", "skills"),
        profileConfigSkills,
        platform === "win32" ? "junction" : "dir",
      );

      assert.isTrue(
        yield* AntigravityStudio.syncPluginSkills({
          profileDirectory,
          userHome,
          platform,
          extraSkillRoots: [pluginSkills],
        }),
      );

      // ~/.gemini/config/skills is untouched; profile/config/skills is now a real directory with per-skill links.
      assert.isFalse(NodeFS.lstatSync(profileConfigSkills).isSymbolicLink());
      assert.isTrue(NodeFS.existsSync(path.join(userSkillDir, "SKILL.md")));
      assert.equal(
        NodePath.resolve(
          profileConfigSkills,
          NodeFS.readlinkSync(path.join(profileConfigSkills, "cad")),
        ),
        starkCadDir,
      );
      assert.equal(
        NodePath.resolve(
          profileConfigSkills,
          NodeFS.readlinkSync(path.join(profileConfigSkills, "fdm")),
        ),
        starkFdmDir,
      );
      assert.equal(
        NodePath.resolve(
          profileConfigSkills,
          NodeFS.readlinkSync(path.join(profileConfigSkills, "personal")),
        ),
        userSkillDir,
      );

      // Removing fdm from the plugin root cleans up its stale symlink on the next sync.
      yield* fs.remove(starkFdmDir, { recursive: true });
      assert.isTrue(
        yield* AntigravityStudio.syncPluginSkills({
          profileDirectory,
          userHome,
          platform,
          extraSkillRoots: [pluginSkills],
        }),
      );
      assert.isFalse(NodeFS.existsSync(path.join(profileConfigSkills, "fdm")));

      // discoverAntigravitySkills also finds Stark plugin skills ahead of shadowed user skills.
      const discovered = yield* discoverAntigravitySkills({
        cwd: path.join(root, "workspace"),
        userHome,
        extraSkillRoots: [pluginSkills],
      });
      assert.deepEqual(
        discovered.map((skill) => [skill.name, skill.path]),
        [
          ["cad", path.join(starkCadDir, "SKILL.md")],
          ["personal", path.join(userSkillDir, "SKILL.md")],
        ],
      );
    }).pipe(Effect.provide(NodeServices.layer)),
  );
});
