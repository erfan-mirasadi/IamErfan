#!/usr/bin/env node
/**
 * Makes the car light enough for the web:
 * 1. fewer triangles, where nobody can tell (less than a quarter of a millimeter off)
 * 2. nothing that no line of sight from the camera path reaches: its rear, its right side
 * 3. how much of the sky and of the floor every point sees (soft shadows)
 *
 * Usage: node pack.mjs <work dir with pontiac.bin/json, gold.png and lamps.png> <repo root>
 * Writes public/models/pontiac.{json,bin}, public/textures/pontiac-{gold,lamps}.webp and
 * src/components/portfolio3d/scene/car/pontiac.data.json
 *
 * With --wheels the work dir only holds the wheels (wheels.mjs): they replace those of the car that is
 * in the repo already, everything else on it stays as it is. With --model it holds the body an artist
 * built (model.py): its paint brings a picture of its seams and soft shadows along (body.png) and stays
 * as it is. Of the car in the repo the cabin stays, the artist's is empty, and the picture of the headlights.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { KHRDracoMeshCompression } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from "three";
import { MeshBVH, SAH } from "three-mesh-bvh";
import { STEER, TIRE } from "../../src/components/portfolio3d/scene/car/place.js";

const [work, repo, only] = process.argv.slice(2);
const onlyWheels = only === "--wheels";
const onlyModel = only === "--model";
const plan = JSON.parse(readFileSync(join(work, "pontiac.json")));
const raw = readFileSync(join(work, "pontiac.bin"));

// the number every material has in the shader (scene/car/carShader.js), and how many millimeters
// its shape may move. 0: built with as few triangles as it needs, all of them stay
const KINDS = {
  paint: [0, 0.24], nose: [0, 0], chrome: [4, 0], stripe: [6, 0], bezel: [6, 0], satin: [1, 0.6], black: [2, 1.2], bucket: [3, 0.5], mesh: [3, 0.15], steel: [4, 0.35], rim: [5, 0.4],
  line: [6, 0.3], rubber: [7, 1.3], red: [8, 0], amber: [9, 0.4], cabin: [10, 8], glass: [11, 0.5], lens: [12, 0.3],
};
const GROUND = -44; // millimeters: the floor under the tires
// where the camera stands and flies, in millimeters of the car: [from, to], every one with its freedom
const EYES = [
  [[2400, 300, -1500], [6100, 1300, 300], 60], // the opening, wide screens and phones
  [[1000, 550, -1150], [2500, 1100, -650], 30], // past the corner
  [[-4600, 720, -2500], [1000, 1250, -1250], 34], // along its left side
];

let state = 11;
const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
const eyes = EYES.flatMap(([a, b, count]) => Array.from({ length: count }, () => new Vector3(...a.map((v, i) => v + (b[i] - v) * random()))));

await MeshoptSimplifier.ready;
/** Points at the same place that look the same way become one, so whole surfaces can be simplified. */
function weld(position, normal, index) {
  const cells = new Map();
  const goes = new Uint32Array(position.length / 3);
  for (let v = 0; v < goes.length; v++) {
    const at = [0, 1, 2].map((k) => Math.round(position[v * 3 + k] / 0.08));
    const key = at.join();
    const here = cells.get(key) ?? [];
    const same = here.find((o) => [0, 1, 2].reduce((sum, k) => sum + normal[o * 3 + k] * normal[v * 3 + k], 0) > 0.97);
    goes[v] = same ?? v;
    if (same === undefined) cells.set(key, [...here, v]);
  }
  const out = [];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [goes[index[t]], goes[index[t + 1]], goes[index[t + 2]]];
    if (a !== b && b !== c && c !== a) out.push(a, b, c);
  }
  return new Uint32Array(out);
}

/**
 * The simplifier counts with small numbers: on a whole car it can't see fractions of a millimeter.
 * So it gets one slice after the other. The points between two slices stay where they are.
 */
