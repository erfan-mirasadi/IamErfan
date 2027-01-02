import { Vector3 } from "three";
import { RADIUS } from "./light";

// Everything the picture reads every frame. React never re-renders for it.
export const MAX_LENSES = 7;
export const UNDRAWING = 0.9; // seconds: on the way to the other pages the pen takes its lines back
export const look = {
  pointer: { x: -999, y: -999, movedAt: -1e9, pressedAt: -1e9, pressedX: 0, pressedY: 0, inside: false },
  // holes in the picture, in CSS pixels: [0] follows the pointer, the rest sit on the things
  lenses: Array.from({ length: MAX_LENSES }, () => ({ x: 0, y: 0, r: 0, aim: 0 })),
  // the clock and the record are of glass (GlassEffect.js): middle and radius in CSS pixels. aim: 1 = there
  glass: [0, 1].map(() => ({ x: 0, y: 0, r: RADIUS, aim: 0 })),
  // the wave that turns the house into its drawing: grows out of `from`, or shrinks back into it
  wave: { from: new Vector3(), t: 1, aim: 1, seconds: 1.2 },
  calm: { t: 0, aim: 0 }, // 1 = faint lines, so text on top stays readable
  keep: { nodes: [], t: 0 }, // the one thing that stays real
  focus: { ball: null, eye: null, play: null, t: 0, aim: 0 },
  onStrings: () => false, // is this spot of the page on an instrument one can play? (sound/Sound.jsx)
  isCovered: false, // the map lies over the whole picture (Interface.jsx): nothing has to be drawn
  drawn: 0, // how much of the house the pen has drawn while its pictures arrive, 0..1
  scroll: { el: null, at: 0, goal: null },
  camera: { x: 0, z: 0, yaw: 0 },
  // "See how I built this house" (takeApart.js): how far it is built, 0..5, and where it goes by itself
  making: { at: 5, goal: null, seconds: 1, held: false },
};

// ---------- what the interface shows ----------
let ui = { phase: "loading", step: "intro", open: null, map: false, making: false, leaving: false };
const listeners = new Set();
export const getUi = () => ui;
export const subscribeUi = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export function setUi(patch) {
  ui = { ...ui, ...patch };
  listeners.forEach((listener) => listener());
}
