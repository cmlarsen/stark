import {
  type StudioPrinter,
  type StudioProject,
  type StudioProjectBrief,
  usualGeneralTolerance,
} from "@t3tools/contracts";

import { makingThePart } from "./studioPrinting.ts";

/**
 * Studio projects (`StudioProject` in contracts): a named grouping of folders
 * with one brief. The server finds a thread's project by its folder and gives
 * the agent the other folders and `studioProjectContext`; the web app shows
 * and edits them.
 */

export const STUDIO_PROCESSES = [
  "Not decided",
  "CNC machining",
  "3D printing (FDM)",
  "3D printing (resin)",
  "3D printing (SLS)",
  "3D printing (metal)",
  "Sheet metal",
  "Laser or waterjet cutting",
  "Injection molding",
  "Casting",
  "Welded fabrication",
  "Printed circuit board",
] as const;

export const EMPTY_STUDIO_BRIEF: StudioProjectBrief = {
  purpose: "",
  requirements: "",
  units: "mm",
  material: "",
  process: "Not decided",
  quantity: "",
  links: "",
  notes: "",
};

// A run, the 3D view and the part tree put only a script's own folder on Python's import path, so an assembly in
// `assemblies/` that imported `from flat_plate import …` or `from parts.flat_plate import …` built nothing (0.1.19).
const ASSEMBLY_IMPORTS = [
  "A run, the 3D view and the part tree put only the script's own folder on Python's import path, so an assembly",
  "in `assemblies/` puts `parts/` there before it imports a part, as Stark's own assemblies do:",
  "",
  "```python",
  "import sys",
  "from pathlib import Path",
  "",
  'sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "parts"))',
  "",
  "from flat_plate import flat_plate  # noqa: E402",
  "```",
  "",
  "Without that line neither `from flat_plate import …` nor `from parts.flat_plate import …` imports. Run the",
  "assembly once you have written it, and fix what it says before you show it.",
].join("\n");

export interface StudioProjectKind {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  /** Where its work goes, told to the agent; empty for none. */
  readonly layout: ReadonlyArray<readonly [folder: string, holds: string]>;
  readonly process: (typeof STUDIO_PROCESSES)[number];
}

const MECHANICAL: StudioProjectKind["layout"] = [
  ["parts/", "model scripts, the STEP parts they build and implicit models (`.gsl`)"],
  ["assemblies/", "assemblies of the parts"],
  ["drawings/", "engineering drawings and cut files (DXF)"],
  ["studies/", "FEA studies and their results"],
  ["manufacturing/", "CAM jobs, G-code, slices and order files"],
  ["docs/", "plans, reports, test plans and instructions"],
];
const ELECTRICAL: StudioProjectKind["layout"] = [
  ["electronics/", "boards, schematics and harnesses, with their Gerbers and BOMs"],
];

export const STUDIO_PROJECT_KINDS: ReadonlyArray<StudioProjectKind> = [
  {
    id: "part",
    label: "Mechanical part",
    description: "One part or a few: modeled, checked and made.",
    layout: MECHANICAL,
    process: "Not decided",
  },
  {
    id: "product",
    label: "Product",
    description: "An enclosure, its parts and the electronics inside.",
    layout: [...MECHANICAL.slice(0, 2), ...ELECTRICAL, ...MECHANICAL.slice(2)],
    process: "Not decided",
  },
  {
    id: "board",
    label: "Circuit board",
    description: "A board from schematic to fabrication files.",
    layout: [...ELECTRICAL, ["docs/", "plans, reports, test plans and instructions"]],
    process: "Printed circuit board",
  },
  {
    id: "robot",
    label: "Robot",
    description: "Links, joints and actuators, described for simulation.",
    layout: [
      ...MECHANICAL.slice(0, 2),
      ["robots/", "robot descriptions (URDF, SRDF)"],
      ...ELECTRICAL,
      ...MECHANICAL.slice(3),
    ],
    process: "Not decided",
  },
  {
    id: "blank",
    label: "Blank",
    description: "No layout: start from nothing.",
    layout: [],
    process: "Not decided",
  },
];