const SLICE = 600;
function simplify(position, normal, index, error, light, shift) {
  const slices = new Map();
  const owner = new Int32Array(position.length / 3).fill(-1000);
  const shared = new Uint8Array(position.length / 3);
  for (let t = 0; t < index.length; t += 3) {
    const middle = (position[index[t] * 3] + position[index[t + 1] * 3] + position[index[t + 2] * 3]) / 3;
    const slice = Math.floor((middle + shift) / SLICE) * 2 + (position[index[t] * 3 + 2] > 0 ? 1 : 0);
    if (!slices.has(slice)) slices.set(slice, []);
    for (let k = 0; k < 3; k++) {
      const v = index[t + k];
      if (owner[v] !== -1000 && owner[v] !== slice) shared[v] = 1;
      owner[v] = slice;
      slices.get(slice).push(v);
    }
  }
  const out = [];
  for (const list of slices.values()) {
    const back = [];
    const to = new Map();
    const own = Uint32Array.from(list, (v) => {
      if (!to.has(v)) to.set(v, back.push(v) - 1);
      return to.get(v);
    });
    const middle = [0, 1, 2].map((k) => back.reduce((sum, v) => sum + position[v * 3 + k], 0) / back.length);
    const at = Float32Array.from({ length: back.length * 3 }, (_, i) => position[back[Math.floor(i / 3)] * 3 + (i % 3)] - middle[i % 3]);
    const way = Float32Array.from({ length: back.length * 3 }, (_, i) => normal[back[Math.floor(i / 3)] * 3 + (i % 3)]);
    const scale = MeshoptSimplifier.getScale(at, 3);
    const [fewer] = MeshoptSimplifier.simplifyWithAttributes(own, at, 3, way, 3, [light, light, light], Uint8Array.from(back, (v) => shared[v]), 0, error / scale, []);
    for (const v of fewer) out.push(back[v]);
  }
  return new Uint32Array(out);
}

const parts = Object.entries(plan).map(([name, { points, triangles, at, across, mapped }]) => {
  const floats = (from) => new Float32Array(raw.buffer.slice(raw.byteOffset + from, raw.byteOffset + from + points * 12));
  const position = floats(at);
  const normal = floats(at + points * 12);
  const from = raw.byteOffset + at + points * 24;
  const index = new Uint32Array(raw.buffer.slice(from, from + triangles * 12));
  const [kind, error] = KINDS[name];
  // where every point lies in the picture of the paint
  const uv = mapped ? new Float32Array(raw.buffer.slice(from + triangles * 12, from + triangles * 12 + points * 8)) : undefined;
  if (uv) return { name, kind, position, normal, index, uv };
  if (!error) {
    // the gold lines know how far across every point is
    const side = across ? new Float32Array(raw.buffer.slice(from + triangles * 12, from + triangles * 12 + points * 4)) : undefined;
    return { name, kind, position, normal, index, side };
  }
  let fewer = weld(position, normal, index);
  for (const shift of [0, SLICE / 2, SLICE / 4]) fewer = simplify(position, normal, fewer, error, name === "paint" ? 0.03 : 0.004, shift);
  return { name, kind, position, normal, index: fewer };
});

const io = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({
  "draco3d.encoder": await draco3d.createEncoderModule(),
  "draco3d.decoder": await draco3d.createDecoderModule(),
});

