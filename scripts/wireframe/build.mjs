// The house as a handful of lines, for the pages around it (src/components/pages/house):
// takes the shapes the site already serves and keeps only their folds and outlines.
//
//   cd scripts/lighting && npm install && cd ../..      (its packages are used here too)
//   node scripts/wireframe/build.mjs
//
// Writes public/models/wire.bin: 16 bit whole numbers, half a centimeter each.
//   [how many points, x, y, z, x, y, z, ...] for every line, the longest lines first.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const { resolve } = createRequire(path.join(ROOT, "scripts/lighting/package.json"));
const bring = async (name) => import(pathToFileURL(resolve(name)));
const { NodeIO } = await bring("@gltf-transform/core");
const { ALL_EXTENSIONS } = await bring("@gltf-transform/extensions");
const draco = (await bring("draco3dgltf")).default;

const STEP = 0.005; // meters in one whole number
const LEAVES = /plant|PLANTER|LIVISTONA|CEREUS|shade|^Sketchfab|leaves/i; // a cloud of dots, not a drawing
const SOFT = /WireTrim|BedCloth|Mattress|LIVISTONA|CEREUS|PLANTER/i; // cloth and cables have no edges

// where the car stands, as in src/components/portfolio3d (it has its own axes)
const CAR = { x: -9.3, z: 24.3, floor: -1.021, meter: 2.5, lift: 0.044 };
const parked = ([x, y, z]) => [CAR.x - z * CAR.meter, CAR.floor + (y + CAR.lift) * CAR.meter, CAR.z + x * CAR.meter];

// angle: a fold sharper than this is drawn, shortest: a line has to be this long, off: how far a
// line may leave the real edge to save points
const RULES = {
  pontiac: { angle: 36, shortest: 1.25, off: 0.035, weld: 0.004 },
  bicycle: { angle: 50, shortest: 1.1, off: 0.05, weld: 0.002 },
  walls: { angle: 34, shortest: 1.2, off: 0.045, weld: 0.004 },
  things: { angle: 34, shortest: 0.8, off: 0.045, weld: 0.004 },
};

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "draco3d.decoder": await draco.createDecoderModule() });

/** Only the shapes: the pictures on them are other files. */
async function load(name) {
  const json = JSON.parse(fs.readFileSync(path.join(ROOT, `public/models/${name}.json`)));
  json.buffers[0].uri = "shapes.bin";
  delete json.textures;
  delete json.images;
  delete json.samplers;
  json.materials = (json.materials ?? []).map((material) => ({ name: material.name }));
  json.extensionsUsed = json.extensionsRequired = ["KHR_draco_mesh_compression"];
  const shapes = new Uint8Array(fs.readFileSync(path.join(ROOT, `public/models/${name}.bin`)));
  return io.readJSON({ json, resources: { "shapes.bin": shapes } });
}

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const length = Math.hypot(...a) || 1;
  return a.map((v) => v / length);
};

const lines = [];

/** Finds the folds of one shape and ties them together into long lines. */
function draw(points, index, { angle, shortest, off, weld }) {
  // corners that lie on each other are one corner
  const known = new Map();
  const spots = [];
  const spotOf = points.map((point) => {
    const key = point.map((v) => Math.round(v / weld)).join();
    if (!known.has(key)) known.set(key, spots.push(point) - 1);
    return known.get(key);
  });

  const edges = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((i) => spotOf[index[t + i]]);
    if (a === b || b === c || a === c) continue;
    const [u, v] = [minus(spots[b], spots[a]), minus(spots[c], spots[a])];
    const across = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...across) < 1e-9) continue;
    const normal = unit(across);
    for (const [i, j] of [[a, b], [b, c], [c, a]]) {
      const key = i < j ? `${i}_${j}` : `${j}_${i}`;
      if (!edges.has(key)) edges.set(key, { i, j, normals: [] });
      edges.get(key).normals.push(normal);
    }
  }
  const cos = Math.cos((angle * Math.PI) / 180);
  const sharp = [...edges.values()].filter(
    ({ normals: [first, ...rest] }) => !rest.length || rest.some((normal) => Math.abs(dot(first, normal)) < cos),
  );

  const around = new Map(); // corner -> its edges
  sharp.forEach(({ i, j }, e) => {
    for (const spot of [i, j]) around.set(spot, [...(around.get(spot) ?? []), e]);
  });
  const length = ({ i, j }) => Math.hypot(...minus(spots[i], spots[j]));
  const used = new Set();
  // the longest edge starts, then the pen goes on as long as it does not have to turn sharply
  for (const start of sharp.map((_, e) => e).sort((a, b) => length(sharp[b]) - length(sharp[a]))) {
    if (used.has(start)) continue;
    used.add(start);
    const line = [sharp[start].i, sharp[start].j];
    for (const atEnd of [false, true]) {
      for (;;) {
        const [from, here] = atEnd ? line.slice(-2) : [line[1], line[0]];
        const ahead = unit(minus(spots[here], spots[from]));
        let best = null;
        let straightest = 0.72;
        for (const e of around.get(here)) {
          if (used.has(e)) continue;
          const next = sharp[e].i === here ? sharp[e].j : sharp[e].i;
          const straight = dot(ahead, unit(minus(spots[next], spots[here])));
          if (straight > straightest) [best, straightest] = [{ e, next }, straight];
        }
        if (!best) break;
        used.add(best.e);
        if (atEnd) line.push(best.next);
        else line.unshift(best.next);
      }
    }
    const path3d = line.map((spot) => spots[spot]);
    if (lengthOf(path3d) >= shortest) lines.push(simpler(path3d, off));
  }
}

