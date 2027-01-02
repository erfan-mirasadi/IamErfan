import { MAKET, PIVOT } from "./views.mjs";

// A pose says how the house stands on the screen. x, y: where PIVOT is, in CSS pixels. scale: CSS pixels per meter.

/** Which of the two miniatures this window shows. loading.css and corner.css ask the same. */
export const viewNow = () => (window.matchMedia("(max-aspect-ratio: 4 / 5)").matches ? "tall" : "wide");

/** The house as it stands in its picture, when that fills this box. */
export function inPicture({ left, top, width }, view) {
  const { yaw, pitch, span, high, middle } = MAKET[view];
  const scale = width / span;
  return { x: left + width / 2 - middle[0] * scale, y: top + (width * high) / 2 + middle[1] * scale, scale, yaw, pitch };
}

/** And in the one of the loading screen (.maket in loading.css). */
export function onLoading(view) {
  const { high } = MAKET[view];
  const [w, h] = [window.innerWidth, window.innerHeight];
  const width = Math.min(w, h / high);
  return inPicture({ left: (w - width) / 2, top: (h - width * high) / 2, width }, view);
}

/** Where a point of the house is on the screen. */
export function onScreen({ x, y, scale, yaw, pitch }, point) {
  const [px, py, pz] = point.map((v, i) => v - PIVOT[i]);
  const z = px * Math.sin(yaw) + pz * Math.cos(yaw);
  return [x + (px * Math.cos(yaw) - pz * Math.sin(yaw)) * scale, y - (py * Math.cos(pitch) - z * Math.sin(pitch)) * scale];
}

export const clamp = (v) => Math.min(Math.max(v, 0), 1);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const inOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** From one pose to another: every number that b has. */
export const mixPose = (a, b, t) => Object.fromEntries(Object.keys(b).map((key) => [key, mix(a[key], b[key], t)]));
