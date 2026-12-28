/**
 * How a part can lie on the plate, measured on its STL. Each way comes with figures the agent weighs
 * against what the part is for; `best` is the one used until it has.
 */
import * as NodeFS from "node:fs";

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const round = (value, by = 1) => Math.round(value * by) / by;

/** Corner coordinates, nine numbers a triangle, or null for a file with no triangles to read. */
export function readStl(bytes) {
  const count = bytes.length >= 84 ? bytes.readUInt32LE(80) : 0;
  if (count > 0 && bytes.length === 84 + count * 50) {
    const corners = new Float64Array(count * 9);
    for (let i = 0; i < count; i += 1)
      for (let k = 0; k < 9; k += 1) corners[i * 9 + k] = bytes.readFloatLE(96 + i * 50 + k * 4);
    return corners;
  }
  const corners = [];
  for (const [, x, y, z] of bytes
    .toString("utf8")
    .matchAll(/vertex\s+([-+.\deE]+)\s+([-+.\deE]+)\s+([-+.\deE]+)/g))
    corners.push(Number(x), Number(y), Number(z));
  return corners.length > 0 && corners.length % 9 === 0 && corners.every(Number.isFinite)
    ? Float64Array.from(corners)
    : null;
}

export const meshOf = (file) => (/\.stl$/i.test(file) ? readStl(NodeFS.readFileSync(file)) : null);

/** The mesh turned about X, then about Y, and set down on Z0. Slicers disagree on two turns, so Stark makes them. */
export function turn(corners, rotateX = 0, rotateY = 0) {
  const [a, b] = [(rotateX * Math.PI) / 180, (rotateY * Math.PI) / 180];
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  const out = new Float64Array(corners.length);
  let low = Infinity;
  for (let i = 0; i < corners.length; i += 3) {
    const [x, y, z] = [corners[i], corners[i + 1], corners[i + 2]];
    const [y1, z1] = [ca * y - sa * z, sa * y + ca * z];
    out[i] = cb * x + sb * z1;
    out[i + 1] = y1;
    out[i + 2] = cb * z1 - sb * x;
    low = Math.min(low, out[i + 2]);
  }
  for (let i = 2; i < out.length; i += 3) out[i] -= low;
  return out;
}

export function writeStl(file, corners) {
  const count = corners.length / 9;
  const bytes = Buffer.alloc(84 + count * 50);
  bytes.writeUInt32LE(count, 80);
  for (let i = 0; i < count; i += 1)
    for (let k = 0; k < 9; k += 1) bytes.writeFloatLE(corners[i * 9 + k], 96 + i * 50 + k * 4);
  NodeFS.writeFileSync(file, bytes);
}

/** The turns that put this side of the part (a direction in its own axes) down on the plate. */
export function turnsFor([x, y, z]) {
  const h = Math.hypot(y, z);
  const degrees = (angle) => round((angle * 180) / Math.PI, 1e4) + 0;
  return {
    rotateX: h < 1e-9 ? 0 : degrees(Math.atan2(-y + 0, -z)),
    rotateY: degrees(Math.atan2(x, h)),
  };
}

/** Whether a point is over the outline around these points: a part whose middle is not tips over. */
function over(point, points) {
  const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const line = [];
    for (const p of list) {
      while (line.length > 1 && cross(line.at(-2), line.at(-1), p) <= 0) line.pop();
      line.push(p);
    }
    return line.slice(0, -1);
  };
  const outline = [...half(sorted), ...half(sorted.toReversed())];
  return (
    outline.length > 2 &&
    outline.every((p, i) => cross(p, outline[(i + 1) % outline.length], point) >= 0)
  );
}

const AXES = [
  [0, 0, -1],
  [0, 0, 1],
  [0, -1, 0],
  [0, 1, 0],
  [-1, 0, 0],
  [1, 0, 0],
];

