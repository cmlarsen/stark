/**
 * Every document kind Studio makes and every installed plugin's skill, each with its example
 * (`studio-sample/servo-bracket` unless `libraryExamples.json` names another). A document gathers
 * New's templates and the part menus' jobs that make it under one name.
 */

import type { InstalledPlugin } from "@t3tools/contracts";
import { formatProviderSkillDisplayName } from "@t3tools/shared/inlineSkills";

import {
  ACTION_SECTIONS,
  HARDWARE_ACTIONS,
  type HardwareAction,
  type HardwareActionGroup,
  MORE_LABELS,
} from "../hardwareActions";
import { jobOfSkill } from "../jobSkills";
import { MENU_WORDS } from "../kinds";
import { DOCUMENT_TEMPLATES, NEW_TEMPLATES, type NewTemplate } from "../newTemplates";
import libraryExamples from "./libraryExamples.json";
import { SAMPLE_ID } from "./sampleProject";
import { type Availability, missingSkill, TEXT_TO_CAD } from "./skillAvailability";

export { type Availability } from "./skillAvailability";

export interface LibraryDocument {
  readonly kind: "document";
  /** `doc:<slug>`, or `own:<file>` for one of the person's own templates. */
  readonly id: string;
  readonly name: string;
  readonly what: string;
  readonly give: string;
  /** "Questions asked", or null when it asks nothing first. */
  readonly asks: string | null;
  /** "Output". */
  readonly gets: string;
  /** New's templates that make it, by id. */
  readonly templates: ReadonlyArray<string>;
  /** The part menus' jobs that make it, by id. */
  readonly actions: ReadonlyArray<string>;
  /** Its example's file in its example (`exampleIn`); null where no example could make one. */
  readonly example: string | null;
  /** The example its example's file is in (`studio-sample/<id>`); null with no example. */
  readonly exampleIn: string | null;
  /** For one of the person's own templates: that template, as New offers it. */
  readonly ownTemplate?: NewTemplate;
}

export interface LibrarySkill {
  readonly kind: "skill";
  /** `skill:<pluginId>/<name>`. */
  readonly id: string;
  readonly pluginId: string;
  readonly pluginName: string;
  readonly name: string;
  /** Its name as the chat shows it: its own display name, else its name title-cased. */
  readonly displayName: string;
  readonly description: string;
  /** What its tile says: `description`, or a shorter cut of it (`SKILL_BLURBS`). */
  readonly blurb: string;
  readonly tryAsking: string | null;
  /** Its plugin is enabled. */
  readonly on: boolean;
  readonly example: string | null;
  readonly exampleIn: string | null;
}

export type LibraryEntry = LibraryDocument | LibrarySkill;

/**
 * Each entry's example: its file in an example Studio ships (`sample`, the servo bracket where it
 * names none).
 */
const EXAMPLES: Readonly<
  Record<string, { readonly sample?: string; readonly example: string } | null>
> = libraryExamples;

/** An entry's example file and the example it is in, by the entry's id; nulls where it has none. */
function exampleOf(id: string) {
  const item = EXAMPLES[id] ?? null;
  return {
    example: item?.example ?? null,
    exampleIn: item === null ? null : (item.sample ?? SAMPLE_ID),
  };
}

const TEMPLATES = [...NEW_TEMPLATES, ...DOCUMENT_TEMPLATES];

/** Every job a skill runs, in the menus' order. */
const jobsRunBy = (skill: string) =>
  HARDWARE_ACTIONS.filter((job) => job.skill === skill).map((job) => job.id);

/** The `cad` skill's manufacturing checks: its checks in Manufacture, one per way of making it. */
const manufacturingChecks = () =>
  HARDWARE_ACTIONS.filter(
    (job) => job.skill === "cad" && job.checks && job.group === "Manufacture",
  ).map((job) => job.id);

/** A document type, with its example from `libraryExamples.json`. */
const doc = (
  entry: Omit<LibraryDocument, "kind" | "example" | "exampleIn" | "ownTemplate">,
): LibraryDocument => ({
  kind: "document",
  ...entry,
  ...exampleOf(entry.id),
});

