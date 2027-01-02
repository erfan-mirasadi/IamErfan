#!/usr/bin/env node
/**
 * The cast wheels of the Trans Am ("snowflake"), made from one picture of them taken straight from the side: the
 * openings are traced in it, so the metal lies exactly where the picture shows it, and carShader.js lays the picture on it.
 *
 * Usage: node wheels.mjs <picture, 1254 x 1254> <work dir>
 *        python picture.py ... <work dir>/wheel.png
 *        node pack.mjs <work dir> <repo root> --wheels
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { ShapeUtils, Vector2 } from "three";
import { STEER, TIRE } from "../../src/components/portfolio3d/scene/car/place.js";

const [source, work] = process.argv.slice(2);
mkdirSync(work, { recursive: true });

// ---------- the picture, straightened: the tire has a radius of 1, the rim the one it has on the model ----------
const RIM = 0.657;
const WIDE = 1.02;
const IN_PICTURE = { rim: { middle: [626, 626], radius: [321.5, 336] }, tire: { middle: [623, 624], radius: [505, 519] } };
const { data, info } = await sharp(source).removeAlpha().raw().toBuffer({ resolveWithObject: true });

function colorAt(u, v) {
  const r = Math.hypot(u, v) || 1e-6;
  const { rim, tire } = IN_PICTURE;
  const out = Math.min(Math.max((r - RIM) / (1 - RIM), 0), 1);
  const [x, y] = [u / r, -v / r].map((way, a) => {
    const inner = rim.middle[a] + (way * rim.radius[a] * Math.min(r, RIM)) / RIM;
    const outer = tire.middle[a] + way * tire.radius[a] * Math.max(r, 1);
    return Math.min(Math.max(inner + (outer - inner) * out, 0), info.width - 2);
  });
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const pixel = (di, dj, c) => data[((j + dj) * info.width + i + di) * 3 + c];
  return [0, 1, 2].map((c) => (pixel(0, 0, c) * (1 - x + i) + pixel(1, 0, c) * (x - i)) * (1 - y + j) + (pixel(0, 1, c) * (1 - x + i) + pixel(1, 1, c) * (x - i)) * (y - j));
}

const PRINT = 576;
const print = Buffer.alloc(PRINT * PRINT * 3);
const FINE = 3; // the picture has more pixels than are kept
for (let j = 0; j < PRINT; j++)
  for (let i = 0; i < PRINT; i++) {
    const sum = [0, 0, 0];
    for (let k = 0; k < FINE * FINE; k++) {
      const at = (n, part) => (((n + (part + 0.5) / FINE) / PRINT) * 2 - 1) * WIDE;
      colorAt(at(i, k % FINE), -at(j, Math.floor(k / FINE))).forEach((v, c) => (sum[c] += v));
    }
    sum.forEach((v, c) => (print[(j * PRINT + i) * 3 + c] = v / FINE / FINE));
  }
await sharp(print, { raw: { width: PRINT, height: PRINT, channels: 3 } }).png().toFile(join(work, "wheel.png"));

// ---------- its openings: whatever is not bare metal. From here on the rim has a radius of 1 ----------
const NUTS = [[0, 0.3256], [0.31, 0.1], [-0.31, 0.1], [0.187, -0.229], [-0.187, -0.229]];
const N = 1040;
const toRim = (n) => (((n / N) * 2 - 1) * WIDE) / RIM;
const marked = Buffer.alloc(N * N);
for (let j = 0; j < N; j++)
  for (let i = 0; i < N; i++) {
    const [x, y] = [toRim(i + 0.5), -toRim(j + 0.5)];
    const r = Math.hypot(x, y);
    if (r > 0.93 || r < 0.245 || NUTS.some(([a, b]) => Math.hypot(x - a, y - b) < 0.1)) continue;
    const color = colorAt(x * RIM, y * RIM);
    const [high, low] = [Math.max(...color), Math.min(...color)];
    marked[j * N + i] = (high - low) / high > 0.3 || high < 78 ? 255 : 0;
  }
const open = await sharp(marked, { raw: { width: N, height: N, channels: 1 } }).median(5).blur(1.6).threshold(128).extractChannel(0).raw().toBuffer();

const owner = new Int32Array(N * N).fill(-1);
const pieces = [];
for (let start = 0; start < N * N; start++) {
  if (!open[start] || owner[start] >= 0) continue;
  const piece = [start];
  owner[start] = pieces.length;
  for (let k = 0; k < piece.length; k++)
    for (const step of [1, -1, N, -N]) {
      const next = piece[k] + step;
      if (!open[next] || owner[next] >= 0) continue;
      owner[next] = pieces.length;
      piece.push(next);
    }
  pieces.push(piece);
}

/** Once around a piece along the edges of its pixels, with the piece on the right. */
function outline(id) {
  const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const RIGHT = [[0, 0], [-1, 0], [-1, -1], [0, -1]];
  const inside = (i, j) => owner[j * N + i] === id;
  const first = [pieces[id][0] % N, Math.floor(pieces[id][0] / N)];
  const path = [];
  let [i, j] = first;
  let way = 0;
  do {
    path.push([i, j]);
    way = [3, 0, 1, 2].map((turn) => (way + turn) % 4).find((w) => {
      const [right, left] = [RIGHT[w], RIGHT[(w + 3) % 4]];
      return inside(i + right[0], j + right[1]) && !inside(i + left[0], j + left[1]);
    });
    i += WAYS[way][0];
    j += WAYS[way][1];
  } while (i !== first[0] || j !== first[1]);
  return path;
}

