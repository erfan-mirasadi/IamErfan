// The map one opens in the house (src/components/blueprint/map): the same house in lines, but made to
// be read. The roof is off and the walls end at the height of a table, cables and clutter are left out,
// and a line behind something else is not drawn. That only holds for one direction to look from, so
// there are two files: one for wide screens, one for phones held upright.
//
//   cd scripts/lighting && npm install && cd ../..      (its packages are used here too)
//   node scripts/wireframe/map.mjs
//
// Writes public/models/map-wide.bin and map-tall.bin: 16 bit whole numbers, half a centimeter each.
//   [how many points, whose line, x, y, z, x, y, z, ...] for every line, the longest lines first.
import fs from "node:fs";
import path from "node:path";
import { AREAS, HOUSE, PIVOT, VIEWS, WINDOW } from "../../src/components/blueprint/map/views.mjs";
import { dot, lengthOf, load, minus, ROOT, shapeOf, simpler, STEP, unit } from "./shapes.mjs";

const LOW = 0.9; // the walls end here
const HIGH = 3.6; // and what tells a room apart here
const TALL = /^(Project_|Monitor_|Plants|LIVISTONA|PLANTER|Bike|tar|setar|Books?|Blender)$|^(Project_|Monitor_|Plants|LIVISTONA|PLANTER)|\.(002|018|021|031|126|541|649|650|651|653|1256|2570|2635|16617|17756|18951)$/;
// roof, floor, lamps, cables and whatever would be only a knot of lines
const CLUTTER = /^(shade|Sketchfab|tablo)|\.(005|013|413|418|793|2136|2877|2879|2898|16430|19480|19483|19490|19494|19497|19503|19509|19523|19535|19541)$/;
const ROUND_WINDOW = /\.(649|650|651|653)$/;
// what one knows a room by: finer lines are allowed here
const FINE = /^(Bike|tar|setar|Book|BodyBulding|Plants|LIVISTONA|doorLock)|\.(002|052|126|1921|2836|18951)$/;

const WELD = 0.006;
const FOLD = 0.78; // cosine: a sharper fold than this is a line
const DOT = 1.5; // the paper of this script: a line is looked at every so many of its dots
const FINER = 3; // dots for one pixel of the page

// the roof of the car is smooth: what looks like a fold in the middle of it is none
const isOnRoof = ([x, y, z]) => y > 2.03 && Math.abs(x + 9.4) < 1.3 && z > 18 && z < 20.4;

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];

const parts = [];
for (const file of ["house", "rooms", "bicycle", "pontiac"]) {
  for (const node of (await load(file)).getRoot().listNodes()) {
    const name = node.getName();
    if (!node.getMesh() || CLUTTER.test(name)) continue;
    const { points, index } = shapeOf(file, node);
    const [low, high] = [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => points.reduce((v, p) => pick(v, p[k]), points[0][k])));
    const [x, z] = [0, 2].map((k) => (low[k] + high[k]) / 2);
    const isBig = high[0] - low[0] > 7.5 || high[2] - low[2] > 7.5;
    const area = file === "pontiac" ? 0 : AREAS.findIndex((a) => a && x > a[0] && z > a[1] && x < a[2] && z < a[3]);
    parts.push({
      points,
      index,
      whose: ROUND_WINDOW.test(name) ? WINDOW : (isBig && file !== "pontiac") || area < 0 ? HOUSE : area,
      isFine: FINE.test(name),
      end: file === "pontiac" || TALL.test(name) ? HIGH : LOW,
    });
  }
}

