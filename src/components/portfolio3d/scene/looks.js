import { mix, mixAll } from "../daylight/lighting";

// How the house is lit and photographed.
// One value, or two: [day, night]. Or { rooms, yard } with any of these, where it differs.
//
// The photo (LookEffect.js; without `gain` it is the plain picture of film.js):
//   gain      exposure and white balance. outside: how much longer the yard is exposed
//   gold      how far bright orange goes to yellow, teal: how far blue goes to green
//   mute      how much is left of the weak colours, while the strong ones stay.
//   reach     up to which brightness: a small one takes only the tint out of black things
//   glow      the colour of the light that spreads around a lamp
//   black     what is left where there is no light
//   shadows, lights   the colour of dark and of bright things, around 1
// The rooms (daylight/bakedLight.js): surface, depth
// The light: what the lamps and the sky are multiplied with
//   sky, lamps   the two baked layers in the rooms. strips: the light strips themselves
//   sun       sun and moon. halo: the light behind the wall outside
// The air (HazeEffect.js), colours in linear light:
//   low, high    its colour at the horizon and above. outside, inside: how much of it in a metre
//   cover, fade  how much of the sky it hides high up, and how high that is
//   band         where the lower colour ends and the higher one begins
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
  // the picture before there were looks
  0: { bloom: [0.25, 0.32], vignette: [0.9, 0.97], surface: 1, depth: [0, 0] },
  // Blade Runner 2049, measured from four frames of the film. The yard by day: a cream sky
  // without a sun, everything under it steel. The rooms: cream and tan with cyan screens.
  // At night gold on the walls and black around it, outside the cold air of the street
  2049: {
    gain: { rooms: [[1, 1.02, 0.96], [2.15, 2.05, 1.85]], yard: [[1.9, 1.8, 1.72], [2.2, 2.15, 2.15]] },
    outside: [1.7, 1.1],
    contrast: { rooms: [2.05, 2.2], yard: [1.95, 1.75] },
    saturation: { rooms: [1.12, 1.12], yard: [1.12, 1.05] },
    gold: { rooms: [0.15, 0.1], yard: [0, 0.15] },
    mute: { rooms: [0.85, 1], yard: [0.35, 0.8] },
    reach: 9,
    teal: 1,
    falloff: 0.7,
    grain: 0.02,
    black: { rooms: [[0.008, 0.009, 0.008], [0.009, 0.009, 0.009]], yard: [[0.012, 0.015, 0.016], [0.013, 0.016, 0.019]] },
    shadows: { rooms: [[0.97, 1, 0.98], [0.92, 0.975, 0.95]], yard: [[0.96, 1.01, 1.02], [0.94, 1, 1.05]] },
    lights: { rooms: [[1.04, 0.99, 0.88], [1.06, 0.99, 0.76]], yard: [[1.02, 1, 0.93], [1.04, 0.99, 0.88]] },
    bloom: [0.5, 0.45],
    surface: 0.4,
    depth: [0.85, 1.15],
    sky: [[0.95, 0.92, 0.82], [0.75, 1.9, 1.5]],
    lamps: [[0.85, 0.76, 0.55], [1.9, 0.99, 0.27]],
    strips: [[1, 0.93, 0.8], [1, 0.8, 0.47]],
    sun: { rooms: [[0.5, 0.52, 0.56], [0.5, 1, 0.8]], yard: [[0.28, 0.36, 0.5], [0.5, 1, 0.8]] },
    halo: [[1, 0.9, 0.75], [1.25, 0.82, 0.4]],
    air: {
      low: [[1.05, 0.98, 0.82], [0.042, 0.066, 0.07]],
      high: [[1, 0.92, 0.75], [0.009, 0.015, 0.018]],
      outside: [0.0045, 0.05],
      inside: [0.0015, 0.006],
      cover: [1, 0.35],
    },
  },
  // The hour between dog and wolf. By day the last sun on the house under a blue sky, at night
  // that sky is the light: it lies on the wall and the floor, and every lamp burns warm against it
  dusk: {
    gain: { rooms: [[1.3, 1.31, 1.28], [2.3, 2.24, 2.1]], yard: [[1.52, 1.5, 1.46], [2.2, 2.2, 2.2]] },
    outside: [1.7, 1.1],
    contrast: { rooms: [1.72, 1.8], yard: [1.92, 1.8] },
    saturation: { rooms: [1.1, 1.14], yard: [1.22, 1.14] },
    gold: { rooms: [0.1, 0.22], yard: [0.15, 0.2] },
    mute: { rooms: [0.9, 1], yard: [0.25, 0.5] },
    reach: { rooms: [0.3, 0.3], yard: [0.3, 0.12] },
    teal: { rooms: [0.6, 0.3], yard: [0.15, 0.2] },
    falloff: 0.75,
    grain: 0.02,
    black: { rooms: [[0.02, 0.021, 0.021], [0.016, 0.017, 0.02]], yard: [[0.012, 0.014, 0.017], [0.012, 0.015, 0.022]] },
    shadows: { rooms: [[0.98, 1, 1], [0.97, 1, 1.03]], yard: [[0.92, 1, 1.09], [0.94, 1, 1.07]] },
    lights: { rooms: [[1.03, 0.995, 0.93], [1.05, 0.99, 0.85]], yard: [[1.04, 1, 0.92], [1.05, 0.99, 0.87]] },
    bloom: [0.5, 0.42],
    surface: 0.4,
    depth: [0.65, 0.7],
    sky: [[0.96, 0.97, 0.95], [1.2, 1.5, 1.35]],
    lamps: [[0.95, 0.85, 0.65], [1.35, 0.98, 0.6]],
    strips: [[1, 0.95, 0.84], [1, 0.84, 0.58]],
    sun: { rooms: [[0.8, 0.78, 0.74], [1, 1, 1]], yard: [[2, 1.58, 1.15], [2.4, 2.8, 2.9]] },
    halo: [[1.1, 0.95, 0.78], [1.35, 0.92, 0.5]],
    air: {
      low: { rooms: [[0.56, 0.7, 0.84], [0.03, 0.055, 0.11]], yard: [[0.9, 0.72, 0.56], [0.05, 0.08, 0.145]] },
      high: [[0.17, 0.4, 0.7], [0.042, 0.085, 0.18]],
      outside: [0.0035, 0.027],
      inside: [0.001, 0.004],
      cover: { rooms: [0.8, 0.3], yard: [0.7, 0.12] },
      fade: { rooms: [0.45, 0.2], yard: [0.95, 0.9] },
      band: [0.05, 0.27],
    },
  },
  // The year of the car, on the film stock of that year: golden light, a turquoise sky, red
  // that stays red and a warm ring around every lamp. At night petrol in the shadows
  1977: {
    gain: { rooms: [[1.3, 1.25, 1.14], [2.35, 2.2, 1.95]], yard: [[1.5, 1.45, 1.34], [2.25, 2.2, 2.05]] },
    outside: [1.65, 1.1],
    contrast: { rooms: [1.68, 1.76], yard: [1.76, 1.78] },
    saturation: { rooms: [1.18, 1.2], yard: [1.28, 1.18] },
    gold: { rooms: [0.25, 0.25], yard: [0.25, 0.08] },
    mute: { rooms: [1, 1], yard: [0.3, 0.6] },
    reach: { rooms: [0.3, 0.3], yard: [0.25, 0.1] },
    teal: { rooms: 1, yard: [0.1, 0.35] },
    falloff: 1,
    grain: 0.034,
    black: { rooms: [[0.034, 0.03, 0.026], [0.026, 0.024, 0.02]], yard: [[0.026, 0.026, 0.023], [0.018, 0.022, 0.02]] },
    shadows: { rooms: [[1, 1, 0.95], [0.98, 1, 0.95]], yard: [[0.98, 1.02, 0.98], [0.94, 1.01, 1.02]] },
    lights: { rooms: [[1.06, 0.995, 0.87], [1.07, 0.99, 0.8]], yard: [[1.06, 0.995, 0.88], [1.06, 0.99, 0.88]] },
    glow: [1.25, 0.88, 0.62],
    bloom: [0.65, 0.55],
    surface: 0.35,
    depth: [0.55, 0.6],
    sky: [[1.04, 0.95, 0.85], [0.9, 1.9, 1.4]],
    lamps: [[1, 0.84, 0.58], [1.5, 1, 0.48]],
    strips: [[1, 0.92, 0.72], [1, 0.8, 0.46]],
    sun: { rooms: [[0.95, 0.86, 0.72], [0.9, 1.1, 1]], yard: [[2.1, 1.55, 1.05], [1.7, 2.75, 2.7]] },
    halo: [[1.3, 1, 0.7], [1.6, 0.98, 0.42]],
    air: {
      low: [[1.1, 0.72, 0.46], [0.052, 0.068, 0.07]],
      high: [[0.13, 0.4, 0.55], [0.018, 0.056, 0.092]],
      outside: [0.004, 0.028],
      inside: [0.002, 0.005],
      cover: { rooms: [0.6, 0.3], yard: [0.7, 0.12] },
      fade: { rooms: [0.45, 0.2], yard: [0.95, 0.9] },
      band: [0.05, 0.27],
    },
  },
};

let chosen = null;
/** The one from the address, like ?look=dusk. Film without it. */
export function theLook() {
  if (typeof window === "undefined") return LOOKS.film;
  chosen ??= LOOKS[new URLSearchParams(window.location.search).get("look")] ?? LOOKS.film;
  return chosen;
}

/** A light of this look at this hour: the original one times its colour. */
export function tinted(name, light, night, yard = 0) {
  const tint = theLook()[name];
  if (!tint) return light;
  const now = at(tint, night, yard);
  return light.map((value, i) => value * now[i]);
}
/** What a value of a look is right now. night, yard: 0..1 */
export function at(value, night, yard = 0) {
  if (value.rooms !== undefined) return between(at(value.rooms, night), at(value.yard, night), yard);
  return Array.isArray(value) && value.length === 2 ? between(...value, night) : value;
}
const between = (a, b, t) => (Array.isArray(a) ? mixAll(a, b, t) : mix(a, b, t));
