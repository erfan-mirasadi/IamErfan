import { ImageLoader, LinearFilter, NoColorSpace } from "three";
import { OCCLUSION_POINTS_URL, OCCLUSION_WALLS_URL } from "../loading/sceneAssets";
import { seenMap } from "./layers";

// How open every spot of the house is, followed with rays offline (scripts/lighting/occlusion.mjs):
// a picture for the walls, in the same places as their lightmap, and one byte for every corner of the
// rest. Only step 2 of layers.js shows it, so it is downloaded when somebody wants to see that.

let points = null; // mesh -> its bytes
let here = null;

/** Downloads it once. Never fails: without it that step is a plain white house. */
export const loadOcclusion = () =>
  (here ??= Promise.all([bringWalls(), bringPoints()]).catch((error) => console.warn("[Loader] no occlusion", error)));

async function bringWalls() {
  const image = await new ImageLoader().loadAsync(OCCLUSION_WALLS_URL);
  Object.assign(seenMap, { image, flipY: false, generateMipmaps: false, minFilter: LinearFilter, colorSpace: NoColorSpace, needsUpdate: true });
}

async function bringPoints() {
  const answer = await fetch(OCCLUSION_POINTS_URL);
  if (!answer.ok) throw new Error(`${OCCLUSION_POINTS_URL}: ${answer.status}`);
  const bytes = await new Response(answer.body.pipeThrough(new DecompressionStream("deflate"))).arrayBuffer();
  const [count] = new Uint32Array(bytes, 0, 1);
  const table = new Uint32Array(bytes, 4, count * 2);
  points = new Map();
  let at = 4 + count * 8;
  for (let i = 0; i < count; i++) {
    points.set(table[i * 2], new Uint8Array(bytes, at, table[i * 2 + 1]));
    at += table[i * 2 + 1];
  }
}

/**
 * Writes it to everything under `root`, into the byte that the baked light leaves free. A geometry
 * knows which meshes of the files it was put together from (loading/sceneLoader.js).
 */
export function* spreadOcclusion(root) {
  if (!points) return;
  const geometries = new Set();
  root.traverse(({ isMesh, geometry }) => isMesh && geometry.attributes._bakedday && geometry.userData.madeOf && !geometry.userData.hasOcclusion && geometries.add(geometry));
  for (const { attributes, userData } of geometries) {
    userData.hasOcclusion = true;
    const { _bakedday: light } = attributes;
    const parts = userData.madeOf.map((mesh) => points.get(mesh));
    if (parts.some((part) => !part) || parts.reduce((sum, { length }) => sum + length, 0) !== light.count) {
      console.warn("[Loader] the occlusion is older than the house");
      continue;
    }
    let v = 0;
    for (const part of parts) for (const seen of part) light.array[v++ * light.itemSize + 3] = seen;
    light.needsUpdate = true;
    yield null;
  }
}
