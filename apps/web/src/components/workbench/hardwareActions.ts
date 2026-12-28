import type { STUDIO_PROCESSES } from "@t3tools/shared/studioProjects";

import { BRAINSTORM_GUIDE } from "./brainstormSkill";
import { DRAWING_CHECK_GUIDE } from "./drawingCheckSkill";
import { ISO_FITS_GUIDE, isoFitsSkillFiles } from "./isoFitsSkill";
import { STANDARD_PARTS_GUIDE } from "./standardPartsSkill";

/**
 * Groups a part's jobs as CAD tools do: Evaluate, Manufacture (by way of making it, the project's
 * own way first) and Document. Each job is one the agent knows through a text-to-cad skill, offered
 * only while an enabled plugin has that skill and only on the kinds of file it applies to. A pick
 * writes the job into the composer, naming the part, to edit before sending.
 */
export const HARDWARE_FOCUS = import.meta.env.VITE_APP_FOCUS === "hardware";

export type HardwareActionGroup = "Evaluate" | "Manufacture" | "Document";

/** How the project's parts are made, as its setup says (`STUDIO_PROCESSES`). */
export type MakingProcess = (typeof STUDIO_PROCESSES)[number];

/** A section of a menu's jobs. */
export interface ActionSectionDef {
  readonly id: string;
  readonly group: HardwareActionGroup;
  readonly title: string;
  /** In Manufacture, the setup's processes this way of making is: the project's own leads. */
  readonly processes?: ReadonlyArray<MakingProcess>;
  /** Kept in a submenu under the menu's "more" heading, not in the menu itself. */
  readonly more?: boolean;
}

/**
 * The sections, as text-to-cad's skills cover the work: `fea` for strength and its results; `cad`
 * for fit, motion, mass, pictures and a motion to play, exporting STEP, STL, 3MF and DXF, and checking each way
 * of making it (printing, machining, sheet metal, molding); `print3d` for slicing and printing; `cam`
 * for toolpaths and its jobs; `pcb` for circuit boards; and `robot-simulation` for robot files.
 */
export const ACTION_SECTIONS: ReadonlyArray<ActionSectionDef> = [
  { id: "simulation", group: "Evaluate", title: "Simulation" },
  { id: "fit-mass", group: "Evaluate", title: "Fit, motion and mass" },
  { id: "board-checks", group: "Evaluate", title: "Circuit board" },
  { id: "against-drawing", group: "Evaluate", title: "Drawings and sketches" },
  { id: "concepts", group: "Evaluate", title: "Concepts" },
  {
    id: "printing",
    group: "Manufacture",
    title: "3D printing",
    processes: [
      "3D printing (FDM)",
      "3D printing (resin)",
      "3D printing (SLS)",
      "3D printing (metal)",
    ],
  },
  {
    id: "machining",
    group: "Manufacture",
    title: "Machining and molding",
    processes: ["CNC machining", "Injection molding"],
  },
  {
    id: "sheet",
    group: "Manufacture",
    title: "Sheet metal and cutting",
    processes: ["Sheet metal", "Laser or waterjet cutting"],
  },
  { id: "files", group: "Manufacture", title: "Files" },
  { id: "standard", group: "Manufacture", title: "Off-the-shelf parts" },
  { id: "board-files", group: "Manufacture", title: "Circuit board" },
  { id: "drawings", group: "Document", title: "Drawings" },
  { id: "building", group: "Document", title: "Assembly" },
  { id: "pictures", group: "Document", title: "Images and motion" },
  { id: "reports", group: "Document", title: "Reports" },
  { id: "robot", group: "Document", title: "Robot description", more: true },
];