/** The folds of a shape, its outline from here, and the cut through its walls, tied into long lines. */
function linesOf({ points, index, end }, eye) {
  const known = new Map();
  const spots = [];
  const spotOf = points.map((point) => {
    const key = point.map((v) => Math.round(v / WELD)).join();
    if (!known.has(key)) known.set(key, spots.push(point) - 1);
    return known.get(key);
  });
  const edges = new Map();
  const cuts = [];
  for (let t = 0; t < index.length; t += 3) {
    const corners = [0, 1, 2].map((i) => spotOf[index[t + i]]);
    const [a, b, c] = corners.map((i) => spots[i]);
    const normal = cross(minus(b, a), minus(c, a));
    if (Math.hypot(...normal) < 1e-10) continue;
    for (const [n, i] of corners.entries()) {
      const j = corners[(n + 1) % 3];
      const key = i < j ? `${i}_${j}` : `${j}_${i}`;
      if (!edges.has(key)) edges.set(key, { i, j, sides: [] });
      edges.get(key).sides.push({ normal: unit(normal), way: i < j });
    }
    const cut = [[a, b], [b, c], [c, a]]
      .filter(([p, q]) => (p[1] - end) * (q[1] - end) < 0)
      .map(([p, q]) => mix(p, q, (end - p[1]) / (q[1] - p[1])));
    if (cut.length === 2 && end === LOW) cuts.push(cut);
  }

  const joints = new Map();
  const joint = (point) => {
    const key = point.map((v) => Math.round(v / 0.01)).join();
    if (!joints.has(key)) joints.set(key, { point, edges: [] });
    return joints.get(key);
  };
  const pieces = [];
  const add = (p, q) => {
    if (Math.min(p[1], q[1]) > end) return;
    if (p[1] > end) p = mix(q, p, (end - q[1]) / (p[1] - q[1]));
    else if (q[1] > end) q = mix(p, q, (end - p[1]) / (q[1] - p[1]));
    const [a, b] = [joint(p), joint(q)];
    if (a === b) return;
    const piece = { a, b, length: Math.hypot(...minus(p, q)) };
    a.edges.push(piece);
    b.edges.push(piece);
    pieces.push(piece);
  };
  for (const { i, j, sides: [first, ...rest] } of edges.values()) {
    const toEye = minus(eye, spots[i]);
    const isLine = rest.some(({ normal, way }) => {
      const other = way === first.way ? normal.map((v) => -v) : normal;
      const straight = dot(first.normal, other);
      return straight < FOLD || (straight < 0.9995 && dot(first.normal, toEye) * dot(other, toEye) < 0);
    });
    if (!rest.length || isLine) add(spots[i], spots[j]);
  }
  for (const [p, q] of cuts) add(p, q);

  const used = new Set();
  const lines = [];
  for (const start of pieces.sort((p, q) => q.length - p.length)) {
    if (used.has(start)) continue;
    used.add(start);
    const line = [start.a, start.b];
    for (const atEnd of [true, false]) {
      for (;;) {
        const [from, here] = atEnd ? line.slice(-2) : [line[1], line[0]];
        const ahead = unit(minus(here.point, from.point));
        let best = null;
        let straightest = 0.6;
        for (const piece of here.edges) {
          if (used.has(piece)) continue;
          const next = piece.a === here ? piece.b : piece.a;
          const straight = dot(ahead, unit(minus(next.point, here.point)));
          if (straight > straightest) [best, straightest] = [{ piece, next }, straight];
        }
        if (!best) break;
        used.add(best.piece);
        if (atEnd) line.push(best.next);
        else line.unshift(best.next);
      }
    }
    lines.push(line.map(({ point }) => point));
  }
  return lines;
}

/** Gaps that are not longer than `most` close. */
function bridge(flags, most) {
  let last = -1;
  flags.forEach((is, i) => {
    if (!is) return;
    if (last >= 0 && i - last - 1 <= most) flags.fill(true, last, i);
    last = i;
  });
  return flags;
}
/** The parts of a line that carry the flag. */
function runs(line, flags) {
  const found = [];
  let run = [];
  for (let i = 0; i <= line.length; i++) {
    if (i < line.length && flags[i]) run.push(line[i]);
    else {
      if (run.length > 1) found.push(run);
      run = [];
    }
  }
  return found;
}

