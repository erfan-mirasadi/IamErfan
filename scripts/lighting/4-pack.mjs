#!/usr/bin/env node
/**
 * Step 4 of the light bake (see README.md): mixes the baked lights into the two layers the
 * site uses and writes the files it downloads.
 *
 * Usage: node 4-pack.mjs <work dir> <sky.hdr> <repo root>
 * Writes scripts/lighting/house.glb (for step 5), public/textures/{light,room,sky}-*.webp and
 * src/components/portfolio3d/daylight/bakedLight.data.json
 */
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP, KHRDracoMeshCompression } from "@gltf-transform/extensions";
import { dedup, prune } from "@gltf-transform/functions";
import draco3d from "draco3dgltf";
import sharp from "sharp";
import { FloatType, Matrix3, Matrix4, Vector3 } from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { createLightAround, INSIDE_OUT } from "./lost-light.mjs";
import { openSea } from "./open-sea.mjs";

const [workDir, skyFile, repo] = process.argv.slice(2);
const layout = JSON.parse(readFileSync(join(workDir, "layout.json")));
const SIZE = layout.atlas;
const place = JSON.parse(readFileSync(new URL("scene.json", import.meta.url)));

// ---------- look ----------
// The round window is small, so a real camera (or eye) would open up a lot inside. The
// light gets that exposure here: the rooms are lifted, the terrace and the front wall not.
// `lift` < 1 also evens out the rooms: a corner ten times darker than the floor under the
// window stays darker, but not ten times. Nothing gets brighter than `most`, and nothing in
// the rooms falls below about `least`: an eye still sees something under a desk.
const LOOK = {
  room: { sky: 75, sun: 600, lift: 0.6, around: 0.6, most: 5, least: 0.18 },
  outside: { sky: 1, sun: 1.2 },
  lamps: { glow: 8, plant: [80, 110, 175], lift: 0.75, around: 0.45, most: 1.8, least: 0.14 },
  lampCasing: 0.4, // the parts of a lamp that don't glow sit right in its light: keep them calm
};
// stored light: 2^darkest .. 2^(darkest + stops), 8 bits
const DARKEST = -7;
const STOPS = 10;
const SKY_STOPS = 12; // the sky needs room for the setting sun
const VIEW_WIDTH = 512; // room reflections
const ROOM = place.room;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// 1 inside the house, 0 on the terrace side of the front wall
const insideAt = (z) => 1 - smooth(11.7, 12.15, z);

