import { BufferAttribute, BufferGeometry, Matrix3, Matrix4, Mesh, Vector3 } from "three";

// The house arrives as ~540 separate meshes but only uses ~80 opaque materials.
// Every mesh is its own draw call in every pass, so the static, opaque ones are merged
// into one mesh per material right after loading: same vertices in the same places,
// same materials, roughly 4x fewer draw calls. Nodes that code looks up by name and
// anything transparent (needs per-object sorting) are left exactly as they are.

const textureChannels = (material) => {
  const channels = new Set();
  for (const value of Object.values(material)) {
    if (value?.isTexture && !value.userData.blank) channels.add(value.channel);
  }
  return channels;
};

// attributes this material really reads; anything else is dropped so meshes match
function neededAttributes(material) {
  const names = ["position", "normal"];
  for (const channel of textureChannels(material)) names.push(channel === 0 ? "uv" : `uv${channel}`);
  if (material.vertexColors) names.push("color");
  // where the baked light is stored (daylight/bakedLight.js)
  if (material.userData.attributes) names.push(...material.userData.attributes);
  return names;
}

function canMerge(mesh, keep) {
  if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || keep.has(mesh)) return false;
  // hidden or specially ordered objects would lose that in a merged mesh
  let visible = mesh.visible;
  mesh.traverseAncestors((parent) => {
    if (!parent.visible) visible = false;
  });
  // (no layer at all: gateView.js leaves it out just now)
  if (!visible || mesh.renderOrder !== 0 || mesh.layers.mask > 1) return false;
  const { material, geometry } = mesh;
  if (Array.isArray(material) || geometry.groups.length > 0) return false;
  if (Object.keys(geometry.morphAttributes).length > 0) return false;
  // blended / cut-out / refractive surfaces keep their own object (sorting, transmission)
  if (material.transparent || material.alphaTest > 0 || material.transmission > 0) return false;
  return true;
}

/** All static opaque meshes under `root`, without the nodes in `keepNames` (and what is under them). */
export function staticMeshes(root, keepNames) {
  const keep = new Set();
  for (const name of keepNames) root.getObjectByName(name)?.traverse((o) => keep.add(o));
  const meshes = [];
  root.traverse((object) => canMerge(object, keep) && meshes.push(object));
  return meshes;
}

const _at = new Vector3();
const _turn = new Matrix3();

/** Writes `from` into `into`, starting with vertex `start`, moved by `matrix`. */
function writeInto(into, from, start, name, matrix) {
  if (name !== "position" && name !== "normal") {
    into.array.set(from.array, start * into.itemSize);
    return;
  }
  if (name === "normal") _turn.getNormalMatrix(matrix);
  for (let i = 0; i < from.count; i++) {
    _at.fromBufferAttribute(from, i);
    if (name === "position") _at.applyMatrix4(matrix);
    else _at.applyNormalMatrix(_turn);
    into.setXYZ(start + i, _at.x, _at.y, _at.z);
  }
}

/** Writes the triangles of `parts` one after the other, and returns where each of them is now. */
export function writeCorners(index, parts) {
  let c = 0;
  return parts.map(({ from, start, count, vertex, sphere, seenFrom }) => {
    const piece = { start: c, count, sphere, seenFrom };
    for (let i = start; i < start + count; i++) index[c++] = from[i] + vertex;
    return piece;
  });
}
// every mesh keeps its numbers the same way, or they can't become one
const isAlike = (a, b) =>
  !a.isInterleavedBufferAttribute &&
  !b.isInterleavedBufferAttribute &&
  a.array.constructor === b.array.constructor &&
  a.itemSize === b.itemSize &&
  a.normalized === b.normalized;

/**
 * The parts a surface was put together from, each with a sphere around it: while the camera looks
 * elsewhere they can be left out (gateView.js). `seenFrom`: how far in front of the house the camera can
 * be to see it, 0 = the terrace never shows it.
 */
