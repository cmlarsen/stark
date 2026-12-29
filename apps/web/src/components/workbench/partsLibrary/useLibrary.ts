import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  type EnvironmentId,
  STUDIO_PART_STEP_MAX_BYTES,
  type StudioHardwareSpec,
  type StudioLibraryChangeInput,
  type StudioLibraryPart,
} from "@t3tools/contracts";

import { toastManager } from "~/components/ui/toast";
import { useEnvironmentQuery } from "~/state/query";
import { studioProjectsEnvironment } from "~/state/studioProjects";
import { useAtomCommand } from "~/state/use-atom-command";
import { modelsChanged } from "../useFolderModels";
import type { readFields } from "./partFields";

/** Where a version comes from: a project's script or STEP, or a STEP file picked in the library. */
export type ReleaseSource =
  | {
      readonly kind: "project";
      readonly cwd: string;
      readonly script: string;
      /** Empty for a STEP. */
      readonly model: string;
      readonly title: string;
    }
  | { readonly kind: "file"; readonly file: File };

export type ReadFields = Exclude<ReturnType<typeof readFields>, { readonly problem: string }>;

const NO_PARTS: ReadonlyArray<StudioLibraryPart> = [];

export function useLibraryParts(environmentId: EnvironmentId) {
  const query = useEnvironmentQuery(
    studioProjectsEnvironment.library({ environmentId, input: {} }),
  );
  return { parts: query.data?.parts ?? NO_PARTS, read: query.data !== null, error: query.error };
}

/** A file's bytes in base64, as a message carries them. */
const base64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result).split(",")[1] ?? ""));
    reader.addEventListener("error", () => reject(new Error(`Cannot read ${file.name}.`)));
    reader.readAsDataURL(file);
  });

const reasonOf = (failure: unknown) =>
  failure instanceof Error ? failure.message : "No files were changed.";

/** Says a part was inserted, with the way to have the chat place it where there is a chat. */
export const insertedToast = (
  name: string,
  module: string,
  onPlace: ((module: string) => void) | null,
) =>
  toastManager.add({
    type: "success",
    title: `Inserted ${name}`,
    timeout: 10_000,
    ...(onPlace === null
      ? {}
      : { actionProps: { children: "Place in assembly", onClick: () => onPlace(module) } }),
  });

/** The library's changes. Each says why it stopped in `reason`, or returns what it did in `value`. */
export function useLibraryActions(environmentId: EnvironmentId) {
  const quiet = { reportFailure: false } as const;
  const release = useAtomCommand(studioProjectsEnvironment.libraryRelease, quiet);
  const importStep = useAtomCommand(studioProjectsEnvironment.libraryImport, quiet);
  const hardware = useAtomCommand(studioProjectsEnvironment.libraryHardware, quiet);
  const edit = useAtomCommand(studioProjectsEnvironment.libraryEdit, quiet);
  const file = useAtomCommand(studioProjectsEnvironment.libraryFile, quiet);
  const insert = useAtomCommand(studioProjectsEnvironment.libraryInsert, quiet);
  const change = useAtomCommand(studioProjectsEnvironment.libraryChange, quiet);

  return {
    async release(
      source: ReleaseSource,
      input: ReadFields & {
        readonly id: string | null;
        readonly weightGrams: number | null;
        readonly notes: string;
      },
    ) {
      if (source.kind === "file" && source.file.size > STUDIO_PART_STEP_MAX_BYTES)
        return { reason: `Cannot add ${source.file.name}. The limit is 50 MB.` } as const;
      try {
        const result =
          source.kind === "project"
            ? await release({
                environmentId,
                input: { ...input, cwd: source.cwd, script: source.script, model: source.model },
              })
            : await importStep({
                environmentId,
                input: {
                  ...input,
                  file: { name: source.file.name, data: await base64(source.file) },
                },
              });
        if (result._tag === "Failure")
          return { reason: reasonOf(squashAtomCommandFailure(result)) } as const;
        if (result.value.wroteScript !== null) modelsChanged();
        return { value: result.value } as const;
      } catch (error) {
        return { reason: reasonOf(error) } as const;
      }
    },
    /** Creates standard hardware, or finds the one kept. */
    async hardware(spec: StudioHardwareSpec) {
      const result = await hardware({ environmentId, input: spec });
      return result._tag === "Failure"
        ? ({ reason: reasonOf(squashAtomCommandFailure(result)) } as const)
        : ({ value: result.value } as const);
    },
    async edit(id: string, fields: ReadFields, trashed: boolean) {
      const result = await edit({ environmentId, input: { id, ...fields, trashed } });
      return result._tag === "Failure" ? reasonOf(squashAtomCommandFailure(result)) : null;
    },
    /** Adds the files one after another; the first that cannot be added stops the rest. */
    async addFiles(id: string, files: ReadonlyArray<File>) {
      for (const each of files) {
        try {
          const input = { id, name: each.name, data: await base64(each) };
          const result = await file({ environmentId, input });
          if (result._tag === "Failure") return reasonOf(squashAtomCommandFailure(result));
        } catch (error) {
          return reasonOf(error);
        }
      }
      return null;
    },
    async removeFile(id: string, name: string) {
      const result = await file({ environmentId, input: { id, name, data: null } });
      return result._tag === "Failure" ? reasonOf(squashAtomCommandFailure(result)) : null;
    },
    async insert(
      cwd: string,
      id: string,
      version: number,
      sizes: Readonly<Record<string, number>>,
    ) {
      const result = await insert({ environmentId, input: { cwd, id, version, sizes } });
      if (result._tag === "Failure")
        return { reason: reasonOf(squashAtomCommandFailure(result)) } as const;
      modelsChanged();
      return { value: result.value } as const;
    },
    /** Changes a part in a project, saying in a toast what was built again and what did not build. */
    async change(name: string, input: StudioLibraryChangeInput): Promise<boolean> {
      const words = {
        update: ["Updating", "Updated", "update"],
        restore: ["Restoring", "Restored", "restore"],
        unlink: ["Unlinking", "Unlinked", "unlink"],
        remove: ["Removing", "Removed", "remove"],
        rebuild: ["Building", "Built", "build"],
      }[input.change.type];
      const toast = toastManager.add({
        type: "loading",
        title: `${words[0]} ${name}…`,
        timeout: 0,
      });
      const result = await change({ environmentId, input });
      modelsChanged();
      if (result._tag === "Failure") {
        toastManager.update(toast, {
          type: "error",
          title: `Cannot ${words[2]} ${name}`,
          description: reasonOf(squashAtomCommandFailure(result)),
          timeout: 10_000,
        });
        return false;
      }
      const { built, failed } = result.value;
      toastManager.update(toast, {
        type: failed.length > 0 ? "warning" : "success",
        title: `${words[1]} ${name}`,
        ...(failed.length > 0
          ? {
              description: `Did not build: ${failed.map(({ script }) => script.split("/").pop()).join(", ")}. See Library parts on the Overview.`,
            }
          : built.length > 1
            ? {
                description: `Built ${built.length - 1 === 1 ? "1 part" : `${built.length - 1} parts`} that ${built.length - 1 === 1 ? "uses" : "use"} it.`,
              }
            : {}),
        timeout: 10_000,
      });
      return true;
    },
  };
}
