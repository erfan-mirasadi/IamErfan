import { Color, MathUtils } from "three";
import baked from "./bakedLight.data.json" with { type: "json" }; // Node reads it too: scripts/lighting/first-picture.mjs

// The sun of the 3D scene, in house coordinates.
export const SUN = {
  // Direction it comes from: low, over the sea, through the round window. Its bounces are
  // baked, so it is set in scripts/lighting/scene.json and needs a new bake.
  from: baked.sun.from,
  aim: [-1.2, 1.5, -0.4], // middle of the house
  distance: 24,
};

// The eye opens up when it walks in from a bright terrace. The baked rooms already have that
// exposure (scripts/lighting/4-pack.mjs), the live sun and the sky behind the window follow
// here: 1 on the terrace, `inside` once the camera is through the round window.
export const ADAPT = {
  from: 13.2, // house z where it starts, just before the glass
  to: 10.6,
  sun: 2.4,
  sky: 1.7, // low enough to still see the sunset, not just a white hole
};
export const adapted = (houseZ, inside) =>
  1 + (inside - 1) * MathUtils.smoothstep(ADAPT.from - houseZ, 0, ADAPT.from - ADAPT.to);

// Strength of the two baked layers (see bakedLight.js) by day and by night.
export const BAKED = {
  // the sky by day, a faint blue moonlight at night
  dayLayer: { day: [1.85, 1.58, 1.5], night: [0.07, 0.11, 0.3] },
  // light strips and screens: washed out by the sun, they light the rooms at night
  lampLayer: { day: [0.6, 0.58, 0.55], night: [0.98, 0.74, 0.68] },
};

// What every light / effect becomes at night. The day values are never written here:
// they are read from the scene itself the first time, so day stays exactly the
// original look. Everything below is a uniform, so blending costs nothing.
export const NIGHT = {
  // the sun becomes the moon: cooler and softer, same direction (static shadow map)
  sun: ["#9db2ff", 2.2],
  // only reaches what has no baked light: terrace plants, railing, vines
  fill: ["#555a80", 0.5],
  // the sunbeam through the window turns into a moonbeam
  beam: ["#86a2ff", 0.09],
  bloom: 0.32, // a touch more than by day: screens and lamps glow, nothing blows out
  vignette: 0.97,
  background: 0.12, // the sunset sky, covered by the night sky dome anyway
  environment: 0.32, // reflections and ambient light from the sky
};

export const mix = (a, b, t) => a + (b - a) * t;
export const mixAll = (a, b, t) => a.map((value, i) => mix(value, b[i], t));

const nightColors = new Map();
const nightColor = (hex) => {
  if (!nightColors.has(hex)) nightColors.set(hex, new Color(hex));
  return nightColors.get(hex);
};

// remember an object's day color + amount, then blend it toward [nightHex, nightAmount]
export function captureDay(color, amount) {
  return { color: color.clone(), amount };
}

export function blendInto(target, day, [hex, amount], t) {
  target.copy(day.color).lerp(nightColor(hex), t);
  return mix(day.amount, amount, t);
}
