// How a Studio project's thread and bundled skills run on Antigravity (Gemini), called from
// `AntigravityAdapterV2.ts` and `antigravityAuthSupport.ts` with one line each.
// @effect-diagnostics nodeBuiltinImport:off - links skill folders into Antigravity's private profile.
import * as NodeFSP from "node:fs/promises";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { antigravityUserSkillDirectories } from "../provider/Drivers/AntigravitySkills.ts";

class AntigravityPluginSkillLinkError extends Schema.TaggedError<AntigravityPluginSkillLinkError>()(
  "AntigravityPluginSkillLinkError",
  { linkPath: Schema.String, cause: Schema.Defect() },
) {
  override get message(): string {
    return `Could not link Stark skill at ${this.linkPath}.`;
  }
}

function dedupeNonEmpty(paths: ReadonlyArray<string | undefined>): Array<string> {
  const seen = new Set<string>();
  const result: Array<string> = [];
  for (const entry of paths) {
    const trimmed = entry?.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

/** Directories Antigravity can access: attachments plus the Stark project's other folders. */
export function additionalDirectories(
  attachmentsDir: string,
  runtimePolicy: Pick<ProviderAdapter.ProviderAdapterV2RuntimePolicy, "additionalDirectories">,
): ReadonlyArray<string> {
  return dedupeNonEmpty([attachmentsDir, ...(runtimePolicy.additionalDirectories ?? [])]);
}

/** Allowed roots for Antigravity's client text-file reader. */
export function clientFileRoots(
  cwd: string | null,
  attachmentsDir: string,
  extraDirectories?: ReadonlyArray<string>,
): ReadonlyArray<string> {
  return dedupeNonEmpty([cwd ?? undefined, attachmentsDir, ...(extraDirectories ?? [])]);
}

/** Collects skill directories inside `root` (or `root` itself when it directly holds SKILL.md). */
const collectSkillEntries = Effect.fn("AntigravityStudio.collectSkillEntries")(function* (
  root: string,
  target: Map<string, string>,
): Effect.fn.Return<void, never, FileSystem.FileSystem | Path.Path> {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const info = yield* fs.stat(root).pipe(Effect.orElseSucceed(() => undefined));
  if (info?.type !== "Directory") return;
  const entries = yield* fs.readDirectory(root).pipe(Effect.orElseSucceed(() => []));
  const sorted = entries.toSorted();
  if (sorted.some((entry) => entry.toLowerCase() === "skill.md")) {
    const name = path.basename(root);
    if (name && !target.has(name)) target.set(name, root);
    return;
  }
  for (const entry of sorted) {
    if (target.has(entry)) continue;
    const candidate = path.join(root, entry);
    const childInfo = yield* fs.stat(candidate).pipe(Effect.orElseSucceed(() => undefined));
    if (childInfo?.type === "Directory") {
      target.set(entry, candidate);
    }
  }
});

/**
 * Populates Antigravity's private `<GEMINI_HOME>/config/skills` with per-skill symlinks to
 * Stark's enabled plugin skills plus the user's own `~/.gemini/config/skills`, never touching
 * `~/.gemini`. Returns `false` when no plugin skill roots are active so upstream's directory
 * symlink runs unchanged.
 */
export const syncPluginSkills = Effect.fn("AntigravityStudio.syncPluginSkills")(function* (input: {
  readonly profileDirectory: string;
  readonly userHome: string;
  readonly platform: NodeJS.Platform;
  readonly extraSkillRoots?: ReadonlyArray<string>;
}): Effect.fn.Return<boolean, never, FileSystem.FileSystem | Path.Path> {
  const roots = dedupeNonEmpty(input.extraSkillRoots ?? []);
  if (roots.length === 0) return false;

  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const [profileConfigSkills] = antigravityUserSkillDirectories(path, input.profileDirectory);
  const [userConfigSkills] = antigravityUserSkillDirectories(
    path,
    path.join(input.userHome, ".gemini"),
  );

  const desired = new Map<string, string>();
  // Stark's enabled plugin skills take precedence; user skills from ~/.gemini stay available too.
  for (const root of roots) {
    yield* collectSkillEntries(root, desired);
  }
  yield* collectSkillEntries(userConfigSkills, desired);

  return yield* Effect.gen(function* () {
    // If an earlier launch without plugins linked `config/skills` directly to `~/.gemini/config/skills`,
    // remove the directory symlink (never its target) before creating a managed folder here.
    const isSymlink = yield* fs.readLink(profileConfigSkills).pipe(
      Effect.as(true),
      Effect.orElseSucceed(() => false),
    );
    if (isSymlink) {
      yield* fs.remove(profileConfigSkills);
    }
    yield* fs.makeDirectory(profileConfigSkills, { recursive: true });

    const existingEntries = yield* fs
      .readDirectory(profileConfigSkills)
      .pipe(Effect.orElseSucceed(() => []));
    for (const entry of existingEntries) {
      const entryPath = path.join(profileConfigSkills, entry);
      const currentTarget = yield* fs.readLink(entryPath).pipe(
        Effect.map((value) => path.resolve(path.dirname(entryPath), value)),
        Effect.orElseSucceed(() => undefined),
      );
      // Only manage symlinks; leave any real user-created files or folders untouched.
      if (currentTarget === undefined) continue;
      if (desired.get(entry) !== currentTarget) {
        yield* fs.remove(entryPath);
      }
    }

    for (const [name, target] of desired) {
      const linkPath = path.join(profileConfigSkills, name);
      const currentTarget = yield* fs.readLink(linkPath).pipe(
        Effect.map((value) => path.resolve(path.dirname(linkPath), value)),
        Effect.orElseSucceed(() => undefined),
      );
      if (currentTarget === target) continue;
      if (yield* fs.exists(linkPath).pipe(Effect.orElseSucceed(() => false))) continue;
      yield* Effect.tryPromise({
        try: () =>
          NodeFSP.symlink(target, linkPath, input.platform === "win32" ? "junction" : "dir"),
        catch: (cause) => new AntigravityPluginSkillLinkError({ linkPath, cause }),
      });
    }
    return true;
  }).pipe(
    Effect.catch((error) =>
      Effect.logWarning("Could not sync Stark skills into the Antigravity profile.", {
        profileConfigSkills,
        error,
      }).pipe(Effect.as(false)),
    ),
  );
});
