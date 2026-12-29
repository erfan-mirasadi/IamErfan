import { mix, mixAll } from "../daylight/lighting";

// How the house is lit and photographed.
// One value, or two: [day, night]. Or { rooms, yard } with any of these, where it differs.
//
// The photo (LookEffect.js; without `gain` it is the plain picture of film.js):
//   gain      exposure and white balance. outside: how much longer the yard is exposed
//   gold      how far bright orange goes to yellow, teal: how far blue goes to green
//   mute      how much is left of the weak colours, while the strong ones stay.
//   reach     up to which brightness: a small one takes only the tint out of black things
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
//   garden       clouds, how much of them and their colours, and the trees behind the house
// oneLight: sun and sky for everything in front of the house, instead of a light for each thing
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
};

// The rooms of dusk, and in front of the house something that dusk is not: one light on everything
// (daylight/yardLight.js) and almost nothing done to the picture afterwards.
const inFrontOf = (rooms, yard) =>
  Object.assign({ ...rooms }, ...Object.entries(yard).map(([key, value]) => ({ [key]: { rooms: rooms[key]?.rooms ?? rooms[key], yard: value } })));
LOOKS.final = {
  ...inFrontOf(LOOKS.dusk, {
    gain: [[2, 1.97, 1.93], [2.3, 2.3, 2.3]],
    contrast: [1.82, 1.68],
    saturation: [1.12, 1.08],
    gold: [0.2, 0.2],
    mute: [0.7, 0.8],
    teal: [0, 0],
    black: [[0.012, 0.012, 0.014], [0.010, 0.011, 0.014]],
    shadows: [[0.98, 1, 1.03], [0.97, 1, 1.05]],
    lights: [[1.02, 1, 0.96], [1.03, 1, 0.92]],
    bloom: [0.3, 0.34],
    halo: [[1, 0.9, 0.72], [1.3, 0.92, 0.52]],
  }),
  oneLight: {
    sun: [[17, 10.2, 5.2], [1.0, 1.3, 2.1]],
    sky: [[0.33, 0.38, 0.47], [0.075, 0.105, 0.20]],
    glare: 0.5, // of the headlights in the lens
    mirrored: 0.75, // how much of the sky the car shows
    behind: 0.3, // the sky of the model behind the painted one
  },
  air: {
    ...LOOKS.dusk.air,
    low: { rooms: LOOKS.dusk.air.low.rooms, yard: [[0.80, 0.66, 0.56], [0.034, 0.052, 0.10]] },
    high: { rooms: LOOKS.dusk.air.high, yard: [[0.20, 0.36, 0.60], [0.016, 0.034, 0.085]] },
    outside: [0.0025, 0.004],
    cover: { rooms: LOOKS.dusk.air.cover.rooms, yard: [1, 0.35] },
    garden: {
      clouds: [0.8, 0.25],
      cloud: [[1.35, 0.98, 0.72], [0.05, 0.06, 0.10]],
      shade: [[0.42, 0.45, 0.56], [0.02, 0.028, 0.055]],
      leaf: [[0.034, 0.042, 0.030], [0.004, 0.006, 0.009]],
      sunny: [[0.13, 0.115, 0.05], [0.006, 0.009, 0.014]],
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