export interface HardwareAction {
  readonly id: string;
  readonly group: HardwareActionGroup;
  /** Its section (`ACTION_SECTIONS`). */
  readonly section: string;
  /** The one way of making it this job is for, where its section holds two. */
  readonly process?: MakingProcess;
  readonly label: string;
  /**
   * What you get: what its skill makes, its Toolbox tile's tooltip, in the voice of its library
   * entry's "Output" (`libraryCatalog.ts`). A sentence of at most 100 characters.
   */
  readonly gets: string;
  /**
   * What it needs that Studio does not bring: a program the person installs, or a download on first
   * use, as its skill's own files say (`text-to-cad/skills/<skill>/SKILL.md`). A sentence after
   * `gets` on its tile's line (`jobLine`).
   */
  readonly needs?: string;
  /** The text-to-cad skill the job runs on; null for one any agent can do. */
  readonly skill: string | null;
  /** The part kinds it applies to, as the context strip names them (`describePart`); null for any. */
  readonly kinds: ReadonlyArray<string> | null;
  /** It reads the part and reports, rather than making or writing something: starters lead with one. */
  readonly checks: boolean;
  /** The job, naming the part as given: a link to its file, which the composer shows as the part. */
  readonly prompt: (file: string) => string;
  /** The job as a starter names it, short: "Check bike hook for FDM printing". */
  readonly short: (name: string) => string;
  /** How to do it, where Studio reads what it makes: its job skill carries this after the hand-off. */
  readonly guide?: string;
  /** When an agent should take its skill up unasked, besides by name ("modelling from a drawing"). */
  readonly useWhen?: string;
  /** Files its job skill carries beside its SKILL.md, by path inside its folder (a script, its table). */
  readonly files?: () => Readonly<Record<string, string>>;
}

/** A job's line on its tile and in its skill: what it makes, then what it needs, where it needs any. */
export const jobLine = (job: HardwareAction): string =>
  job.needs === undefined ? job.gets : `${job.gets} ${job.needs}`;

/**
 * The `pcb` skill's rule checks, exports and drawing of a board run KiCad's tools from kicode, which
 * the `cad` command downloads the first time a board needs them (the size is its SKILL.md's).
 */
const BOARD_TOOLS = "Downloads KiCad tools on first use (~100 MB).";

const SOLID = ["Part", "Assembly"];
const PRINTABLE = ["Part", "Assembly", "Mesh"];

/** A printability check by the `cad` skill's manufacturing check for printing. */
const printCheck = (
  id: string,
  section: string,
  method: string,
  looks: string,
): HardwareAction => ({
  id,
  group: "Manufacture",
  section,
  label: `Check for ${method}`,
  gets: `Pass, warning, and error findings for ${method} with recommended fixes.`,
  skill: "cad",
  kinds: PRINTABLE,
  checks: true,
  prompt: (file) => `Check ${file} for ${method}: ${looks}. Tell me what to change.`,
  short: (name) => `Check ${name} for ${method}`,
});

