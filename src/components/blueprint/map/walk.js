import plan from "../plan.json";

const YARD = 12; // z where it begins
const ASIDE = 0.75; // the car of the miniature stands a little further inside (scripts/maket/yard.mjs), and one walks beside it

/** The walk through the house: where one is at every moment, in meters in the house. */
const WALK = plan.route.map(([time, px, py]) => {
  const [x, z] = [px / 10 - 12, py / 10 - 15];
  return { time, x: z > YARD ? x + ASIDE : x, z };
});
export function walkAt(time) {
  const last = WALK.at(-1);
  if (time >= last.time) return last;
  const i = Math.max(1, WALK.findIndex((point) => point.time >= time));
  const [a, b] = [WALK[i - 1], WALK[i]];
  const t = Math.max((time - a.time) / (b.time - a.time), 0);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}