/** The document types, each named as New or the menus already name it. */
export const LIBRARY_DOCUMENTS: ReadonlyArray<LibraryDocument> = [
  doc({
    id: "doc:part",
    name: "Part",
    templates: ["part"],
    actions: ["implicit-model"],
    what: "Parametric 3D solid driven by dimensions.",
    give: "Intended use and any known dimensions.",
    asks: "Material and manufacturing process.",
    gets: "Model script in parts/, plus a STEP file on request.",
  }),
  doc({
    id: "doc:assembly",
    name: "Assembly",
    templates: ["assembly"],
    actions: [],
    what: "Multi-part assembly with mates, reusing project parts where applicable.",
    give: "Parts and how they mate or connect.",
    asks: null,
    gets: "Assembly script in assemblies/, plus a STEP file on request.",
  }),
  doc({
    id: "doc:sheet-metal",
    name: "Sheet metal part",
    templates: ["sheet-metal"],
    actions: [],
    what: "Bent sheet metal part with a flat pattern.",
    give: "Intended use, sheet material, and thickness.",
    asks: "Inside bend radius and K-factor.",
    gets: "Bent and flat-pattern STEP files and model scripts in parts/.",
  }),
  doc({
    id: "doc:drawing",
    name: "Engineering drawing",
    templates: ["drawing"],
    actions: ["drawing"],
    what: "Dimensioned PDF engineering drawing with a title block.",
    give: "The part.",
    asks: "Tolerances, if not specified in project requirements.",
    gets: "PDF drawing with orthographic views, dimensions, hole callouts, notes, and a title block.",
  }),
  doc({
    id: "doc:pmi",
    name: "3D PMI (MBD)",
    templates: [],
    actions: ["pmi"],
    what: "3D datums, tolerances, and notes (MBD) for CAM and inspection.",
    give: "The part or assembly.",
    asks: "Tolerances and datum scheme, if not specified in project requirements.",
    gets: "AP242 STEP file containing 3D datums, tolerances, GD&T, and notes.",
  }),
  doc({
    id: "doc:simulation",
    name: "Simulation",
    templates: ["strength-study"],
    actions: jobsRunBy("fea"),
    what: "Stress analysis for a part or bonded assembly under load.",
    give: "Part, applied load, and load location.",
    asks: "Boundary supports and material.",
    gets: "FEA study with stress plot, peak stress, safety factor, and pass/fail result.",
  }),
  doc({
    id: "doc:fit-mass",
    name: "Fit, motion, and mass",
    templates: [],
    actions: ["fit", "motion", "mass"],
    what: "Interference, clearance, range-of-motion, weight, and center-of-mass checks.",
    give: "The assembly.",
    asks: null,
    gets: "Report of collisions, minimum clearances, and range of motion.",
  }),
  doc({
    id: "doc:drawing-check",
    name: "Drawing check",
    templates: [],
    actions: ["drawing-check"],
    what: "Dimension-by-dimension comparison of a part against its source drawing or sketch.",
    give: "Part and source drawing (PDF, scan, or photo of a sketch).",
    asks: null,
    gets: "Comparison table of drawing vs. model dimensions, highlighting discrepancies.",
  }),
  doc({
    id: "doc:concepts",
    name: "Concepts",
    templates: [],
    actions: ["brainstorm"],
    what: "Four alternative 3D part concepts generated side by side.",
    give: "Sketch, photo, description, or existing part.",
    asks: null,
    gets: "Four concept cards in chat with preview images and weights.",
  }),
  doc({
    id: "doc:manufacturing-check",
    name: "Manufacturing check",
    templates: [],
    actions: manufacturingChecks(),
    what: "Design-for-manufacturing review for 3D printing, CNC machining, sheet metal, or molding.",
    give: "The part and its process.",
    asks: null,
    gets: "Pass, warning, and error findings with recommended fixes.",
  }),
  doc({
    id: "doc:cam-job",
    name: "CAM job",
    templates: ["cam-job"],
    actions: ["toolpaths"],
    what: "Toolpaths and G-code for a 3-axis mill or router.",
    give: "The part.",
    asks: "Machine, stock size, tooling, and workholding.",
    gets: "G-code for each setup and previewable toolpaths.",
  }),
  doc({
    id: "doc:print",
    name: "3D print",
    templates: ["print"],
    actions: ["slice"],
    what: "Validated G-code sliced for an FDM 3D printer.",
    give: "The part.",
    asks: "Printer, filament, and print settings.",
    gets: "Sliced, validated G-code for your printer and filament. Printing is not started automatically.",
  }),
  doc({
    id: "doc:cut-file",
    name: "Cut file",
    templates: ["cut-file"],
    actions: ["dxf"],
    what: "DXF for laser, waterjet, or plasma cutting.",
    give: "The part.",
    asks: null,
    gets: "Cut-ready DXF in cut/ with bend lines on a separate layer.",
  }),
  doc({
    id: "doc:order",
    name: "Check for SendCutSend",
    templates: [],
    actions: ["sendcutsend"],
    what: "Preflight check against SendCutSend design rules.",
    give: "DXF or STEP file, material, thickness, and requested services.",
    asks: "Material, thickness, and services if not specified.",
    gets: "Preflight report referencing SendCutSend rules. Nothing is uploaded or ordered.",
  }),
  doc({
    id: "doc:standard-parts",
    name: "Off-the-shelf parts",
    templates: [],
    actions: ["standard-parts"],
    what: "Purchased components (fasteners, bearings, motors) with supplier links.",
    give: "Part or assembly requiring hardware.",
    asks: null,
    gets: "Component list with supplier links and manufacturer STEP files when available.",
  }),
  doc({
    id: "doc:circuit-board",
    name: "Circuit board",
    templates: ["board"],
    actions: jobsRunBy("pcb"),
    what: "KiCad PCB and schematic, rule checks, fabrication files, and enclosure STEP.",
    give: "Circuit description, or an existing board or schematic.",
    asks: "Target PCB manufacturer and trace current requirements.",
    gets: "KiCad board and schematic, DRC/ERC findings with fixes, fabrication files, and a STEP model.",
  }),
  doc({
    id: "doc:export",
    name: "Export files",
    templates: [],
    actions: ["export"],
    what: "Exported STEP, STL, and 3MF files.",
    give: "The part.",
    asks: null,
    gets: "STEP, STL, and 3MF files saved next to the part.",
  }),
  doc({
    id: "doc:parts-list",
    name: "Parts list",
    templates: [],
    actions: ["parts-list"],
    what: "Bill of materials listing quantities, materials, and manufacturing or sourcing details.",
    give: "The assembly.",
    asks: null,
    gets: "BOM table in docs/, including missing items and open questions.",
  }),
  doc({
    id: "doc:instructions",
    name: "Assembly instructions",
    templates: ["instructions"],
    actions: ["instructions"],
    what: "Step-by-step assembly instructions with an illustration for each step.",
    give: "The assembly.",
    asks: "Formality level (prototype, production, or audited) and any custom template.",
    gets: "PDF in docs/ listing parts, tools, materials, and numbered assembly steps.",
  }),
  doc({
    id: "doc:exploded",
    name: "Exploded view",
    templates: [],
    actions: ["exploded"],
    what: "Exploded-view images showing assembly order.",
    give: "The assembly.",
    asks: null,
    gets: "Exploded-view PNG images in pictures/.",
  }),
  doc({
    id: "doc:pictures",
    name: "Multi-view images",
    templates: [],
    actions: ["pictures"],
    what: "Front, side, top, and isometric PNG views of a part or assembly.",
    give: "The part or assembly.",
    asks: null,
    gets: "Four PNG images (front, side, top, and isometric) in pictures/.",
  }),
  doc({
    id: "doc:motion-video",
    name: "Assembly motion",
    templates: [],
    actions: ["play-motion"],
    what: "Animated assembly motion playable in the 3D viewer.",
    give: "Assembly and moving joints.",
    asks: null,
    gets: "Motion sequence in the assembly script, playable in the viewer.",
  }),
  doc({
    id: "doc:render",
    name: "Photoreal render",
    templates: [],
    actions: ["render"],
    what: "Photorealistic still image, turntable, or video rendered in Blender.",
    give: "Part or assembly and intended use.",
    asks: "Camera angle, resolution, and lighting or finish if not specified.",
    gets: "PNG or MP4 in renders/ (draft preview then final GPU render), plus .blend on request.",
  }),
  doc({
    id: "doc:test-plan",
    name: "Test plan",
    templates: ["test-plan"],
    actions: ["test-plan"],
    what: "Test procedures and pass/fail criteria for verifying a part.",
    give: "The part or assembly.",
    asks: null,
    gets: "Test plan in docs/ listing requirements, equipment, test procedures, and pass criteria.",
  }),
  doc({
    id: "doc:write-up",
    name: "Results report",
    templates: [],
    actions: ["write-up"],
    what: "Summary report of goals, work completed, and findings.",
    give: "Results or study to summarize.",
    asks: null,
    gets: "Report in docs/ with measured results, images, pass/fail summary, and next steps.",
  }),
  doc({
    id: "doc:robot",
    name: "Robot description",
    templates: ["robot"],
    actions: ["robot-files", "mujoco"],
    what: "Robot description (links, joints, and limits) for ROS, MoveIt, and MuJoCo.",
    give: "The assembly, and which parts move.",
    asks: null,
    gets: "Validated URDF and meshes in robots/, optional MoveIt SRDF, and verified MuJoCo model.",
  }),
  doc({
    id: "doc:prd",
    name: "Product requirements (PRD)",
    templates: ["prd"],
    actions: [],
    what: "Product scope, target users, and measurable requirements.",
    give: "Product description and target users.",
    asks: null,
    gets: "PRD Markdown file in docs/ using the standard or custom template.",
  }),
  doc({
    id: "doc:requirements",
    name: "Engineering requirements",
    templates: ["requirements"],
    actions: [],
    what: "Requirements specification with targets, tolerances, and verification methods.",
    give: "PRD or product requirements.",
    asks: null,
    gets: "Requirements table in docs/ with targets, PRD references, verification methods, and status.",
  }),
  doc({
    id: "doc:fmea",
    name: "FMEA",
    templates: ["fmea"],
    actions: [],
    what: "Failure modes and effects analysis ranked by risk with recommended actions.",
    give: "The part or product.",
    asks: null,
    gets: "FMEA table with severity, occurrence, detection, RPN, and prioritized actions.",
  }),
  doc({
    id: "doc:design-review",
    name: "Design review",
    templates: ["design-review"],
    actions: [],
    what: "Design status summary against requirements, risks, and open decisions.",
    give: "Current project files and requirements.",
    asks: null,
    gets: "Design review in docs/ covering design images, requirement status, check results, risks, decisions, and action items.",
  }),
];