// ---------- baked data ----------
function readNpy(file) {
  const bytes = readFileSync(join(workDir, file));
  const headerLength = bytes.readUInt16LE(8);
  const header = bytes.subarray(10, 10 + headerLength).toString();
  const shape = header.match(/'shape': \(([^)]*)\)/)[1].split(",").map(Number).filter(Boolean);
  const start = 10 + headerLength;
  const body = bytes.buffer.slice(bytes.byteOffset + start, bytes.byteOffset + bytes.length);
  if (header.includes("<f4")) return { shape, data: new Float32Array(body) };
  const half = new Uint16Array(body);
  const data = new Float32Array(half.length);
  for (let i = 0; i < half.length; i++) {
    const h = half[i];
    const exponent = (h >> 10) & 31;
    const fraction = h & 1023;
    data[i] = (h & 0x8000 ? -1 : 1) * (exponent ? 2 ** (exponent - 15) * (1 + fraction / 1024) : 2 ** -24 * fraction);
  }
  return { shape, data };
}
const encode = (value, stops = STOPS) => {
  const stored = (Math.log2(Math.max(value, 0) + 2 ** DARKEST) - DARKEST) / stops;
  return Math.round(Math.min(1, Math.max(0, stored)) * 255);
};
const floats = (name) => {
  const bytes = readFileSync(join(workDir, name));
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
};
const integers = (name) => {
  const bytes = readFileSync(join(workDir, name));
  return new Uint32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
};
const LIGHTS = ["sky", "sun", "patch", "lamps", "plant"];
const load = (kind) => Object.fromEntries(LIGHTS.map((light) => [light, readNpy(`${light}-${kind}.npy`).data]));
const luminanceOf = (color) => 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
const SHADE = [1.12, 0.98, 0.84]; // the warm grey that is left in the darkest corners
const lifted = (color, { lift, around, most, least }, inside) => {
  const luminance = Math.max(luminanceOf(color), 1e-6);
  const wanted = around * (luminance / around) ** lift;
  const light = wanted / (1 + wanted / most);
  const rest = Math.hypot(light, least * inside) - light;
  return color.map((channel, k) => (Math.max(channel, 0) * light) / luminance + rest * SHADE[k]);
};
const LAMP = /^KB3D_CPI_EmissiveLightTrim/;
const calm = (color) => {
  const luminance = luminanceOf(color);
  return luminance > LOOK.lampCasing ? color.map((channel) => (channel * LOOK.lampCasing) / luminance) : color;
};
// A few panels in the back wall are open to the sky behind the house: a blue leak in a warm
// room. They get the light of the wall around them instead.
const BACK_WALL = { z: -13.85, day: [0.36, 0.31, 0.26], lamp: [0.3, 0.25, 0.2] };
function plugLeak(baked, at, z, d, l) {
  if (z > BACK_WALL.z) return;
  const sky = 0.2126 * baked.sky[at] + 0.7152 * baked.sky[at + 1] + 0.0722 * baked.sky[at + 2];
  const leak = smooth(0.015, 0.05, sky);
  for (let k = 0; k < 3; k++) {
    d[k] += (BACK_WALL.day[k] - d[k]) * leak;
    l[k] += (BACK_WALL.lamp[k] - l[k]) * leak;
  }
}
// The two layers of the site at one place. inside: 0 on the terrace .. 1 in the rooms
function mixDay(baked, at, inside) {
  const { room, outside } = LOOK;
  const within = lifted([0, 1, 2].map((k) => baked.sky[at + k] * room.sky + baked.patch[at + k] * room.sun), room, 1);
  return within.map((light, k) => {
    const open = baked.sky[at + k] * outside.sky + baked.sun[at + k] * outside.sun;
    return Math.max(0, open + (light - open) * inside);
  });
}
const mixLamps = (baked, at, inside) =>
  lifted([0, 1, 2].map((k) => baked.lamps[at + k] * LOOK.lamps.glow + baked.plant[at + k] * LOOK.lamps.plant[k]), LOOK.lamps, inside);

// ---------- lightmaps ----------
// how deep in the house every texel lies, from the triangle it belongs to (1-prepare)
const triangleOf = new Int32Array(integers("texel-triangle.bin").buffer);
const weightOf = floats("texel-weights.bin");
const cornersOf = integers("map-index.bin");
const placeInMap = floats("map-position.bin");
const normalInMap = floats("map-normal.bin");
function onSurface(values, texel) {
  const [u, v] = [weightOf[texel * 2], weightOf[texel * 2 + 1]];
  const [a, b, c] = [0, 1, 2].map((k) => cornersOf[triangleOf[texel] * 3 + k] * 3);
  return [0, 1, 2].map((k) => values[a + k] * u + values[b + k] * v + values[c + k] * (1 - u - v));
}