/** A folder path as compared: no trailing separator. */
export function studioFolderKey(folder: string): string {
  return folder.replace(/[\\/]+$/, "") || folder;
}

/** The folder's last segment, as a folder is named in Studio. */
export function studioFolderName(folder: string): string {
  return studioFolderKey(folder).split(/[\\/]/).pop() || folder;
}

/** The project a folder belongs to, with its id; null when it is in none. */
export function studioProjectAt(
  projects: Readonly<Record<string, StudioProject>>,
  folder: string,
): { readonly id: string; readonly project: StudioProject } | null {
  const key = studioFolderKey(folder);
  for (const [id, project] of Object.entries(projects)) {
    if (project.folders.some((entry) => studioFolderKey(entry) === key)) return { id, project };
  }
  return null;
}

/** The project's folders other than the one a thread works in. */
export function studioOtherFolders(project: StudioProject, folder: string): ReadonlyArray<string> {
  const key = studioFolderKey(folder);
  return project.folders.filter((entry) => studioFolderKey(entry) !== key);
}

/**
 * How an agent shows its work in Studio, in measure: one thing at a time in
 * the viewer, and a report when a job's results are worth keeping. Studio
 * opens the report, or the result, beside the chat.
 */
/** So every profile opens in Studio's workspace as a sketch, not as its sizes only. */
const EDITABLE_SKETCHES = [
  "Draw every 2D profile you extrude, revolve, cut, sweep or loft with `cad.sketch` (the cad skill's `references/sketching.md`): lines, arcs and circles held by relations and dimensions that take the part's named sizes. Stark's workspace opens only those as sketches; a profile made from build123d's shapes (`BuildSketch` with `Rectangle`, `Circle`, `Polygon` and the like) opens as its sizes only.",
  "When you change a part that still has such a profile, redraw it with `cad.sketch` in the same change, keeping its shape and sizes.",
].join("\n\n");

/** A part is its script (AGENTS.md, law 3): what the person sees is built from it, nowhere else. */
const BUILDING_A_PART = [
  "A part is its script. Build it with `cad run parts/<part>.py`, which runs the script with Stark's `cad` library and build123d. This computer's own `python3` has neither (`No module named 'cad'`), so never build, check or export a part with it: `from cad import model` and `cad.sketch` run under `cad run`, from any folder.",
  "A lattice, gyroid infill or organic, blended shape is an implicit model instead, `parts/<part>.gsl`, made with the implicits skill as the cad skill says: a mesh with no STEP. On Windows, which has no implicit models, every part is a build123d script.",
  "An exact part's STEP always comes from building the part's own script: after each build, `cad model export <id> parts/<part>.step`, with the `id:` that script's run printed, so the STEP Stark shows is the script's. Never export it from another script, a copy of the geometry or build123d's `export_step`. When the script will not build, fix the script and say what stopped it.",
].join("\n\n");

const TALKING_TO_THE_PERSON = [
  "The person is a mechanical engineer, not a programmer. Say what changed in the design and what it means in their words: parts, sizes, materials, fits, checks and drawings.",
  "",
  '- Never use git\'s words in a reply, even for what you did with git: not commit or committed, repository or repo, branch, push, merge or pull request. Say saved, Version, Sync and Change request instead ("The setup is saved in `project.json`"). Stark keeps a version of the project at the end of every turn, so never offer to commit and never ask whether to. When git fails or is not set up in the folder, leave that out of the reply.',
  "- Do not talk about a script's line numbers or install steps.",
  "- When something on this computer had to be set up or worked around to do the job, say so in one plain sentence, not how.",
].join("\n");

