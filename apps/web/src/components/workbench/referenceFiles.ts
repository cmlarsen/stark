import { BRIEF_REFERENCES } from "./briefFolder";
import { classifyProjectFile, type ProjectFile } from "./projectFiles";

/** What Add reference offers, with the formats each one's file dialog takes. */
export const REFERENCE_KINDS = [
  {
    id: "drawing",
    label: "Drawing or PDF…",
    accept: ".pdf,.dxf,.dwg,.svg,.png,.jpg,.jpeg,.webp,.tif,.tiff",
  },
  {
    id: "photo",
    label: "Photo…",
    accept: ".jpg,.jpeg,.png,.webp,.heic,.heif,.gif",
  },
  {
    id: "model",
    label: "3D model…",
    accept: ".step,.stp,.stl,.3mf,.obj,.glb,.iges,.igs",
  },
] as const;

/**
 * A sketch's sizes in words, which come right after its picture (`SketchDialog`): the agent's, so
 * the person sees and removes the sketch as one thing.
 */
export const isSketchWords = (files: ReadonlyArray<{ readonly name: string }>, index: number) =>
  files[index]?.name === "sketch.txt" && files[index - 1]?.name === "sketch.png";

/**
 * The project's references as its Overview shows them: each thing the person gave, once. A PDF's
 * drawn sheets and a sketch's sizes in words are the agent's, beside the file they belong to.
 */
export function referenceFiles(paths: ReadonlyArray<string>): ProjectFile[] {
  const present = new Set(paths);
  return paths.flatMap((path) => {
    if (!path.startsWith(`${BRIEF_REFERENCES}/`)) return [];
    const sheets = /^(.*)-pages\/[^/]+$/.exec(path)?.[1];
    if (sheets !== undefined && present.has(`${sheets}.pdf`)) return [];
    if (/\/sketch(?: \(\d+\))?\.txt$/.test(path) && present.has(path.replace(/txt$/, "png"))) {
      return [];
    }
    const file = classifyProjectFile(path);
    return file === null ? [] : [file];
  });
}

/** Whether a path is one of the project's references, which have their own section. */
export const isReferencePath = (path: string) => path.startsWith(`${BRIEF_REFERENCES}/`);
