/** Reads sliced G-code: the slicer's own estimates, the printed extent, and the lines to draw. */

export const KINDS = ["wall", "outer", "infill", "solid", "support", "other"];
const kindOf = (type) => {
  const t = type.toLowerCase();
  if (/support/.test(t)) return 4;
  if (/external perimeter|outer wall|overhang/.test(t)) return 1;
  if (/perimeter|inner wall/.test(t)) return 0;
  if (/solid|top|bottom|bridge|ironing/.test(t)) return 3;
  if (/infill|gap/.test(t)) return 2;
  return 5; // skirt, brim, purge line
};

const lastMatch = (text, pattern) => {
  let found = null;
  for (const m of text.matchAll(pattern)) found = m[1].trim();
  return found;
};

/** What the slicer wrote about the print. A figure it did not write is null, never a guess. */
export function readStats(text) {
  const number = (value) => {
    const n = value === null ? Number.NaN : Number.parseFloat(value);
    return Number.isFinite(n) ? n : null;
  };
  return {
    time:
      lastMatch(text, /^; estimated printing time \(normal mode\) = (.+)$/gm) ??
      lastMatch(text, /total estimated time: ([^;\n]+)/g),
    grams:
      number(lastMatch(text, /^; (?:total )?filament used \[g\] = (.+)$/gm)) ??
      number(lastMatch(text, /^; total filament weight \[g\] : (.+)$/gm)),
    flavor: lastMatch(text, /^; gcode_flavor = (.+)$/gm),
    nozzle: lastMatch(text, /^; nozzle_diameter = ([^,\n]+)/gm),
  };
}

/**
 * The printed lines in order: `lines` holds x1, y1, x2, y2 in 1/50 mm, `kinds` an index into KINDS,
 * and each layer says where its lines end. Handles relative and absolute extrusion and G2/G3 arcs.
 * The purge line counts toward `bounds` (the head really goes there) and `part` leaves out kind 5.
 */
export function readPath(text) {
  const lines = [];
  const kinds = [];
  const layers = [];
  let x = 0,
    y = 0,
    z = 0,
    e = 0,
    relativeE = false,
    relativeXYZ = false,
    kind = 5,
    lineZ = null;
  const empty = () => ({
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  });
  const bounds = empty(),
    part = empty();
  const grow = (box, px, py, pz) => {
    [px, py, pz].forEach((v, i) => {
      if (v < box.min[i]) box.min[i] = v;
      if (v > box.max[i]) box.max[i] = v;
    });
  };
  const draw = (nx, ny) => {
    if (lineZ !== z) {
      if (layers.length > 0) layers.at(-1).end = kinds.length;
      // Going back to a height already begun (a multi-part or vase print) still starts a new entry.
      layers.push({ z, end: 0 });
      lineZ = z;
    }
    lines.push(Math.round(x * 50), Math.round(y * 50), Math.round(nx * 50), Math.round(ny * 50));
    kinds.push(kind);
    grow(bounds, x, y, z);
    grow(bounds, nx, ny, z);
    if (kind !== 5) {
      grow(part, x, y, z);
      grow(part, nx, ny, z);
    }
  };
  for (const raw of text.split("\n")) {
    if (raw.startsWith(";TYPE:")) {
      kind = kindOf(raw.slice(6));
      continue;
    }
    const code = raw.split(";", 1)[0].trim();
    if (code === "") continue;
    const word = code.split(/\s+/, 1)[0].toUpperCase();
    if (word === "M83") {
      relativeE = true;
      continue;
    }
    if (word === "M82") {
      relativeE = false;
      continue;
    }
    if (word === "G90") {
      relativeXYZ = false;
      continue;
    }
    if (word === "G91") {
      relativeXYZ = true;
      continue;
    }
    const args = {};
    for (const m of code.matchAll(/([XYZEIJ])\s*(-?\d*\.?\d+)/gi))
      args[m[1].toUpperCase()] = Number(m[2]);
    if (word === "G92") {
      if (args.E !== undefined) e = args.E;
      continue;
    }
    if (!["G0", "G1", "G2", "G3"].includes(word)) continue;
    const to = (axis, now) =>
      args[axis] === undefined ? now : relativeXYZ ? now + args[axis] : args[axis];
    const nx = to("X", x),
      ny = to("Y", y);
    z = to("Z", z);
    let pushed = 0;
    if (args.E !== undefined) {
      pushed = relativeE ? args.E : args.E - e;
      e = relativeE ? e + args.E : args.E;
    }
    if (pushed > 0 && (nx !== x || ny !== y)) {
      if (word === "G2" || word === "G3") {
        const cx = x + (args.I ?? 0),
          cy = y + (args.J ?? 0),
          r = Math.hypot(x - cx, y - cy);
        const from = Math.atan2(y - cy, x - cx);
        let sweep = Math.atan2(ny - cy, nx - cx) - from;
        if (word === "G2" && sweep >= 0) sweep -= 2 * Math.PI;
        if (word === "G3" && sweep <= 0) sweep += 2 * Math.PI;
        const steps = Math.max(1, Math.ceil(Math.abs(sweep) / 0.2));
        for (let i = 1; i <= steps; i += 1) {
          const a = from + (sweep * i) / steps;
          const px = i === steps ? nx : cx + r * Math.cos(a),
            py = i === steps ? ny : cy + r * Math.sin(a);
          draw(px, py);
          x = px;
          y = py;
        }
      } else draw(nx, ny);
    }
    x = nx;
    y = ny;
  }
  if (layers.length > 0) layers.at(-1).end = kinds.length;
  const finite = (box) => (Number.isFinite(box.min[0]) ? box : null);
  return { lines, kinds, layers, bounds: finite(bounds), part: finite(part) };
}
