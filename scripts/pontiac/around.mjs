#!/usr/bin/env node
/**
 * What the car mirrors: black paint has no color of its own, so it is only as real as the place
 * around it. By day that is the light under tall trees, at night the lamps of a hall. Both are
 * photographed panoramas from Poly Haven (CC0): "Forest Slope" and "Empty Warehouse 01".
 *
 * They leave as one WebP, day above night, in the same 8 bit logarithms as the sky
 * (scripts/lighting/sky.mjs). The site reads them in loading/skyTexture.js.
 *
 * node around.mjs <forest_slope_1k.hdr> <empty_warehouse_01_1k.hdr>
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { FloatType } from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { DARKEST, SKY_STOPS } from "../lighting/sky.mjs";

const WIDTH = Number(process.env.WIDTH ?? 768);
const QUALITY = Number(process.env.QUALITY ?? 40);
const BRIGHTEST = 40;
const FLOOR = -25; // degrees: the yard covers what is lower, one color is enough there

// turn: what stands in front of the nose, in whole turns. rise: tall trees come down a little, so the sky
// between their crowns lies where the front of the car looks. calm: how bright that sky can get, or the hood
// would be more white than black. soft: everything low is out of focus there, a row of sharp trunks would look
// like waves in the metal
const PLACES = [
  { file: process.argv[2], turn: Number(process.env.TURN ?? 0.684), rise: Number(process.env.RISE ?? 0.36), light: [0.95, 0.93, 0.88], contrast: 0.2, calm: 3, soft: 7 },
  { file: process.argv[3], turn: 0.36, rise: 1, light: [0.6, 0.57, 0.52], contrast: 0.6, calm: Infinity, soft: 0 },
];

async function develop({ file, turn, rise, light, contrast, calm, soft }) {
  const bytes = readFileSync(file);
  const loader = new HDRLoader();
  loader.setDataType(FloatType);
  const { data, width, height } = loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  const step = data.length / (width * height);
  const low = Math.round(((90 - FLOOR) / 180) * height);
  const picture = new Float32Array(width * height * 3);
  const under = [0, 0, 0];
  for (let y = 0; y <= low; y++) {
    const high = Math.max(1 - (2 * y) / height, 0); // 0 at the horizon, 1 straight above
    const from = high > 0 ? Math.max(0, ((1 - high ** rise) * height) / 2) : y;
    const [row, part] = [Math.floor(from), from % 1];
    // between the trunks it is darker than under the open sky
    const t = Math.min(1, Math.max(0, (high * 90 - 12) / 22));
    const near = soft ? 0.3 + 0.7 * t * t * (3 - 2 * t) : 1;
    for (let x = 0; x < width; x++) {
      const at = (x + Math.round(turn * width)) % width;
      const seen = [0, 1, 2].map((k) => {
        const [a, b] = [row, Math.min(row + 1, height - 1)].map((line) => Math.min(data[(line * width + at) * step + k], 60));
        return a + (b - a) * part;
      });
      const bright = Math.max(0.2126 * seen[0] + 0.7152 * seen[1] + 0.0722 * seen[2], 1e-4);
      for (let k = 0; k < 3; k++) {
        const value = (Math.min(seen[k] * bright ** contrast, BRIGHTEST) * light[k]) / (1 + bright ** (1 + contrast) / calm) * near;
        picture[(y * width + x) * 3 + k] = value;
        if (y === low) under[k] += value / width;
      }
    }
  }
  for (let at = low * width * 3; at < picture.length; at++) picture[at] = under[at % 3];
  const stored = Uint8Array.from(picture, (value) =>
    Math.round(Math.min(1, Math.max(0, (Math.log2(value + 2 ** DARKEST) - DARKEST) / SKY_STOPS)) * 255),
  );
  const [wide, tall] = [WIDTH, WIDTH / 2];
  const sharpOne = await sharp(stored, { raw: { width, height, channels: 3 } }).resize(wide, tall).raw().toBuffer();
  if (!soft) return sharpOne;
  // it goes on all the way round
  const more = 40;
  const round = Buffer.alloc((wide + more * 2) * tall * 3);
  for (let y = 0; y < tall; y++)
    for (let x = 0; x < wide + more * 2; x++) sharpOne.copy(round, (y * (wide + more * 2) + x) * 3, (y * wide + ((x - more + wide) % wide)) * 3, (y * wide + ((x - more + wide) % wide)) * 3 + 3);
  const softOne = await sharp(round, { raw: { width: wide + more * 2, height: tall, channels: 3 } }).blur((soft * wide) / 768).extract({ left: more, top: 0, width: wide, height: tall }).raw().toBuffer();
  return sharpOne.map((value, at) => {
    const high = 90 - (Math.floor(at / 3 / wide) / tall) * 180;
    const t = Math.min(1, Math.max(0, (high - 24) / 12));
    return Math.round(softOne[at] + (value - softOne[at]) * t * t * (3 - 2 * t));
  });
}

const both = Buffer.concat(await Promise.all(PLACES.map(develop)));
const { size } = await sharp(both, { raw: { width: WIDTH, height: WIDTH, channels: 3 } })
  .webp({ quality: QUALITY, smartSubsample: true, effort: 6 })
  .toFile(fileURLToPath(new URL("../../public/textures/pontiac-around.webp", import.meta.url)));
console.log(`pontiac-around.webp ${(size / 1024).toFixed(1)} KB`);