/** Recommend, don't only report: the person picks from what you would do. */
const RECOMMEND = [
  "The person wants your recommendation, not only the facts. Every time:",
  "",
  "- Ask with your tool for asking the person a question, if you have one, else as a short list. Put the answer you recommend first, marked (Recommended), with one to three others. Stark takes the recommended answer when they send nothing.",
  "- Never ask an open question without a default. When a job needs many details (a machine, its tools, how the part is held), list the ones you used before you ask, and ask only whether to change any.",
  "- When a check, study or review finds a problem, propose the fix you would make with what you expect it to give (for example: 4 mm sheet, about 1.6 safety factor), as a question whose recommended answer applies it and whose last answer leaves the part as it is. Do not change the part until they pick.",
  "- When the request or an answer gives what a check needs (a load for a strength check, a process for a manufacturing review), run that check in the same turn rather than only recording it.",
  "- Give a check's result as a verdict and the numbers that decide it (for example: passes, 44 MPa against 160 MPa yield, safety factor 3.6). Say what the check leaves out in one sentence, not a paragraph.",
  "- When a job is done, offer the next one it leads to (a strength check after a new part, a drawing or a quote once it passes, CAM for a machined part) as a question, the most useful first.",
  '- Never word a question as a yes-or-no offer ("Would you like me to…?", "Should I…?"). Do the next step yourself when it is plain and changes nothing they have not agreed to; otherwise name the choices in the question itself ("Which wall: 3 mm (Recommended), 2.5 mm, or keep 2 mm?").',
].join("\n");

const SHOW_YOUR_WORK = [
  "The person works beside you in Stark, with the viewer next to this chat. Show them what you make, one thing at a time:",
  "",
  "- When you make or change something they should look at (a part, an assembly, a board, a drawing, a study's result, a toolpath), show it in the viewer (text-to-cad's `cad_open` or `cad_show`) and say in a line what they are looking at. Show the one that matters; do not open every file you touch.",
  "- You cannot see Stark's screen, so never say what it shows or does not show, or whether something opened or did not (the viewer, a tab, the Overview). Say what you showed and name its file (`parts/servo_bracket.step`).",
  "- Never put a link to the viewer or the CAD server in a reply (a `view:` line, the `url` `cad viewer` prints, a link a CAD tool says to give): it carries the viewer's access key (`token=`), and Stark shows every result in its own tabs. Show it in the viewer, or name the file.",
  "- When a job gives results worth keeping (an analysis, a check, a comparison, a CAM plan, a board review), round them up in a short report in `docs/` in this thread's folder: what was asked, what you did, the results with units, a picture of the result where it helps (made with `cad snapshot`, saved beside the report and linked from it), the verdict, and what to do next. Write it for an engineer, in plain words, without code. Stark opens it beside the chat.",
  "- Every number you give comes from a run or the part's script, and one quantity has one value everywhere in the reply (not 6 mm of thread in one place and 5.4 mm in another). When two figures for it differ, such as the model's and the standard's, say which one is measured.",
  "- A small change or a quick answer needs no report.",
  "- Call parts and documents by their names (the servo bracket, its drawing, the FEA report), not by file names. When you point to a file, write its path in code formatting (`parts/servo_bracket.step`): Stark shows it as the part it is, one click from opening it.",
].join("\n");

/** How an answer cites what it rests on; Studio reads the closing block (`splitSources`). */
const SOURCES = [
  "When you answer a question about this project, mark each claim with the source it comes from: [1], [2], numbered in the order you first cite them. End the answer with a block that starts with a line reading exactly `Sources:`, one source a line:",
  "[1] path/to/file.py:12-18",
  "[2] docs/prd.md#The heading",
  "[3] https://example.com/page",
  "[4] own knowledge: what it is",
  "Cite only what you opened in this chat. A claim from your own knowledge, such as a standard you know but did not open, is cited as own knowledge. Stark shows the sources under your answer and marks any it cannot find among what you opened.",
].join("\n");

