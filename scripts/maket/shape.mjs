// The house for its miniature: the real models, cut open a little above the floor so one looks into the
// rooms, as plain numbers that Blender can read.
//
// Usage: node scripts/maket/shape.mjs <work folder>, then maket.py and pack.mjs with the same folder
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { MAKET, PIVOT } from "../../src/components/blueprint/map/views.mjs";
import { load, shapeOf } from "../wireframe/shapes.mjs";
import { BOARDS, CAR_MOVED, yardThings } from "./yard.mjs";

const work = process.argv[2];
fs.mkdirSync(work, { recursive: true });

const LOW = 0.75; // meters: everything ends here ...
const HIGH = 3.6; // ... but what a room is known by
const TALL = /^(Project_|Monitor_|Plants|LIVISTONA|PLANTER|Bike|tar|setar|speaker|Books?|Blender|BodyBulding)/;
const TALL_TOO = /\.(002|018|021|031|126|541|1256|2570|2635|16617|17756|18951|001)$/;
const CLUTTER =
  /^(shade|Sketchfab|tablo)|\.(005|013|413|418|765|766|773|793|2136|2877|2879|2898|16430|19480|19483|19490|19494|19497|19503|19509|19523|19535|19541|16370|16371|16414|16418|758|2847|2861|19000|19568)$/;
const WALLS = /\.(015|647|649|650|654|655|656|657|659|661|663|664|665|666|646|658|835|022|008|803)$/;
const RING = /\.(649|650)$/; // around the round window

/** The triangles of a shape that are below `end`, with those on the edge cut. */
function cutAt(points, index, end) {
  const all = points.slice();
  const kept = [];
  const between = (a, b) => {
    const t = (end - all[a][1]) / (all[b][1] - all[a][1]);
    return all.push(all[a].map((v, k) => v + (all[b][k] - v) * t)) - 1;
  };
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t], index[t + 1], index[t + 2]];
    const over = corners.map((i) => all[i][1] > end);
    if (over.every(Boolean)) continue;
    const left = [];
    for (let k = 0; k < 3; k++) {
      const next = (k + 1) % 3;
      if (!over[k]) left.push(corners[k]);
      if (over[k] !== over[next]) left.push(between(corners[k], corners[next]));
    }
    for (let k = 1; k < left.length - 1; k++) kept.push(left[0], left[k], left[k + 1]);
  }
  const places = new Map();
  const used = [];
  const triangles = kept.map((i) => {
    if (!places.has(i)) places.set(i, used.push(all[i]) - 1);
    return places.get(i);
  });
  return { used, triangles };
}

const parts = [];
const floats = [];
const ints = [];
function keep(part, points, index) {
  parts.push({ ...part, points: [floats.length / 3, points.length], index: [ints.length, index.length] });
  for (const point of points) floats.push(...point);
  for (const i of index) ints.push(i);
}

const potted = {};
for (const file of ["house", "rooms", "bicycle", "pontiac"]) {
  for (const node of (await load(file)).getRoot().listNodes()) {
    const name = node.getName();
    if (!node.getMesh() || CLUTTER.test(name)) continue;
    const { points, index } = shapeOf(file, node);
    if (/^(LIVISTONA|PLANTER)/.test(name)) potted[name.split("_")[0]] = { points, index };
    const ring = RING.test(name);
    if (!ring && (file === "house" || file === "rooms") && WALLS.test(name)) continue; // maket.py builds clean ones
    const end = file === "pontiac" || ring || TALL.test(name) || TALL_TOO.test(name) ? HIGH : LOW;
    const { used, triangles } = cutAt(points, index, end);
    if (!triangles.length) continue;
    const materials = node.getMesh().listPrimitives().map((primitive) => primitive.getMaterial()?.getName());
    keep({ name, file, ring, materials }, file === "pontiac" ? used.map(([x, y, z]) => [x + CAR_MOVED, y, z]) : used, triangles);
  }
}
for (const [name, { points, index }] of Object.entries(yardThings(potted.LIVISTONA, potted.PLANTER)))
  keep({ name, file: "yard", ring: false, materials: [] }, points, index);

fs.writeFileSync(path.join(work, "points.f32"), Buffer.from(new Float32Array(floats).buffer));
fs.writeFileSync(path.join(work, "index.u32"), Buffer.from(new Uint32Array(ints).buffer));
fs.writeFileSync(path.join(work, "parts.json"), JSON.stringify({ parts, views: MAKET, pivot: PIVOT, boards: BOARDS, carMoved: CAR_MOVED }));
// the bird of the drawing, maket.py lays it on the hood
const bird = JSON.parse(fs.readFileSync("src/components/blueprint/eagle.json")).full;
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1280" viewBox="7 380 40 32"><path fill="#fff" fill-rule="evenodd" d="${bird}"/></svg>`))
  .png()
  .toFile(path.join(work, "eagle.png"));
console.log(`${parts.length} parts, ${ints.length / 3} triangles`);