export function piecesOf(geometry) {
  const { pieces, seenFrom = Infinity } = geometry.userData;
  if (pieces) return pieces;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  return [{ start: 0, count: geometry.index.count, sphere: geometry.boundingSphere, seenFrom }];
}

// Across the house, so what is seen at once lies together
const across = ({ sphere: { center } }) => center.x + center.z;
/** What the terrace shows comes first, from the farthest place on. */
export const inOrder = (a, b) => (a.seenFrom === b.seenFrom ? across(a) - across(b) : b.seenFrom - a.seenFrom);

/**
 * Merges the static opaque meshes under `root` per material, in `root`'s space.
 * `guest`: another root in the same place, what is merged of it moves over to `root`.
 * `keepNames`: nodes (and everything under them) that must stay untouched.
 * It is a lot of work, so it pauses after every mesh: whoever calls it can wait for the next frame.
 * A finished one comes as { mesh, swap }: nothing changes until swap() puts it in the place of the
 * meshes it was made of.
 */
export function* mergeSlowly(root, keepNames, guest = null) {
  const byMaterial = new Map();
  const toRoot = new Map(); // mesh -> its place in the root it comes from
  for (const from of [root, guest]) {
    if (!from) continue;
    from.updateMatrixWorld(true);
    const inverse = new Matrix4().copy(from.matrixWorld).invert();
    for (const mesh of staticMeshes(from, keepNames)) {
      toRoot.set(mesh, new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld));
      byMaterial.set(mesh.material, [...(byMaterial.get(mesh.material) ?? []), mesh]);
    }
  }
  yield null;

  for (const [material, meshes] of byMaterial) {
    const attributes = neededAttributes(material);
    const usable = meshes.filter(({ geometry }) => geometry.index && attributes.every((name) => geometry.attributes[name]));
    if (usable.length < 2) continue;
    const first = usable[0].geometry.attributes;
    const group = usable.filter(({ geometry }) => attributes.every((name) => isAlike(first[name], geometry.attributes[name])));
    if (group.length < 2) continue;

    let [vertices, corners] = [0, 0];
    const parts = [];
    for (const mesh of group) {
      const { geometry } = mesh;
      for (const { start, count, sphere, seenFrom } of piecesOf(geometry)) {
        parts.push({ from: geometry.index.array, start, count, seenFrom, vertex: vertices, sphere: sphere.clone().applyMatrix4(toRoot.get(mesh)) });
      }
      vertices += geometry.attributes.position.count;
      corners += geometry.index.count;
    }
    parts.sort(inOrder);

    const geometry = new BufferGeometry();
    for (const name of attributes) {
      const { array, itemSize, normalized } = first[name];
      geometry.setAttribute(name, new BufferAttribute(new array.constructor(vertices * itemSize), itemSize, normalized));
    }
    const index = vertices > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
    geometry.setIndex(new BufferAttribute(index, 1));

    let v = 0;
    for (const mesh of group) {
      const from = mesh.geometry;
      for (const name of attributes) writeInto(geometry.attributes[name], from.attributes[name], v, name, toRoot.get(mesh));
      v += from.attributes.position.count;
      yield null;
    }
    geometry.userData.pieces = writeCorners(index, parts);
    geometry.userData.madeOf = group.flatMap((mesh) => mesh.geometry.userData.madeOf ?? []);
    yield null;

    const mesh = new Mesh(geometry, material);
    mesh.name = `merged:${material.name}`;
    mesh.castShadow = group.some((m) => m.castShadow);
    mesh.receiveShadow = group.some((m) => m.receiveShadow);
    const swap = () => {
      if (mesh.parent !== root) root.add(mesh);
      for (const original of group) {
        original.removeFromParent();
        original.geometry.dispose();
      }
    };
    yield { mesh, swap };
  }
}

/** The same at once. */
export function mergeStaticMeshes(root, keepNames) {
  for (const merged of mergeSlowly(root, keepNames)) merged?.swap();
}
