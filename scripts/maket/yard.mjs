// The yard of the miniature. Its boards end in line with the wall of the house, and for that the car stands a little
// further inside than the real one. Besides the car there are a railing at the pool and the palms in their pots.
export const BOARDS = { from: -11.42, to: -1.02, count: 17 }; // x in meters, the first is the outside of the wall
export const CAR_MOVED = 0.75;
const GROUND = -1.34;
const DECK = -1.06;
const RAIL = { x: -1.28, from: 12.9, to: 31.7, posts: 13 };
const POTS = [
  { x: 2.5, z: 13.2, size: 0.95, turn: 0.4 },
  { x: 4.7, z: 13.5, size: 0.7, turn: 2.2 },
  { x: 7.1, z: 13.1, size: 1.1, turn: 4.1 },
];

const plus = (a, b, t = 1) => a.map((v, k) => v + b[k] * t);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => a.map((v) => v / (Math.hypot(...a) || 1));

const shape = () => ({ points: [], index: [] });

/** A bar with four sides from a to b. */
function bar({ points, index }, a, b, thick) {
  const along = unit(plus(b, a, -1));
  const side = unit(cross(along, Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const up = cross(side, along);
  const first = points.length;
  for (const at of [a, b])
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) points.push(plus(plus(at, side, u * thick), up, v * thick));
  const quad = (...corners) => index.push(...[0, 1, 2, 0, 2, 3].map((i) => first + corners[i]));
  for (let i = 0; i < 4; i++) quad(i, (i + 1) % 4, 4 + ((i + 1) % 4), 4 + i);
  quad(3, 2, 1, 0);
  quad(4, 5, 6, 7);
}

function railing() {
  const made = shape();
  const at = (z, height) => [RAIL.x, DECK + height, z];
  for (let i = 0; i < RAIL.posts; i++) {
    const z = RAIL.from + ((RAIL.to - RAIL.from) * i) / (RAIL.posts - 1);
    bar(made, at(z, 0), at(z, 1.75), 0.045);
  }
  for (const [height, thick] of [[1.75, 0.06], [1.2, 0.028], [0.72, 0.028]]) bar(made, at(RAIL.from, height), at(RAIL.to, height), thick);
  return made;
}

/** The palm of the kitchen and its pot, as on the terrace of the site (scene/outdoor/createPierPlants.js). */
function palms(palm, planter) {
  const bounds = (points) => [0, 1, 2].map((k) => [Math.min(...points.map((p) => p[k])), Math.max(...points.map((p) => p[k]))]);
  const [x, y, z] = bounds(planter.points);
  const rim = [(x[0] + x[1]) / 2, y[1], (z[0] + z[1]) / 2];
  const tall = y[1] - y[0];
  const copies = (source, wide, lift) => {
    const made = shape();
    for (const { x, z, size, turn } of POTS) {
      const first = made.points.length;
      const [c, s] = [Math.cos(turn) * size, Math.sin(turn) * size];
      for (const point of source.points) {
        const [u, v, w] = plus(point, rim, -1);
        made.points.push([x + (u * c + w * s) * wide, GROUND + (tall * 1.6 + v * lift) * size, z + (w * c - u * s) * wide]);
      }
      for (const i of source.index) made.index.push(first + i);
    }
    return made;
  };
  return { leaves: copies(palm, 0.8, 0.8), pots: copies(planter, 1, 1.6) };
}

/** name -> points and triangles */
export function yardThings(palm, planter) {
  const { leaves, pots } = palms(palm, planter);
  return { "yard-rail": railing(), "yard-palms": leaves, "yard-pots": pots };
}