export const HARDWARE_ACTIONS: ReadonlyArray<HardwareAction> = [
  {
    id: "strength",
    group: "Evaluate",
    section: "simulation",
    label: "Strength under load",
    gets: "FEA study with stress plot, peak stress, safety factor, and pass/fail result.",
    skill: "fea",
    kinds: [...SOLID, "FEA study", "Result"],
    checks: true,
    prompt: (file) =>
      `Check ${file} for strength under its working load. If it is a study already, walk me through its results; if not, ask me for the loads, supports and material you need. Then tell me where it is weakest, by how much, and what to change.`,
    short: (name) => `Check ${name} under load`,
  },
  {
    id: "fit",
    group: "Evaluate",
    section: "fit-mass",
    label: "Fit and clearance",
    gets: "Interference and clearance report listing collisions and minimum gaps.",
    skill: "cad",
    kinds: ["Assembly"],
    checks: true,
    prompt: (file) =>
      `Check the parts in ${file} for collisions with an exact interference check, and for tight clearances, and tell me where they touch or rub and by how much.`,
    short: (name) => `Check the fit of ${name}`,
  },
  {
    id: "motion",
    group: "Evaluate",
    section: "fit-mass",
    label: "Range of motion",
    gets: "Motion report listing collisions and minimum clearances through the range of travel.",
    skill: "cad",
    kinds: ["Assembly"],
    checks: true,
    prompt: (file) =>
      `Move ${file} through its range of motion and tell me where parts collide, bind or run out of travel.`,
    short: (name) => `Range of motion of ${name}`,
  },
  {
    id: "mass",
    group: "Evaluate",
    section: "fit-mass",
    label: "Weight and center of mass",
    gets: "Weight, volume, center of mass, and heaviest components in the project material.",
    skill: "cad",
    kinds: SOLID,
    checks: true,
    prompt: (file) =>
      `Tell me the weight, volume and center of mass of ${file} in the project's material, and what makes up most of the weight.`,
    short: (name) => `Weight of ${name}`,
  },
  {
    id: "drawing-check",
    group: "Evaluate",
    section: "against-drawing",
    label: "Check against drawing",
    gets: "Comparison of drawing vs. model dimensions, highlighting discrepancies.",
    skill: "cad",
    kinds: [...SOLID, "Drawing"],
    checks: true,
    prompt: (file) =>
      `Check ${file} against the drawing or sketch it is made from with $drawing-check: read every dimension and callout, measure each on the model, and tell me every number that does not add up.`,
    short: (name) => `Check ${name} against its drawing`,
    guide: DRAWING_CHECK_GUIDE,
    useWhen:
      "you model a part from a dimensioned drawing or a sketch with sizes, or a dimensioned drawing attached matches a part the project has or the person asks to check it (never for a PDF with no measurements: a datasheet, a spec sheet, a moodboard, notes)",
  },
  {
    id: "brainstorm",
    group: "Evaluate",
    section: "concepts",
    label: "Brainstorm concepts",
    gets: "Four 3D part concepts with preview images and weights.",
    skill: "cad",
    kinds: SOLID,
    checks: false,
    prompt: (file) =>
      `Make 4 concepts of ${file} with $brainstorm, each a really different way to do its job.`,
    short: (name) => `Brainstorm concepts of ${name}`,
    guide: BRAINSTORM_GUIDE,
    useWhen: "the person asks for concepts, ideas or options for a part before choosing one",
  },
  printCheck(
    "fdm",
    "printing",
    "FDM printing",
    "overhangs, thin walls, small holes, bridges and bed fit, and the best build orientation",
  ),
  {
    id: "slice",
    group: "Manufacture",
    section: "printing",
    label: "Slice and print",
    gets: "Validated G-code from OrcaSlicer, or print job prepared for Bambu Lab printers.",
    needs: "Requires OrcaSlicer.",
    skill: "print3d",
    kinds: PRINTABLE,
    checks: false,
    prompt: (file) =>
      `Slice ${file} for FDM printing and check the G-code. Ask me which printer and filament; on a Bambu printer, get the print ready there and check with me before it starts.`,
    short: (name) => `Slice ${name} for printing`,
  },
  printCheck(
    "resin",
    "printing",
    "resin printing",
    "supports, thin walls, small holes and fine features, and the best orientation",
  ),
  {
    id: "powder",
    group: "Manufacture",
    section: "printing",
    label: "Check for powder printing",
    gets: "Pass, warning, and error findings for SLS/MJF printing with recommended fixes.",
    skill: "cad",
    kinds: PRINTABLE,
    checks: true,
    prompt: (file) =>
      `Check ${file} for powder printing (SLS or MJF): wall thickness, small holes and features, and powder trapped inside. Tell me what to change.`,
    short: (name) => `Check ${name} for powder printing`,
  },
  printCheck(
    "metal-print",
    "printing",
    "metal printing",
    "overhangs and supports, thin walls, small holes and bridges, and the best orientation",
  ),
  {
    id: "cnc",
    group: "Manufacture",
    section: "machining",
    process: "CNC machining",
    label: "Check for CNC machining",
    gets: "Pass, warning, and error findings for CNC machining with recommended fixes.",
    skill: "cad",
    kinds: SOLID,
    checks: true,
    prompt: (file) =>
      `Check ${file} for CNC machining: tool access, internal corners, thin walls and setups. Tell me what to change.`,
    short: (name) => `Check ${name} for CNC machining`,
  },
  {
    id: "toolpaths",
    group: "Manufacture",
    section: "machining",
    process: "CNC machining",
    label: "G-code for CNC",
    gets: "G-code for each setup with previewable toolpaths.",
    needs:
      "Installs FreeCAD on first use on macOS (~650 MB). Requires FreeCAD 1.1 or later on Windows.",
    skill: "cam",
    kinds: ["Part", "CAM job", "CAM plan"],
    checks: false,
    prompt: (file) =>
      `Plan the toolpaths for ${file} and post its G-code. If it is a CAM job or a CAM plan already, walk me through its cycle time, its tools and anything to fix before cutting; if not, ask me for the machine, stock, tools and workholding you need.`,
    short: (name) => `Post G-code for ${name}`,
  },
  {
    id: "sheet-metal",
    group: "Manufacture",
    section: "sheet",
    label: "Check as sheet metal",
    gets: "Pass, warning, and error findings for sheet metal with recommended fixes.",
    skill: "cad",
    kinds: ["Part"],
    checks: true,
    prompt: (file) =>
      `Check ${file} as a sheet metal part: bend radii, reliefs, and hole and edge distances. Tell me what to change.`,
    short: (name) => `Check ${name} as sheet metal`,
  },
  {
    id: "dxf",
    group: "Manufacture",
    section: "sheet",
    label: "Flat pattern DXF",
    gets: "Cut-ready DXF with outline, holes, and bend lines on a separate layer.",
    skill: "cad",
    kinds: ["Part", "Drawing"],
    checks: false,
    prompt: (file) =>
      `Make a cut-ready DXF of ${file} for laser or waterjet cutting. If it is bent sheet metal, flatten it and put its bend lines on a layer of their own.`,
    short: (name) => `Make a cut file of ${name}`,
  },
  {
    id: "sendcutsend",
    group: "Manufacture",
    section: "sheet",
    label: "Check for SendCutSend",
    gets: "Preflight check against SendCutSend rules (including bends). Nothing is uploaded or ordered.",
    skill: "sendcutsend",
    kinds: ["Part", "Drawing"],
    checks: false,
    prompt: (file) =>
      `Check ${file} for a SendCutSend order: material, thickness, any bends and the other services it needs.`,
    short: (name) => `Check ${name} for SendCutSend`,
  },
  {
    id: "molding",
    group: "Manufacture",
    section: "machining",
    process: "Injection molding",
    label: "Check for injection molding",
    gets: "Pass, warning, and error findings for injection molding with recommended fixes.",
    skill: "cad",
    kinds: ["Part"],
    checks: true,
    prompt: (file) =>
      `Check ${file} for injection molding: draft, wall thickness and undercuts. Tell me what to change.`,
    short: (name) => `Check ${name} for injection molding`,
  },
  {
    id: "standard-parts",
    group: "Manufacture",
    section: "standard",
    label: "Off-the-shelf parts",
    gets: "Component list with supplier links and manufacturer STEP files when available.",
    skill: "cad",
    kinds: SOLID,
    checks: false,
    prompt: (file) =>
      `Find the off-the-shelf parts ${file} needs, such as fasteners and bearings, with $standard-parts: each one's model from its standard or its maker, placed where it goes, and where to buy it.`,
    short: (name) => `Find standard parts for ${name}`,
    guide: STANDARD_PARTS_GUIDE,
    useWhen:
      "the person asks for a screw, nut, washer, bearing, retaining ring, O-ring or other third-party part by its standard or name (an ISO 4762 M3 x 8, a 608 bearing), gives a McMaster-Carr part number or link, or a design needs fasteners or third-party parts in its model",
  },
  {
    id: "board-check",
    group: "Evaluate",
    section: "board-checks",
    label: "Board checks",
    gets: "KiCad DRC/ERC results with locations and recommended fixes.",
    needs: BOARD_TOOLS,
    skill: "pcb",
    kinds: ["Board", "Schematic"],
    checks: true,
    prompt: (file) =>
      `Run KiCad's rule checks on ${file}: the design rule check on a board, the electrical rule check on a schematic. Tell me each problem, where it is, and how to fix it.`,
    short: (name) => `Check ${name}`,
  },
  {
    id: "board-review",
    group: "Evaluate",
    section: "board-checks",
    label: "Review before ordering",
    gets: "Design review covering fab limits, decoupling, trace widths, and BOM availability.",
    needs: BOARD_TOOLS,
    skill: "pcb",
    kinds: ["Board"],
    checks: true,
    prompt: (file) =>
      `Review ${file} before I order it: the fab's limits, decoupling, track widths for the current they carry, and whether every part can be bought. Ask me which fab and what current you need.`,
    short: (name) => `Review the ${name} board`,
  },
  {
    id: "board-fab",
    group: "Manufacture",
    section: "board-files",
    label: "Fabrication files",
    gets: "Gerbers, drill files, BOM, and pick-and-place files for fabrication.",
    needs: BOARD_TOOLS,
    skill: "pcb",
    kinds: ["Board"],
    checks: false,
    prompt: (file) =>
      `Export the fabrication files for ${file}: gerbers, drill files, the parts list and the placement file. Ask me which fab it is for.`,
    short: (name) => `Fabrication files for ${name}`,
  },
  {
    id: "board-step",
    group: "Manufacture",
    section: "board-files",
    label: "Board STEP",
    gets: "3D STEP model of the populated board for enclosure design.",
    needs: BOARD_TOOLS,
    skill: "pcb",
    kinds: ["Board"],
    checks: false,
    prompt: (file) =>
      `Export ${file} as a STEP file with its parts, to design an enclosure around.`,
    short: (name) => `Export the ${name} board as STEP`,
  },
  {
    id: "export",
    group: "Manufacture",
    section: "files",
    label: "Export",
    gets: "STEP, STL, and 3MF files saved next to the part.",
    skill: "cad",
    kinds: SOLID,
    checks: false,
    // An imported STEP is the person's own file: written again it changes, if only in its header.
    prompt: (file) =>
      /\.(?:step|stp)\b/i.test(file)
        ? `Export ${file} as STL and 3MF. It is a STEP file already: leave it as it is.`
        : `Export ${file} as STEP, STL and 3MF.`,
    short: (name) => `Export ${name}`,
  },
  {
    id: "drawing",
    group: "Document",
    section: "drawings",
    label: "Engineering drawing",
    gets: "A PDF sheet of views with measured dimensions, hole callouts, notes and a title block.",
    skill: "engineering-drawing",
    kinds: SOLID,
    checks: false,
    prompt: (file) =>
      `Make an engineering drawing of ${file} with its key dimensions and tolerances.`,
    short: (name) => `Draw ${name}`,
  },
  {
    id: "pmi",
    group: "Document",
    section: "drawings",
    label: "3D PMI",
    gets: "AP242 STEP file with 3D datums, tolerances, and notes (MBD).",
    skill: "cad",
    kinds: SOLID,
    checks: false,
    prompt: (file) =>
      `Add 3D PMI to ${file} as the cad skill's references/pmi.md says: datums on the faces it is located by, the sizes and positions that matter as tolerances, and a general profile note. Then export it as AP242 STEP with its PMI.`,
    short: (name) => `3D PMI for ${name}`,
    guide: ISO_FITS_GUIDE,
    useWhen:
      "a hole and shaft fit or an ISO 286 tolerance class (H7, H7/g6, a press fit) is asked for, as PMI or on a drawing's callout",
    files: isoFitsSkillFiles,
  },
  {
    id: "implicit-model",
    group: "Evaluate",
    section: "concepts",
    label: "Implicit model",
    gets: "A signed-distance model with adjustable parameters.",
    skill: "implicits",
    kinds: null,
    checks: false,
    prompt: (file) =>
      `Use the implicits skill to make an adjustable signed-distance version of ${file}. Validate it and open it in the viewer.`,
    short: (name) => `Implicit model for ${name}`,
  },
  {
    id: "parts-list",
    group: "Document",
    section: "building",
    label: "Parts list",
    gets: "BOM table in docs/ with quantities, materials, and manufacturing or sourcing details.",
    skill: null,
    kinds: ["Assembly"],
    checks: false,
    prompt: (file) =>
      `Make a parts list for ${file} in docs/: each part, how many, its material, and how it is made or where to buy it.`,
    short: (name) => `Parts list for ${name}`,
  },
  {
    id: "instructions",
    group: "Document",
    section: "building",
    label: "Assembly instructions",
    gets: "Step-by-step assembly PDF with an illustration for each step.",
    skill: "work-instructions",
    kinds: ["Assembly"],
    checks: false,
    prompt: (file) =>
      `Write work instructions for ${file} with the work-instructions skill, as a PDF in docs/: one action per step, each with a figure of the assembly at that step.`,
    short: (name) => `Assembly instructions for ${name}`,
  },
  {
    id: "exploded",
    group: "Document",
    section: "building",
    label: "Exploded view",
    gets: "Exploded-view PNG images showing assembly order.",
    skill: "cad",
    kinds: ["Assembly"],
    checks: false,
    prompt: (file) => `Make exploded-view pictures of ${file} that show how its parts go together.`,
    short: (name) => `Exploded view of ${name}`,
  },
  {
    id: "pictures",
    group: "Document",
    section: "pictures",
    label: "Multi-view images",
    gets: "Four PNG views (front, side, top, and isometric).",
    skill: "cad",
    kinds: PRINTABLE,
    checks: false,
    prompt: (file) =>
      `Make pictures of ${file} from the front, side, top and an angle, for a presentation.`,
    short: (name) => `Views of ${name}`,
  },
  {
    // text-to-cad records no video (0.8 and later): the model carries the motion and the viewer plays it.
    id: "play-motion",
    group: "Document",
    section: "pictures",
    label: "Assembly motion",
    gets: "Animated motion sequence playable in the 3D viewer.",
    skill: "cad",
    kinds: ["Assembly"],
    checks: false,
    prompt: (file) =>
      `Add a motion to ${file} that takes it through its range of motion, for the viewer's Motion to play. If it has one already, tell me its name and how to play it.`,
    short: (name) => `Animate ${name}`,
  },
  {
    id: "render",
    group: "Document",
    section: "pictures",
    label: "Photoreal render",
    gets: "Photorealistic still or turntable rendered in Blender (draft then final).",
    needs: "Downloads Blender on first use (~330 MB on macOS, ~420 MB on Windows).",
    skill: "render",
    kinds: SOLID,
    checks: false,
    prompt: (file) =>
      `Render ${file} as a photoreal hero shot with Blender: a quick draft first for me to look at, then the final.`,
    short: (name) => `Render ${name}`,
  },
  {
    id: "test-plan",
    group: "Document",
    section: "reports",
    label: "Test plan",
    gets: "Test plan in docs/ listing test procedures and pass criteria.",
    skill: null,
    kinds: SOLID,
    checks: false,
    prompt: (file) =>
      `Write a test plan for ${file} in docs/: what to test, how, and the pass criteria.`,
    short: (name) => `Test plan for ${name}`,
  },
  {
    id: "write-up",
    group: "Document",
    section: "reports",
    label: "Results report",
    gets: "Report in docs/ with measured results, images, pass/fail summary, and next steps.",
    skill: null,
    kinds: null,
    checks: false,
    prompt: (file) =>
      `Round up what this thread did and found on ${file} in a short report in docs/: what was asked, what was done, the results with units, pictures of the results, the verdict, and what to do next.`,
    short: (name) => `Report results for ${name}`,
  },
  {
    id: "robot-files",
    group: "Document",
    section: "robot",
    label: "Robot files",
    gets: "Validated URDF with links, joints, limits, and meshes, plus an optional MoveIt SRDF.",
    skill: "robot-simulation",
    kinds: ["Part", "Assembly"],
    checks: false,
    prompt: (file) =>
      `Make a URDF for ${file} from its joints, limits and materials, and validate it. Ask me whether I also want a MoveIt SRDF.`,
    short: (name) => `Describe ${name} as a robot`,
  },
  {
    id: "mujoco",
    group: "Document",
    section: "robot",
    label: "MuJoCo model",
    gets: "Validated MuJoCo MJCF model with collision shapes, joint dynamics, and actuators.",
    needs: "Downloads MuJoCo on first use (~20 MB).",
    skill: "robot-simulation",
    kinds: ["Assembly"],
    checks: true,
    prompt: (file) =>
      `Make a MuJoCo model of ${file} from its joints, limits and materials, with collision shapes, joint dynamics and actuators, and check it with cad mujoco check. Tell me what the check found and ask me what each actuator should drive.`,
    short: (name) => `MuJoCo model of ${name}`,
  },
];