const THE_README = [
  "Keep `README.md` at the root of this thread's folder: Stark shows it as the project's Overview. Write it for an engineer. Everything you write that Stark shows (names, the README, questions and their answers) is plain interface text: short, literal and factual, with no scene setting, selling or figures of speech:",
  "",
  "- `#` and the project's name.",
  "- `## What it is`: one to three short sentences on what the part or product is, what it must do, and how it is made, for example `Wall hook for keys. Mounts with two 4 mm screws. 3D printed.`",
  "- `## Decisions`: one line per decision, newest last, exactly as `- <what was decided> (<YYYY-MM-DD>, asked)`, for example `- Support the bike by its front wheel (2026-10-19, asked)`, with `by hand` in place of `asked` for a change the person made by hand (a Hand edit note). Add a line whenever a change settles something. Leave earlier lines as they are; when a decision is reversed, say so on the new line.",
  "- `## Open questions`: one line per question you could not settle, as `- <question> [<what you assumed> | <another answer>]`, for example `- Wall thickness? [2 mm | 3 mm]`, the answer you built with first. Stark asks each as taps on the Overview and sends the person's answer to the chat; take the question out once it is answered and add its decision line.",
  "- Anything else worth keeping in view, such as requirements, under its own `##` heading with a short name. Stark shows every section, folded to its heading, so add to the section a point belongs in rather than starting a dated one.",
  "- Past `What it is`, write short points, not paragraphs: one point a line, its detail nested two spaces under it, and `###` to split a long section.",
].join("\n");

function startingAProject(record: string | null): string {
  const readme =
    "- Write `README.md` as above: what it is, from the description, and a decision line for each thing the description settles.";
  return [
    "When the project is new (this chat's first message describes what to make), start with these, in your first turn and before any research or modelling, so the project's Overview fills in at once:",
    "",
    ...(record === null
      ? [readme]
      : [
          `- Give it a short name of two or three words (for example "Lanyard clip") as \`name\` in \`${record}\`, and one plain sentence on what it is (for example "A clip that holds a badge on a lanyard") as \`brief.purpose\`, never the description's own words.`,
          '- Name the first part after the project: its script and its `@model` function take the project\'s name in snake_case (`parts/lanyard_clip.py` and `def lanyard_clip()` for "Lanyard clip"), so the part and the project read one name.',
          "- In that file, set the setup the description says or clearly implies (a printer named means 3D printing), and commit the file in its folder with git.",
          readme,
        ]),
    "",
    "Then make the first draft in the same turn, without asking first. Where the description leaves something open, pick the common, sensible choice (clearance holes for the screws it names, walls thick enough to make and to carry the load). Decide how it is made as Making the part says, shape it for that and build it. Show the draft and list what you assumed in a few short lines. When the description gives a load, run the strength check on the draft in the same turn.",
    "",
    "- After the draft, ask at most one question, about the assumption that matters most, with your tool for asking the person a question: two to four answers, the one you recommend first and marked (Recommended), as Questions and recommendations says. The person changes the rest by asking, or by hand.",
    "- When an answer settles something, add its decision line to the README in the same turn, and change the setup when the answer is part of it.",
  ].join("\n");
}

