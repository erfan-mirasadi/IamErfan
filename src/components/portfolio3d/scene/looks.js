import { mix, mixAll } from "../daylight/lighting";

// How the house is lit and photographed.
// One value, or two: [day, night]. Or { rooms, yard } with any of these, where it differs.
//
// The photo (LookEffect.js; without `gain` it is the plain picture of film.js):
//   gain      exposure and white balance. outside: how much longer the yard is exposed
//   gold      how far bright orange goes to yellow, teal: how far blue goes to green
//   mute      how much is left of the weak colours, while the strong ones stay
//   black     what is left where there is no light
//   shadows, lights   the colour of dark and of bright things, around 1
// The rooms (daylight/bakedLight.js): surface, depth
// The light: what the lamps and the sky are multiplied with
//   sky, lamps   the two baked layers in the rooms. strips: the light strips themselves
//   sun       sun and moon. halo: the light behind the wall outside
// The air (HazeEffect.js), colours in linear light:
//   low, high    its colour at the horizon and above. outside, inside: how much of it in a metre
//   cover        how much of the sky it hides high up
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
};

let chosen = null;
/** The one from the address: ?look=2049 or ?look=0. Film without it. */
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
