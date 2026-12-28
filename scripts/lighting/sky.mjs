#!/usr/bin/env node
/**
 * The sky around the house: the photographed sunset, turned to where the sun of the scene stands.
 * The yard ends at a garden, so below the sky there is no water but dark trees, soft hills behind
 * them and the ground. Black paint lives from that edge: it draws the shape of the car.
 *
 * Part of step 4, or alone: node sky.mjs <sky.hdr> <repo root>
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { FloatType } from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { openSea } from "./open-sea.mjs";

export const DARKEST = -7; // log2 of the smallest value a picture stores
export const SKY_STOPS = 12; // the sky needs room for the setting sun
const place = JSON.parse(readFileSync(new URL("scene.json", import.meta.url)));
const encode = (value, stops) =>
  Math.round(Math.min(1, Math.max(0, (Math.log2(Math.max(value, 0) + 2 ** DARKEST) - DARKEST) / stops)) * 255);

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (n) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
// noise that closes after a whole turn: turn 0..1, count = how many bumps fit into it
const bumps = (turn, count, seed) => {
  const at = turn * count;
  const i = Math.floor(at);
  const t = at - i;
  const [a, b] = [hash((i % count) + seed * 91.7), hash(((i + 1) % count) + seed * 91.7)];
  return a + (b - a) * t * t * (3 - 2 * t);
};
// round crowns side by side
const crowns = (turn, count, seed) => {
  let high = 0;
  const at = turn * count;
  for (let i = Math.floor(at) - 1; i <= Math.floor(at) + 1; i++) {
    const own = (i + count) % count;
    const off = (at - i - 0.5 - (hash(own + seed) - 0.5) * 0.7) / (0.55 + 0.5 * hash(own + seed + 7));
    high = Math.max(high, Math.sqrt(Math.max(0, 1 - off * off)) * (0.35 + 0.65 * hash(own + seed + 13)));
  }
  return high;
};

const TREES = [0.017, 0.019, 0.015];
const GROUND = [0.062, 0.056, 0.044];

/** sky: linear rgb of the whole panorama, top row first. sun: where it stands, 0..1 of a turn */
function plantGarden(sky, width, height, sun) {
  const row = (elevation) => Math.round(((90 - elevation) / 180) * height);
  const above = (x, k) => sky[(row(5) * width + x) * 3 + k];
  const FINE = 4; // looked at four times per pixel, so the edge of the leaves stays soft
  // a church tower far away would stand on the hills like an antenna: the sky next to it goes there
  const tower = Math.round((sun + 0.0504) * width);
  for (let y = row(7); y < height / 2; y++) {
    const [a, b] = [(y * width + tower - 9) * 3, (y * width + tower + 9) * 3];
    for (let i = 1; i < 18; i++) for (let k = 0; k < 3; k++) sky[a + i * 3 + k] = sky[a + k] + ((sky[b + k] - sky[a + k]) * i) / 18;
  }
  for (let x = 0; x < width; x++) {
    let away = Math.abs((x + 0.5) / width - sun);
    away = Math.min(away, 1 - away);
    const low = 0.45 + 0.55 * smooth(0.012, 0.07, away); // the sun goes down where the trees leave a gap
    const haze = [0, 1, 2].map((k) => above(x, k));
    for (let y = row(9); y < height; y++) {
      const sum = [0, 0, 0];
      for (let s = 0; s < FINE * FINE; s++) {
        const turn = (x + ((s % FINE) + 0.5) / FINE) / width;
        const elevation = 90 - ((y + (Math.floor(s / FINE) + 0.5) / FINE) / height) * 180;
        const hills = (1.6 + 3 * bumps(turn, 9, 1) + 0.8 * bumps(turn, 31, 2)) * low;
        const trees = (0.4 + 2.1 * bumps(turn, 14, 3) + 2.4 * crowns(turn, 78, 4) * (0.35 + bumps(turn, 14, 3)) + 0.4 * crowns(turn, 330, 5)) * low;
        for (let k = 0; k < 3; k++) {
          let color = sky[(y * width + x) * 3 + k];
          if (elevation < hills) color = TREES[k] * 2 + haze[k] * [0.2, 0.21, 0.25][k];
          if (elevation < trees) color = TREES[k] * (0.7 + 0.8 * hash(Math.floor(turn * 900) + Math.floor(elevation * 5) * 57));
          if (elevation < -0.6) color = TREES[k] + (GROUND[k] - TREES[k]) * smooth(-0.6, -14, elevation) * (0.8 + 0.4 * bumps(turn, 120, 6) * smooth(-14, -3, elevation));
          sum[k] += color;
        }
      }
      for (let k = 0; k < 3; k++) sky[(y * width + x) * 3 + k] = sum[k] / FINE ** 2;
    }
  }
}

export async function packSky(file, repo) {
  const bytes = readFileSync(file);
  const loader = new HDRLoader();
  loader.setDataType(FloatType);
  const photo = loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  const { width, height } = photo;
  const turn = Math.round((place.sky.turn / 360) * width);
  const open = openSea(photo);
  const sky = new Float32Array(open.length);
  let brightest = [0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + ((x - turn + width) % width)) * 3;
      for (let k = 0; k < 3; k++) sky[(y * width + x) * 3 + k] = open[from + k];
      if (y < height * 0.497 && open[from] > brightest[0]) brightest = [open[from], (x + 0.5) / width];
    }
  }
  plantGarden(sky, width, height, brightest[1]);
  const pixels = Buffer.from(Uint8Array.from(sky, (value) => encode(value, SKY_STOPS)));
  await sharp(pixels, { raw: { width, height, channels: 3 } })
    .webp({ quality: 93, smartSubsample: true, effort: 6 })
    .toFile(join(repo, "public/textures/sky-day.webp"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await packSky(process.argv[2], process.argv[3]);