/** What to ask each of text-to-cad's skills, about the sample project. */
const TRY_ASKING: Readonly<Record<string, string>> = {
  cad: "Make a bracket for an MG996R servo from 2 mm aluminium.",
  cam: "Toolpaths for a 3-axis mill with a 6 mm end mill.",
  "engineering-drawing": "Make a drawing of the bracket for the shop.",
  fea: "Will it hold 20 N at the horn?",
  implicits: "Make an implicit servo bracket with adjustable thickness and fillet radius.",
  pcb: "Run the design rule check on my board and tell me what to fix.",
  print3d: "Slice the cable clip in PETG and send it to my P1S.",
  render: "Render the servo mount as a hero shot for the README.",
  "robot-simulation": "Make the URDF for the servo mount.",
  sendcutsend: "Is the bracket ready to order from SendCutSend in 2 mm 5052?",
  "work-instructions": "Write the work instructions for building the servo mount.",
};

/** A job's one name: the skill that runs it reads as its library entry does, whatever its own files say. */
const JOB_NAMES: Readonly<Record<string, string>> = {
  fea: "Simulation",
};

/**
 * What a tile says of each of text-to-cad's skills: its `agents/openai.yaml` `short_description` in
 * its own words, cut to a phrase that fits the tile's two lines, so it ends whole and the words
 * that set it apart show.
 */