// Between the surfaces the atlas is empty. It is filled with soft averages of what is around:
// nothing foreign bleeds over an edge, and there is nothing left there to store.
function fillGaps(pixels, drawn) {
  const levels = [{ size: SIZE, color: Float32Array.from(pixels), weight: Float32Array.from(drawn) }];
  while (levels.at(-1).size > 1) {
    const fine = levels.at(-1);
    const size = fine.size / 2;
    const color = new Float32Array(size * size * 3);
    const weight = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const at = y * size + x;
        for (const from of [0, 1, fine.size, fine.size + 1].map((step) => y * 2 * fine.size + x * 2 + step)) {
          if (!fine.weight[from]) continue;
          weight[at]++;
          for (let k = 0; k < 3; k++) color[at * 3 + k] += fine.color[from * 3 + k];
        }
        if (weight[at]) for (let k = 0; k < 3; k++) color[at * 3 + k] /= weight[at];
      }
    }
    levels.push({ size, color, weight });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const { size, color, weight } = levels[l];
    const coarse = levels[l + 1];
    for (let at = 0; at < size * size; at++) {
      if (weight[at]) continue;
      // bilinear, or the blocks of the coarse level would show up as steps
      const fx = Math.min(coarse.size - 1, Math.max(0, ((at % size) - 0.5) / 2));
      const fy = Math.min(coarse.size - 1, Math.max(0, (Math.floor(at / size) - 0.5) / 2));
      const [x, y] = [Math.floor(fx), Math.floor(fy)];
      const [right, down] = [Math.min(x + 1, coarse.size - 1), Math.min(y + 1, coarse.size - 1)];
      for (let k = 0; k < 3; k++) {
        const value = (px, py) => coarse.color[(py * coarse.size + px) * 3 + k];
        const top = value(x, y) + (value(right, y) - value(x, y)) * (fx - x);
        const bottom = value(x, down) + (value(right, down) - value(x, down)) * (fx - x);
        color[at * 3 + k] = top + (bottom - top) * (fy - y);
      }
    }
  }
  levels[0].color.forEach((value, i) => {
    if (!drawn[Math.floor(i / 3)]) pixels[i] = Math.round(value);
  });
}

const maps = load("map-clean");
const names = Object.keys(JSON.parse(readFileSync(join(workDir, "materials.json"))));
const materialOf = integers("map-material.bin");
const onLamp = (texel) => LAMP.test(names[materialOf[triangleOf[texel]]]);
const day = Buffer.alloc(SIZE * SIZE * 3);
const lamp = Buffer.alloc(SIZE * SIZE * 3);
const sum = { day: 0, lamp: 0, count: 0 };
const drawn = new Uint8Array(SIZE * SIZE);
const lightAround = createLightAround();
const SAMPLE = 6; // every 6th texel both ways is plenty for the light around something
const LIT = 0.12;
const insideOut = []; // texels
const surfaceOfVertex = new Uint32Array(placeInMap.length / 3);
for (const { kind, id, first, count } of layout.surfaces) if (kind === "map") surfaceOfVertex.fill(id, first, first + count);
const isInsideOut = (texel) => INSIDE_OUT.has(layout.surfaces[surfaceOfVertex[cornersOf[triangleOf[texel] * 3]]].node);
for (let i = 0; i < SIZE * SIZE; i++) {
  if (maps.sky[i * 4 + 3] <= 0.5 || triangleOf[i] < 0) continue;
  drawn[i] = 1;
  const at = onSurface(placeInMap, i);
  const z = at[2];
  const room = insideAt(z);
  const d = mixDay(maps, i * 4, room);
  const l = onLamp(i) ? calm(mixLamps(maps, i * 4, room)) : mixLamps(maps, i * 4, room);
  plugLeak(maps, i * 4, z, d, l);
  if (isInsideOut(i)) insideOut.push(i);
  else if (room > 0.99 && !(i % SAMPLE) && !(Math.floor(i / SIZE) % SAMPLE)) {
    if (luminanceOf(d) > LOOK.room.least + LIT) lightAround.add(at, onSurface(normalInMap, i), d, l);
  }
  for (let k = 0; k < 3; k++) {
    day[i * 3 + k] = encode(d[k]);
    lamp[i * 3 + k] = encode(l[k]);
    if (room > 0.99) {
      const w = [0.2126, 0.7152, 0.0722][k];
      sum.day += Math.min(d[k], 2) * w;
      sum.lamp += Math.min(l[k], 2) * w;
      if (!k) sum.count++;
    }
  }
}
for (const i of insideOut) {
  const around = lightAround.at(onSurface(placeInMap, i), onSurface(normalInMap, i).map((n) => -n));
  if (!around) continue;
  for (let k = 0; k < 3; k++) {
    day[i * 3 + k] = encode(around.day[k]);
    lamp[i * 3 + k] = encode(around.lamp[k]);
  }
}
fillGaps(day, drawn);
fillGaps(lamp, drawn);
const raw = { width: SIZE, height: SIZE, channels: 3 };
const textures = join(repo, "public/textures");
await sharp(day, { raw }).webp({ quality: 86, smartSubsample: true, effort: 6 }).toFile(join(textures, "light-day.webp"));
// lamps are close and soft, half the size is plenty
await sharp(lamp, { raw }).resize(SIZE / 2, SIZE / 2, { kernel: "cubic" }).webp({ quality: 84, smartSubsample: true, effort: 6 }).toFile(join(textures, "light-lamps.webp"));

