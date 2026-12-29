#!/usr/bin/env node
/**
 * Step 1 of the light bake (see README.md): gets the house ready for baking.
 *
 * - Every surface is sorted into one of two groups:
 *     "map"    big flat surfaces with few triangles (walls, floors, cabinets): their light
 *              goes into one shared lightmap, so they get a second, non-overlapping UV set
 *     "vertex" small detailed things with many triangles (bike, cables, plants): their
 *              light is stored on the vertices, no texture needed
 * - Materials that are exact copies of each other (Blender's ".001", ".018"...) become one.
 * - The bicycle of the model makes room for the one of scripts/bicycle, and the tar of scripts/tar
 *   and the speaker of scripts/speaker move in, if the work dir holds them.
 *
 * Usage: node 1-prepare.mjs <house.glb> <work dir>
 * Writes stage.glb (the house, uncompressed, for step 3) and the bake input for step 2.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NodeIO, PropertyType } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, mergeDocuments, prune, unpartition } from "@gltf-transform/functions";
import draco3d from "draco3dgltf";
import { MeshoptSimplifier } from "meshoptimizer";
import * as watlas from "watlas";

const [input, workDir] = process.argv.slice(2);
if (!input || !workDir) {
  console.error("Usage: node 1-prepare.mjs <house.glb> <work dir>");
  process.exit(1);
}
mkdirSync(workDir, { recursive: true });

const ATLAS_SIZE = Number(process.env.ATLAS_SIZE || 2048);
const ATLAS_PADDING = 2; // texels between two charts
const BIG_EDGE = 0.5; // a triangle longer than this can't hold light on its corners
const BIG_AREA_SHARE = 0.2; // share of big triangles that sends a part to the lightmap
// nodes the site copies as a single mesh (scene/model/houseNodes.js): never split them
const KEEP_WHOLE = /^(PLANTER_TERRA_BASE|LIVISTONA_CHINENSIS)/;
// Detailed things lose the triangles nobody can see: no surface moves further than this
// (house units), less than a pixel from the closest the camera gets.
const SIMPLIFY_ERROR = 0.0014;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "draco3d.decoder": await draco3d.createDecoderModule() });
const doc = await io.read(input);
const root = doc.getRoot();

// ---------- things built by scripts ----------
// they come in millimeters: `at` is where their zero goes, `turn` (a quaternion) how they lie or lean
const known = JSON.parse(readFileSync(new URL("scene.json", import.meta.url)));
for (const name of ["bicycle", "tar", "speaker"]) {
  if (!existsSync(join(workDir, `${name}.glb`))) continue;
  const { at, turn, scale, replaces } = known[name];
  const [scene] = root.listScenes();
  const holds = (node) => node.getName() === replaces || node.listChildren().some(holds);
  const remove = (node) => {
    node.listChildren().forEach(remove);
    node.dispose();
  };
  scene.listChildren().filter(holds).forEach(remove);
  const other = await io.read(join(workDir, `${name}.glb`));
  const map = mergeDocuments(doc, other);
  map.get(other.getRoot().listScenes()[0]).dispose();
  const thing = map.get(other.getRoot().listNodes()[0]);
  thing.setTranslation(at).setRotation(turn).setScale([scale, scale, scale]);
  scene.addChild(thing);
  await doc.transform(prune({ keepAttributes: true, keepLeaves: true }), unpartition());
}

// ---------- things of the model that have another place now ----------
// `at` and `turn` move them as they stand in the model, in house coordinates
for (const [name, { at, turn }] of Object.entries(known.moved)) {
  const [scene] = root.listScenes();
  const holds = (node) => node.getName() === name || node.listChildren().some(holds);
  const top = scene.listChildren().find(holds);
  scene.addChild(doc.createNode(`${name}-place`).setTranslation(at).setRotation(turn).addChild(top));
}

const materialsBefore = root.listMaterials().length;
await doc.transform(
  dedup({
    propertyTypes: [PropertyType.TEXTURE, PropertyType.MATERIAL],
    keepUniqueNames: false,
  }),
);
console.log(`materials: ${materialsBefore} -> ${root.listMaterials().length}`);

// ---------- helpers ----------
const worldPositions = (prim, matrix) => {
  const position = prim.getAttribute("POSITION");
  const out = new Float32Array(position.getCount() * 3);
  const p = [];
  for (let i = 0; i < position.getCount(); i++) {
    position.getElement(i, p);
    for (let k = 0; k < 3; k++) {
      out[i * 3 + k] = matrix[k] * p[0] + matrix[4 + k] * p[1] + matrix[8 + k] * p[2] + matrix[12 + k];
    }
  }
  return out;
};

// inverse transpose, for non-uniformly scaled nodes
function worldNormals(prim, m) {
  const normal = prim.getAttribute("NORMAL");
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const co = [
    e * i - f * h, f * g - d * i, d * h - e * g,
    c * h - b * i, a * i - c * g, b * g - a * h,
    b * f - c * e, c * d - a * f, a * e - b * d,
  ];
  const sign = Math.sign(a * co[0] + b * co[1] + c * co[2]) || 1;
  const out = new Float32Array(normal.getCount() * 3);
  const n = [];
  for (let v = 0; v < normal.getCount(); v++) {
    normal.getElement(v, n);
    const x = co[0] * n[0] + co[1] * n[1] + co[2] * n[2];
    const y = co[3] * n[0] + co[4] * n[1] + co[5] * n[2];
    const z = co[6] * n[0] + co[7] * n[1] + co[8] * n[2];
    const length = (Math.hypot(x, y, z) || 1) * sign;
    out.set([x / length, y / length, z / length], v * 3);
  }
  return out;
}

const edge = (p, a, b) =>
  Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);

// per triangle: does it belong to a part (touching triangles) that needs the lightmap?
function needsLightmap(positions, indices) {
  const parent = new Uint32Array(positions.length / 3).map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const byPlace = new Map(); // hard edges duplicate vertices: join them by position
  for (let v = 0; v < parent.length; v++) {
    const key = [0, 1, 2].map((k) => Math.round(positions[v * 3 + k] * 2000)).join();
    if (byPlace.has(key)) parent[find(v)] = find(byPlace.get(key));
    else byPlace.set(key, v);
  }
  for (let t = 0; t < indices.length; t += 3) {
    parent[find(indices[t])] = find(indices[t + 1]);
    parent[find(indices[t + 1])] = find(indices[t + 2]);
  }
  const parts = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]];
    const [x, y, z] = [edge(positions, a, b), edge(positions, b, c), edge(positions, c, a)];
    const s = (x + y + z) / 2;
    const area = Math.sqrt(Math.max(0, s * (s - x) * (s - y) * (s - z)));
    const id = find(a);
    const part = parts.get(id) ?? { area: 0, big: 0 };
    part.area += area;
    if (Math.max(x, y, z) > BIG_EDGE) part.big += area;
    parts.set(id, part);
  }
  return new Uint8Array(indices.length / 3).map((_, t) => {
    const part = parts.get(find(indices[t * 3]));
    return part.big > part.area * BIG_AREA_SHARE ? 1 : 0;
  });
}

// new accessors holding only the listed source vertices
function pickVertices(prim, sources, indices) {
  const buffer = root.listBuffers()[0];
  const next = doc.createPrimitive().setMaterial(prim.getMaterial()).setMode(prim.getMode());
  for (const semantic of ["POSITION", "NORMAL", "TEXCOORD_0"]) {
    const from = prim.getAttribute(semantic);
    if (!from) continue;
    const size = from.getElementSize();
    const array = new Float32Array(sources.length * size);
    const element = [];
    sources.forEach((source, i) => array.set(from.getElement(source, element), i * size));
    next.setAttribute(
      semantic,
      doc.createAccessor().setType(from.getType()).setArray(array).setBuffer(buffer),
    );
  }
  return next.setIndices(
    doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(indices)).setBuffer(buffer),
  );
}

// fewer triangles for the same shape (hard edges and texture seams stay where they are)
await MeshoptSimplifier.ready;
function simplified(positions, normals, indices) {
  if (indices.length < 900) return indices;
  const [result] = MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(indices), positions, 3, normals, 3, [0.4, 0.4, 0.4], null,
    Math.floor(indices.length / 3 / 5) * 3, SIMPLIFY_ERROR, ["ErrorAbsolute"],
  );
  return result;
}

// ---------- sort every surface ----------
const surfaces = [];
const triangles = { before: 0, after: 0 };
for (const node of root.listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  // light differs per place, so nodes can't share a mesh anymore
  const own = mesh.listParents().filter((p) => p.propertyType === "Node").length > 1 ? mesh.clone() : mesh;
  node.setMesh(own);
  const matrix = node.getWorldMatrix();
  for (const prim of own.listPrimitives()) {
    const source = prim.getIndices().getArray();
    const positions = worldPositions(prim, matrix);
    const inMap =
      prim.getMaterial().getAlphaMode() === "OPAQUE" && !KEEP_WHOLE.test(node.getName())
        ? needsLightmap(positions, source)
        : new Uint8Array(source.length / 3);
    own.removePrimitive(prim);
    for (const [kind, flag] of [["vertex", 0], ["map", 1]]) {
      let picked = [];
      for (let t = 0; t < inMap.length; t++) {
        if (inMap[t] === flag) picked.push(source[t * 3], source[t * 3 + 1], source[t * 3 + 2]);
      }
      if (!picked.length) continue;
      triangles.before += picked.length / 3;
      if (!flag) picked = simplified(positions, worldNormals(prim, matrix), picked);
      triangles.after += picked.length / 3;
      const remap = new Map();
      const indices = Array.from(picked, (v) => {
        if (!remap.has(v)) remap.set(v, remap.size);
        return remap.get(v);
      });
      surfaces.push({ kind, node, mesh: own, matrix, prim: pickVertices(prim, [...remap.keys()], indices) });
    }
  }
}
console.log(`triangles: ${triangles.before} -> ${triangles.after}`);

// ---------- second UV set for the lightmap ----------
await watlas.Initialize();
const mapped = surfaces.filter((s) => s.kind === "map");
const pack = (texelsPerUnit) => {
  const atlas = new watlas.Atlas();
  for (const { prim, matrix } of mapped) {
    const positions = worldPositions(prim, matrix);
    const normals = worldNormals(prim, matrix);
    const indices = prim.getIndices().getArray();
    atlas.addMesh({
      vertexCount: positions.length / 3,
      vertexPositionData: positions,
      vertexPositionStride: 12,
      vertexNormalData: normals,
      vertexNormalStride: 12,
      indexCount: indices.length,
      indexData: indices,
    });
  }
  atlas.generate(
    { maxIterations: 2 },
    { padding: ATLAS_PADDING, texelsPerUnit, resolution: ATLAS_SIZE, bilinear: true, rotateChartsToAxis: true, rotateCharts: true },
  );
  return atlas;
};
// the highest density that still fits in one square texture
let texels = Number(process.env.TEXELS || 20);
let atlas = pack(texels);
while (atlas.atlasCount > 1 || atlas.width > ATLAS_SIZE || atlas.height > ATLAS_SIZE) {
  atlas.delete();
  texels *= 0.92;
  atlas = pack(texels);
}
console.log(
  `lightmap: ${mapped.length} surfaces, ${atlas.chartCount} charts, ${texels.toFixed(1)} texels per unit, ` +
    `${atlas.width}x${atlas.height}`,
);
mapped.forEach((surface, i) => {
  const result = atlas.getMesh(i);
  const sources = [];
  const uvs = new Float32Array(result.vertexCount * 2);
  for (let v = 0; v < result.vertexCount; v++) {
    const vertex = result.getVertex(v);
    sources.push(vertex.xref);
    uvs.set([vertex.uv[0] / ATLAS_SIZE, vertex.uv[1] / ATLAS_SIZE], v * 2);
  }
  const indices = new Uint32Array(result.indexCount);
  result.getIndexArray(indices);
  const next = pickVertices(surface.prim, sources, indices);
  const accessor = doc.createAccessor().setType("VEC2").setArray(uvs).setBuffer(root.listBuffers()[0]);
  next.setAttribute("TEXCOORD_1", accessor);
  // glTF wants TEXCOORD_0 whenever TEXCOORD_1 exists
  if (!next.getAttribute("TEXCOORD_0")) next.setAttribute("TEXCOORD_0", accessor);
  surface.prim = next;
});
atlas.delete();

// ---------- write everything for step 2 and 3 ----------
// The Blender side is two big meshes ("map" and "vertex") as raw arrays in world space:
// every surface keeps its own vertex range, so the baked light finds its way back.
const layout = { atlas: ATLAS_SIZE, texelsPerUnit: texels, surfaces: [] };
const materialNames = root.listMaterials().map((m) => m.getName());
if (new Set(materialNames).size !== materialNames.length) throw new Error("material names must be unique");
const group = () => ({ position: [], normal: [], uv0: [], uv1: [], index: [], material: [], vertices: 0 });
const groups = { map: group(), vertex: group() };
surfaces.forEach(({ kind, node, mesh, matrix, prim }, id) => {
  prim.setExtras({ surface: id, light: kind });
  mesh.addPrimitive(prim);
  const target = groups[kind];
  const count = prim.getAttribute("POSITION").getCount();
  const indices = prim.getIndices().getArray();
  layout.surfaces.push({ id, kind, first: target.vertices, count, node: node.getName(), material: prim.getMaterial().getName() });
  target.position.push(worldPositions(prim, matrix));
  target.normal.push(worldNormals(prim, matrix));
  target.uv0.push(prim.getAttribute("TEXCOORD_0")?.getArray() ?? new Float32Array(count * 2));
  target.uv1.push(prim.getAttribute("TEXCOORD_1")?.getArray() ?? new Float32Array(count * 2));
  target.index.push(Uint32Array.from(indices, (i) => i + target.vertices));
  target.material.push(new Uint32Array(indices.length / 3).fill(materialNames.indexOf(prim.getMaterial().getName())));
  target.vertices += count;
});
for (const [kind, target] of Object.entries(groups)) {
  for (const name of ["position", "normal", "uv0", "uv1", "index", "material"]) {
    writeFileSync(join(workDir, `${kind}-${name}.bin`), Buffer.concat(target[name].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))));
  }
  const triangles = target.material.reduce((sum, a) => sum + a.length, 0);
  console.log(`${kind}: ${target.material.length} surfaces, ${triangles} triangles, ${target.vertices} vertices`);
}
writeFileSync(join(workDir, "layout.json"), JSON.stringify(layout));

// Which triangle does every texel of the lightmap belong to, padding included? Thin edges
// often miss every texel center in the bake: step 3 fills those from the triangle's corners.
{
  const uv = Float32Array.from(groups.map.uv1.flatMap((a) => [...a]), (v) => v * ATLAS_SIZE);
  const index = Uint32Array.from(groups.map.index.flatMap((a) => [...a]));
  const owner = new Int32Array(ATLAS_SIZE * ATLAS_SIZE).fill(-1);
  const weights = new Float32Array(ATLAS_SIZE * ATLAS_SIZE * 2);
  const gap = new Float32Array(ATLAS_SIZE * ATLAS_SIZE).fill(Infinity);
  const REACH = ATLAS_PADDING;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [uv[index[t + k] * 2], uv[index[t + k] * 2 + 1]]);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - REACH));
    const x1 = Math.min(ATLAS_SIZE - 1, Math.ceil(Math.max(a[0], b[0], c[0]) + REACH));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - REACH));
    const y1 = Math.min(ATLAS_SIZE - 1, Math.ceil(Math.max(a[1], b[1], c[1]) + REACH));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        let distance = 0;
        let w = null;
        if (area) {
          const u = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / area;
          const v = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / area;
          if (u >= 0 && v >= 0 && u + v <= 1) w = [u, v];
        }
        if (!w) {
          // closest point on the three edges
          distance = Infinity;
          for (const [from, to, i, j] of [[a, b, 0, 1], [b, c, 1, 2], [c, a, 2, 0]]) {
            const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
            const along = Math.min(1, Math.max(0, ((px - from[0]) * dx + (py - from[1]) * dy) / (dx * dx + dy * dy || 1)));
            const d = Math.hypot(from[0] + dx * along - px, from[1] + dy * along - py);
            if (d >= distance) continue;
            distance = d;
            const corner = [0, 0, 0];
            corner[i] = 1 - along;
            corner[j] += along;
            w = [corner[0], corner[1]];
          }
        }
        const at = y * ATLAS_SIZE + x;
        if (distance > REACH + 0.5 || distance >= gap[at]) continue;
        gap[at] = distance;
        owner[at] = t / 3;
        weights.set(w, at * 2);
      }
    }
  }
  writeFileSync(join(workDir, "texel-triangle.bin"), Buffer.from(owner.buffer));
  writeFileSync(join(workDir, "texel-weights.bin"), Buffer.from(weights.buffer));
}

// Blender builds its materials from this list + the texture files
const textureFiles = new Map();
const materials = {};
for (const material of root.listMaterials()) {
  const file = (texture) => {
    if (!texture) return null;
    if (!textureFiles.has(texture)) {
      const name = `texture-${textureFiles.size}.${texture.getMimeType().split("/")[1]}`;
      writeFileSync(join(workDir, name), texture.getImage());
      textureFiles.set(texture, name);
    }
    return textureFiles.get(texture);
  };
  materials[material.getName()] = {
    color: material.getBaseColorFactor(),
    colorMap: file(material.getBaseColorTexture()),
    metallic: material.getMetallicFactor(),
    roughness: material.getRoughnessFactor(),
    metalRoughMap: file(material.getMetallicRoughnessTexture()),
    emissive: material.getEmissiveFactor(),
    emissiveMap: file(material.getEmissiveTexture()),
    emissiveStrength: material.getExtension("KHR_materials_emissive_strength")?.getEmissiveStrength() ?? 1,
    alphaMode: material.getAlphaMode(),
    transmission: material.getExtension("KHR_materials_transmission")?.getTransmissionFactor() ?? 0,
  };
}
writeFileSync(join(workDir, "materials.json"), JSON.stringify(materials, null, 1));

await doc.transform(prune({ keepAttributes: true, keepLeaves: true, keepExtras: true }));
// plain accessors: this copy is only read by step 3
for (const extension of root.listExtensionsUsed()) {
  if (extension.extensionName === "KHR_draco_mesh_compression") extension.dispose();
}
await io.write(join(workDir, "stage.glb"), doc);
console.log(`wrote stage.glb and the bake input to ${workDir}`);
