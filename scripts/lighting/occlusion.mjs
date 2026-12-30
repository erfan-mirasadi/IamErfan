// How much of its surroundings every spot of the house can see: the "Ambient occlusion" layer of
// "See how I built this house" (src/components/portfolio3d/scene/layers.js). Nobody downloads it
// before they open that. It is made from the shapes the site serves, so it has to run again
// whenever 5-split.mjs has written new ones.
//
//   pip install embreex pillow
//   node scripts/lighting/occlusion.mjs $WORK .          takes the shapes apart
//   python scripts/lighting/occlusion.py $WORK .         follows the rays, under a minute on 4 cores
//
// Writes public/textures/occlusion.webp (for everything with a lightmap, in the same place) and
// public/models/occlusion.bin (for the rest): how many meshes, then [mesh, corners] for each of
// them (32 bit), then a byte for every corner, mesh after mesh (deflated). mesh = (file * 1024 + its number) * 16 + its surface.
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco from "draco3dgltf";

const [work, root] = process.argv.slice(2);
const FILES = ["house", "rooms", "bicycle"]; // their numbers in loading/sceneLoader.js
const NOT_THERE = /^shade$/; // only throws a shadow, see loading/sceneLoader.js
const GLASS = /glass/i; // light goes through it

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "draco3d.decoder": await draco.createDecoderModule() });
const all = { triangles: [], points: [], normals: [], parts: [], walls: [], wallNormals: [], wallPlaces: [], wallIndex: [] };
let walls = 0;

for (const [f, name] of FILES.entries()) {
  const json = JSON.parse(fs.readFileSync(path.join(root, `public/models/${name}.json`)));
  json.buffers[0].uri = "shape.bin";
  const resources = { "shape.bin": new Uint8Array(fs.readFileSync(path.join(root, `public/models/${name}.bin`))) };
  for (const image of json.images ?? []) if (image.uri) resources[image.uri] = new Uint8Array(1);
  const document = await io.readJSON({ json, resources });
  const meshes = document.getRoot().listMeshes();
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || NOT_THERE.test(node.getName())) continue;
    const m = node.getWorldMatrix();
    const place = ([x, y, z]) => [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
    // (nothing in the house is stretched, so a direction turns like a place)
    const turn = ([x, y, z]) => [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z);
    for (const [p, primitive] of mesh.listPrimitives().entries()) {
      const position = primitive.getAttribute("POSITION");
      const normal = primitive.getAttribute("NORMAL");
      if (!normal) continue;
      const at = [];
      const looks = [];
      for (let i = 0; i < position.getCount(); i++) {
        at.push(...place(position.getElement(i, [])));
        looks.push(...turn(normal.getElement(i, [])));
      }
      const index = [...primitive.getIndices().getArray()];
      // a few bars came without normals: they look where their triangles look
      for (let t = 0; t < index.length; t += 3) {
        const three = index.slice(t, t + 3);
        const [a, b, c] = three.map((i) => at.slice(i * 3, i * 3 + 3));
        const [u, v] = [b.map((x, k) => x - a[k]), c.map((x, k) => x - a[k])];
        const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        for (const i of three) if (Math.hypot(...looks.slice(i * 3, i * 3 + 3)) < 1e-2) for (let k = 0; k < 3; k++) looks[i * 3 + k] = face[k] / (Math.hypot(...face) || 1);
      }
      const material = primitive.getMaterial();
      if (!(material?.getAlphaMode() === "BLEND" && GLASS.test(material.getName()))) for (const i of index) all.triangles.push(at[i * 3], at[i * 3 + 1], at[i * 3 + 2]);
      if (primitive.getAttribute("_BAKEDDAY")) {
        all.parts.push(((f * 1024 + meshes.indexOf(mesh)) * 16 + p), position.getCount());
        for (const v of at) all.points.push(v);
        for (const v of looks) all.normals.push(v);
      } else if (primitive.getAttribute("TEXCOORD_1")) {
        for (const v of at) all.walls.push(v);
        for (const v of looks) all.wallNormals.push(v);
        for (const v of primitive.getAttribute("TEXCOORD_1").getArray()) all.wallPlaces.push(v);
        for (const i of index) all.wallIndex.push(i + walls);
        walls += position.getCount();
      }
    }
  }
}
for (const [name, list] of Object.entries(all)) {
  const numbers = name === "parts" || name === "wallIndex" ? new Uint32Array(list) : new Float32Array(list);
  fs.writeFileSync(path.join(work, `${name}.raw`), numbers);
  console.log(name, numbers.length);
}