// ---------- room reflections ----------
const probes = load("probe");
const viewPixels = VIEW_WIDTH * (VIEW_WIDTH / 2);
const views = { day: Buffer.alloc(viewPixels * 3), lamps: Buffer.alloc(viewPixels * 3) };
for (let i = 0; i < viewPixels * 3; i += 3) {
  const d = mixDay(probes, i, 1);
  const l = mixLamps(probes, i, 1);
  for (let k = 0; k < 3; k++) {
    views.day[i + k] = encode(d[k]);
    views.lamps[i + k] = encode(l[k]);
  }
}
for (const [name, pixels] of Object.entries(views)) {
  await sharp(pixels, { raw: { width: VIEW_WIDTH, height: VIEW_WIDTH / 2, channels: 3 } })
    .webp({ quality: 90, smartSubsample: true, effort: 6 })
    .toFile(join(textures, `room-${name}.webp`));
}

// ---------- sky ----------
{
  const bytes = readFileSync(skyFile);
  const loader = new HDRLoader();
  loader.setDataType(FloatType);
  const sky = loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  const turn = Math.round((place.sky.turn / 360) * sky.width);
  const sea = openSea(sky);
  const pixels = Buffer.alloc(sea.length);
  for (let y = 0; y < sky.height; y++) {
    for (let x = 0; x < sky.width; x++) {
      const from = (y * sky.width + ((x - turn + sky.width) % sky.width)) * 3;
      for (let k = 0; k < 3; k++) pixels[(y * sky.width + x) * 3 + k] = encode(sea[from + k], SKY_STOPS);
    }
  }
  await sharp(pixels, { raw: { width: sky.width, height: sky.height, channels: 3 } })
    .webp({ quality: 95, smartSubsample: true, effort: 6 })
    .toFile(join(textures, "sky-day.webp"));
}

// ---------- model ----------
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco3d.createDecoderModule(),
  "draco3d.encoder": await draco3d.createEncoderModule(),
});
const doc = await io.read(join(workDir, "stage.glb"));
const root = doc.getRoot();
const buffer = root.listBuffers()[0];
const vertexLight = load("vertex-clean");
const placeOf = { map: floats("map-position.bin"), vertex: floats("vertex-position.bin") };
const normalOf = { map: floats("map-normal.bin"), vertex: floats("vertex-normal.bin") };

// the corners of triangles so big that one buried corner darkens a whole pane
const PANE = 0.05; // square metres
const SET_BACK = 0.6; // a pane sits a little deeper than the wall around it
function cornersOfPanes(prim) {
  const { first } = layout.surfaces[prim.getExtras().surface];
  const index = prim.getIndices().getArray();
  const place = (v) => Array.from(placeOf.vertex.slice((first + v) * 3, (first + v) * 3 + 3));
  const area = (a, b, c) => {
    const [u, v] = [b, c].map((corner) => place(corner).map((p, k) => p - place(a)[k]));
    return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  };
  const found = new Set();
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    if (area(a, b, c) > PANE) found.add(a).add(b).add(c);
  }
  return found;
}