/** What the person attached stays in the project, so every chat can read it (`attachToReferences`). */
const REFERENCES = [
  "The project's PRD, data sheets and other files the person gave it are in `brief/references/`. Read what bears on the work before you design from it. A message that links a file there has just added it.",
  "",
  "- A file other than a picture attached to a message itself, not linked there (Stark could not copy it in): copy it into `brief/references/` under its own name, never over a file there, before you use it.",
  "- A PDF there has its sheets drawn beside it in `<name>-pages/` once Stark has read it: `page-01.png` and on, and `pages.json`, written last, with each sheet's size in inches and every callout's words and where it sits (`box`: left, top, width and height as fractions of the sheet). Read the pictures for the drawing and the words for its exact numbers; a sheet with `words: false` is a scan, read from its picture. Until `pages.json` is there, read the PDF itself.",
  "- A PDF, a sketch or a photo the person attaches: first read what it is. A dimensioned drawing shows a part in views with its dimensions, callouts and a title block, or is a sketch with sizes on it. Anything else is a reference: a datasheet, a spec sheet, a moodboard, notes, a photo with no sizes.",
  "- A dimensioned drawing of a part the project has, or one their note asks you to check: compare the part with it, with the `drawing-check` skill, as part of your answer. To model a part from one, open `drawing-check` before you start and follow it: it writes every dimension you read, in the drawing's units, into the check file Stark grades and shows, with what the model measures and every number that does not add up. Do not write your own pass or fail.",
  "- A sketch drawn in Stark is `sketch.png` with `sketch.txt` beside it, which lists its shapes and typed dimensions. The sketch is not to scale: use only the typed dimensions.",
  "- A photo has no scale of its own. Take a size from it only against something in it whose size is known (a ruler, a coin, a named screw), and say so. For a fit that matters, ask for one measured dimension and give your estimate as the recommended answer. Convert a photo you cannot open (HEIC) with `sips -s format jpeg <photo> --out <name>.jpg`.",
  "- A 3D model (STEP, STL, 3MF, OBJ, GLB): measure it before you design from it, and give its overall size. A mesh carries no units: read it as millimetres, and when that size is not believable (a bracket 2 mm or 2000 mm long) say which unit you used. `step.read` and `stl.read` read one in a part's script; `cad threemf export` and `cad glb export` turn a 3MF or a GLB into an STL, and an OBJ is text whose `v` and `f` lines are read directly.",
  "- What a model is for comes from the message. To change it or copy it: a STEP is read into the part's script and changed there; a mesh is measured and drawn again as a sketched part, and the new part compared with it. To fit it: keep it as it is, build around its measured faces with a stated clearance, and check the two do not overlap. When the message does not say, ask that one question first (fit it, change it, or use it as a guide), with the likeliest answer recommended.",
  "- Never change a file in `brief/references/`, and never offer one as the finished part.",
  "- Any other reference: use what it says for the work. Run no drawing check on it and report no dimensions it lacks; it was never meant to have them.",
].join("\n");

/** The person undoes and restores parts themselves (`usePartHistory`), and the chat is not told. */
const UNDO = [
  "The person can undo, redo or restore any part at any time, with the buttons over the 3D view, and you are not told. A part's script and its STEP file go back together.",
  "",
  "- Before you change a part, read its script again. What is on disk is what the person wants: when it is not as you left it, start from it, and never put back what they undid unless they ask.",
  "- Checks, drawings and notes made from the version they undid no longer fit the part: run them again, or say which are out of date, when they bear on the work.",
  "- When the person asks you to undo a change, change the script back and build the part. Never use git to put files back.",
  "- A message with a marked-up view shows where and what: the marks are the person's instruction, drawn on the part. Say in one line what you took them to mean when it could be read two ways.",
].join("\n");

