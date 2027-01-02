// The miniature as its own wireframe: every edge once, seen by the camera of maket.py, and nothing that stands
// behind something else. The map lays these lines over the picture and turns them into it, place by place
// (src/components/blueprint/map/miniature.js). For that it also has to know what every pixel is and how high.
//
// Usage: node scripts/maket/lines.mjs <work folder of shape.mjs>
// Writes public/maket/<view>-lines.avif, -few.avif (what one still reads in the corner of the page),
// -mask.avif (grey: the house, white: the golden bird) and -high.avif, and <view>-mask.png for pack.mjs.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { FLOOR, HIGHEST, MAKET, PIVOT } from "../../src/components/blueprint/map/views.mjs";
import { BOARDS, CAR_MOVED } from "./yard.mjs";

const work = process.argv[2];
const WIDTH = { wide: { lines: 2400, few: 760 }, tall: { lines: 1400, few: 440 } };
const SMOOTH = 2; // drawn twice as large
const TOP = 0.75; // the walls end here

const numbers = (file) => {
  const bytes = fs.readFileSync(path.join(work, file));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
};
const { parts } = JSON.parse(fs.readFileSync(path.join(work, "parts.json")));
const points = new Float32Array(numbers("points.f32"));
const index = new Uint32Array(numbers("index.u32"));

// ---------- what there is: the same things as in maket.py ----------
const NOISE =
  /\.(690|695|696|702|737|744|746|1480|1658|1852|2445|2563|2567|2575|2576|2613|28\d\d|2901|2902|764\d|763\d|7652|7590|7589|16309|16349|16360|17767|17855|17896|17902|18465|19479|16637|048)$/;
const NOISE_IN_HOUSE = /\.(641|651|667|684|739|1175|1188|2689|2907)$/;
// kind: "bold" = walls and edges, "faint" = floors, "sun" = around the round window, "plant", "car", "thing"
const things = [];
for (const part of parts) {
  const name = part.name.replace("KB3D_CPI_", "");
  if (NOISE.test(name) || (part.file === "house" && !part.ring && NOISE_IN_HOUSE.test(name))) continue;
  const [first, count] = part.points;
  const [start, length] = part.index;
  things.push({
    kind: part.file === "pontiac" ? "car" : /^(Plants|LIVISTONA|CEREUS|yard-palms)/.test(name) ? "plant" : "thing",
    isBody: name.startsWith("pontiac-body"),
    points: points.subarray(first * 3, (first + count) * 3),
    index: index.subarray(start, start + length),
  });
}