const PORTAL = [-3.77, 1.91]; // the round window
const FRONT = 10.8; // just behind the front of the lower block

/** Divides the triangles that cross z (only those that `which` wants), so each piece belongs to
    one side only. */
function cutAlongZ(prim, first, z, which = () => true) {
  const added = new Map(); // edge -> the new corner on it
  const attributes = prim.listAttributes().map((accessor) => ({ accessor, size: accessor.getElementSize(), list: [...accessor.getArray()] }));
  const place = prim.cut?.place ?? [...placeOf.map.subarray(first * 3, (first + prim.getAttribute("POSITION").getCount()) * 3)];
  const side = prim.cut?.side ?? [...normalOf.map.subarray(first * 3, first * 3 + place.length)];
  const between = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!added.has(key)) {
      const t = (z - place[a * 3 + 2]) / (place[b * 3 + 2] - place[a * 3 + 2]);
      added.set(key, place.length / 3);
      for (const { list, size } of [...attributes, { list: place, size: 3 }, { list: side, size: 3 }]) {
        for (let k = 0; k < size; k++) list.push(list[a * size + k] * (1 - t) + list[b * size + k] * t);
      }
    }
    return added.get(key);
  };
  const index = prim.getIndices().getArray();
  const pieces = [];
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t], index[t + 1], index[t + 2]];
    const front = corners.map((v) => place[v * 3 + 2] > z);
    const alone = front.findIndex((f, i) => f !== front[(i + 1) % 3] && f !== front[(i + 2) % 3]);
    if (alone < 0 || !which(corners.map((v) => place.slice(v * 3, v * 3 + 3)), side.slice(corners[0] * 3, corners[0] * 3 + 3))) {
      pieces.push(...corners);
      continue;
    }
    const [a, b, c] = [0, 1, 2].map((k) => corners[(alone + k) % 3]);
    const [ab, ac] = [between(a, b), between(a, c)];
    pieces.push(a, ab, ac, ab, b, c, ab, c, ac);
  }
  if (!added.size) return;
  for (const { accessor, list } of attributes) accessor.setArray(new (accessor.getArray().constructor)(list));
  prim.getIndices().setArray(new Uint32Array(pieces));
  prim.cut = { place, side };
}

// The front wall was modelled from panels with grooves, steps and more panels behind them.
// Outside it is one even plane now, its pattern is written in the shader (daylight/facade.js),
// and what stands behind that plane is never seen.
const WALL = { left: -11.06, right: 1.22, bottom: -1.03, top: 5.1, z: 12.1 };
const facade = doc
  .createMaterial("Facade") // one material for everything out there: two draw calls instead of fourteen
  .setDoubleSided(true)
  .setBaseColorFactor([1, 1, 1, 1]);

/** How close a triangle comes to the middle of the portal, seen from the front. */
function toPortal(corners) {
  const [a, b, c] = corners.map(([x, y]) => [x - PORTAL[0], y - PORTAL[1]]);
  const turn = (p, q) => p[0] * q[1] - p[1] * q[0];
  const sides = [turn(a, b), turn(b, c), turn(c, a)];
  if (sides.every((s) => s > 0) || sides.every((s) => s < 0)) return 0;
  const toEdge = (p, q) => {
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const t = Math.min(Math.max(-(p[0] * dx + p[1] * dy) / (dx * dx + dy * dy || 1), 0), 1);
    return Math.hypot(p[0] + dx * t, p[1] + dy * t);
  };
  return Math.min(toEdge(a, b), toEdge(b, c), toEdge(c, a));
}

