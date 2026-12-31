#!/usr/bin/env node
/**
 * Step 5 (see README.md): takes the house apart, so a visitor does not wait for all of it.
 * 1. house: the shape of what the first picture shows, with small stand-ins for its pictures
 * 2. the real pictures of it
 * 3. rooms: the shape of everything else. Until it is there the visitor stays in the yard
 * 4. bicycle: with the tar and the speaker, all of them are deep in the house
 * 5. the pictures in the rooms, in the order the walk shows them (picture-order.json)
 *
 * Usage: node 5-split.mjs <repo root>
 * Writes public/models/{house,rooms,bicycle}.{json,bin}, public/textures/house/*,
 * public/textures/light-{day,lamps}-yard.webp and
 * src/components/portfolio3d/loading/pictures.data.json
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import draco3d from "draco3dgltf";
import { KEEP_SEPARATE, PALM_LEAVES, PALM_PLANTER, PLANT_CORNER, SKILL_SCREENS } from "../../src/components/portfolio3d/scene/model/houseNodes.js";
import { firstPicture } from "./first-picture.mjs";
import { seenFromGate } from "./seen-from-gate.mjs";

const LATE = ["Bike", "tar", "speaker"]; // nodes somewhere in them
const repo = process.argv[2];
const glb = readFileSync(new URL("house.glb", import.meta.url));
const jsonLength = glb.readUInt32LE(12);
const model = JSON.parse(glb.subarray(20, 20 + jsonLength).toString());
const binary = glb.subarray(20 + jsonLength + 8);
const bytesOf = (index) => {
  const { byteOffset = 0, byteLength } = model.bufferViews[index];
  return binary.subarray(byteOffset, byteOffset + byteLength);
};
const kb = (file) => `${(statSync(file).size / 1e3).toFixed(0)} KB`;
const hash = (...parts) => parts.reduce((sum, part) => sum.update(part), createHash("sha1")).digest("hex").slice(0, 10);

// ---------- what the terrace shows ----------
const [surfaces, first] = await Promise.all([seenFromGate, firstPicture].map((look) => look(fileURLToPath(new URL("house.glb", import.meta.url)))));
const covers = model.images.map(() => 0); // how much of the first view a picture covers, 0..1
const colorful = new Set(); // the ones with colors
const imageOf = ({ index }) => model.textures[index].extensions?.EXT_texture_webp?.source ?? model.textures[index].source;
model.meshes.forEach(({ primitives }, i) =>
  primitives.forEach((primitive, k) => {
    const { opening, seenFrom } = surfaces.get(`${i}/${k}`);
    if (seenFrom < Infinity) primitive.extras = { ...primitive.extras, seenFrom }; // see loading/gateView.js
    (function visit(material) {
      for (const [key, value] of Object.entries(material)) {
        if (key.endsWith("Texture")) {
          covers[imageOf(value)] += opening;
          if (/^(baseColor|emissive)/.test(key)) colorful.add(imageOf(value));
        } else if (value && typeof value === "object") visit(value);
      }
    })(model.materials[primitive.material]);
  }),
);
const triangles = (list) => list.reduce((sum, surface) => sum + surface.triangles, 0);
const every = [...surfaces.values()];
console.log(`the terrace shows ${triangles(every.filter(({ seenFrom }) => seenFrom))} of ${triangles(every)} triangles`);

// ---------- pictures ----------
// The first picture waits for none of them: its things are far away, behind the round window, so
// a small stand-in looks the same. The real ones are on their way while the visitor looks around.
// The leaves of the palms stand in the yard as well, theirs are larger.
const STAND_IN = { window: [64, 72], leaves: [256, 78], rooms: [8, 90] }; // pixels, quality
const LEAVES = /LIVISTONA/;
const leaves = new Set();
for (const material of model.materials.filter(({ name }) => LEAVES.test(name))) {
  JSON.stringify(material, (key, value) => (key.endsWith("Texture") ? leaves.add(imageOf(value)) && value : value));
}

// a picture is known by what is in it: the order survives a new export of the model
const { gate, later } = JSON.parse(readFileSync(new URL("picture-order.json", import.meta.url)));
const order = [...gate, ...later];
const DROP = 1024; // bytes: a smaller one is not worth a request of its own, it travels with the shape
// The two cactus plants came with the same picture, only saved twice: 22 MB on the graphics card for nothing.
const TWINS = { "64fbaf13d8": "31f9f6c7c4.webp" };
const travels = model.images.map(({ mimeType, bufferView }) => mimeType === "image/png" && bytesOf(bufferView).length < DROP);
const pictures = model.images.flatMap((image, index) => {
  if (travels[index]) return [];
  const bytes = Buffer.from(bytesOf(image.bufferView));
  const id = hash(bytes);
  let place = order.indexOf(id);
  // the largest in the first picture come first
  const early = covers[index] > 0 || leaves.has(index);
  if (early) place = -covers[index] * (colorful.has(index) ? 1 : 0.25) - (leaves.has(index) ? 1 : 0);
  // new content, new name: nothing old stays in a cache
  const name = `${id}.${image.mimeType === "image/jpeg" ? "jpg" : "webp"}`;
  return { index, image, bytes, name, early, place: !early && place < 0 ? order.length : place };
});
const nameOf = new Map(pictures.map(({ index, name }) => [index, TWINS[name.split(".")[0]] ?? name]));
const isTwin = ({ name }) => TWINS[name.split(".")[0]] && pictures.some((other) => other.name === TWINS[name.split(".")[0]]);
pictures.sort((a, b) => a.place - b.place || a.index - b.index);

const folder = join(repo, "public/textures/house");
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
const blurs = new Map();
for (const { index, image, bytes, name, early } of pictures) {
  const [size, quality] = STAND_IN[leaves.has(index) ? "leaves" : early ? "window" : "rooms"];
  const small = sharp(bytes).resize(size, size, { fit: "fill" });
  blurs.set(image.bufferView, await (image.mimeType === "image/jpeg" ? small.jpeg({ quality }) : small.webp({ quality, alphaQuality: 90 })).toBuffer());
  if (!isTwin({ name })) writeFileSync(join(folder, name), bytes);
}
for (const texture of model.textures) {
  const name = nameOf.get(texture.extensions?.EXT_texture_webp?.source ?? texture.source);
  if (name) texture.name = name;
}

// ---------- baked light ----------
// The lightmaps hold the light of the whole house. The first picture gets copies with nothing but
// its own part, the same pixels in the same place, and a third of the bytes.
const RIM = 5; // pixels around every triangle that come along
const MAP = 2048; // size of light-day.webp
const mask = Buffer.alloc(MAP * MAP);
{
  const decoder = await draco3d.createDecoderModule();
  const { NodeIO } = await import("@gltf-transform/core");
  const { ALL_EXTENSIONS } = await import("@gltf-transform/extensions");
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "draco3d.decoder": decoder });
  const meshes = (await io.read(fileURLToPath(new URL("house.glb", import.meta.url)))).getRoot().listMeshes();
  for (const [name, faces] of first.faces) {
    const [mesh, primitive] = name.split("/").map(Number);
    const source = meshes[mesh].listPrimitives()[primitive];
    const uv = source.getAttribute("TEXCOORD_1");
    if (!uv) continue;
    const index = source.getIndices().getArray();
    faces.forEach((seen, t) => {
      if (!seen) return;
      const [a, b, c] = [0, 1, 2].map((k) => uv.getElement(index[t * 3 + k], []).map((x) => x * MAP));
      const [low, high] = [Math.min, Math.max].map((end) => [0, 1].map((k) => end(a[k], b[k], c[k])));
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const sides = [[a, b], [b, c], [c, a]].map(([p, q]) => {
        const long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        return [p, ((q[0] - p[0]) / long) * Math.sign(area), ((q[1] - p[1]) / long) * Math.sign(area)];
      });
      for (let y = Math.max(0, Math.floor(low[1] - RIM)); y <= Math.min(MAP - 1, high[1] + RIM); y++) {
        for (let x = Math.max(0, Math.floor(low[0] - RIM)); x <= Math.min(MAP - 1, high[0] + RIM); x++) {
          if (sides.every(([p, dx, dy]) => dx * (y + 0.5 - p[1]) - dy * (x + 0.5 - p[0]) > -RIM)) mask[y * MAP + x] = 255;
        }
      }
    });
  }
}
for (const [name, quality] of [["light-day", 86], ["light-lamps", 84]]) {
  const map = sharp(join(repo, `public/textures/${name}.webp`)).removeAlpha();
  const { data, info } = await map.raw().toBuffer({ resolveWithObject: true });
  // around the light of the first picture a blur of itself: nothing sharp that costs bytes
  const few = MAP / info.width;
  const sum = [0, 0, 0, 0];
  for (let i = 0; i < info.width * info.height; i++) {
    const on = mask[Math.floor(i / info.width) * few * MAP + (i % info.width) * few] ? 1 : 0;
    for (let k = 0; k < 3; k++) sum[k] += on * data[i * 3 + k];
    sum[3] += on;
  }
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      let on = false;
      for (let v = 0; v < few; v++) for (let u = 0; u < few; u++) on ||= mask[(y * few + v) * MAP + x * few + u] > 0;
      if (!on) for (let k = 0; k < 3; k++) data[(y * info.width + x) * 3 + k] = sum[k] / sum[3];
    }
  }
  const file = join(repo, `public/textures/${name}-yard.webp`);
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).webp({ quality, smartSubsample: true, effort: 6 }).toFile(file);
  console.log(`${name}: ${kb(join(repo, `public/textures/${name}.webp`))}, for the yard ${kb(file)}`);
}

// ---------- shapes ----------
// what only throws a shadow into the first picture: its bare triangles, in the house until the
// rooms are there (loading/sceneLoader.js)
const shade = await (async () => {
  const draco = await draco3d.createEncoderModule();
  const places = new Map();
  const index = [];
  for (let i = 0; i < first.shade.length; i += 3) {
    const at = first.shade.slice(i, i + 3);
    const key = at.map((x) => x.toFixed(2)).join();
    if (!places.has(key)) places.set(key, { number: places.size, at });
    index.push(places.get(key).number);
  }
  const faces = [];
  for (let t = 0; t < index.length; t += 3) if (new Set(index.slice(t, t + 3)).size === 3) faces.push(...index.slice(t, t + 3));
  const position = new Float32Array([...places.values()].flatMap(({ at }) => at));
  const builder = new draco.MeshBuilder();
  const mesh = new draco.Mesh();
  builder.AddFacesToMesh(mesh, faces.length / 3, new Uint32Array(faces));
  const id = builder.AddFloatAttributeToMesh(mesh, draco.POSITION, places.size, 3, position);
  const encoder = new draco.Encoder();
  encoder.SetSpeedOptions(0, 3);
  encoder.SetAttributeQuantization(draco.POSITION, 12);
  const out = new draco.DracoInt8Array();
  const length = encoder.EncodeMeshToDracoBuffer(mesh, out);
  const bytes = Buffer.from(Array.from({ length }, (_, i) => out.GetValue(i) & 255));
  const ends = [Math.min, Math.max].map((end) => [0, 1, 2].map((k) => position.reduce((best, x, i) => (i % 3 === k ? end(best, x) : best), position[k])));
  const add = (list, item) => model[list].push(item) - 1;
  const bufferView = add("bufferViews", { buffer: 0, byteLength: length });
  blurs.set(bufferView, bytes);
  const primitive = {
    attributes: { POSITION: add("accessors", { type: "VEC3", componentType: 5126, count: places.size, min: ends[0], max: ends[1] }) },
    indices: add("accessors", { type: "SCALAR", componentType: 5125, count: faces.length }),
    extensions: { KHR_draco_mesh_compression: { bufferView, attributes: { POSITION: id } } },
  };
  console.log(`shade: ${faces.length / 3} triangles, ${(length / 1e3).toFixed(0)} KB`);
  return add("nodes", { name: "shade", mesh: add("meshes", { name: "shade", primitives: [primitive] }) });
})();

/** A file of its own for some of the things in the scene, with everything they use. */
function part(roots) {
  const lists = ["nodes", "meshes", "materials", "textures", "images", "samplers", "accessors", "bufferViews"];
  const file = { ...model, ...Object.fromEntries(lists.map((list) => [list, []])) };
  const taken = Object.fromEntries(lists.map((list) => [list, new Map()]));
  const take = (list, index, change) => {
    if (index === undefined) return undefined;
    if (!taken[list].has(index)) {
      const item = structuredClone(model[list][index]);
      taken[list].set(index, file[list].push(item) - 1);
      change?.(item);
    }
    return taken[list].get(index);
  };
  const chunks = [];
  let length = 0;
  const view = (index) =>
    take("bufferViews", index, (item) => {
      const bytes = blurs.get(index) ?? bytesOf(index);
      const padding = (4 - (bytes.length % 4)) % 4;
      Object.assign(item, { buffer: 0, byteOffset: length, byteLength: bytes.length });
      chunks.push(bytes, Buffer.alloc(padding));
      length += bytes.length + padding;
    });
  const accessor = (index) =>
    take("accessors", index, (item) => {
      delete item.name; // only helps in an editor
      if (item.bufferView !== undefined) item.bufferView = view(item.bufferView);
    });
  const image = (index) => take("images", index, (item) => (item.bufferView = view(item.bufferView)));
  const texture = (index) =>
    take("textures", index, (item) => {
      const webp = item.extensions?.EXT_texture_webp;
      if (webp) webp.source = image(webp.source);
      if (item.source !== undefined) item.source = image(item.source);
      if (item.sampler !== undefined) item.sampler = take("samplers", item.sampler);
    });
  // every "...Texture": { index } in a material, also inside its extensions
  const material = (index) =>
    take("materials", index, function visit(item) {
      for (const [key, value] of Object.entries(item)) {
        if (!value || typeof value !== "object") continue;
        if (key.endsWith("Texture")) value.index = texture(value.index);
        else visit(value);
      }
    });
  const mesh = (index) =>
    take("meshes", index, ({ primitives }) => {
      for (const primitive of primitives) {
        primitive.indices = accessor(primitive.indices);
        if (primitive.material !== undefined) primitive.material = material(primitive.material);
        for (const name in primitive.attributes) primitive.attributes[name] = accessor(primitive.attributes[name]);
        const draco = primitive.extensions?.KHR_draco_mesh_compression;
        if (draco) draco.bufferView = view(draco.bufferView);
      }
    });
  const node = (index) =>
    take("nodes", index, (item) => {
      if (item.mesh !== undefined) item.mesh = mesh(item.mesh);
      if (item.children) item.children = item.children.map(node);
    });
  file.scenes = [{ ...model.scenes[0], nodes: roots.map(node) }];
  file.buffers = [{ byteLength: length }];
  for (const list of lists) if (!file[list].length) delete file[list];
  return { description: JSON.stringify(file), geometry: Buffer.concat(chunks) };
}