for (const [name, { yaw, pitch, deep, span }] of Object.entries(VIEWS)) {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const scale = (name === "wide" ? 27 : 17) * FINER; // dots per meter, from the size it has on most screens
  const [wide, high] = [Math.ceil((span.wide + 8) * scale), Math.ceil((span.high + 8) * scale)];
  const eye = [PIVOT[0] + (cp * sy) / deep, PIVOT[1] + sp / deep, PIVOT[2] + (cp * cy) / deep];
  // the same sums as in the shader (components/pages/house/wire.js), but [x, y, how near]
  const onPaper = (point) => {
    const p = minus(point, PIVOT);
    const z = p[0] * sy + p[2] * cy;
    const near = p[1] * sp + z * cp;
    const size = scale / (1 - deep * near);
    return [wide / 2 + (p[0] * cy - p[2] * sy) * size, high / 2 - (p[1] * cp - z * sp) * size, near];
  };

  // how near the first thing is behind every dot
  const nearest = new Float32Array(wide * high).fill(-1e9);
  for (const { points, index, end } of parts) {
    const paper = points.map(onPaper);
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((i) => points[index[t + i]]);
      if (Math.min(a[1], b[1], c[1]) > end) continue;
      const [A, B, C] = [0, 1, 2].map((i) => paper[index[t + i]]);
      const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (Math.abs(area) < 1e-6) continue;
      const range = (k, size) => [Math.max(0, Math.ceil(Math.min(A[k], B[k], C[k]))), Math.min(size - 1, Math.max(A[k], B[k], C[k]))];
      const [[left, right], [top, bottom]] = [range(0, wide), range(1, high)];
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const v = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / area;
          const w = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / area;
          const u = 1 - v - w;
          if (Math.min(u, v, w) < -1e-4 || u * a[1] + v * b[1] + w * c[1] > end) continue;
          const near = u * A[2] + v * B[2] + w * C[2];
          if (near > nearest[y * wide + x]) nearest[y * wide + x] = near;
        }
      }
    }
  }
  const isSeen = (point) => {
    const [x, y, near] = onPaper(point);
    const [col, row] = [Math.round(x), Math.round(y)];
    if (col < 1 || row < 1 || col > wide - 2 || row > high - 2) return false;
    let free = 0;
    for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) if (nearest[(row + dy) * wide + col + dx] <= near + 0.04) free++;
    return free >= 3;
  };

  const seen = [];
  for (const part of parts) {
    for (const line of linesOf(part, eye)) {
      if (line.every(isOnRoof)) continue;
      const fine = [line[0]];
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]].map(onPaper);
        const count = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / DOT));
        for (let n = 1; n <= count; n++) fine.push(mix(line[i - 1], line[i], n / count));
      }
      for (const run of runs(fine, bridge(fine.map(isSeen), (3 * FINER) / DOT))) seen.push({ ...part, line: run });
    }
  }

  // a line that would run in the ink of another one is left out
  const WAYS = 6;
  const inks = { normal: { size: 2.4 * FINER, cells: new Set() }, fine: { size: 1.1 * FINER, cells: new Set() } };
  const cellsOf = (line, { size }) =>
    line.map((_, i) => {
      const at = Math.min(i, line.length - 2);
      const [a, b] = [onPaper(line[at]), onPaper(line[at + 1])];
      const way = Math.floor(((Math.atan2(b[1] - a[1], b[0] - a[0]) / Math.PI + 2) % 1) * WAYS) % WAYS;
      return [Math.floor(a[0] / size), Math.floor(a[1] / size), way];
    });
  const isTaken = ([x, y, way], { cells }) => {
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]])
      for (const turn of [-1, 0, 1]) if (cells.has(`${x + dx},${y + dy},${(way + turn + WAYS) % WAYS}`)) return true;
    return false;
  };
  const sizeOf = (line) => ((line.length - 1) * DOT) / FINER; // about, in pixels of the page
  const kept = [];
  for (const { line, isFine, whose } of seen.sort((a, b) => b.line.length - a.line.length)) {
    const shortest = isFine ? 3.2 : 6;
    if (sizeOf(line) < shortest) continue;
    const ink = isFine ? inks.fine : inks.normal;
    const cells = cellsOf(line, ink);
    const free = cells.map((cell) => !isTaken(cell, ink));
    const share = free.filter(Boolean).length / free.length;
    if (share < 0.33) continue;
    if (share > 0.75) free.fill(true);
    else bridge(free, (9 * FINER) / DOT);
    for (const run of runs(line, free)) if (sizeOf(run) >= shortest) kept.push({ whose, line: simpler(run, 0.012) });
    for (const cell of cells) ink.cells.add(cell.join());
    if (isFine) for (const cell of cellsOf(line, inks.normal)) inks.normal.cells.add(cell.join());
  }

  kept.sort((a, b) => lengthOf(b.line) - lengthOf(a.line));
  const numbers = kept.flatMap(({ whose, line }) => [line.length, whose, ...line.flat().map((v) => Math.round(v / STEP))]);
  fs.writeFileSync(path.join(ROOT, `public/models/map-${name}.bin`), new Uint8Array(Int16Array.from(numbers).buffer));
  console.log(`${name}: ${kept.length} lines, ${numbers.length * 2} bytes`);
}