/** The outside part of a surface with corners of its own, flattened. list: its triangles */
function facadePart(prim, mesh, list, place, side) {
  const node = root.listNodes().find((n) => n.getMesh() === mesh);
  const toLocal = new Matrix4().fromArray(node.getWorldMatrix()).invert();
  const turn = new Matrix3().setFromMatrix4(toLocal);
  const corners = [...new Set(list)];
  const spot = new Map();
  for (const corner of corners) {
    const at = place.slice(corner * 3, corner * 3 + 3);
    const facing = side.slice(corner * 3, corner * 3 + 3);
    const [x, y, z] = at;
    if (z > 12 && z < 12.195 && Math.hypot(x - PORTAL[0], y - PORTAL[1]) > 1.8) {
      at[2] = WALL.z;
      if (Math.abs(x - 0.916) < 0.035) at[0] = 0.916; // the last open groove
      if (y > 5.03 && y < 5.11) at[1] = 5.12; // up behind the cornice
      if (y < -0.98) at[1] = -1.045; // down into the floor
      if (facing[2] > 0.3) facing.splice(0, 3, 0, 0, 1);
    }
    spot.set(corner, { at, facing });
  }
  const seen = [];
  for (let t = 0; t < list.length; t += 3) {
    const three = [0, 1, 2].map((k) => spot.get(list[t + k]).at);
    const [u, v] = [1, 2].map((k) => three[k].map((n, i) => n - three[0][i]));
    if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) < 1e-7) continue;
    const behind =
      three.every(([x, y, z]) => z < 12.06 && x > WALL.left && x < WALL.right && y > WALL.bottom && y < WALL.top) && toPortal(three) > 1.79;
    if (!behind) seen.push(list[t], list[t + 1], list[t + 2]);
  }
  if (!seen.length) return null;
  const kept = [...new Set(seen)];
  const number = new Map(kept.map((corner, i) => [corner, i]));
  const part = doc.createPrimitive().setMaterial(facade);
  for (const name of prim.listSemantics()) {
    if (/^TEXCOORD_0|TANGENT|COLOR/.test(name)) continue; // no pictures out there
    const old = prim.getAttribute(name);
    const size = old.getElementSize();
    const array = new (old.getArray().constructor)(kept.length * size);
    kept.forEach((corner, i) => {
      if (name === "POSITION") array.set(new Vector3(...spot.get(corner).at).applyMatrix4(toLocal).toArray(), i * 3);
      else if (name === "NORMAL" && spot.get(corner).at[2] === WALL.z) array.set(new Vector3(...spot.get(corner).facing).applyMatrix3(turn).normalize().toArray(), i * 3);
      else array.set(old.getArray().subarray(corner * size, (corner + 1) * size), i * size);
    });
    part.setAttribute(name, doc.createAccessor().setType(old.getType()).setArray(array).setNormalized(old.getNormalized()).setBuffer(buffer));
  }
  return part.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(seen.map((c) => number.get(c)))).setBuffer(buffer));
}