const SKILL_BLURBS: Readonly<Record<string, string>> = {
  cad: "Generate CAD artifacts",
  cam: "3-axis milling and drilling toolpaths",
  "engineering-drawing": "Dimensioned PDF of a CAD part",
  fea: "Linear static stress studies",
  implicits: "Implicit (signed-distance) models",
  pcb: "Edit and check KiCad circuit boards",
  print3d: "Slice and print on Bambu Lab printers",
  render: "Photoreal stills and films with Blender",
  "robot-simulation": "URDF, SRDF and MuJoCo robot descriptions",
  sendcutsend: "Review DXF/STEP against specs",
  "work-instructions": "Step-by-step assembly PDF",
};

/**
 * text-to-cad's skills as they name themselves (`agents/openai.yaml`'s `display_name`), for where
 * no installed plugin names them, so a skill reads the same whether text-to-cad is installed or not.
 */
const TEXT_TO_CAD_NAMES: Readonly<Record<string, string>> = {
  ...JOB_NAMES,
  cad: "CAD",
  cam: "CAM",
  "engineering-drawing": "Engineering Drawing",
  implicits: "Implicits",
  pcb: "PCB",
  print3d: "3D Printing",
  render: "Render",
  "robot-simulation": "Robot simulation",
  sendcutsend: "SendCutSend",
  "work-instructions": "Work Instructions",
};

