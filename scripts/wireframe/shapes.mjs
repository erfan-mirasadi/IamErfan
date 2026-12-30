// The shapes the site already serves, read back from their packed files, and the few sums both drawings need.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const ROOT = process.cwd();
const { resolve } = createRequire(path.join(ROOT, "scripts/lighting/package.json"));
const bring = async (name) => import(pathToFileURL(resolve(name)));
const { NodeIO } = await bring("@gltf-transform/core");
const { ALL_EXTENSIONS } = await bring("@gltf-transform/extensions");
const draco = (await bring("draco3dgltf")).default;

export const STEP = 0.005; // meters in one whole number of the files with the lines

// where the car stands, as in src/components/portfolio3d (it has its own axes)
const CAR = { x: -9.3, z: 24.3, floor: -1.021, meter: 2.5, lift: 0.044 };
const parked = ([x, y, z]) => [CAR.x - z * CAR.meter, CAR.floor + (y + CAR.lift) * CAR.meter, CAR.z + x * CAR.meter];

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "draco3d.decoder": await draco.createDecoderModule() });

/** Only the shapes: the pictures on them are other files. */
export async function load(name) {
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

export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a) => {
  const length = Math.hypot(...a) || 1;
  return a.map((v) => v / length);
};

export const lengthOf = (line) => line.slice(1).reduce((sum, point, i) => sum + Math.hypot(...minus(point, line[i])), 0);

/** Leaves out every point that is not needed to stay within `off` (Ramer, Douglas, Peucker). */
export function simpler(line, off) {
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

/** Points and triangles of one part, where it stands in the house. */
export function shapeOf(file, node, wants = () => true) {
  const m = node.getWorldMatrix();
  const points = [];
  const index = [];
  for (const part of node.getMesh().listPrimitives()) {
    if (!wants(part.getMaterial()?.getName() ?? "")) continue;
    const position = part.getAttribute("POSITION");
    const first = points.length;
    for (let i = 0; i < position.getCount(); i++) {
      const v = position.getElement(i, []);
      const world = [0, 1, 2].map((k) => m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]);
      points.push(file === "pontiac" ? parked(world) : world);
    }
    const triangles = part.getIndices();
    for (let i = 0; i < triangles.getCount(); i++) index.push(first + triangles.getScalar(i));
  }
  return { points, index };
}
