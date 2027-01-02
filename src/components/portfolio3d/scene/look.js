import { mix, mixAll } from "../daylight/lighting";

// How the house is lit and photographed: the hour between dog and wolf. By day the last sun under a
// blue sky, at night that sky is the light, and every lamp burns warm against it. In front of the
// house one sun and one sky light everything (daylight/yardLight.js), and almost nothing is done to
// the picture afterwards.
//
// One value, or two: [day, night]. Or { rooms, yard } with any of these, where it differs.
export const LOOK = {
  // The photo (LookEffect.js)
  gain: { rooms: [[1.3, 1.31, 1.28], [2.3, 2.24, 2.1]], yard: [[1.9, 1.97, 2.06], [2.3, 2.3, 2.3]] }, // exposure and white balance
  outside: [1.7, 1.1], // how much longer the yard is exposed
  contrast: { rooms: [1.72, 1.8], yard: [2.0, 1.68] },
  saturation: { rooms: [1.1, 1.14], yard: [1.12, 1.08] },
  gold: { rooms: [0.1, 0.22], yard: [0.04, 0.05] }, // how far bright orange goes to yellow
  teal: { rooms: [0.6, 0.3], yard: [0, 0] }, // and blue to green
  mute: { rooms: [0.9, 1], yard: [0.8, 0.8] }, // how much is left of the weak colours, while the strong ones stay
  reach: { rooms: [0.3, 0.3], yard: [0.3, 0.12] }, // up to which brightness: a small one takes only the tint out of black things
  falloff: 0.75,
  grain: 0.02,
  black: { rooms: [[0.02, 0.021, 0.021], [0.016, 0.017, 0.02]], yard: [[0.012, 0.012, 0.014], [0.010, 0.011, 0.014]] }, // what is left where there is no light
  shadows: { rooms: [[0.98, 1, 1], [0.97, 1, 1.03]], yard: [[0.95, 1, 1.05], [0.97, 1, 1.05]] }, // the colour of dark things, around 1
  lights: { rooms: [[1.03, 0.995, 0.93], [1.05, 0.99, 0.85]], yard: [[1.02, 1, 0.96], [1.02, 1, 0.97]] }, // and of bright ones
  bloom: { rooms: [0.5, 0.42], yard: [0.3, 0.24] },

  // The rooms (daylight/bakedLight.js)
  surface: 0.4,
  depth: { rooms: [0.65, 0.7], yard: [0.65, 1.15] }, // at night one looks in from the dark: only its lamps are bright

  // The light: what the lamps and the sky are multiplied with
  sky: [[0.96, 0.97, 0.95], [1.2, 1.5, 1.35]], // the two baked layers in the rooms
  lamps: [[0.95, 0.85, 0.65], [1.35, 0.98, 0.6]],
  strips: [[1, 0.95, 0.84], [1, 0.84, 0.58]], // the light strips themselves
  sun: { rooms: [[0.8, 0.78, 0.74], [1, 1, 1]], yard: [[2, 1.58, 1.15], [2.4, 2.8, 2.9]] }, // sun and moon
  halo: { rooms: [[1.1, 0.95, 0.78], [1.35, 0.92, 0.5]], yard: [[1, 0.9, 0.72], [0.54, 0.95, 2.35]] }, // the light behind the wall outside

  // Sun and sky for everything in front of the house (daylight/yardLight.js)
  outdoors: {
    sun: [[29, 17.4, 9.4], [2.6, 2.9, 3.4]],
    sky: [[0.335, 0.36, 0.39], [0.25, 0.295, 0.35]],
    behind: 0.3, // how much is left of the sky of the model behind the painted one
  },

  // The air (HazeEffect.js, paintedSky.js), colours in linear light
  air: {
    low: { rooms: [[0.56, 0.7, 0.84], [0.03, 0.055, 0.11]], yard: [[0.80, 0.66, 0.56], [0.016, 0.024, 0.040]] }, // its colour at the horizon
    high: { rooms: [[0.17, 0.4, 0.7], [0.042, 0.085, 0.18]], yard: [[0.20, 0.36, 0.60], [0.006, 0.013, 0.030]] }, // and above
    band: [0.05, 0.27], // where the lower colour ends and the higher one begins
    thick: { rooms: [0.001, 0.004], yard: [0.001, 0.004] }, // how much of it in a metre
    cover: { rooms: [0.8, 0.3], yard: [1, 0.35] }, // how much of the sky it hides high up
    fade: { rooms: [0.45, 0.2], yard: [0.95, 0.9] }, // and how high that is
    // the clear sky over the roof, from there up
    roof: [[0.62, 0.81, 1.06], [0.004, 0.011, 0.021]],
    middle: [[0.27, 0.43, 0.68], [0.003, 0.008, 0.016]],
    top: [[0.10, 0.28, 0.56], [0.002, 0.005, 0.011]],
    glow: [[0.0, 0.0, 0.0], [0.003, 0.004, 0.005]], // more light on the side of the sun
  },
};

/** A light at this hour: the original one times its colour in the look. */
export function tinted(name, light, night, yard = 0) {
  const now = at(LOOK[name], night, yard);
  return light.map((value, i) => value * now[i]);
}
/** What a value of the look is right now. night, yard: 0..1 */
export function at(value, night, yard = 0) {
  if (value.rooms !== undefined) return between(at(value.rooms, night), at(value.yard, night), yard);
  return Array.isArray(value) && value.length === 2 ? between(...value, night) : value;
}
const between = (a, b, t) => (Array.isArray(a) ? mixAll(a, b, t) : mix(a, b, t));