const outsideOf = { before: 0, after: 0 };
for (const mesh of root.listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    const { surface: id, light } = prim.getExtras();
    const { first, count } = layout.surfaces[id];
    if (count !== prim.getAttribute("POSITION").getCount()) throw new Error(`surface ${id} changed`);
    if (light === "vertex") {
      const isLamp = LAMP.test(prim.getMaterial().getName());
      const flipped = INSIDE_OUT.has(layout.surfaces[id].node);
      const buried = cornersOfPanes(prim);
      const dayColors = new Uint8Array(count * 4).fill(255);
      const lampColors = new Uint8Array(count * 4).fill(255);
      for (let v = 0; v < count; v++) {
        const z = placeOf.vertex[(first + v) * 3 + 2];
        const room = insideAt(z);
        const at = (first + v) * 3;
        const d = mixDay(vertexLight, at, room);
        const l = isLamp ? calm(mixLamps(vertexLight, at, room)) : mixLamps(vertexLight, at, room);
        plugLeak(vertexLight, at, z, d, l);
        if (flipped || (buried.has(v) && luminanceOf(d) < LOOK.room.least + LIT)) {
          const facing = [0, 1, 2].map((k) => normalOf.vertex[at + k] * (flipped ? -1 : 1));
          const around = lightAround.at([0, 1, 2].map((k) => placeOf.vertex[at + k]), facing);
          const share = flipped ? 1 : SET_BACK;
          if (around) for (let k = 0; k < 3; k++) [d[k], l[k]] = [around.day[k] * share, around.lamp[k] * share];
        }
        for (let k = 0; k < 3; k++) {
          dayColors[v * 4 + k] = encode(d[k]);
          lampColors[v * 4 + k] = encode(l[k]);
        }
      }
      for (const [name, array] of [["_BAKEDDAY", dayColors], ["_BAKEDLAMP", lampColors]]) {
        prim.setAttribute(name, doc.createAccessor().setType("VEC4").setArray(array).setNormalized(true).setBuffer(buffer));
      }
    }

    // the floor of the lower block runs under its front wall onto the terrace: cut it there
    if (light === "map" && /Floor|Straps/.test(prim.getMaterial().getName())) cutAlongZ(prim, first, FRONT);
    // and the ceilings run on as the underside of both roof edges
    if (light === "map" && /PanelWhiteTrimB|PanelsDecor/.test(prim.getMaterial().getName())) {
      cutAlongZ(prim, first, 12.08, ([[, y]], facing) => facing[1] < -0.7 && y > 5);
      cutAlongZ(prim, first, FRONT, ([[x, y]], facing) => facing[1] < -0.7 && y > 4.2 && x > 0.9);
    }

    // the front wall belongs to two worlds: what faces the terrace is made of metal and
    // wood (daylight/facade.js) and mirrors the sky, the rest mirrors the room
    const position = prim.cut?.place ?? placeOf[light];
    const normal = prim.cut?.side ?? normalOf[light];
    const start = prim.cut ? 0 : first;
    const index = prim.getIndices().getArray();
    const sides = { room: [], outside: [] };
    for (let t = 0; t < index.length; t += 3) {
      const corners = [index[t], index[t + 1], index[t + 2]].map((v) => start + v);
      const middle = (list, k) => corners.reduce((s, v) => s + list[v * 3 + k], 0) / 3;
      const [x, y, z] = [0, 1, 2].map((k) => middle(position, k));
      const facing = middle(normal, 2);
      const outside =
        z > 12.1 ||
        (z > 11.55 && facing > 0.05) ||
        (z > 11.75 && facing > -0.3 && Math.hypot(x - PORTAL[0], y - PORTAL[1]) < 1.79) || // its steps
        (x > 1.2 && middle(normal, 0) > 0.9 && z > 10) || // the corner next to the lower block
        (x > 1.2 && z > FRONT); // the lower block on the right and the floor in front of it
      sides[outside ? "outside" : "room"].push(index[t], index[t + 1], index[t + 2]);
    }
    if (sides.outside.length) {
      const own = (list) => (prim.cut ? list : Array.from(list.subarray(first * 3, (first + count) * 3)));
      const part = facadePart(prim, mesh, sides.outside, own(position), own(normal));
      if (part) mesh.addPrimitive(part.setExtras({ light, zone: "outside" }));
      outsideOf.before += sides.outside.length / 3;
      outsideOf.after += part ? part.getIndices().getCount() / 3 : 0;
    }
    if (sides.room.length) {
      prim.setExtras({ light, zone: "room" });
      prim.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(sides.room)).setBuffer(buffer));
    } else mesh.removePrimitive(prim);
  }
}
console.log(`outside: ${outsideOf.before} -> ${outsideOf.after} triangles`);

