// How the small model of the house stands in its corner. The large map takes off from exactly this pose
// and lands in it again (map/HouseMap.jsx).
import { flatIn, onScreen } from "../../pages/house/wire";

const STANDING = { yaw: 0.2, pitch: 0.76 }; // as on the map of an upright window (map/views.mjs)
const SIZE = 1.27; // it gets shorter when it stands up: so much larger than the plan it comes from
/** The visitor never stands farther away from the house than this, in meters: there the drawing ends. */
export const END = 28.6;
// what has to fit: the house, the car in front of it and the visitor, in meters
const CORNERS = [[-11, -14.2], [8.4, -6.2], [8.4, 10.8], [-11, 11.8], [-11.4, 26.8], [-7.4, END]];
const FLOOR = -1.04;

const mix = (a, b, t) => a + (b - a) * t;

/** How much lower than the plan it reaches when it stands, in px (--drop in blueprint.css). On the other pages a name is there. */
export const dropOf = (plan) => parseFloat(getComputedStyle(plan).getPropertyValue("--drop")) || 46;

/**
 * Its pose inside the box of the small plan. drop: from dropOf.
 * up: 0 = it lies flat and covers the plan, 1 = it stands. near: 1 = somebody is about to open it.
 */
export function cornerPose(box, drop, up = 1, near = 0) {
  const flat = flatIn(box);
  const pose = {
    ...flat,
    yaw: STANDING.yaw * up + 0.13 * near,
    pitch: mix(flat.pitch, STANDING.pitch, up) - 0.05 * near,
    scale: flat.scale * mix(1, SIZE, up) * (1 + 0.045 * near),
  };
  // in the middle of the plan and below its end. It lifts away from the edge of the window
  const seen = CORNERS.map(([x, z]) => onScreen({ ...pose, x: 0, y: 0 }, [x, FLOOR, z]));
  const [xs, ys] = [0, 1].map((i) => seen.map((point) => point[i]));
  pose.x = mix(flat.x, box.left + box.width * (0.5 - 0.08 * near) - (Math.min(...xs) + Math.max(...xs)) / 2, up);
  pose.y = mix(flat.y, box.top + box.height + drop - Math.max(...ys) - 4 * near, up);
  return pose;
}
