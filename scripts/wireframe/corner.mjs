// The car of the small model in the corner of the house (src/components/blueprint/corner): the long lines
// of the car on the map, with as few points as its size there needs.
// Run after map.mjs, from the root of the repository: node scripts/wireframe/corner.mjs
import { readFileSync, writeFileSync } from "node:fs";

const STEP = 0.005; // meters in one whole number of the file, as in map.mjs
const CAR = 0; // whose lines they are: the first place is the yard with the car
const LONG = 0.9; // meters: shorter lines would only be dots
const CLOSE = 0.1; // meters a point may lie beside the line without it
// The hood belongs to the bird: nothing else is drawn on it, nor on the nose under it. x, z in meters
const isOnHood = ([x, y, z]) => (x > -10.3 && x < -8.3 && z > 22.7 && z < 24.6) || (y > 0.3 && y < 0.82 && z > 26.35);
const SMALL = 1.7; // meters: lines low on its sides that are shorter than this belong to the wheels and are left out

const lengthOf = (points) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, k) => v - points[i][k])), 0);
function simpler(points) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points.at(-1)];
  const way = b.map((v, k) => v - a[k]);
  const long = way.reduce((sum, v) => sum + v * v, 0) || 1e-9;
  let [far, at] = [0, 0];
  points.forEach((p, i) => {
    const t = Math.min(Math.max(p.reduce((sum, v, k) => sum + (v - a[k]) * way[k], 0) / long, 0), 1);
    const off = Math.hypot(...p.map((v, k) => v - a[k] - way[k] * t));
    if (off > far) [far, at] = [off, i];
  });
  return far < CLOSE ? [a, b] : [...simpler(points.slice(0, at + 1)).slice(0, -1), ...simpler(points.slice(at))];
}

const bytes = readFileSync("public/models/map-tall.bin");
const numbers = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
const lines = [];
for (let i = 0; i < numbers.length; ) {
  const [count, whose] = [numbers[i], numbers[i + 1]];
  const points = Array.from({ length: count }, (_, n) => [0, 1, 2].map((k) => numbers[i + 2 + n * 3 + k] * STEP));
  const isSmall = lengthOf(points) < SMALL && points.every(([, y]) => y < 0.3);
  if (whose === CAR && lengthOf(points) > LONG && !isSmall && !points.every(isOnHood)) lines.push(simpler(points).flat().map((v) => Math.round(v * 100)));
  i += 2 + count * 3;
}
writeFileSync("src/components/blueprint/corner/car.json", `${JSON.stringify(lines)}\n`); // centimeters: x, y, z, x, y, z…
console.log(`${lines.length} lines, ${lines.flat().length / 3} points`);