const holds = (index, test) => test(index) || (model.nodes[index].children ?? []).some((child) => holds(child, test));
// the names as three.js writes them
const named = (names) => (index) => names.includes((model.nodes[index].name ?? "").replace(/\s/g, "_").replace(/[[\].:/]/g, ""));
// the plants are one thing for the code, and copies of the kitchen palm stand in the yard
const TOGETHER = ["Plants", ...PLANT_CORNER, PALM_PLANTER, PALM_LEAVES];
// small ones that one would not miss from out there, but the code expects them with the rooms
const INSIDE = KEEP_SEPARATE.filter((name) => !TOGETHER.includes(name));
const files = { house: [shade], rooms: [], bicycle: [] };
for (const index of model.scenes[0].nodes) {
  if (holds(index, named(LATE))) files.bicycle.push(index);
  else if (holds(index, named(TOGETHER))) files.house.push(index);
  else if (holds(index, (n) => first.nodes.has(n)) && !holds(index, named([...INSIDE, ...SKILL_SCREENS.map(({ node }) => node)]))) files.house.push(index);
  else files.rooms.push(index);
}
const version = {};
const size = {};
for (const [name, nodes] of Object.entries(files)) {
  const { description, geometry } = part(nodes);
  writeFileSync(join(repo, `public/models/${name}.json`), description);
  writeFileSync(join(repo, `public/models/${name}.bin`), geometry);
  version[name] = hash(description, geometry);
  size[name] = geometry.length;
  const { meshes, accessors } = JSON.parse(description);
  const corners = meshes.flatMap(({ primitives }) => primitives).reduce((sum, { indices }) => sum + accessors[indices].count, 0);
  console.log(`${name}: ${(geometry.length / 1e3).toFixed(0)} KB, ${nodes.length} things, ${corners / 3} triangles`);
}

const list = (some) => some.map(({ name, bytes }) => [name, bytes.length]);
const light = ["light-day-yard.webp", "light-lamps-yard.webp"].map((name) => [name, statSync(join(repo, "public/textures", name)).size]);
const [early, late] = [true, false].map((is) => list(pictures.filter((picture) => picture.early === is && !isTwin(picture))));
writeFileSync(
  join(repo, "src/components/portfolio3d/loading/pictures.data.json"),
  `${JSON.stringify({ version, size, light, early, late })}\n`,
);
const weight = (some) => `${some.length} (${(some.reduce((sum, [, bytes]) => sum + bytes, 0) / 1e3).toFixed(0)} KB)`;
console.log(`pictures: ${weight(early)} show in the first view, ${weight(late)} only in the rooms`);
