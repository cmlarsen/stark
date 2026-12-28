/**
 * The script a piece of standard hardware is built from, by bd_warehouse from its standard's table, or
 * drawn here from Stark's own (`@t3tools/shared/studioHardware`). It weighs the thread the model leaves out, so a screw's weight
 * is not a tenth too low, and names the two ends others attach to.
 */
import { type HardwareItem, materialLabel } from "@t3tools/shared/studioHardware";
import { boltThread, type InchBolt } from "@t3tools/shared/studioHardwareInch";

const MODULES = { bearing: "bearing", ring: "retaining_ring", seal: "o_rings" } as const;
const py = (value: string) => JSON.stringify(value);

/** What the model's thread leaves out, in mm³: it is a plain cylinder, a screw's at its root and a nut's at its crest. */
const THREAD = `    # Half a thread is metal: the mean cylinder is the one at the pitch diameter.
    mean = part.thread_diameter / 2 - 0.324760 * part.thread_pitch
`;
const VOLUME = {
  screw: `${THREAD}    root = IsoThread(major_diameter=part.thread_diameter, pitch=part.thread_pitch, length=1, simple=True).min_radius
    volume = part.volume + pi * (mean**2 - root**2) * part.thread_length
`,
  nut: `${THREAD}    volume = part.volume + pi * ((part.thread_diameter / 2) ** 2 - mean**2) * part.nut_data["m"]
`,
} as const;

const MATERIAL = {
  mild_steel: (name: string, density: string) =>
    `metals.custom_metal(${name}, ${density}, family="mild_steel")`,
  stainless: (name: string, density: string) =>
    `metals.custom_metal(${name}, ${density}, family="stainless")`,
  brass: (name: string, density: string) =>
    `metals.custom_metal(${name}, ${density}, family="brass")`,
  nylon: (name: string, density: string) =>
    `plastics.custom_plastic(${name}, ${density}, family="nylon")`,
  rubber: (name: string, density: string) =>
    `plastics.custom_plastic(${name}, ${density}, family="rubber")`,
} as const;

/** The script's own name, and its model's: a Python name from the standard, size and grade. */
export const hardwareModule = ({ standard, size, name }: HardwareItem): string => {
  const said =
    standard.shape === "bearing"
      ? size.label.replace(/ \(.*/, "")
      : name.slice(0, name.lastIndexOf(`, ${standard.noun}`));
  const word = said
    .toLowerCase()
    .replaceAll("#", "no")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60)
    .replace(/_+$/, "");
  return /^\d/.test(word) ? `${standard.shape}_${word}` : word;
};

/** An inch nut or washer, drawn here from Stark's own table: bd_warehouse has none of them. */
function inchScript(
  item: HardwareItem,
  { across, bore, thickness, threads }: NonNullable<HardwareItem["size"]["inch"]>,
): string {
  const model = hardwareModule(item);
  const density = item.material!.density!;
  const { look } = item.material!;
  const nut = threads !== null;
  return `"""${item.name}.

Created by Stark from published tables of the standard, ${
    nut
      ? `at its largest width and thickness.
The thread is a plain hole at its major diameter; the weight counts the thread.`
      : "at its basic sizes."
  }"""

import build123d as bd
from cad import model
from cad.build123d import frame, mass

INCH = 25.4
${nut ? "ACROSS_FLATS" : "OUTSIDE_DIAMETER"} = ${across} * INCH
${nut ? "THREAD_DIAMETER" : "HOLE_DIAMETER"} = ${bore} * INCH
THICKNESS = ${thickness} * INCH
${
  nut
    ? `PITCH = INCH / ${threads}
`
    : ""
}

@model
def ${model}():
    from math import ${nut ? "pi, radians, sqrt, tan" : "pi"}

    from bd_materials import ${look === "nylon" ? "plastics" : "metals"}

${
  nut
    ? `    # The corners are cut at 30 degrees, down to a circle as wide as the flats.
    flat, corner = ACROSS_FLATS / 2, ACROSS_FLATS / sqrt(3) * 1.01
    drop = (corner - flat) * tan(radians(30))
    side = bd.Polyline((0, 0), (flat, 0), (corner, drop), (corner, THICKNESS - drop),
                       (flat, THICKNESS), (0, THICKNESS), close=True)
    turned = bd.revolve(bd.Plane.XZ * bd.make_face(side), bd.Axis.Z)
    hexagon = bd.extrude(bd.RegularPolygon(flat, 6, major_radius=False), THICKNESS)
    up = bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN
    part = (hexagon & turned) - bd.Cylinder(THREAD_DIAMETER / 2, THICKNESS, align=up)
    # Half a thread is metal: the mean cylinder is the one at the pitch diameter.
    mean = THREAD_DIAMETER / 2 - 0.324760 * PITCH
    volume = part.volume + pi * ((THREAD_DIAMETER / 2) ** 2 - mean**2) * THICKNESS`
    : `    ring = bd.Circle(OUTSIDE_DIAMETER / 2) - bd.Circle(HOLE_DIAMETER / 2)
    part = bd.extrude(ring, THICKNESS)
    volume = pi / 4 * (OUTSIDE_DIAMETER**2 - HOLE_DIAMETER**2) * THICKNESS`
}
    part.label = ${py(model)}
    part.material = ${MATERIAL[look](py(materialLabel(item.material!)), String(density))}
    mass(part, volume * ${density} / 1e6)
    frame(part, "bottom", bd.Pos(0, 0, 0))
    frame(part, "top", bd.Pos(0, 0, THICKNESS))
    return part


if __name__ == "__main__":
    ${model}()
`;
}

