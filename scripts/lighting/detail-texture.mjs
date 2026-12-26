#!/usr/bin/env node
/**
 * Makes public/textures/surface-detail.webp: one small tile of grain, pits and hairline
 * scratches that every wall, floor and panel shares (daylight/bakedLight.js). The model's
 * own textures are 512px, so up close this is what keeps a surface from looking like plastic.
 *
 * Usage: node detail-texture.mjs <repo root>
 * red/green: slope of the surface, blue: height (0.5 = flat)
 */
import { join } from "node:path";
import sharp from "sharp";

const SIZE = 512;
let seed = 7;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

// smooth noise that repeats every `cells` cells
function noise(cells) {
  const grid = Float32Array.from({ length: cells * cells }, random);
  const at = (x, y) => grid[(y % cells) * cells + (x % cells)];
  const ease = (t) => t * t * (3 - 2 * t);
  return (px, py) => {
    const [x, y] = [(px / SIZE) * cells, (py / SIZE) * cells];
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [ease(x - ix), ease(y - iy)];
    const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
    const bottom = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
    return top * (1 - fy) + bottom * fy - 0.5;
  };
}

const height = new Float32Array(SIZE * SIZE);
const layers = [[8, 0.35], [21, 0.35], [55, 0.4], [128, 0.45], [256, 0.4]].map(([cells, amount]) => [noise(cells), amount]);
const pits = noise(90);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    let h = 0;
    for (const [layer, amount] of layers) h += layer(x, y) * amount;
    const pit = pits(x, y);
    if (pit < -0.36) h += (pit + 0.36) * 5;
    height[y * SIZE + x] = h;
  }
}
// hairline scratches, wrapped around the borders
for (let i = 0; i < 70; i++) {
  let [x, y] = [random() * SIZE, random() * SIZE];
  let angle = random() * Math.PI * 2;
  const length = 40 + random() * 200;
  const depth = 0.12 + random() * 0.3;
  const bend = (random() - 0.5) * 0.008;
  for (let s = 0; s < length; s++) {
    const px = ((Math.round(x) % SIZE) + SIZE) % SIZE;
    const py = ((Math.round(y) % SIZE) + SIZE) % SIZE;
    height[py * SIZE + px] -= depth * Math.sin((s / length) * Math.PI);
    x += Math.cos(angle);
    y += Math.sin(angle);
    angle += bend;
  }
}

const pixels = Buffer.alloc(SIZE * SIZE * 3);
const byte = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
const at = (x, y) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 3;
    pixels[i] = byte(0.5 + (at(x - 1, y) - at(x + 1, y)) * 0.9);
    pixels[i + 1] = byte(0.5 + (at(x, y - 1) - at(x, y + 1)) * 0.9);
    pixels[i + 2] = byte(0.5 + at(x, y) * 0.55);
  }
}
const file = join(process.argv[2], "public/textures/surface-detail.webp");
const { size } = await sharp(pixels, { raw: { width: SIZE, height: SIZE, channels: 3 } })
  .webp({ quality: 60, effort: 6 })
  .toFile(file);
console.log("surface-detail.webp", `${(size / 1024).toFixed(0)}KB`);