const relaxed = (path) => path.map((p, k) => p.map((v, a) => (path.at(k - 1)[a] + 2 * v + path[(k + 1) % path.length][a]) / 4));

/** Only the points that are needed to stay this close to the outline. */
function thinned(path, tolerance) {
  const kept = new Set([0, path.length >> 1]);
  const split = (from, to) => {
    const [a, b] = [path[from], path[to % path.length]];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let [far, at] = [tolerance, -1];
    for (let k = from + 1; k < to; k++) {
      const off = Math.abs((path[k][0] - a[0]) * (b[1] - a[1]) - (path[k][1] - a[1]) * (b[0] - a[0])) / long;
      if (off > far) [far, at] = [off, k];
    }
    if (at < 0) return;
    kept.add(at);
    split(from, at);
    split(at, to);
  };
  split(0, path.length >> 1);
  split(path.length >> 1, path.length);
  return path.filter((_, k) => kept.has(k));
}

const openings = (tolerance) =>
  pieces.flatMap((piece, id) => {
    if (piece.length < 250) return [];
    let path = outline(id);
    for (let k = 0; k < 6; k++) path = relaxed(path);
    return [thinned(path, tolerance).map(([i, j]) => [toRim(i), -toRim(j)])];
  });

// ---------- the metal, in millimeters. out: how far it stands from the middle of the car ----------
const MM = 233;
const face = (r) => 908 - 42 * Math.max(1 - (r / 0.92) ** 2, 0); // hollow like a plate
const parts = {};

/** points: across and up in radii of the rim, and how far out. */
function add(material, shape, faces) {
  const part = (parts[material] ??= { points: [], normals: [], faces: [] });
  const points = shape.map(([x, y, far]) => [x * MM, y * MM, far]);
  const first = part.points.length;
  const normals = points.map(() => [0, 0, 0]);
  for (const [a, b, c] of faces) {
    const [u, v] = [b, c].map((p) => points[p].map((value, k) => value - points[a][k]));
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const p of [a, b, c]) normal.forEach((value, k) => (normals[p][k] += value));
  }
  part.points.push(...points);
  part.normals.push(...normals.map((normal) => normal.map((v) => v / (Math.hypot(...normal) || 1))));
  part.faces.push(...faces.map((f) => f.map((p) => p + first)));
}

/** A band between two closed lines with as many points. The second one lies deeper or further in. */
const band = (material, outer, inner) => {
  const count = outer.length;
  add(material, [...outer, ...inner], outer.flatMap((_, k) => {
    const next = (k + 1) % count;
    return [[k, next, count + next], [k, count + next, count + k]];
  }));
};

const ring = (steps, r, out, [x, y] = [0, 0]) => Array.from({ length: steps }, (_, k) => [x + r * Math.cos((k / steps) * 2 * Math.PI), y + r * Math.sin((k / steps) * 2 * Math.PI), out]);

/** Turned on a lathe. profile: radius and how far out, from the outside in. */
function turned(material, steps, profile, middle) {
  const count = profile.length;
  const points = profile.flatMap(([r, out]) => ring(steps, r, out, middle));
  const faces = [];
  for (let k = 0; k < count - 1; k++)
    for (let n = 0; n < steps; n++) {
      const [a, b] = [k * steps + n, k * steps + ((n + 1) % steps)];
      faces.push([a, b, b + steps], [a, b + steps, a + steps]);
    }
  add(material, points, faces);
}

function disc(material, steps, r, out, middle) {
  add(material, [...ring(steps, r, out, middle), [...(middle ?? [0, 0]), out]], Array.from({ length: steps }, (_, k) => [k, (k + 1) % steps, steps]));
}

