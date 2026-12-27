#!/usr/bin/env node
/**
 * Makes public/textures/boards.webp: eight planks of weathered wood, one above the other, with
 * grain, knots and worn spots. daylight/facade.js lays the terrace floor with them, every plank
 * picked and shifted at random, so the floor never repeats.
 *
 * Usage: node boards-texture.mjs <repo root>
 * red/green: slope of the surface, blue: tone (0.5 = the color of the floor)
 */
import { join } from "node:path";
import sharp from "sharp";

const SIZE = 1024,
  BOARDS = 8,
  TALL = SIZE / BOARDS;
let seed = 11;
const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
// value noise with its own number of cells along and across, repeats at the borders
function noise(across, down) {
  const grid = Float32Array.from({ length: across * down }, random);
  const ease = (t) => t * t * (3 - 2 * t);
  return (u, v) => {
    // 0..1
    const x = (((u % 1) + 1) % 1) * across,
      y = (((v % 1) + 1) % 1) * down;
    const ix = Math.floor(x),
      iy = Math.floor(y),
      fx = ease(x - ix),
      fy = ease(y - iy);
    const at = (a, b) => grid[(b % down) * across + (a % across)];
    return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy - 0.5;
  };
}
const height = new Float32Array(SIZE * SIZE),
  tone = new Float32Array(SIZE * SIZE);
const cloudA = noise(6, 6),
  cloudB = noise(14, 14),
  cloudC = noise(40, 40),
  speck = noise(340, 340),
  sand = noise(512, 512);
for (let b = 0; b < BOARDS; b++) {
  const flow = noise(5, 3),
    flow2 = noise(11, 4),
    rings = noise(3, 26),
    fine = noise(9, 64),
    hair = noise(34, 110),
    bow = noise(4, 1);
  const knots = Array.from({ length: 1 + Math.floor(random() * 3) }, () => ({
    x: random(),
    y: 0.2 + random() * 0.6,
    r: 0.1 + random() * 0.14,
    s: 0.7 + random(),
  }));
  const lift = (random() - 0.5) * 0.5,
    shade = (random() - 0.5) * 0.34,
    grain = 0.6 + random() * 0.7;
  for (let j = 0; j < TALL; j++)
    for (let i = 0; i < SIZE; i++) {
      const u = i / SIZE,
        v = j / TALL,
        p = (b * TALL + j) * SIZE + i;
      let w = v + flow(u, v) * 0.16 + flow2(u, v) * 0.05,
        ringed = 0;
      for (const k of knots) {
        // the grain runs around a knot
        let dx = u - k.x;
        dx -= Math.round(dx);
        dx *= 8 * 0.42;
        const dy = v - k.y;
        const d = Math.hypot(dx, dy * 1.0) / k.r;
        w += Math.sign(dy || 1) * Math.exp(-d * d * 0.6) * k.r * 0.75;
        ringed += Math.exp(-d * d * 3) * (0.4 + 0.6 * Math.sin(d * 14)) * k.s;
      }
      const g = rings(u, w) * 1.1 + fine(u, w) * 0.8 + hair(u, w) * 0.55;
      height[p] = g * grain + ringed * 0.5 + bow(u, 0.5) * 0.25 + lift + sand(i / SIZE, (b * TALL + j) / SIZE) * 0.35;
      const V = (b * TALL + j) / SIZE;
      tone[p] =
        shade +
        cloudA(u, V) * 0.5 +
        cloudB(u, V) * 0.34 +
        cloudC(u, V) * 0.2 +
        g * grain * 0.42 -
        ringed * 0.12 +
        speck(u, V) * 0.22 +
        sand(u, V) * 0.14;
    }
}
// air bubbles: small round holes, more of them in some places
for (let n = 0; n < 900; n++) {
  const x = random() * SIZE,
    y = random() * SIZE;
  if (cloudA(x / SIZE, y / SIZE) < random() * 0.7 - 0.35) continue;
  const r = 0.8 + random() ** 4 * 5.5;
  for (let j = -7; j <= 7; j++)
    for (let i = -7; i <= 7; i++) {
      // a pixel is twice as wide as tall on the wall
      const d = Math.hypot(i * 2, j) / r;
      if (d > 1.25) continue;
      const p = ((Math.round(y) + j + SIZE) % SIZE) * SIZE + ((Math.round(x) + i + SIZE) % SIZE);
      const hole = Math.max(0, 1 - d * d);
      height[p] -= hole * 1.6;
      tone[p] -= Math.min(1, hole * 1.6) * 0.55;
    }
}
const out = Buffer.alloc(SIZE * SIZE * 3);
const at = (x, y) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
const byte = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
for (let y = 0; y < SIZE; y++)
  for (let x = 0; x < SIZE; x++) {
    const p = y * SIZE + x,
      top = y % TALL === 0,
      bottom = y % TALL === TALL - 1; // no slope from one board to the next
    const dx = (at(x + 1, y) - at(x - 1, y)) * 0.5,
      dy = bottom ? at(x, y) - at(x, y - 1) : top ? at(x, y + 1) - at(x, y) : (at(x, y + 1) - at(x, y - 1)) * 0.5;
    out[p * 3] = byte(0.5 - dx * 0.5);
    out[p * 3 + 1] = byte(0.5 - dy * 0.5);
    out[p * 3 + 2] = byte(0.5 + tone[p] * 0.55);
  }
const file = join(process.argv[2], "public/textures/boards.webp");
const { size } = await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 3 } })
  .webp({ quality: 42, smartSubsample: true, effort: 6 })
  .toFile(file);
console.log("boards.webp", `${(size / 1024).toFixed(0)}KB`);
