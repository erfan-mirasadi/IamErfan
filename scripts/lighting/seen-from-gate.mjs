/**
 * Which surfaces of the house can be seen from the terrace, and from how far away? Most of the
 * rooms are behind walls there, and by the car even most of what is left, but the graphics card
 * still worked through every triangle of them, twice, and the opening waited for their pictures.
 * Used by step 5.
 *
 * Millions of lines of sight, from everywhere the camera stands on its way to the round
 * window: whatever they meet is seen. One of them is enough to keep a whole surface.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { BufferAttribute, BufferGeometry, DoubleSide, Matrix4, Ray, Vector3 } from "three";
import { MeshBVH, SAH } from "three-mesh-bvh";
import { createPathCamera } from "../../src/components/portfolio3d/cameraPath.js";
import { OPENING_END, flyIn, opening } from "../../src/components/portfolio3d/opening.js";
import { HOUSE_AT } from "../../src/components/portfolio3d/place.js";

const STEPS = 25; // the flight outside in so many parts, all the same time for the visitor
const OPENING = 7; // up to here they see the first picture
const LEAN = { yaw: 0.42, pitch: 0.22 }; // the cursor moves the camera a little
const WINDOW = { x: -3.77, y: 1.91, z: 12, radius: 1.8 }; // with its rim
const FRAME = 11; // what reaches further than this is a part of it, and shows in the hairlines between its rings
const LINES = 12e6;
const THROUGH_WINDOW = 0.85; // the rest looks everywhere

/**
 * "mesh/primitive" (numbers in the file) -> { triangles, opening, seenFrom }
 * opening: its part of the first picture. seenFrom: how far in front of the house the camera can be to
 * see it (z in house coordinates), 0 = the terrace never shows it, Infinity = always
 */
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
      const surface = { triangles: index.length / 3, opening: 0, first: STEPS, front: -Infinity };
      surfaces.set(`${meshes.indexOf(mesh)}/${i}`, surface);
      const { position, owner } = groups[prim.getMaterial().getAlphaMode() === "OPAQUE" ? 0 : 1];
      const corner = [];
      for (const v of index) {
        at.fromArray(from.getElement(v, corner)).applyMatrix4(toWorld);
        position.push(at.x, at.y, at.z);
        surface.front = Math.max(surface.front, at.z);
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
  const either = (most) => (random() * 2 - 1) * most;
  const home = new Vector3(...HOUSE_AT);
  const start = createPathCamera(OPENING_END);
  const turn = start.quaternion.clone();
  const LAST = 0.965; // of the flight: right in front of the window
  const farthest = new Array(STEPS).fill(0);
  const ray = new Ray();
  let openings = 0;
  for (let i = 0; i < LINES; i++) {
    const along = random() * STEPS;
    const step = Math.floor(along);
    opening.place = (along / STEPS) * LAST * OPENING_END;
    ray.origin.copy(start.position);
    flyIn(ray.origin, turn.copy(start.quaternion), { yaw: either(LEAN.yaw), pitch: either(LEAN.pitch) }, random() < 0.5 ? 1.8 : 0.5);
    ray.origin.sub(home);
    farthest[step] = Math.max(farthest[step], ray.origin.z);
    const through = random() < THROUGH_WINDOW;
    if (through) {
      const [turn, r] = [random() * Math.PI * 2, Math.sqrt(random()) * WINDOW.radius];
      ray.direction.set(WINDOW.x + Math.cos(turn) * r, WINDOW.y + Math.sin(turn) * r, WINDOW.z).sub(ray.origin);
    } else ray.direction.set(random() - 0.5, random() - 0.5, random() - 0.5);
    ray.direction.normalize();
    const early = through && step < OPENING;
    if (early) openings++;
    const see = (surface) => {
      surface.first = Math.min(surface.first, step);
      if (early) surface.opening++;
    };
    const hit = walls.tree.raycastFirst(ray, DoubleSide);
    if (hit) see(walls.owner[hit.faceIndex]);
    for (const pane of panes.tree.raycast(ray, DoubleSide, 0, hit?.distance ?? Infinity)) see(panes.owner[pane.faceIndex]);
  }
  for (const surface of surfaces.values()) {
    surface.opening /= openings;
    // one step earlier, a line can miss something small
    surface.seenFrom = surface.first === STEPS ? 0 : surface.first < 2 || surface.front > FRAME ? Infinity : Number(farthest[surface.first - 1].toFixed(1));
  }
  return surfaces;
}