/**
 * New's templates behind an entry that New makes from nothing, the ones every New offers, or the
 * person's own template for an own entry. A template that works from a part (a drawing, a study)
 * is no New's: its entry is reached through its menu jobs.
 */
const templatesBehind = (entry: LibraryDocument) =>
  entry.ownTemplate === undefined
    ? entry.templates.flatMap((id) =>
        TEMPLATES.filter((template) => template.id === id && template.source === "new"),
      )
    : [entry.ownTemplate];

/** The part menus' jobs behind an entry. */
const jobsBehind = (entry: LibraryDocument) =>
  entry.actions.flatMap((id) => HARDWARE_ACTIONS.filter((job) => job.id === id));

/** The jobs behind an entry: a document type's, a job skill's one, or all a text-to-cad skill does. */
function jobsOfEntry(entry: LibraryEntry): ReadonlyArray<HardwareAction> {
  if (entry.kind === "document") return jobsBehind(entry);
  if (entry.pluginId !== TEXT_TO_CAD) return [];
  const job = jobOfSkill(entry.name);
  return job === null ? HARDWARE_ACTIONS.filter((each) => each.skill === entry.name) : [job];
}

/** The one job an entry stands for, which a star pins (`PinStar`); null for one of none or many. */
export function entryJob(entry: LibraryEntry): HardwareAction | null {
  const jobs = jobsOfEntry(entry);
  return jobs.length === 1 ? (jobs[0] ?? null) : null;
}

/**
 * What an entry needs that Studio does not bring (`HardwareAction.needs`), for its tile to say
 * before a press: said where every job behind it needs the same thing, in that job's own words.
 */
export function entryNeeds(entry: LibraryEntry): string | null {
  const needs = new Set(jobsOfEntry(entry).map((job) => job.needs ?? null));
  const [only] = needs;
  return needs.size === 1 ? (only ?? null) : null;
}

/**
 * The skills that make a document type, by its templates and its jobs. A type with one lives inside
 * that skill's detail (Makes); only a type no skill makes gets a tile of its own.
 */
export function skillsBehind(entry: LibraryDocument): ReadonlyArray<string> {
  return [
    ...new Set(
      [...templatesBehind(entry), ...jobsBehind(entry)].flatMap((maker) =>
        maker.skill === null ? [] : [maker.skill],
      ),
    ),
  ];
}

/** The entry one of New's templates belongs to. */
export function entryOfTemplate(templateId: string): LibraryDocument | null {
  return LIBRARY_DOCUMENTS.find((entry) => entry.templates.includes(templateId)) ?? null;
}

/** The entry one of the part menus' jobs belongs to. */
export function entryOfAction(actionId: string): LibraryDocument | null {
  return LIBRARY_DOCUMENTS.find((entry) => entry.actions.includes(actionId)) ?? null;
}

/**
 * Made by: its skills, each by its name or as `name` shows it (`skillName`), a template no skill
 * runs as "the <label> template", else the agent.
 */
