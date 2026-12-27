#!/usr/bin/env node
/**
 * Step 5 (see README.md): takes the house apart, so a visitor does not wait for all of it.
 * 1. house: the shape alone, that is all the drawing of the house needs
 * 2. the pictures on its surfaces, in the order the walk shows them (picture-order.json)
 * 3. bicycle: a third of all the geometry, and from the gate nobody sees it
 *
 * Usage: node 5-split.mjs <repo root>
 * Writes public/models/{house,bicycle}.{json,bin}, public/textures/house/* and
 * src/components/portfolio3d/loading/pictures.data.json
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const BICYCLE = "Bike"; // a node somewhere in it
const repo = process.argv[2];
const glb = readFileSync(new URL("house.glb", import.meta.url));
const jsonLength = glb.readUInt32LE(12);
const model = JSON.parse(glb.subarray(20, 20 + jsonLength).toString());
const binary = glb.subarray(20 + jsonLength + 8);
const bytesOf = (index) => {
  const { byteOffset = 0, byteLength } = model.bufferViews[index];
  return binary.subarray(byteOffset, byteOffset + byteLength);
};
const hash = (...parts) => parts.reduce((sum, part) => sum.update(part), createHash("sha1")).digest("hex").slice(0, 10);

// ---------- pictures ----------
// a picture is known by what is in it: the order survives a new export of the model
const { gate, later } = JSON.parse(readFileSync(new URL("picture-order.json", import.meta.url)));
const order = [...gate, ...later];
const pictures = model.images.map((image, index) => {
  const bytes = Buffer.from(bytesOf(image.bufferView));
  const id = hash(bytes);
  const place = order.indexOf(id);
  // new content, new name: nothing old stays in a cache
  const name = `${id}.${image.mimeType === "image/jpeg" ? "jpg" : "webp"}`;
  return { index, image, bytes, name, place: place < 0 ? order.length : place };
});
const nameOf = pictures.map(({ name }) => name);
pictures.sort((a, b) => a.place - b.place || a.index - b.index);

const folder = join(repo, "public/textures/house");
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
// until a picture is there its surface wears a blur of it, 8 pixels wide
const blurs = new Map();
for (const { image, bytes, name } of pictures) {
  const blur = sharp(bytes).resize(8, 8, { fit: "fill" });
  const small = image.mimeType === "image/jpeg" ? blur.jpeg({ quality: 90 }) : blur.webp({ quality: 90 });
  blurs.set(image.bufferView, await small.toBuffer());
  writeFileSync(join(folder, name), bytes);
}
for (const texture of model.textures) {
  texture.name = nameOf[texture.extensions?.EXT_texture_webp?.source ?? texture.source];
}

// ---------- shapes ----------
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
        primitive.material = material(primitive.material);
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

const holds = (index, name) => {
  const { name: own, children = [] } = model.nodes[index];
  return own === name || children.some((child) => holds(child, name));
};
const roots = model.scenes[0].nodes;
const version = {};
for (const [name, nodes] of Object.entries({
  house: roots.filter((index) => !holds(index, BICYCLE)),
  bicycle: roots.filter((index) => holds(index, BICYCLE)),
})) {
  const { description, geometry } = part(nodes);
  writeFileSync(join(repo, `public/models/${name}.json`), description);
  writeFileSync(join(repo, `public/models/${name}.bin`), geometry);
  version[name] = hash(description, geometry);
  console.log(`${name}: ${(geometry.length / 1e6).toFixed(2)} MB`);
}

const list = pictures.map(({ name, bytes }) => [name, bytes.length]);
const first = pictures.filter(({ place }) => place < gate.length).length;
writeFileSync(
  join(repo, "src/components/portfolio3d/loading/pictures.data.json"),
  `${JSON.stringify({ version, gate: list.slice(0, first), later: list.slice(first) })}\n`,
);
console.log(`${list.length} pictures, ${first} of them for the gate`);