/** Parts kept in the parts library (`apps/server/src/studio/StudioLibrary.ts`). */
const libraryParts = (record: string | null) => {
  const library = record?.replace(/[\\/][^\\/]+[\\/]project\.json$/, "/.library/parts");
  return [
    "A file in `parts/library/` is a part from the person's parts library, an own design or a third-party part, at a fixed version. Stark writes these files. You can insert a part; the person updates and removes them.",
    "",
    "- Before you source or draw a motor, bearing, fastener, connector or other part a project buys, or a part the person says they have, search the library with `library_search`. Use a part that fits: `library_insert` puts it in the project. When one is close but does not fit, say why. These tools can load late: try the name once before you call it absent.",
    "- Standard hardware (screws, nuts, washers, heat-set inserts, ball bearings, retaining rings, O-rings) comes from `library_hardware`, which creates it from its standard's table, puts it in the project and keeps it in the library with no need to ask. Give the material and grade the person named. When they named none, use the default and ask about it at the end.",
    "- A third-party part you sourced can be kept for other projects with `library_add`. When the person has not said, put it in the project first, then ask once at the end which of the new parts to add to the parts library, naming them. Add them only on a yes. Leave out parts in `parts/library/`: the library has them.",
    "- Never edit a file there or copy its STEP elsewhere. When a library part needs to change, say what should change in the library.",
    '- Use one as `from lib_motor import lib_motor, lib_motor_at`, with its folder on `sys.path`. Place it by a connection point where it has one: `target * lib_motor_at("shaft").inverse() * lib_motor().shape`. An update keeps such a placement right; a typed position does not follow.',
    "- `LINK` in the script holds its facts: version, sizes, weight, connection points, holes, supplier, part number, price and web links. Use these values. A null weight means not checked.",
    ...(library === undefined
      ? []
      : [
          `- Its datasheets and images are in \`${library}/<LINK "part">/files/\`. Read what bears on the work before you design to fit it. Never change a file there.`,
        ]),
    '- On a part of this project that others attach to, name each place they attach with `frame(part, "bolt_hole", location)` from `cad.build123d`. The library keeps those names as its connection points, so keep a name the same when the part changes.',
  ].join("\n");
};

const section = (title: string, body: string) =>
  body.trim() === "" ? [] : [`## ${title}`, "", body.trim(), ""];

/** The person's name and company for every drawing's title block (Settings, Engineering). */
export interface StudioTitleBlock {
  readonly company: string;
  readonly drawnBy: string;
}

/**
 * How every drawing sheet in the project is set up: the brief's standard, units and general
 * tolerance, and the person's title block, as text-to-cad's `Sheet` arguments.
 */
function drawingConventions(brief: StudioProjectBrief, titleBlock: StudioTitleBlock | null) {
  const standard = brief.standard ?? "ISO";
  const tolerance = brief.generalTolerance?.trim() || usualGeneralTolerance(standard, brief.units);
  const text = (value: string) => JSON.stringify(value);
  const company = titleBlock?.company.trim() ?? "";
  const drawnBy = titleBlock?.drawnBy.trim() ?? "";
  return [
    "Set up every drawing sheet (`cad.eng_drawing.Sheet`) this way unless the person asks otherwise:",
    "",
    standard === "ASME"
      ? '- Standard: ASME Y14.5, third angle: `profile=Profile("ASME", "ASME Y14.5-2018")`, `projection="THIRD ANGLE"`'
      : '- Standard: ISO GPS, first angle: `profile=GENERIC`, `projection="FIRST ANGLE"`',
    brief.units === "in"
      ? '- Units: `units="in"`; every size prints in decimal inches, converted from the model\'s millimetres'
      : '- Units: `units="mm"`',
    `- General tolerance: \`general_tolerance=${text(tolerance)}\``,
    company === ""
      ? "- Company: not set; leave `company` empty"
      : `- Company: \`company=${text(company)}\``,
    drawnBy === ""
      ? "- Drawn by: not set; leave `author` empty"
      : `- Drawn by: \`author=${text(drawnBy)}\``,
    "",
    "Never invent a name, a company or a tolerance the person did not give.",
  ].join("\n");
}

/**
 * Where a chat's brainstormed concepts are kept: beside the project's record, outside every
 * folder of the project, so a concept is in the project only once the person uses it.
 */
export function studioConceptsFolder(projectsFolder: string, projectId: string, threadId: string) {
  return `${projectsFolder.replace(/[\\/]+$/, "")}/${projectId}/brainstorm/${threadId}`;
}

/**
 * What the agent is told about the project before any work: its folders
 * (which it can read and edit), how to work, the brief and where work goes.
 */
