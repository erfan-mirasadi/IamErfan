import { Matrix4 } from "three";

/** A small seeded random: the same plants on every visit. */
export function random(seed) {
  let state = seed;
  return (min = 0, max = 1) => {
    state = (state * 16807) % 2147483647;
    return min + ((state - 1) / 2147483646) * (max - min);
  };
}

/** Puts one leaf (createHangingVines.js) where its stalk ends. tip: where it points, face: where its upper side looks. */
export function leafMatrix(at, tip, face, long, wide) {
  const y = tip.clone().normalize();
  const z = face.clone().addScaledVector(y, -face.dot(y)).normalize();
  const x = y.clone().cross(z);
  return new Matrix4().makeBasis(x.multiplyScalar(wide), y.multiplyScalar(long), z.multiplyScalar(long)).setPosition(at);
}