/** Flat pieces with four corners. Their diagonals are no edges. */
function addQuads(kind, quads, ink = 1) {
  const corner = quads.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k));
  things.push({ kind, ink, isQuads: true, points: new Float32Array(quads.flat(2)), index: new Uint32Array(corner) });
}
const box = ([x0, z0, x1, z1], y0, y1) => [
  [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]],
  [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]],
  [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
  [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
  [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]],
];
function tiles([x0, z0, x1, z1], y, size) {
  const [across, along] = [Math.round((x1 - x0) / size), Math.round((z1 - z0) / size)];
  const at = (i, j) => [x0 + ((x1 - x0) * i) / across, y, z0 + ((z1 - z0) * j) / along];
  return Array.from({ length: across * along }, (_, n) => {
    const [i, j] = [n % across, Math.floor(n / across)];
    return [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
  });
}

const OUTLINE = [[-11, 11.8], [-11, -14.2], [1.1, -14.2], [1.1, -10.4], [5, -10.4], [5, -6.2], [8.4, -6.2], [8.4, 10.8], [1.1, 10.8], [1.1, 11.8]];
const THICK = 0.42;
const next = (i) => (i + 1) % OUTLINE.length;
const way = Math.sign(OUTLINE.reduce((sum, [x, z], i) => sum + x * OUTLINE[next(i)][1] - OUTLINE[next(i)][0] * z, 0));
const outwards = ([ax, az], [bx, bz]) => [(bz - az) / (Math.hypot(bx - ax, bz - az) * way), (ax - bx) / (Math.hypot(bx - ax, bz - az) * way)];
const outside = OUTLINE.map((corner, i) => {
  const [a, b] = [outwards(OUTLINE.at(i - 1), corner), outwards(corner, OUTLINE[next(i)])];
  return corner.map((v, k) => v + (a[k] + b[k]) * THICK);
});
const on = ([x, z], y) => [x, y, z];
addQuads(
  "bold",
  OUTLINE.flatMap((a, i) => {
    const [b, c, d] = [OUTLINE[next(i)], outside[next(i)], outside[i]];
    return [
      [on(a, TOP), on(b, TOP), on(c, TOP), on(d, TOP)],
      [on(a, FLOOR), on(b, FLOOR), on(b, TOP), on(a, TOP)],
      [on(d, FLOOR - 0.25), on(c, FLOOR - 0.25), on(c, TOP), on(d, TOP)],
    ];
  }),
);
const INNER = [[1.15, 0.75, 8.4, 1.13], [0.85, -6.7, 1.2, -4.4], [0.85, -14.2, 1.1, -10.3], [-4.3, -14.2, -3.5, -11.7], [-9.7, -14.2, -7.9, -12.6], [0.9, 10, 1.2, 11.8]];
addQuads("bold", INNER.flatMap((wall) => box(wall, FLOOR, TOP)));
addQuads("faint", [[-11, -14.2, 1.1, 11.8], [1.1, -10.4, 5, -6.2], [1.1, -6.2, 8.4, 10.8]].flatMap((room) => tiles(room, FLOOR, 1.1)), 0.24);
const board = (BOARDS.to - BOARDS.from) / BOARDS.count;
for (let i = 0; i < BOARDS.count; i++) addQuads("faint", box([BOARDS.from + i * board, 12.5, BOARDS.from + (i + 1) * board - 0.02, 32], FLOOR - 0.28, FLOOR - 0.02), 0.36);
addQuads("bold", box([BOARDS.from, 12.5, BOARDS.to, 32], FLOOR - 0.28, FLOOR - 0.021));
addQuads("faint", tiles([0.2, 15.2, 5.4, 26.4], FLOOR - 0.32, 0.93), 0.5);
const RIM = [[-0.1, 14.9, 0.2, 26.7], [5.4, 14.9, 5.7, 26.7], [0.2, 14.9, 5.4, 15.2], [0.2, 26.4, 5.4, 26.7]];
addQuads("bold", RIM.flatMap((side) => box(side, FLOOR - 0.3, FLOOR + 0.06)));
const [PETALS, STEPS] = [24, 5];
addQuads(
  "sun",
  Array.from({ length: PETALS * STEPS }, (_, n) => {
    const spot = (radius, step) => {
      const angle = ((Math.floor(n / STEPS) + 0.04 + (0.92 * step) / STEPS) / PETALS) * 2 * Math.PI;
      return [-3.765 + radius * Math.sin(angle), 1.91 + radius * Math.cos(angle), 12.04];
    };
    const step = n % STEPS;
    return [spot(1.86, step), spot(2.62, step), spot(2.62, step + 1), spot(1.86, step + 1)];
  }),
  0.95,
);

// ---------- every edge once ----------
const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The edges of a thing. sharp: how far its two sides are from being one. back: where the camera is. */
function edgesOf({ points, index, isQuads }, back) {
  const places = new Map(); // corners that lie on each other are one
  const spots = [];
  const id = Uint32Array.from({ length: points.length / 3 }, (_, i) => {
    const spot = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]];
    const key = spot.map((v) => Math.round(v * 500)).join();
    if (!places.has(key)) places.set(key, spots.push(spot) - 1);
    return places.get(key);
  });
  const edges = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const corners = [id[index[t]], id[index[t + 1]], id[index[t + 2]]];
    if (new Set(corners).size < 3) continue;
    const [a, b, c] = corners.map((i) => spots[i]);
    const [u, v] = [b.map((n, k) => n - a[k]), c.map((n, k) => n - a[k])];
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(...cross) || 1;
    const normal = cross.map((n) => n / size);
    const facing = normal[0] * back[0] + normal[1] * back[1] + normal[2] * back[2];
    const sides = [length(a, b), length(b, c), length(c, a)];
    const longest = Math.max(...sides) * 0.999;
    for (let k = 0; k < 3; k++) {
      if (isQuads && k === (t % 6 ? 0 : 2)) continue;
      const [from, to] = [corners[k], corners[(k + 1) % 3]].sort((p, q) => p - q);
      const key = from * 1e6 + to;
      const edge = edges.get(key);
      if (!edge) {
        edges.set(key, { from: spots[from], to: spots[to], normal, facing, long: sides[k], isLongest: sides[k] > longest, isOpen: true, sharp: 1 });
        continue;
      }
      const same = Math.abs(normal[0] * edge.normal[0] + normal[1] * edge.normal[1] + normal[2] * edge.normal[2]);
      // the line across a flat piece with four corners: nobody drew that one
      edge.isDiagonal = edge.isOpen && edge.isLongest && sides[k] > longest && same > 0.9995;
      edge.isRim = edge.facing * facing < 0;
      edge.isOpen = false;
      edge.sharp = 1 - same;
    }
  }
  return [...edges.values()].filter((edge) => !edge.isDiagonal);
}