/** The ways the part can lie, best first. Lengths in mm, areas in mm². */
export function orientations(corners, limit = 6) {
  const count = corners.length / 9;
  const normals = new Float64Array(count * 3);
  const areas = new Float64Array(count);
  const sides = new Map();
  const middle = [0, 0, 0];
  let total = 0,
    volume = 0;
  for (let i = 0; i < count; i += 1) {
    const at = (k) => [
      corners[i * 9 + k * 3],
      corners[i * 9 + k * 3 + 1],
      corners[i * 9 + k * 3 + 2],
    ];
    const [a, b, c] = [at(0), at(1), at(2)];
    const [u, v] = [b.map((n, k) => n - a[k]), c.map((n, k) => n - a[k])];
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...cross);
    if (length < 1e-12) continue;
    const normal = cross.map((n) => n / length);
    normals.set(normal, i * 3);
    areas[i] = length / 2;
    total += areas[i];
    const piece = dot(a, cross) / 6;
    volume += piece;
    for (let k = 0; k < 3; k += 1) middle[k] += (piece * (a[k] + b[k] + c[k])) / 4;
    const key = normal.map((n) => Math.round(n * 100)).join();
    const side = sides.get(key) ?? { area: 0, normal };
    side.area += areas[i];
    sides.set(key, side);
  }
  if (total === 0) return [];
  for (let k = 0; k < 3; k += 1) middle[k] /= volume || 1;
  const flat = [...sides.values()].toSorted((a, b) => b.area - a.area).slice(0, 24);
  const downs = [...AXES];
  for (const { normal } of flat)
    if (!downs.some((each) => dot(each, normal) > 0.9998)) downs.push(normal);

  const ways = downs.map((down) => {
    let far = -Infinity,
      near = Infinity;
    for (let i = 0; i < corners.length; i += 3) {
      const d = corners[i] * down[0] + corners[i + 1] * down[1] + corners[i + 2] * down[2];
      if (d > far) far = d;
      if (d < near) near = d;
    }
    const { rotateX, rotateY } = turnsFor(down);
    const feet = [];
    let contact = 0,
      overhang = 0,
      stepped = 0;
    for (let i = 0; i < count; i += 1) {
      const facing = dot(down, [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]]);
      if (facing > 0.999) {
        const own = corners.subarray(i * 9, i * 9 + 9);
        if ([0, 3, 6].every((k) => dot(down, [own[k], own[k + 1], own[k + 2]]) > far - 0.05)) {
          contact += areas[i];
          feet.push(...own);
          continue;
        }
      }
      if (facing > 0.72) overhang += areas[i] * facing;
      if (Math.abs(facing) > 0.1 && Math.abs(facing) < 0.985) stepped += areas[i];
    }
    const flatFeet = turn(Float64Array.from(feet), rotateX, rotateY);
    const points = [];
    for (let i = 0; i < flatFeet.length; i += 3) points.push([flatFeet[i], flatFeet[i + 1]]);
    // `turn` sets its input down on Z0, which moves nothing sideways.
    const centre = turn(Float64Array.from(middle), rotateX, rotateY);
    return {
      rotateX,
      rotateY,
      sideDown: down.map((n) => round(n, 1000) + 0),
      height: round(far - near, 10),
      plateContact: round(contact),
      overhang: round(overhang),
      steppedSurface: round(stepped),
      stable: over([centre[0], centre[1]], points),
    };
  });
  const tallest = Math.max(...ways.map((way) => way.height));
  const widest = Math.max(...ways.map((way) => way.plateContact), 1);
  // Low and flat keeps the layers along a long part, where they hold; overhang costs supports and finish.
  const cost = (way) =>
    (3 * way.overhang + 0.6 * way.steppedSurface) / total +
    way.height / tallest -
    (0.4 * way.plateContact) / widest +
    (way.stable ? 0 : 5);
  return ways.toSorted((a, b) => cost(a) - cost(b)).slice(0, limit);
}
