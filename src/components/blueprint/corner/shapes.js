// The house as a small model: only what one still recognises when it is as large as a stamp.
// Meters in the house, seen from above: x to the right, z towards the visitor.
import { AREAS, FLOOR } from "../map/views.mjs";

export { FLOOR };
export const WALL = 1.3; // cut off low, so that one looks into the rooms
export const HOUSE = [[-11, -14.2], [1.1, -14.2], [1.1, -10.4], [5, -10.4], [5, -6.2], [8.4, -6.2], [8.4, 10.8], [1.1, 10.8], [1.1, 11.8], [-11, 11.8]];
export const INNER = [[[1.1, -6.2], [5, -6.2]], [[1.1, 0.7], [8.4, 0.7]]]; // walls between the rooms
export const WINDOW = { x: -3.7, y: 1.85, z: 11.8, radius: 1.7 }; // the round one everybody comes in by

const box = (x1, z1, x2, z2, high) => ({ base: [[x1, z1], [x2, z1], [x2, z2], [x1, z2]], high });
export const THINGS = [
  { base: [[-7.5, -13], [-4.7, -13], [-4.7, -9.3], [-5.1, -8.9], [-7.1, -8.9], [-7.5, -9.3]], high: 0.6 }, // bed
  box(-10.6, -6.7, -9.4, -0.8, 0.8), // desk
  box(-9.4, -6.3, -7.2, -4.9, 0.75),
  box(1.5, -5.8, 7.8, -4.4, 0.95), // kitchen
  box(2.4, -2.6, 7, -1.3, 0.95),
  box(1.5, 1.6, 4.6, 2.7, 0.8), // lab
  box(6.9, 3.4, 8, 8.2, 0.8),
  box(1.5, 8.9, 5.6, 10, 0.8),
  { base: [[-4.9, 2.8], [-1.9, 4.9], [-2.9, 6.1], [-5.9, 4.1]], high: 0.55 }, // sofa
  box(-10.4, 8.2, -7.6, 9.8, 0.8), // workshop
  box(-0.7, -13.4, 0.6, -10.8, 0.6), // garden
];

/** The floor that is lit while the visitor is there, in the order of PLACES. */
export const LIT = AREAS.map((area) => {
  if (!area) return null;
  const [x1, z1, x2, z2] = area;
  return [[x1, z1], [x2, z1], [x2, z2], [x1, z2]];
});

export const CAR = [[-11.2, 14.9], [-7.4, 14.9], [-7.3, 26.2], [-8.2, 26.9], [-10.4, 26.9], [-11.3, 26.2]]; // the ground under it
// the bird lies on its hood: how high that is at z, and how it falls to the nose
export const HOOD = { at: 22.2, high: 1.31, falls: 0.112 };
// where the middle of the bird is on the plan, and how much longer it is drawn: from here one sees it at a slant
export const BIRD = { middle: 396, long: 1.28 };