export function madeBy(
  entry: LibraryDocument,
  name: (skill: string) => string = (skill) => skill,
): ReadonlyArray<string> {
  const makers = [
    ...templatesBehind(entry).map((template) =>
      template.skill === null ? `${template.label} template` : name(template.skill),
    ),
    ...jobsBehind(entry).flatMap((job) => (job.skill === null ? [] : [name(job.skill)])),
  ];
  return makers.length === 0 ? ["Agent"] : [...new Set(makers)];
}

/** Where a job sits: its menu and section, or the menu's heading over its submenus. */
const menuPlace = (job: HardwareAction) => {
  const section = ACTION_SECTIONS.find((candidate) => candidate.id === job.section);
  const heading = section?.more === true ? MORE_LABELS[job.group] : (section?.title ?? job.section);
  return `${MENU_WORDS[job.group]} › ${heading}`;
};

/** Find it in: New's discipline for each template, then each job's place in its menu. */
export function findItIn(entry: LibraryDocument): ReadonlyArray<string> {
  return [
    ...new Set([
      ...templatesBehind(entry).map((template) => `New › ${template.discipline}`),
      ...jobsBehind(entry).map(menuPlace),
    ]),
  ];
}

/** Make one: the first template behind it, which New makes from nothing (not from a part). */
export function makeOneTemplate(entry: LibraryDocument): NewTemplate | null {
  return templatesBehind(entry)[0] ?? null;
}

/** Each of the person's own templates as an entry of its own, named by its file. */
export function ownTemplateEntries(files: ReadonlyArray<NewTemplate>): LibraryDocument[] {
  return files.flatMap((template): LibraryDocument[] =>
    template.file === undefined
      ? []
      : [
          {
            kind: "document",
            id: `own:${template.file}`,
            name: template.label,
            what: template.description,
            give: "Purpose and details for the document.",
            asks: null,
            gets: "Document in docs/ following your template structure.",
            templates: [template.id],
            actions: [],
            example: null,
            exampleIn: null,
            ownTemplate: template,
          },
        ],
  );
}

/** A skill's own display name, else its name title-cased: T3's chat now shows the bare name. */
const chatName = (name: string, displayName: string | null) =>
  displayName?.trim()
    ? formatProviderSkillDisplayName({ name, displayName })
    : name
        .split(/[\s:_-]+/)
        .filter((word) => word !== "")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");

/**
 * A skill's one name wherever the library shows it (its card and detail, Made by, what an entry
 * needs): as an installed plugin names it, else as text-to-cad names its own skills, else as the
 * chat would title it.
 */
export function skillName(name: string, skills: ReadonlyArray<LibrarySkill>): string {
  return (
    skills.find((skill) => skill.name === name)?.displayName ??
    TEXT_TO_CAD_NAMES[name] ??
    chatName(name, null)
  );
}

/**
 * A skill's own prompt as a person would say it: "Use $cad to make it" is written for the agent, so
 * it reads "Make it", and any other `$name` loses its sign.
 */
export function plainPrompt(prompt: string): string {
  return prompt
    .replace(/^Use \$[\w-]+ to (\p{L})/u, (_, first: string) => first.toUpperCase())
    .replace(/\$([a-z][\w-]*)/gi, "$1");
}

/**
 * A job skill's tile (`jobSkills.ts`): the skill that does its job, by the name it shows, and the
 * example of the document type it makes.
 */
function jobTile(name: string) {
  const job = jobOfSkill(name);
  if (job === null) return null;
  return {
    blurb: `Uses the ${TEXT_TO_CAD_NAMES[job.skill] ?? chatName(job.skill, null)} skill`,
    example: exampleOf(entryOfAction(job.id)?.id ?? ""),
  };
}

/**
 * Every skill of every installed plugin, on while its plugin is enabled: text-to-cad's own first,
 * then Studio's job skills it carries, in the menus' order.
 */