// ---------- the finished car: without its wheels, or only its cabin ----------
// the metal that is this near to an axle and stands outside, on the side one sees. Its tires stay
const WHEEL = { front: [0, 307.5], rear: [-2760.5, 312.5], reach: 240, from: -430, kinds: [2, 4, 5] };
const CABIN = 10;
if (onlyWheels || onlyModel) {
  const json = JSON.parse(readFileSync(join(repo, "public/models/pontiac.json")));
  const file = await io.readJSON({ json, resources: { "pontiac.bin": new Uint8Array(readFileSync(join(repo, "public/models/pontiac.bin"))) } });
  for (const node of file.getRoot().listNodes()) {
    const group = node.getName().replace("pontiac-", "");
    const piece = node.getMesh().listPrimitives()[0];
    const array = (name) => piece.getAttribute(name).getArray();
    const position = Float32Array.from(array("POSITION"), (v) => v * 1000);
    const [normal, light] = [Float32Array.from(array("NORMAL")), Uint8Array.from(array("COLOR_0"))];
    const uv = piece.getAttribute("TEXCOORD_0") && Float32Array.from(array("TEXCOORD_0"));
    const kind = (v) => Math.round(light[v * 4 + 2] / 20);
    const leaves = Array.from({ length: position.length / 3 }, (_, v) => {
      if (onlyModel) return kind(v) !== CABIN;
      const [x, y, z] = position.subarray(v * 3, v * 3 + 3);
      const front = x > -1400;
      const axle = front ? WHEEL.front : WHEEL.rear;
      const ahead = front ? x * Math.cos(STEER) + (z + TIRE.pin * 1000) * Math.sin(STEER) : x - axle[0];
      return Math.hypot(ahead, y - axle[1]) < WHEEL.reach && z < WHEEL.from && WHEEL.kinds.includes(kind(v));
    });
    const index = [];
    const gone = {};
    const all = piece.getIndices().getArray();
    for (let t = 0; t < all.length; t += 3)
      if (!(leaves[all[t]] && leaves[all[t + 1]] && leaves[all[t + 2]])) index.push(all[t], all[t + 1], all[t + 2]);
      else gone[kind(all[t])] = (gone[kind(all[t])] ?? 0) + 1;
    if (group === "body") console.log("left behind, triangles of every material:", gone);
    if (index.length) parts.push({ name: group, finished: true, position, normal, light, uv, index: new Uint32Array(index) });
  }
}

// ---------- lines of sight ----------
const corners = parts.reduce((sum, part) => sum + part.index.length, 0);
const soup = new Float32Array(corners * 3);
const owner = [];
let fill = 0;
for (const part of parts)
  for (let i = 0; i < part.index.length; i++) {
    const v = part.index[i] * 3;
    soup[fill++] = part.position[v];
    soup[fill++] = part.position[v + 1];
    soup[fill++] = part.position[v + 2];
    if (i % 3 === 0) owner.push(part);
  }
const treeOf = (keep) => {
  const faces = owner.flatMap((part, t) => (keep(part) ? [3 * t, 3 * t + 1, 3 * t + 2] : []));
  const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(soup, 3));
  geometry.setIndex(new BufferAttribute(new Uint32Array(faces), 1));
  return new MeshBVH(geometry, { indirect: true, strategy: SAH });
};
const solid = treeOf(({ name }) => name !== "glass" && name !== "lens");
// what lies flat on the paint would darken the few points below it, and with them all that is around
const shading = treeOf(({ name }) => !["glass", "lens", "chrome", "red", "stripe", "line"].includes(name));