const lengthOf = (line) => line.slice(1).reduce((sum, point, i) => sum + Math.hypot(...minus(point, line[i])), 0);

/** Leaves out every point that is not needed to stay within `off` (Ramer, Douglas, Peucker). */
function simpler(line, off) {
  if (line.length < 3) return line;
  const [a, b] = [line[0], line.at(-1)];
  const d = minus(b, a);
  let far = 0;
  let at = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const w = minus(line[i], a);
    const t = dot(d, d) ? Math.max(0, Math.min(1, dot(w, d) / dot(d, d))) : 0;
    const away = Math.hypot(...minus(w, d.map((v) => v * t)));
    if (away > far) [far, at] = [away, i];
  }
  if (far <= off) return [a, b];
  return [...simpler(line.slice(0, at + 1), off).slice(0, -1), ...simpler(line.slice(at), off)];
}

for (const name of ["house", "rooms", "bicycle", "pontiac"]) {
  const document = await load(name);
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || LEAVES.test(node.getName())) continue;
    const m = node.getWorldMatrix();
    const points = [];
    const index = [];
    for (const part of mesh.listPrimitives()) {
      if (SOFT.test(part.getMaterial()?.getName() ?? "")) continue;
      const position = part.getAttribute("POSITION");
      const first = points.length;
      for (let i = 0; i < position.getCount(); i++) {
        const v = position.getElement(i, []);
        const world = [0, 1, 2].map((k) => m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]);
        points.push(name === "pontiac" ? parked(world) : world);
      }
      const triangles = part.getIndices();
      for (let i = 0; i < triangles.getCount(); i++) index.push(first + triangles.getScalar(i));
    }
    if (!index.length) continue;
    const size = Math.max(...[0, 1, 2].map((k) => {
      const along = points.map((point) => point[k]);
      return along.reduce((a, b) => Math.max(a, b)) - along.reduce((a, b) => Math.min(a, b));
    }));
    draw(points, index, RULES[name] ?? (size > 5 ? RULES.walls : RULES.things));
  }
}

// a panel has two sides, and both draw the same line: once is enough
const seen = new Set();
const kept = [];
for (const line of lines) {
  let run = [line[0]];
  const finish = () => run.length > 1 && kept.push(run);
  for (let i = 1; i < line.length; i++) {
    const key = [line[i - 1], line[i]].map((point) => point.map((v) => Math.round(v / 0.12)).join()).sort().join("|");
    if (seen.has(key)) {
      finish();
      run = [line[i]];
    } else {
      seen.add(key);
      run.push(line[i]);
    }
  }
  finish();
}
kept.sort((a, b) => lengthOf(b) - lengthOf(a));
const numbers = kept.flatMap((line) => [line.length, ...line.flat().map((v) => Math.round(v / STEP))]);
fs.writeFileSync(path.join(ROOT, "public/models/wire.bin"), new Uint8Array(Int16Array.from(numbers).buffer));
console.log(`${kept.length} lines, ${kept.reduce((sum, line) => sum + line.length - 1, 0)} pieces, ${numbers.length * 2} bytes`);