// ---------- one view ----------
async function draw(name) {
  const { yaw, pitch, span, high, middle } = MAKET[name];
  const size = WIDTH[name];
  const [w, h] = [size.lines * SMOOTH, Math.round(size.lines * high) * SMOOTH];
  const scale = w / span;
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const up = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)];
  const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const along = (axis, x, y, z) => axis[0] * (x - PIVOT[0]) + axis[1] * (y - PIVOT[1]) + axis[2] * (z - PIVOT[2]);
  const see = (x, y, z) => [w / 2 + (along(right, x, y, z) - middle[0]) * scale, h / 2 - (along(up, x, y, z) - middle[1]) * scale, along(back, x, y, z)];

  // what is nearest at every pixel: 0 = nothing, 1 = the house, 2 = the body of the car
  const near = new Float32Array(w * h).fill(-1e3);
  const what = new Uint8Array(w * h);
  for (const { points, index, isBody } of things) {
    const seen = new Float32Array(points.length);
    for (let i = 0; i < points.length; i += 3) seen.set(see(points[i], points[i + 1], points[i + 2]), i);
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
      const [ax, ay, bx, by, cx, cy] = [seen[a], seen[a + 1], seen[b], seen[b + 1], seen[c], seen[c + 1]];
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-6) continue;
      const [left, last] = [Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))];
      const [top, low] = [Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5))];
      for (let y = top; y <= low; y++)
        for (let x = left; x <= last; x++) {
          const [dx, dy] = [x + 0.5 - ax, y + 0.5 - ay];
          const [v, u] = [(dx * (cy - ay) - (cx - ax) * dy) / area, ((bx - ax) * dy - dx * (by - ay)) / area];
          if (v < 0 || u < 0 || u + v > 1) continue;
          const depth = seen[a + 2] * (1 - u - v) + seen[b + 2] * v + seen[c + 2] * u;
          if (depth <= near[y * w + x]) continue;
          near[y * w + x] = depth;
          what[y * w + x] = isBody ? 2 : 1;
        }
    }
  }

  const lines = new Uint8Array(w * h);
  const few = new Uint8Array(w * h);
  const stroke = (sheet, [ax, ay, az], [bx, by, bz], ink, wide, hidden = 0.05) => {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
    const half = wide >> 1;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [x, y, depth] = [Math.floor(ax + (bx - ax) * t), Math.floor(ay + (by - ay) * t), az + (bz - az) * t];
      if (x < 9 || y < 9 || x > w - 10 || y > h - 10) continue;
      let behind = Infinity;
      for (let v = -2; v <= 2; v += 2) for (let u = -2; u <= 2; u += 2) behind = Math.min(behind, near[(y + v) * w + x + u]);
      if (depth < behind - hidden) continue;
      for (let v = -half; v < wide - half; v++)
        for (let u = -half; u < wide - half; u++) {
          const spot = (y + v) * w + x + u;
          sheet[spot] = Math.max(sheet[spot], ink * 255);
        }
    }
  };
  const thick = Math.round((w / size.few) * 1.5);
  for (const thing of things) {
    const { kind, ink } = thing;
    const edges = edgesOf(thing, back);
    const usual = edges.reduce((sum, { long }) => sum + long, 0) / Math.max(edges.length, 1);
    const dense = Math.min(1, Math.max(0.22, (usual * scale) / SMOOTH / 7)); // where the lines are close together they are darker
    for (const { from, to, long, isOpen, isRim, sharp: bend } of edges) {
      const [a, b] = [see(...from), see(...to)];
      const isEdge = isOpen || isRim || bend > 0.25;
      if (kind === "bold" || kind === "faint" || kind === "sun") stroke(lines, a, b, ink, kind === "bold" ? 5 : kind === "sun" ? 4 : 2);
      else stroke(lines, a, b, (isEdge ? Math.max(dense, 0.62) : dense * 0.55) * (kind === "plant" ? 0.45 : 1), isEdge && dense > 0.5 ? 4 : 2);
      const isRead = kind === "bold" || kind === "sun" || (kind === "car" && (isRim || (isOpen && long > 0.5))) || (kind === "thing" && isEdge && long > 0.62 && usual > 0.16);
      if (isRead) stroke(few, a, b, { bold: 1, sun: 0.9, car: 0.9 }[kind] ?? 0.55, kind === "bold" ? thick : Math.round(thick * 0.7), 0.12);
    }
  }

  // how high everything stands, and where the bird lies on the hood: its sheet is the one of maket.py
  const bird = await sharp(path.join(work, "eagle.png")).extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  const mask = Buffer.alloc(w * h);
  const heights = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!what[i]) continue;
    const across = ((i % w) + 0.5 - w / 2) / scale + middle[0];
    const upwards = (h / 2 - Math.floor(i / w) - 0.5) / scale + middle[1];
    const [x, y, z] = PIVOT.map((v, k) => v + right[k] * across + up[k] * upwards + back[k] * near[i]);
    heights[i] = Math.max(0, Math.min(255, Math.round(((y - FLOOR) / HIGHEST) * 255)));
    mask[i] = 128;
    const [u, v] = [((x - CAR_MOVED + 12) * 10 - 7) / 40, ((z + 15) * 10 - 380) / 32];
    if (what[i] === 2 && y > 0.2 && u > 0 && u < 1 && v > 0 && v < 1)
      mask[i] += bird.data[Math.floor(v * bird.info.height) * bird.info.width + Math.floor(u * bird.info.width)] >> 1;
  }

  const save = async (data, file, width, quality, kernel = "lanczos3") => {
    const picture = sharp(data, { raw: { width: w, height: h, channels: 1 } }).resize(width, Math.round(width * high), { kernel }).toColourspace("b-w");
    if (file === "mask") await picture.clone().png().toFile(path.join(work, `${name}-mask.png`));
    const { size } = await picture.avif({ quality, effort: 6 }).toFile(`public/maket/${name}-${file}.avif`);
    console.log(`${name}-${file}.avif`, size);
  };
  await Promise.all([
    save(lines, "lines", size.lines, 40),
    save(few, "few", size.few, 50),
    save(mask, "mask", Math.round(size.lines / 1.5), 50),
    save(heights, "high", size.lines / 2, 62, "nearest"),
  ]);
}

for (const name of Object.keys(MAKET)) await draw(name);