const GROUPS: ReadonlyArray<HardwareActionGroup> = ["Evaluate", "Manufacture", "Document"];

/** A run of a menu's jobs, under its section's title. */
export interface ActionSection {
  readonly title: string;
  readonly actions: ReadonlyArray<HardwareAction>;
}

export interface HardwareActionMenu {
  readonly group: HardwareActionGroup;
  /** In the menu itself: in Manufacture, the project's own way of making it first. */
  readonly sections: ReadonlyArray<ActionSection>;
  /** The rest, a submenu each, under `moreLabel`. */
  readonly others: ReadonlyArray<ActionSection>;
  /** The heading over the submenus: "More simulations", "Other processes". */
  readonly moreLabel: string;
}

export const MORE_LABELS: Record<HardwareActionGroup, string> = {
  Evaluate: "More simulations",
  Manufacture: "Other processes",
  Document: "More documents",
};

/** Whether a job works on a file of this kind. */
export function jobFits(action: HardwareAction, kind: string): boolean {
  return action.kinds === null || action.kinds.includes(kind);
}

/**
 * The jobs for a part of this kind that the enabled plugins' skills can do, by menu, in order; with
 * no kind, every job those skills can do, whatever it works on (the Toolbox, which shows them all).
 * Manufacture puts the project's own way of making it first, whole, and the other ways apart;
 * until the project has chosen one, every way waits apart.
 */