export function studioProjectContext(
  project: StudioProject,
  folder: string,
  /** The project's own `project.json`, where the agent changes the setup when asked. */
  record: string | null = null,
  titleBlock: StudioTitleBlock | null = null,
  /** This chat's concepts folder (`studioConceptsFolder`). */
  concepts: string | null = null,
  /** The person's own 3D printers, their default first (Settings, Engineering). */
  printers: ReadonlyArray<StudioPrinter> = [],
): string {
  const { brief } = project;
  const key = studioFolderKey(folder);
  const folders = project.folders.map(
    (entry) => `- \`${entry}\`${studioFolderKey(entry) === key ? " (this thread's folder)" : ""}`,
  );
  const links = brief.links
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `- ${line}`)
    .join("\n");
  const layout = STUDIO_PROJECT_KINDS.find((kind) => kind.id === project.template)?.layout ?? [];
  return [
    `# Stark project: ${project.name}`,
    "",
    "This thread is part of a hardware project made of these folders. Read and change files in",
    "any of them as the work needs, by their full paths:",
    "",
    ...folders,
    "",
    `Work in ${brief.units}, and design for the material and process below unless asked otherwise.`,
    "",
    ...section("Purpose", brief.purpose),
    ...section("Requirements", brief.requirements),
    "## Spec",
    "",
    `- Units: ${brief.units}`,
    `- Material: ${brief.material.trim() || "Not decided"}`,
    `- Process: ${brief.process.trim() || "Not decided"}`,
    `- Quantity: ${brief.quantity.trim() || "Not decided"}`,
    "",
    ...section("Drawings", drawingConventions(brief, titleBlock)),
    ...section(
      "Changing the setup",
      record === null
        ? ""
        : [
            `The units, material, process, printer, quantity, drafting standard and general tolerance are the`,
            `project's setup, kept in \`${record}\` under \`brief\`: \`units\` is "mm" or "in",`,
            `\`standard\` is "ISO" or "ASME", \`process\` is one of`,
            `${STUDIO_PROCESSES.map((process) => `"${process}"`).join(", ")}, and \`material\`,`,
            "`quantity` and `generalTolerance` are text; `printer` is the name of one of the person's printers,",
            "listed under Making the part. When asked to change the setup, change only those keys in that",
            "file, keep it valid JSON, and commit it in its folder with git. Then update the parts the",
            "change clearly affects in the same turn (a wall thickness, a bend radius, a hole for the new",
            "screws) and say what changed and which checks to rerun. Where it could go two very",
            "different ways, propose the one you recommend as a question instead.",
          ].join("\n"),
    ),
    ...section(
      "Concepts",
      concepts === null
        ? ""
        : `Concepts brainstormed in this chat go in \`${concepts}\`, never in the project's folders: the person moves the one they choose into the project.`,
    ),
    ...section("Links", links),
    ...section("Notes", brief.notes),
    ...section("References", REFERENCES),
    ...section("Making the part", makingThePart(brief, printers, record)),
    ...section("Building a part", BUILDING_A_PART),
    ...section("Library parts", libraryParts(record)),
    ...section("Undo and mark-up", UNDO),
    ...section("Sketches the person can edit", EDITABLE_SKETCHES),
    ...section("Talking to the person", TALKING_TO_THE_PERSON),
    ...section("Questions and recommendations", RECOMMEND),
    ...section("Show your work", SHOW_YOUR_WORK),
    ...section("Sources", SOURCES),
    ...section("The README", THE_README),
    ...section("Starting a project", startingAProject(record)),
    ...section(
      "Where work goes",
      layout.length === 0
        ? ""
        : [
            `In \`${project.folders[0] ?? folder}\`, keep the project's work where Stark looks for it:`,
            "",
            ...layout.map(([path, holds]) => `- \`${path}\`: ${holds}`),
            ...(layout.some(([path]) => path === "assemblies/") ? ["", ASSEMBLY_IMPORTS] : []),
          ].join("\n"),
    ),
  ]
    .join("\n")
    .trimEnd();
}
