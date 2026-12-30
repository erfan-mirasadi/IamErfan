import plan from "../plan.json";
import { HOOD } from "./views.mjs";

/** A point of the walk on the floor plan, in meters in the house. */
export const inHouse = ([time, x, y]) => ({ time, x: x / 10 - 12, z: y / 10 - 15 });
/** The bird is drawn on the floor plan: where a point of it lies on the hood of the car. */
export function onHood([x, y]) {
  const at = inHouse([0, x, y]);
  return [at.x, HOOD.high - (at.z - HOOD.at) * HOOD.falls, at.z];
}
/** The walk through the house: where one is at every moment, and how far one came. */
export const WALK = (() => {
  let length = 0;
  const points = plan.route.map(inHouse).map((point, i, all) => {
    if (i) length += Math.hypot(point.x - all[i - 1].x, point.z - all[i - 1].z);
    return { ...point, length };
  });
  return points.map((point) => ({ ...point, part: point.length / length }));
})();
/** Where that is, and which part of the walk is done. */
export function walkAt(time) {
  const i = Math.max(1, WALK.findIndex((point) => point.time >= time));
  const [a, b] = time >= WALK.at(-1).time ? [WALK.at(-1), WALK.at(-1)] : [WALK[i - 1], WALK[i]];
  const t = b.time > a.time ? Math.min(Math.max((time - a.time) / (b.time - a.time), 0), 1) : 0;
  const mix = (key) => a[key] + (b[key] - a[key]) * t;
  return { x: mix("x"), z: mix("z"), part: mix("part") };
}
