import { mix, mixAll } from "../daylight/lighting";

// How the house is lit and photographed. Two values: [day, night].
//
// The photo (LookEffect.js):
//   gain      exposure and white balance. outside: how much longer the yard is exposed
//   gold      how far bright orange goes to yellow
//   shadows, lights   the colour of dark and of bright things, around 1
//   single    how much of the picture has only one colour, and `hue`: which. Three exponents,
//             below 1 there is more of it in the middle tones, above 1 less. keep: warm lights stay
//   fringe    how far red and blue come apart in the corners
// The rooms (daylight/bakedLight.js): surface, depth
// The light: what the lamps and the sky are multiplied with
//   sky, lamps   the two baked layers in the rooms. strips: the light strips themselves
//   sun       sun and moon. halo: the light behind the wall outside
// The air (HazeEffect.js), colours in linear light:
//   low, high    its colour at the horizon and above. outside, inside: how much of it in a metre
const ONE = [1, 1, 1];
const LOOKS = {
  // developed like an analog film: soft blacks, warm lights, a little grain
  film: {
    gain: [[1.45, 1.47, 1.39], [2.1, 2.07, 1.92]],
    outside: [1.7, 1.08],
    contrast: [1.62, 1.75],
    saturation: 1.14,
    gold: 0.35,
    falloff: 0.9,
    grain: 0.03,
    black: [0.03, 0.02],
    shadows: [[0.97, 1, 1.06], [0.97, 1, 1.06]],
    lights: [[1.03, 1, 0.93], [1.03, 1, 0.93]],
    bloom: [0.5, 0.28],
    surface: 0.4,
    depth: [0.5, 0.5],
  },
  // Blade Runner 2049. By day Las Vegas: one colour, and air one can see. At night Los Angeles:
  // cold grey fog with a few warm lamps in it
  2049: {
    gain: [[1, 1, 1], [2, 2, 2]],
    outside: [1.3, 1.2],
    contrast: [1.5, 1.7],
    saturation: 1.1,
    gold: 0,
    falloff: 0.8,
    grain: 0.022,
    black: [0.02, 0.02],
    shadows: [ONE, ONE],
    lights: [ONE, ONE],
    single: [0.9, 0.62],
    hue: [[0.84, 1.2, 1.95], [1.2, 0.99, 0.91]],
    keep: [0, 1],
    bloom: [0.6, 0.55],
    surface: 0.35,
    depth: [0.9, 0.7],
    sky: [[1.25, 0.95, 0.7], [2.6, 3, 1.7]],
    lamps: [[0.35, 0.3, 0.25], [0.62, 0.86, 0.98]],
    strips: [[1, 0.8, 0.6], [0.8, 0.96, 1]],
    sun: [[1.1, 0.95, 0.8], [0.8, 1, 0.9]],
    halo: [ONE, [1.5, 0.8, 0.45]],
    air: {
      low: [[0.75, 0.47, 0.25], [0.055, 0.075, 0.082]],
      high: [[0.5, 0.3, 0.15], [0.016, 0.026, 0.032]],
      outside: [0.045, 0.06],
      inside: [0.022, 0.03],
    },
  },
  // Night City. The lamps are magenta, what comes through the windows is cyan
  cyberpunk: {
    gain: [[1.4, 1.45, 1.5], [2, 2, 2]],
    outside: [1.6, 1.15],
    contrast: [1.75, 1.8],
    saturation: 1.32,
    gold: 0.2,
    falloff: 0.9,
    grain: 0.022,
    black: [0.01, 0.01],
    shadows: [[0.84, 1, 1.12], [0.86, 0.98, 1.12]],
    lights: [[1.06, 1, 0.86], [1.02, 1, 1]],
    fringe: 1,
    bloom: [0.7, 0.75],
    surface: 0.35,
    depth: [0.75, 0.6],
    sky: [[0.85, 1.05, 1.05], [0.6, 5, 2.9]],
    lamps: [[1.7, 0.5, 1.5], [1.7, 0.3, 1.25]],
    strips: [[1, 0.35, 0.8], [1, 0.2, 0.72]],
    sun: [[1.05, 1, 0.8], [0.4, 1.9, 1.9]],
    halo: [[1, 0.3, 2.5], [1, 0.12, 5]],
    air: {
      low: [[0.85, 0.55, 0.36], [0.12, 0.014, 0.11]],
      high: [[0.25, 0.33, 0.4], [0.01, 0.045, 0.085]],
      outside: [0.012, 0.05],
      inside: [0.012, 0.022],
    },
  },
};

let chosen = null;
/** The one from the address, ?look=2049 */
export function theLook() {
  if (typeof window === "undefined") return LOOKS.film;
  chosen ??= LOOKS[new URLSearchParams(window.location.search).get("look")] ?? LOOKS.film;
  return chosen;
}

/** A light of this look at this hour: the original one times its colour. */
export function tinted(name, light, night) {
  const tint = theLook()[name];
  if (!tint) return light;
  const now = mixAll(...tint, night);
  return light.map((value, i) => value * now[i]);
}
export const at = (values, night) => (Array.isArray(values[0]) ? mixAll(...values, night) : mix(...values, night));
