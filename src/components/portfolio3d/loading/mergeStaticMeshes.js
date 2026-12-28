import { BufferGeometry, Matrix4, Mesh } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// The house arrives as ~540 separate meshes but only uses ~80 opaque materials.
// Every mesh is its own draw call in every pass, so the static, opaque ones are merged
// into one mesh per material right after loading: same vertices in the same places,
// same materials, roughly 4x fewer draw calls. Nodes that code looks up by name and
// anything transparent (needs per-object sorting) are left exactly as they are.

const textureChannels = (material) => {
  const channels = new Set();
  for (const value of Object.values(material)) {
    if (value?.isTexture) channels.add(value.channel);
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

/**
 * Merges the static opaque meshes under `root` per material, in `root`'s space.
 * `guest`: another root in the same place, what is merged of it moves over to `root`.
 * `keepNames`: nodes (and everything under them) that must stay untouched.
 * Returns the work in steps, one per material, so it can be spread over many frames.
 */
export function planMerge(root, keepNames, guest = null) {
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

  const steps = [];
  for (const [material, meshes] of byMaterial) {
    const attributes = neededAttributes(material);
    const usable = meshes.filter((mesh) =>
      attributes.every((name) => mesh.geometry.attributes[name]),
    );
    // mergeGeometries needs all of them indexed or all of them not
    for (const indexed of [true, false]) {
      const group = usable.filter((mesh) => Boolean(mesh.geometry.index) === indexed);
      if (group.length < 2) continue;
      steps.push(() => {
        // what the terrace shows comes first, so out there the rest can be left out (gateView.js)
        const isBehind = (mesh) => Boolean(mesh.geometry.userData.behind);
        group.sort((a, b) => isBehind(a) - isBehind(b));
        const corners = ({ geometry }) => (geometry.index ?? geometry.attributes.position).count;
        const shown = group.reduce((sum, mesh) => sum + (isBehind(mesh) ? 0 : corners(mesh)), 0);

        // work on copies in root space, the originals stay valid if merging fails
        const copies = group.map((mesh) => {
          const copy = new BufferGeometry();
          for (const name of attributes) copy.setAttribute(name, mesh.geometry.attributes[name].clone());
          if (indexed) copy.setIndex(mesh.geometry.index.clone());
          return copy.applyMatrix4(toRoot.get(mesh));
        });
        const geometry = mergeGeometries(copies, false);
        copies.forEach((copy) => copy.dispose());
        if (!geometry) return; // incompatible attribute types: leave these alone

        geometry.userData.shown = shown;
        const mesh = new Mesh(geometry, material);
        mesh.name = `merged:${material.name}`;
        mesh.castShadow = group.some((m) => m.castShadow);
        mesh.receiveShadow = group.some((m) => m.receiveShadow);
        root.add(mesh);
        for (const original of group) {
          original.removeFromParent();
          original.geometry.dispose();
        }
      });
    }
  }
  return steps;
}

/** The same at once. */
export function mergeStaticMeshes(root, keepNames) {
  for (const step of planMerge(root, keepNames)) step();
}