const ray = new Ray();
const [a, b, c, middle, face, spot] = Array.from({ length: 6 }, () => new Vector3());
for (const part of parts) {
  const { position, index } = part;
  if (part.finished) {
    part.kept = index;
    continue;
  }
  const seen = [];
  const near = new Uint8Array(position.length / 3); // its points, so the neighbours of a seen triangle stay too
  for (let t = 0; t < index.length; t += 3) {
    [a, b, c].forEach((corner, k) => corner.fromArray(position, index[t + k] * 3));
    middle.copy(a).add(b).add(c).divideScalar(3);
    face.copy(b).sub(a).cross(c.sub(a)).normalize();
    c.fromArray(position, index[t + 2] * 3);
    const size = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
    const spots = [middle];
    if (size > 14) for (const corner of [a, b, c]) spots.push(corner.lerp(middle, 0.25));
    // a big one may only show a corner next to something in front of it
    if (size > 60) for (let i = 0; i <= 6; i++) for (let j = 0; i + j <= 6; j++) {
      const [u, v] = [0.02 + (i / 6) * 0.94, 0.02 + (j / 6) * 0.94];
      const w = 1 - u - v;
      const at = new Vector3();
      [w, u, v].forEach((much, k) => { for (let n = 0; n < 3; n++) at.setComponent(n, at.getComponent(n) + much * position[index[t + k] * 3 + n]); });
      spots.push(at);
    }
    const open = eyes.some((eye) =>
      spots.some((at) => {
        ray.direction.copy(eye).sub(at);
        const far = ray.direction.length();
        ray.direction.divideScalar(far);
        if (face.dot(ray.direction) < 0.004 && part.name !== "glass") return false;
        ray.origin.copy(at).addScaledVector(ray.direction, 0.6);
        return !solid.raycastFirst(ray, DoubleSide, 0, far);
      }),
    );
    if (open) {
      seen.push(t);
      near[index[t]] = near[index[t + 1]] = near[index[t + 2]] = 1;
    }
  }
  const kept = [];
  let shown = 0;
  for (let t = 0; t < index.length; t += 3) {
    if (seen[shown] === t) shown++;
    else if (!(near[index[t]] || near[index[t + 1]] || near[index[t + 2]])) continue;
    kept.push(index[t], index[t + 1], index[t + 2]);
  }
  part.kept = new Uint32Array(kept);
}

// ---------- soft shadows: red = the sky above, green = what comes back from the floor ----------
const RAYS = 96;
const spread = Array.from({ length: RAYS }, (_, i) => {
  const z = 1 - (2 * (i + 0.5)) / RAYS;
  const turn = i * 2.399963;
  const r = Math.sqrt(1 - z * z);
  return new Vector3(r * Math.cos(turn), z, r * Math.sin(turn));
});
const light = (position, normal, count) => {
  const out = new Uint8Array(count * 4);
  for (let v = 0; v < count; v++) {
    spot.fromArray(normal, v * 3).normalize();
    ray.origin.fromArray(position, v * 3).addScaledVector(spot, 1.6);
    let [sky, skyAll, floor, floorAll] = [0, 0, 0, 0];
    for (const way of spread) {
      const facing = way.dot(spot);
      if (facing <= 0.02) continue;
      ray.direction.copy(way);
      const hit = shading.raycastFirst(ray, DoubleSide, 0, 2600);
      // something far away only takes a part of the light
      const open = hit ? Math.min(hit.distance / 2600, 1) ** 1.5 * 0.6 : 1;
      if (way.y > 0) {
        sky += facing * open;
        skyAll += facing;
      } else {
        // the floor under the car lies in the dark
        const t = (GROUND - ray.origin.y) / way.y;
        const [x, z] = [ray.origin.x + way.x * t, ray.origin.z + way.z * t];
        const outside = Math.max(-3100 - x, x - 1050, Math.abs(z) - 860, -420);
        floor += facing * open * Math.min(Math.max((outside + 320) / 900, 0.02), 1);
        floorAll += facing;
      }
    }
    out[v * 4] = 255 * Math.sqrt(skyAll ? sky / (skyAll + floorAll) : 0);
    out[v * 4 + 1] = 255 * Math.sqrt(floorAll ? floor / (skyAll + floorAll) : 0);
    out[v * 4 + 3] = 255;
  }
  return out;
};