export function librarySkills(plugins: ReadonlyArray<InstalledPlugin>): LibrarySkill[] {
  return plugins.flatMap((plugin) =>
    (plugin.skillDetails ?? [])
      .map((detail): LibrarySkill => {
        const id = `skill:${plugin.id}/${detail.name}`;
        const ours = plugin.id === TEXT_TO_CAD;
        const job = ours ? jobTile(detail.name) : null;
        if (job !== null) {
          return {
            kind: "skill",
            id,
            pluginId: plugin.id,
            pluginName: plugin.displayName,
            name: detail.name,
            displayName: chatName(detail.name, detail.displayName),
            description: detail.description,
            blurb: job.blurb,
            tryAsking: detail.defaultPrompt === null ? null : plainPrompt(detail.defaultPrompt),
            on: plugin.enabled,
            ...job.example,
          };
        }
        return {
          kind: "skill",
          id,
          pluginId: plugin.id,
          pluginName: plugin.displayName,
          name: detail.name,
          displayName:
            (ours ? JOB_NAMES[detail.name] : undefined) ??
            chatName(detail.name, detail.displayName),
          description: detail.description,
          blurb: (ours ? SKILL_BLURBS[detail.name] : undefined) ?? detail.description,
          tryAsking:
            (ours ? TRY_ASKING[detail.name] : undefined) ??
            (detail.defaultPrompt === null ? null : plainPrompt(detail.defaultPrompt)),
          on: plugin.enabled,
          ...(ours ? exampleOf(id) : { example: null, exampleIn: null }),
        };
      })
      .toSorted((a, b) => jobRank(a.name) - jobRank(b.name)),
  );
}

/** A skill's place among its plugin's: a job skill's in the menus, after every other skill. */
const jobRank = (name: string) => {
  const job = jobOfSkill(name);
  return job === null ? -1 : HARDWARE_ACTIONS.indexOf(job);
};

/** The menus, in the order Studio shows them. */
const MENUS = [...new Set(ACTION_SECTIONS.map((section) => section.group))];

/** A skill's jobs in one menu, in its order; a submenu's jobs show as the menu's heading, once. */
const menuLabels = (group: HardwareActionGroup, skill: string) => [
  ...new Set(
    ACTION_SECTIONS.filter((section) => section.group === group).flatMap((section) => {
      const jobs = HARDWARE_ACTIONS.filter(
        (job) => job.section === section.id && job.skill === skill,
      );
      if (jobs.length === 0) return [];
      return section.more === true ? [MORE_LABELS[group]] : jobs.map((job) => job.label);
    }),
  ),
];

/**
 * Shows up as: "<place>: <labels>" for New, by the templates it makes from nothing, then each menu
 * that offers the skill.
 */
export function showsUpAs(skill: string): ReadonlyArray<string> {
  // A job skill is its one job: where the menus offer it.
  const job = jobOfSkill(skill);
  if (job !== null) {
    const section = ACTION_SECTIONS.find((candidate) => candidate.id === job.section);
    return [
      `${MENU_WORDS[job.group]}: ${section?.more === true ? MORE_LABELS[job.group] : job.label}`,
    ];
  }
  const places = [
    {
      place: "New",
      labels: TEMPLATES.filter(
        (template) => template.skill === skill && template.source === "new",
      ).map((template) => template.label),
    },
    ...MENUS.map((group) => ({ place: MENU_WORDS[group], labels: menuLabels(group, skill) })),
  ];
  return places
    .filter(({ labels }) => labels.length > 0)
    .map(({ place, labels }) => `${place}: ${labels.join(", ")}`);
}

/**
 * On when any template or job behind it is offered: it needs no skill, or an enabled plugin has
 * its skill. Otherwise it names the first skill it needs, and the plugin that lists it.
 */
export function availability(
  entry: LibraryDocument,
  plugins: ReadonlyArray<InstalledPlugin>,
): Availability {
  const enabled = new Set(plugins.flatMap((plugin) => (plugin.enabled ? plugin.skills : [])));
  const needs = [...templatesBehind(entry), ...jobsBehind(entry)].map(({ skill }) => skill);
  if (needs.some((skill) => skill === null || enabled.has(skill))) return { on: true };
  const missing = needs.find((skill): skill is string => skill !== null);
  return missing === undefined ? { on: true } : missingSkill(missing, plugins);
}
