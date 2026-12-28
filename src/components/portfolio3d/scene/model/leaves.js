import { Matrix4, Vector3 } from "three";

// The fan palms: one stands on the shelf in the garden corner, one in the kitchen, and their
// copies on the terrace.

export const LEAVES = "LIVISTONA_CHINENSIS_Mat";
const CURTAIN = "KB3D_CPI_TarpTranslTrim.002";

/**
 * The model says that leaves are see-through, but there is no hole in their picture: they are cut
 * out in the shape itself. Blended, each was drawn twice, all of them on top of each other in no
 * order at all, and before or after a curtain as a whole. Solid, every pixel knows what is in front.
 * And the curtain is cloth, not metal.
 */
export function repairPlant(material) {
  if (material?.name === LEAVES) Object.assign(material, { transparent: false, depthWrite: true });
  if (material?.name === CURTAIN) material.metalness = 0;
  return material;
}

// The curtain hangs around the front of the shelf like a U, open to the wall. Seen from above, in
// meters of the house: its two sides, and where each of them begins (z grows towards the front).
const LEFT = { x: -0.29, from: -11.42, to: -11.27 };
const RIGHT = { x: 0.405, from: -11.92, to: -11.72 };
const BEND = 0.2; // so far away from the cloth a leaf starts to give way

const _at = new Vector3();
const _back = new Matrix4();
const smooth = (from, to, x) => {
  const t = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};
// leaves alone what is further than BEND from the cloth, and lets nothing reach it
const giveWay = (gap) => (gap >= BEND ? gap : BEND * Math.exp(gap / BEND - 1));

/** The leaves that went through the cloth lean against it from the inside. Once, while loading. */
export function bendLeaves(mesh) {
  const position = mesh.geometry.attributes.position;
  _back.copy(mesh.matrixWorld).invert();
  for (let i = 0; i < position.count; i++) {
    _at.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    const { x, z } = _at;
    const right = RIGHT.x - giveWay(RIGHT.x - x) - x;
    const left = LEFT.x + giveWay(x - LEFT.x) - x;
    _at.x += right * smooth(RIGHT.from, RIGHT.to, z) + left * smooth(LEFT.from, LEFT.to, z);
    _at.applyMatrix4(_back);
    position.setXYZ(i, _at.x, _at.y, _at.z);
  }
}