/** near: the camera comes close to the front one. */
function wheel(near) {
  const around = (steps) => (near ? steps : Math.round(steps * 0.6));
  const holes = openings(near ? 1.3 : 2.4).map((hole) => (ShapeUtils.area(hole.map((p) => new Vector2(...p))) > 0 ? hole : hole.reverse()));
  const raised = ([x, y], drop = 0) => [x, y, face(Math.hypot(x, y)) - drop];

  const edge = ring(around(72), 0.925, 0).map(([x, y]) => [x, y]);
  const middle = ring(around(28), 0.2, 0).map(([x, y]) => [x, y]);
  const flat = [edge, ...holes, middle];
  const faces = ShapeUtils.triangulateShape(edge.map((p) => new Vector2(...p)), [...holes, middle].map((hole) => hole.map((p) => new Vector2(...p)).reverse()));
  // triangulateShape counts through all lines, the holes turned around
  const order = [...edge, ...[...holes, middle].flatMap((hole) => [...hole].reverse())];
  add("steel", order.map((p) => raised(p)), faces);

  for (const hole of flat.slice(1, -1)) {
    const center = [0, 1].map((a) => hole.reduce((sum, p) => sum + p[a], 0) / hole.length);
    const toward = (part, drop) => hole.map((p) => raised(p.map((v, a) => center[a] + (v - center[a]) * part), drop));
    const far = Math.hypot(...center);
    if (far > 0.5 && far < 0.76) band("rim", hole.map((p) => raised(p)), toward(0.8, 46)); // one looks through it at the brake
    else {
      const floor = toward(0.34, 17);
      band("rim", hole.map((p) => raised(p)), floor);
      add("rim", floor, ShapeUtils.triangulateShape(floor.map(([x, y]) => new Vector2(x, y)), []));
    }
  }

  // the thin lip, with its groove
  turned("steel", around(96), [[1.013, 899], [1.0, 908], [0.985, 912.5], [0.965, 912.5], [0.95, 909.5], [0.925, face(0.925)]]);
  // the hub, as long as a hand is wide, with the black cap in it
  turned("steel", around(40), [[0.212, 860], [0.208, 868], [0.198, 871], [0.196, 908], [0.19, 914], [0.178, 917.5], [0.164, 916.5], [0.155, 912]]);
  disc("steel", around(40), 0.155, 912);
  for (const nut of NUTS) {
    const low = face(0.32);
    turned("steel", around(18), [[0.083, low - 4], [0.081, low + 5], [0.066, low + 5.6], [0.062, low + 4], [0.06, low + 10], [0.047, low + 17], [0.026, low + 21], [0.001, low + 22]], nut);
  }

  // behind it: the brake, and the dark
  turned("satin", around(40), [[0.64, 800], [0.63, 803], [0.3, 803], [0.28, 812], [0.2, 812]]);
  turned("black", around(40), [[0.925, 902], [0.9, 870], [0.89, 760], [0.2, 752]]);
}

const FRONT = { x: 0, up: 307.5, grown: 1, turn: 1, steer: STEER };
const REAR = { x: -2760.5, up: 312.5, grown: 0.3595 / 0.3545, turn: -1, steer: 0 }; // half a turn further
const PIN = -TIRE.pin * 1000;

const out = {};
for (const at of [FRONT, REAR]) {
  for (const key of Object.keys(parts)) delete parts[key];
  wheel(at === FRONT);
  for (const [material, { points, normals, faces }] of Object.entries(parts)) {
    const part = (out[material] ??= { points: [], normals: [], faces: [] });
    const first = part.points.length / 3;
    // one looks at it from the left of the car: its nose is on the left
    const steered = (x, z) => [x * Math.cos(at.steer) - z * Math.sin(at.steer), x * Math.sin(at.steer) + z * Math.cos(at.steer)];
    for (const [x, y, far] of points) {
      const [ahead, side] = steered(-x * at.grown * at.turn, -far - PIN);
      part.points.push(at.x + ahead, at.up + y * at.grown * at.turn, side + PIN);
    }
    for (const [x, y, far] of normals) {
      const [ahead, side] = steered(-x * at.turn, -far);
      part.normals.push(ahead, y * at.turn, side);
    }
    for (const f of faces) part.faces.push(...f.map((p) => p + first));
  }
}

const plan = {};
const bytes = [];
let at = 0;
for (const [material, { points, normals, faces }] of Object.entries(out)) {
  plan[material] = { points: points.length / 3, triangles: faces.length / 3, at };
  for (const array of [new Float32Array(points), new Float32Array(normals), new Uint32Array(faces)]) {
    bytes.push(Buffer.from(array.buffer));
    at += array.byteLength;
  }
  console.log(material.padEnd(6), points.length / 3, "points", faces.length / 3, "triangles");
}
writeFileSync(join(work, "pontiac.bin"), Buffer.concat(bytes));
writeFileSync(join(work, "pontiac.json"), JSON.stringify(plan));
