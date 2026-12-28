/**
 * Which surfaces of the house can be seen from the terrace? Most of the rooms are behind walls
 * there, but the graphics card still worked through every triangle of them, twice, and the
 * opening waited for their pictures. Used by step 5.
 *
 * Millions of lines of sight, from everywhere the camera stands on its way to the round
 * window: whatever they meet is seen. One of them is enough to keep a whole surface.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { BufferAttribute, BufferGeometry, DoubleSide, Matrix4, Ray, Vector3 } from "three";
import { MeshBVH, SAH } from "three-mesh-bvh";

// The flight outside, in house coordinates: from the nose of the car to the window (opening.js).
// loading/gateView.js trusts the result as long as the camera is within STRAY of it.
const WALK = [
  [-7.66, 0.69, 31.40],
  [-7.04, 0.74, 30.29],
  [-6.47, 0.84, 28.81],
  [-5.95, 0.99, 27.02],
  [-5.48, 1.16, 25.01],
  [-5.05, 1.34, 22.84],
  [-4.67, 1.52, 20.58],
  [-4.33, 1.69, 18.31],
  [-4.04, 1.84, 16.09],
  [-3.84, 1.92, 14.41],
  [-3.70, 1.97, 13.22],
  [-3.65, 1.98, 12.75],
];
const OPENING = 3; // up to here the visitor sees the first picture
const STRAY = 0.26; // the cursor moves the camera a little
const WINDOW = { x: -3.77, y: 1.91, z: 12, radius: 1.4 };
const LINES = 3e6;
const THROUGH_WINDOW = 0.85; // the rest looks everywhere

/** "mesh/primitive" (numbers in the file) -> { triangles, hits, opening: its part of the first picture } */
export async function seenFromGate(path) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
  });
  const root = (await io.read(path)).getRoot();
  const meshes = root.listMeshes();
  const surfaces = new Map();
  // what stops the eye, and what one can look through
  const groups = [true, false].map((solid) => ({ solid, position: [], owner: [] }));
  const at = new Vector3();
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const toWorld = new Matrix4().fromArray(node.getWorldMatrix());
    mesh.listPrimitives().forEach((prim, i) => {
      const index = prim.getIndices().getArray();
      const from = prim.getAttribute("POSITION");
      const surface = { triangles: index.length / 3, hits: 0, opening: 0 };
      surfaces.set(`${meshes.indexOf(mesh)}/${i}`, surface);
      const { position, owner } = groups[prim.getMaterial().getAlphaMode() === "OPAQUE" ? 0 : 1];
      const corner = [];
      for (const v of index) {
        at.fromArray(from.getElement(v, corner)).applyMatrix4(toWorld);
        position.push(at.x, at.y, at.z);
      }
      for (let t = 0; t < index.length; t += 3) owner.push(surface);
    });
  }
  const [walls, panes] = groups.map(({ position, owner }) => {
    const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    geometry.setIndex(new BufferAttribute(new Uint32Array(position.length / 3).map((_, i) => i), 1));
    return { owner, tree: new MeshBVH(geometry, { indirect: true, strategy: SAH }) };
  });

  let state = 7;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const stray = () => (random() * 2 - 1) * STRAY;
  const OUTSIDE = 12.2; // never stray through the wall
  const ray = new Ray();
  let openings = 0;
  for (let i = 0; i < LINES; i++) {
    const along = random() * (WALK.length - 1);
    const step = Math.floor(along);
    ray.origin.fromArray(WALK[step]).lerp(at.fromArray(WALK[step + 1]), along - step);
    ray.origin.set(ray.origin.x + stray(), ray.origin.y + stray(), Math.max(ray.origin.z + stray(), OUTSIDE));
    const through = random() < THROUGH_WINDOW;
    if (through) {
      const [turn, r] = [random() * Math.PI * 2, Math.sqrt(random()) * WINDOW.radius];
      ray.direction.set(WINDOW.x + Math.cos(turn) * r, WINDOW.y + Math.sin(turn) * r, WINDOW.z).sub(ray.origin);
    } else ray.direction.set(random() - 0.5, random() - 0.5, random() - 0.5);
    ray.direction.normalize();
    const opening = through && step < OPENING;
    if (opening) openings++;
    const see = (surface) => {
      surface.hits++;
      if (opening) surface.opening++;
    };
    const hit = walls.tree.raycastFirst(ray, DoubleSide);
    if (hit) see(walls.owner[hit.faceIndex]);
    for (const pane of panes.tree.raycast(ray, DoubleSide, 0, hit?.distance ?? Infinity)) see(panes.owner[pane.faceIndex]);
  }
  for (const surface of surfaces.values()) surface.opening /= openings;
  return surfaces;
}