export function hardwareActions(
  kind: string | null,
  skills: ReadonlySet<string>,
  process: MakingProcess | string = "Not set",
): HardwareActionMenu[] {
  const decided = process.trim() !== "" && process !== "Not set";
  const offered = HARDWARE_ACTIONS.filter(
    (action) =>
      (kind === null || jobFits(action, kind)) &&
      (action.skill === null || skills.has(action.skill)),
  );
  const filled = (defs: ReadonlyArray<ActionSectionDef>) =>
    defs
      .map((def) => ({
        title: def.title,
        actions: offered
          .filter((action) => action.section === def.id)
          .toSorted((a, b) => Number(b.process === process) - Number(a.process === process)),
      }))
      .filter((section) => section.actions.length > 0);
  return GROUPS.flatMap((group): HardwareActionMenu[] => {
    const defs = ACTION_SECTIONS.filter((def) => def.group === group);
    const ours = (def: ActionSectionDef) =>
      def.processes !== undefined && def.processes.some((entry) => entry === process);
    // A way of making it is in the menu itself only when it is the project's own.
    const inMenu = (def: ActionSectionDef) =>
      def.processes === undefined ? !def.more : decided && ours(def);
    const sections = filled([
      ...defs.filter(ours),
      ...defs.filter((def) => inMenu(def) && !ours(def)),
    ]);
    const others = filled(defs.filter((def) => !inMenu(def)));
    if (sections.length === 0 && others.length === 0) return [];
    const moreLabel =
      group === "Manufacture" && !decided ? "Manufacturing processes" : MORE_LABELS[group];
    return [{ group, sections, others, moreLabel }];
  });
}