/** bd_warehouse's hex head screw, given a row its own table lacks and the thread the standard has. */
const boltClass = (id: string, table: string, bolt: InchBolt, length: number) => `
    class HexCapScrew(HexHeadScrew):
        fastener_data = {${py(id)}: {"${table}:s": "${bolt.across}", "${table}:k": "${bolt.head}"}}

        def calculate_thread_length(self):
            return ${boltThread(bolt, length)} * 25.4
`;

export function hardwareScript(item: HardwareItem): string {
  if (item.size.inch !== null) return inchScript(item, item.size.inch);
  const { standard, size, spec, material, name } = item;
  const { shape, className } = standard;
  const model = hardwareModule(item);
  const inch = standard.inch && spec.length !== null ? " * 25.4" : "";
  const given = [
    py(size.id),
    ...(spec.length === null ? [] : [`${spec.length}${inch}`]),
    ...(standard.table === "" ? [] : [py(standard.table)]),
    ...(shape === "screw" || shape === "nut" || shape === "insert" ? ["simple=True"] : []),
  ].join(", ");
  const threaded =
    shape === "screw" ? "screw" : shape === "nut" || shape === "insert" ? "nut" : null;
  const density = material?.density ?? null;
  const usual = standard.materials[0]?.density ?? density;
  const weight =
    size.grams !== null
      ? // A published weight is of the usual material; another weighs as its density does.
        `    mass(part, ${density === null || usual === null ? size.grams : Number(((size.grams * density) / usual).toPrecision(4))})\n`
      : threaded !== null && density !== null
        ? `${VOLUME[threaded]}    mass(part, volume * ${density} / 1e6)\n`
        : "";
  // A screw's origin is where its head seats, or its top when it is flush; its tip is at the bottom.
  const ends = shape === "screw" ? ["tip", "seat"] : ["bottom", "top"];
  return `# /// script
# dependencies = ["bd_warehouse>=0.4,<0.5"]
# ///
"""${name}.

Created by Stark ${size.bolt === null ? "from bd_warehouse's table" : "with bd_warehouse, from published tables of the standard"}${size.grams === null ? "" : ", its published weight included"}.${
    threaded === null
      ? ""
      : `
The thread is a plain cylinder, at its ${threaded === "screw" ? "root" : "crest"}; the weight counts the thread.`
  }"""

import build123d as bd
from cad import model
from cad.build123d import frame${weight === "" ? "" : ", mass"}


@model
def ${model}():
${threaded === null || weight === "" ? "" : "    from math import pi\n\n"}${
    material === null
      ? ""
      : `    from bd_materials import ${material.look === "nylon" || material.look === "rubber" ? "plastics" : "metals"}\n`
  }    from bd_warehouse.${MODULES[shape as keyof typeof MODULES] ?? "fastener"} import ${className}
${threaded === "screw" && weight !== "" ? "    from bd_warehouse.thread import IsoThread\n" : ""}${size.bolt === null ? "" : boltClass(size.id, standard.table, size.bolt, spec.length!)}
    part = ${size.bolt === null ? className : "HexCapScrew"}(${given})
    part.label = ${py(model)}
${
  material === null
    ? ""
    : `    part.material = ${MATERIAL[material.look](py(materialLabel(material)), String(density ?? "None"))}\n`
}${weight}${
    shape === "bearing"
      ? // An assembly's connection points are its parts': the outer ring's, in that ring's own frame.
        `    half = part.thickness / 2
    frame(part.children[0], "bottom", bd.Pos(0, 0, -half))
    frame(part.children[0], "top", bd.Pos(0, 0, half))
`
      : `    box = part.bounding_box()
    frame(part, "${ends[0]}", bd.Pos(0, 0, box.min.Z))
    frame(part, "${ends[1]}", bd.Pos(0, 0, ${shape === "screw" ? "0" : "box.max.Z"}))
`
  }    return part


if __name__ == "__main__":
    ${model}()
`;
}