// The bike arrived without its metals: everything was plastic with roughness ~0.9
const METALS = {
  Aluminum: { metallic: 1, roughness: 0.34 },
  Chrom: { metallic: 1, roughness: 0.16, color: [0.75, 0.75, 0.76, 1] },
  Aluminium_Bursted: { metallic: 0.9, roughness: 0.42 },
  Ultegra_Grey: { metallic: 0.8, roughness: 0.36 },
  Canyon_Color: { metallic: 0, roughness: 0.32 },
  Black: { metallic: 0, roughness: 0.62 },
  Black_Matt: { metallic: 0, roughness: 0.8 },
  Selle_Italia_SLR: { metallic: 0, roughness: 0.55 },
};
for (const material of root.listMaterials()) {
  const change = METALS[material.getName()];
  if (!change) continue;
  material.setMetallicFactor(change.metallic).setRoughnessFactor(change.roughness);
  if (change.color) material.setBaseColorFactor(change.color);
}

// Three small frosted things (a curtain, lamp covers) were real refraction: whenever one was
// in view, the whole house was drawn twice. Their baked light already shines through them.
for (const material of root.listMaterials()) {
  if (!material.getExtension("KHR_materials_transmission")) continue;
  material.setExtension("KHR_materials_transmission", null).setExtension("KHR_materials_ior", null);
  material.setAlphaMode("BLEND").setBaseColorFactor([1, 1, 1, 0.88]);
}

// ---------- textures ----------
// Same size in pixels, better packed: only where it saves something and nobody can tell
// (35 dB = an average error of 1.8%).
const pixelsOf = (image) => sharp(image).ensureAlpha().raw().toBuffer();
const difference = (a, b) => {
  let error = 0;
  for (let i = 0; i < a.length; i++) error += (a[i] - b[i]) ** 2;
  return 10 * Math.log10(65025 / (error / a.length || 1e-9));
};
doc.createExtension(EXTTextureWebP).setRequired(true);
const saved = { before: 0, after: 0 };
await Promise.all(
  root.listTextures().map(async (texture) => {
    const image = Buffer.from(texture.getImage());
    const original = await pixelsOf(image);
    let best = image;
    for (const quality of [84, 90, 95]) {
      const packed = await sharp(image).webp({ quality, alphaQuality: 92, smartSubsample: true, effort: 5 }).toBuffer();
      if (packed.length > image.length * 0.85) break;
      if (difference(original, await pixelsOf(packed)) < 35) continue;
      best = packed;
      break;
    }
    saved.before += image.length;
    saved.after += best.length;
    if (best !== image) texture.setImage(best).setMimeType("image/webp");
  }),
);
console.log(`textures ${(saved.before / 1024).toFixed(0)}KB -> ${(saved.after / 1024).toFixed(0)}KB`);

await doc.transform(
  dedup(),
  prune({ keepAttributes: true, keepLeaves: true, keepExtras: true }),
);
doc.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({
  method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER,
  encodeSpeed: 0,
  decodeSpeed: 3,
  quantizationBits: { POSITION: 12, NORMAL: 8, COLOR: 8, TEX_COORD: 12, GENERIC: 7 },
  quantizationVolume: "mesh",
});
const model = join(repo, "scripts/lighting/house.glb");
await io.write(model, doc);

writeFileSync(
  join(repo, "src/components/portfolio3d/daylight/bakedLight.data.json"),
  JSON.stringify(
    {
      darkest: DARKEST,
      stops: STOPS,
      sky: { darkest: DARKEST, stops: SKY_STOPS },
      sun: { from: place.sun.from },
      room: ROOM,
      average: { day: +(sum.day / sum.count).toFixed(4), lamp: +(sum.lamp / sum.count).toFixed(4) },
    },
    null,
    2,
  ) + "\n",
);
const kb = (file) => `${(statSync(file).size / 1024).toFixed(0)}KB`;
console.log("house.glb", kb(model));
for (const name of ["light-day", "light-lamps", "room-day", "room-lamps", "sky-day"]) console.log(name, kb(join(textures, `${name}.webp`)));
console.log("average light in the rooms", sum.day / sum.count, sum.lamp / sum.count);
