// The house as one small drawing (src/components/blueprint/HouseDrawing.jsx): the lines of the map for an
// upright window, laid flat on a sheet without perspective. It is part of the HTML, so the loading screen,
// the corner of the house and the pages around it show the map before any of its files are there.
// Run after map.mjs, from the root of the repository: node scripts/wireframe/drawing.mjs
//
// Writes src/components/blueprint/drawing.json: main = what one still reads when the house is as large as
// a stamp, fine = the rest. Both are cut into strokes of about the same length, in the order the pen draws
// them: [path, pathLength]. With that pathLength the longest line of a stroke is 1 long, so one dash of 1
// draws all of its lines at once. car = the outline of the car: its body hides the lit floor under it.
import { readFileSync, writeFileSync } from "node:fs";
import { DRAWING, HOUSE, PIVOT, VIEWS, WINDOW } from "../../src/components/blueprint/map/views.mjs";

const STEP = 0.005; // meters in one whole number of the file, as in map.mjs
const CAR = 0; // whose lines they are: the first place is the yard with the car
const SHORTEST = 0.7; // meters: shorter lines are specks on a small screen
// meters a line has to be long to stay when the house is small: walls, the car, what stands in the rooms
const MAIN = { [HOUSE]: 1.2, [WINDOW]: 1.5, [CAR]: 0.9, things: 3 };
const STROKES = 28;
const GATE = [-7.4, 0, 31]; // the pen starts where the visitor stands

// The hood belongs to the bird when the house is small: nothing else is drawn on it, nor on the nose under it
const isOnHood = ([x, y, z]) => (x > -10.3 && x < -8.3 && z > 22.7 && z < 24.6) || (y > 0.3 && y < 0.82 && z > 26.35);
const isWheel = (points, long) => long < 1.7 && points.every(([, y]) => y < 0.3); // short lines low on its sides

const { yaw, pitch } = VIEWS.tall;
const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
// the same sums as onScreen in components/pages/house/wire.js, without perspective
const onSheet = (point) => {
  const [x, y, z] = point.map((v, i) => v - PIVOT[i]);
  return [DRAWING.x + (x * cy - z * sy) * DRAWING.perMeter, DRAWING.y - (y * cp - (x * sy + z * cy) * sp) * DRAWING.perMeter];
};

const lengthOf = (points) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, k) => v - points[i][k])), 0);
/** Leaves out every point that is not needed to stay within `off` (Ramer, Douglas, Peucker). */
function simpler(line, off) {
  if (line.length < 3) return line;
  const [a, b] = [line[0], line.at(-1)];
  const way = [b[0] - a[0], b[1] - a[1]];
  const long = way[0] ** 2 + way[1] ** 2 || 1e-9;
  let [far, at] = [0, 0];
  line.forEach(([x, y], i) => {
    const t = Math.min(Math.max(((x - a[0]) * way[0] + (y - a[1]) * way[1]) / long, 0), 1);
    const away = Math.hypot(x - a[0] - way[0] * t, y - a[1] - way[1] * t);
    if (away > far) [far, at] = [away, i];
  });
  return far <= off ? [a, b] : [...simpler(line.slice(0, at + 1), off).slice(0, -1), ...simpler(line.slice(at), off)];
}

const bytes = readFileSync("public/models/map-tall.bin");
const numbers = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
const lines = [];
for (let i = 0; i < numbers.length; ) {
  const [count, whose] = [numbers[i], numbers[i + 1]];
  let points = Array.from({ length: count }, (_, n) => [0, 1, 2].map((k) => numbers[i + 2 + n * 3 + k] * STEP));
  i += 2 + count * 3;
  const long = lengthOf(points);
  if (long < SHORTEST) continue;
  const away = (point) => Math.hypot(...point.map((v, k) => v - GATE[k]));
  if (away(points.at(-1)) < away(points[0])) points = points.reverse(); // the pen walks into the house
  const isMain = whose === CAR ? long > MAIN[CAR] && !isWheel(points, long) && !points.every(isOnHood) : long >= (MAIN[whose] ?? MAIN.things);
  const sheet = simpler(points.map(onSheet), isMain ? 1.5 : 1).map((point) => point.map(Math.round));
  if (sheet.flat().some((v, k) => v < 0 || v > (k % 2 ? DRAWING.high : DRAWING.wide))) throw new Error("a line leaves the sheet: DRAWING in views.mjs is too small");
  lines.push({ isMain, isCar: whose === CAR, sheet, long: lengthOf(sheet), away: away(points[0]) });
}

/** The line around all of these points. */
function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (all) => {
    const kept = [];
    for (const p of all) {
      while (kept.length > 1) {
        const [a, b] = kept.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        kept.pop();
      }
      kept.push(p);
    }
    return kept.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

const pathOf = ({ sheet }) => {
  const steps = sheet.slice(1).flatMap(([x, y], i) => [x - sheet[i][0], y - sheet[i][1]]);
  return `M${sheet[0].join(" ")}l${steps.map((v, i) => (i && v >= 0 ? " " : "") + v).join("")}`;
};
/** Cuts the lines into strokes of about the same length, the nearest first. */
function strokesOf(all, whole) {
  const count = Math.max(1, Math.round((STROKES * all.reduce((sum, { long }) => sum + long, 0)) / whole));
  const each = all.reduce((sum, { long }) => sum + long, 0) / count;
  const strokes = [[]];
  let drawn = 0;
  for (const line of all.sort((a, b) => a.away - b.away)) {
    if (drawn >= each * strokes.length && strokes.length < count) strokes.push([]);
    strokes.at(-1).push(line);
    drawn += line.long;
  }
  return strokes.map((stroke) => {
    const [sum, longest] = [stroke.reduce((s, { long }) => s + long, 0), Math.max(...stroke.map(({ long }) => long))];
    return [stroke.map(pathOf).join(""), Math.ceil((sum / longest) * 100) / 100];
  });
}

const whole = lines.reduce((sum, { long }) => sum + long, 0);
const drawing = {
  main: strokesOf(lines.filter(({ isMain }) => isMain), whole),
  fine: strokesOf(lines.filter(({ isMain }) => !isMain), whole),
  car: `M${hull(lines.filter(({ isMain, isCar }) => isMain && isCar).flatMap(({ sheet }) => sheet)).map((point) => point.join(" ")).join("L")}Z`,
};
writeFileSync("src/components/blueprint/drawing.json", `${JSON.stringify(drawing)}\n`);
const size = (strokes) => strokes.reduce((sum, [path]) => sum + path.length, 0);
console.log(`${lines.length} lines: main ${drawing.main.length} strokes, ${size(drawing.main)} bytes, fine ${drawing.fine.length} strokes, ${size(drawing.fine)} bytes`);
