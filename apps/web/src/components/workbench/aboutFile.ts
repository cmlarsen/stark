import { partName, SOLIDCRAFT_DESIGN } from "./partNames";

/**
 * What a file with no viewer of its own is, in a sentence an engineer would say, for its page in
 * the engineering interface (`StudioFilePage`): G-code, Gerbers, a schematic, a spreadsheet. The
 * page offers to open it in its own app rather than showing its text as code.
 */
const ABOUT: ReadonlyArray<readonly [RegExp, string]> = [
  [/(?:^|\/)project\.json$/i, "Project settings: name, units and process."],
  [/\.(?:gcode|nc|ngc|tap|gco)$/i, "G-code toolpath for a CNC machine or 3D printer."],
  [/\.(?:gbr|drl)$/i, "Gerber or drill file for circuit board fabrication."],
  [/gerbers?\.zip$/i, "Gerber and drill files for circuit board fabrication (zip)."],
  [/\.kicad_sch$/i, "KiCad schematic."],
  [/\.harness\.ya?ml$/i, "Wiring harness data: connectors, wires and lengths."],
  [/\.obj$/i, "3D mesh (OBJ)."],
  [SOLIDCRAFT_DESIGN, "SolidCraft design."],
  [/\.dwg$/i, "AutoCAD drawing (DWG)."],
  [/\.(?:xlsx|xls|numbers)$/i, "Spreadsheet."],
  [/\.(?:docx|doc|pages)$/i, "Word document."],
  [/\.(?:pptx|ppt|key)$/i, "Presentation."],
  [/\.(?:heic|heif)$/i, "Photo (HEIC)."],
  [/\.zip$/i, "Zip archive."],
  [/\.py$/i, "Part script."],
  [/\.ya?ml$/i, "Settings or data file."],
  [/\.json$/i, "Data file."],
];

export function aboutFile(path: string): string {
  return ABOUT.find(([test]) => test.test(path))?.[1] ?? "Project file.";
}

/** Plain text, read as a document rather than as code. */
export const isPlainText = (path: string) => /\.txt$/i.test(path);

/**
 * What opening a file in its own app on this Mac is called, by what it is: "Open spreadsheet",
 * "Open in KiCad", else "Open". Null for a file Studio does not hand to another app. The desktop
 * app checks the same list again before it opens anything (`isOpenable` in
 * apps/desktop/src/studio/studioImportFiles.ts), so keep the two together.
 */
const OPEN_LABELS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\.(?:xlsx|xlsm|xls|numbers|csv)$/i, "Open spreadsheet"],
  [/\.(?:docx|doc|pages|rtf)$/i, "Open document"],
  [/\.(?:pptx|ppt|key)$/i, "Open presentation"],
  [/\.kicad_(?:pcb|sch|pro)$/i, "Open in KiCad"],
  [/\.(?:heic|heif|png|jpe?g|gif|tiff?|webp)$/i, "Open image"],
  [/\.zip$/i, "Open archive"],
  [
    /\.(?:txt|md|pdf|svg|dwg|dxf|step|stp|gsl|iges|igs|stl|3mf|obj|glb|f3d|sldprt|sldasm|gbr|drl|gcode|gco|nc|ngc|tap|mp4|mov)$/i,
    "Open",
  ],
];

export function openLabel(path: string): string | null {
  return OPEN_LABELS.find(([test]) => test.test(path))?.[1] ?? null;
}

/**
 * A file chip's words on hover, as an engineer would put it: what it is and where ("Drawing, in
 * drawings"), not its path, line and size.
 */
export function fileChipWords(path: string): string {
  const normalized = path.replaceAll("\\", "/").replace(/:\d+(?::\d+)?$/, "");
  const kind = partName(normalized)?.kind ?? "File";
  const folder = normalized.split("/").slice(0, -1).join("/");
  return folder === "" ? kind : `${kind}, in ${folder}`;
}
