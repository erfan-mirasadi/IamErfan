/**
 * The sunset photo was taken on a quay: turn around and there is pavement, trees and houses.
 * The house of this site stands over the water, so the open sea is continued all the way
 * around, and the colors get the depth the flat RAW photo is missing.
 *
 * data: Float32Array RGBA (linear). Everything is in pixels of 1024x512.
 */
const HORIZON = 255;
const SEA = { from: 412, to: 712, deep: 46 }; // the part of the photo that is only water
const CALM = 120; // px of water away from the sun's glitter, repeated for the rest
const ROOFS = 142; // everything above this row is only sky
const BLEND = 26;
const SATURATION = 1.85;
const DIM = 0.82;
const DEEP_WATER = [0.3, 0.44, 0.52];

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
// 0 1 2 3 2 1 0 1 ...
const fold = (i, size) => {
  const m = ((i % (2 * size)) + 2 * size) % (2 * size);
  return m < size ? m : 2 * size - 1 - m;
};

export function openSea({ data, width, height }) {
  if (width !== 1024 || height !== 512) throw new Error("expected the 1k sky");
  const at = (x, y, k) => data[(y * width + x) * 4 + k];
  const average = (from, to, y, k) => {
    let sum = 0;
    for (let x = from; x < to; x++) sum += at(x, y, k);
    return sum / (to - from);
  };
  // light of the nearest photographed water, it goes on unchanged below that
  const nearest = (from, to, k) => {
    let sum = 0;
    for (let y = SEA.deep - 16; y < SEA.deep; y++) sum += average(from, to, HORIZON + y, k);
    return sum / 16;
  };
  const out = new Float32Array(width * height * 3);
  const gap = SEA.from + width - SEA.to; // columns that need new water
  for (let y = 0; y < height; y++) {
    const depth = y - HORIZON;
    // further down than the photo has water: go back and forth in its nearest waves
    const row = depth < SEA.deep ? y : HORIZON + SEA.deep - 1 - fold(depth - SEA.deep, 26);
    // color of this row at both ends of the photographed sea, and of the calm water
    const near = smooth((depth - SEA.deep + 24) / 24);
    const light = (from, to) => [0, 1, 2].map((k) => mix(average(from, to, row, k), nearest(from, to, k), near));
    const left = light(SEA.from + 20, SEA.from + 60);
    const right = light(SEA.to - 30, SEA.to);
    // the waves alone: every pixel of calm water against the light around it
    const waves = Array.from({ length: CALM }, (_, i) =>
      [0, 1, 2].map((k) => at(SEA.from + i, row, k) / average(SEA.from + Math.max(0, i - 24), SEA.from + i + 24, row, k)),
    );
    const leftTop = [0, 1, 2].map((k) => average(SEA.from + 20, SEA.from + 60, ROOFS, k));
    const rightTop = [0, 1, 2].map((k) => average(SEA.to - 30, SEA.to, ROOFS, k));
    for (let x = 0; x < width; x++) {
      const beyond = (x - SEA.to + width) % width; // 0 .. gap from the right end to the left end
      const color = [0, 0, 0];
      const isGap = x < SEA.from || x >= SEA.to;
      const along = isGap ? smooth(beyond / gap) : 1 - smooth((x - SEA.from) / (SEA.to - SEA.from));
      for (let k = 0; k < 3; k++) {
        let made = 0;
        if (depth < 0) {
          // sky behind the roofs: the photographed fade to the horizon, from this column's own sky
          made = y < ROOFS ? at(x, y, k) : (at(x, ROOFS, k) * mix(right[k], left[k], along)) / mix(rightTop[k], leftTop[k], along);
        } else {
          made = mix(right[k], left[k], along) * waves[fold(x, CALM)][k];
        }
        // into the photo over a few columns, and below the last photographed water
        const inside = isGap ? 0 : smooth(Math.min(x - SEA.from, SEA.to - 1 - x) / BLEND);
        const photo = depth < 0 ? inside : inside * smooth((SEA.deep - depth) / 12);
        color[k] = y < ROOFS ? at(x, y, k) : mix(made, at(x, y, k), photo);
      }
      // looking down into water shows its own dark blue, not the sky
      const down = depth < 0 ? 0 : smooth(depth / 70);
      for (let k = 0; k < 3; k++) color[k] *= mix(1, DEEP_WATER[k], down);
      const luminance = 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
      for (let k = 0; k < 3; k++) {
        out[(y * width + x) * 3 + k] = Math.max(0, luminance + (color[k] - luminance) * SATURATION) * DIM;
      }
    }
  }
  return out;
}