// ---------- the file ----------
const document = new Document();
const buffer = document.createBuffer();
const scene = document.createScene("Pontiac");
const groups = { body: [], glass: [], lens: [] };
for (const part of parts) {
  // only the points that are left
  const order = MeshoptSimplifier.compactMesh(part.kept);
  const [remap, count] = order;
  const pick = (from, size = 3) => {
    const to = new from.constructor(count * size);
    remap.forEach((v, i) => {
      if (v !== 0xffffffff) for (let k = 0; k < size; k++) to[v * size + k] = from[i * size + k];
    });
    return to;
  };
  const [position, normal] = [pick(part.position), pick(part.normal)];
  if (part.side) part.side = pick(part.side, 1);
  (groups[part.name] ?? groups.body).push({ ...part, position, normal, uv: part.uv && pick(part.uv, 2), light: part.finished ? pick(part.light, 4) : light(position, normal, count), index: part.kept, count });
  console.log(part.name.padEnd(8), String(part.index.length / 3).padStart(7), "->", part.kept.length / 3, "triangles", count, "points");
}
for (const [name, list] of Object.entries(groups)) {
  const count = list.reduce((sum, part) => sum + part.count, 0);
  const [position, normal, color, index] = [new Float32Array(count * 3), new Float32Array(count * 3), new Uint8Array(count * 4), []];
  const uv = list.some((part) => part.uv) && new Float32Array(count * 2);
  let first = 0;
  for (const part of list) {
    position.set(part.position.map((v) => v / 1000), first * 3); // meters
    normal.set(part.normal, first * 3);
    color.set(part.light, first * 4);
    if (part.uv) uv.set(part.uv, first * 2);
    if (!part.finished) for (let i = 0; i < part.count; i++) color[(first + i) * 4 + 2] = part.kind * 20;
    if (part.side) part.side.forEach((v, i) => (color[(first + i) * 4 + 3] = v * 204));
    for (const v of part.index) index.push(v + first);
    first += part.count;
  }
  const accessor = (type, array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const primitive = document
    .createPrimitive()
    .setIndices(accessor("SCALAR", new Uint32Array(index)))
    .setAttribute("POSITION", accessor("VEC3", position))
    .setAttribute("NORMAL", accessor("VEC3", normal))
    .setAttribute("COLOR_0", accessor("VEC4", color).setNormalized(true));
  if (uv) primitive.setAttribute("TEXCOORD_0", accessor("VEC2", uv));
  scene.addChild(document.createNode(`pontiac-${name}`).setMesh(document.createMesh(name).addPrimitive(primitive)));
}
document.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({
  method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER,
  encodeSpeed: 0,
  decodeSpeed: 3,
  quantizationBits: { POSITION: 14, NORMAL: 11, COLOR: 6, TEX_COORD: 12 },
});
const { json, resources } = await io.writeJSON(document, { basename: "pontiac" });
const [geometry] = Object.values(resources);
json.buffers[0].uri = "pontiac.bin";
const description = JSON.stringify(json);
writeFileSync(join(repo, "public/models/pontiac.json"), description);
writeFileSync(join(repo, "public/models/pontiac.bin"), geometry);

const save = async (picture, path, kept = onlyWheels) => {
  if (!kept) writeFileSync(path, await picture());
  return readFileSync(path);
};
// the gold on top: distances, so it may be small and stays sharp
const gold = await save(
  () => sharp(join(work, "gold.png")).greyscale().resize(720, 900, { kernel: "mitchell" }).webp({ quality: 82, smartSubsample: false }).toBuffer(),
  join(repo, "public/textures/pontiac-gold.webp"),
);
// the headlights (lamps.py)
const lamps = await save(() => sharp(join(work, "lamps.png")).webp({ quality: 80, effort: 6 }).toBuffer(), join(repo, "public/textures/pontiac-lamps.webp"), onlyWheels || onlyModel);
// the seams between the panels of the body and the soft shadows in its folds (model.py)
const body = await save(() => sharp(join(work, "body.png")).greyscale().webp({ quality: 80, effort: 6 }).toBuffer(), join(repo, "public/textures/pontiac-body.webp"), !onlyModel);

const hash = createHash("sha1").update(description).update(geometry).update(gold).update(lamps).update(body).digest("hex").slice(0, 10);
mkdirSync(join(repo, "src/components/portfolio3d/scene/car"), { recursive: true });
writeFileSync(join(repo, "src/components/portfolio3d/scene/car/pontiac.data.json"), JSON.stringify({ version: hash, bytes: geometry.length }));
console.log(`pontiac.bin ${(geometry.length / 1024).toFixed(0)} KB, gold ${(gold.length / 1024).toFixed(0)} KB`);
