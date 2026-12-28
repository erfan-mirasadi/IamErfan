import { Euler, MathUtils } from "three";

// The first shot: low at the nose of the car, the house behind it. Scrolling takes the camera past
// the headlight and straight on to the round window, where the path through the house takes over.
// So up to this place the camera path waits, and the flight here is laid over it.
export const OPENING_END = 0.566; // on the path: the camera is in the window
export const opening = { place: 0 };

const WINDOW = { x: -2.61, y: -0.19, z: 12.36 };
const START = { x: -6.495, y: -1.41, z: 31.66, yaw: 0, pitch: -0.038 };
// how fast everything moves at both ends, for the whole flight. The end is the speed with which the
// path goes on, so nobody feels the joint
const LEAVE = { x: 6.4, y: 0.2, z: -9, yaw: -0.1, pitch: 0.02, roll: 0 };
const ARRIVE = { x: 1.845, y: 0.2, z: -17.6, yaw: 0.158, pitch: -0.367, roll: 0.308 };
// half of what the lens sees. A phone held upright sees more, but the car still fills its width
const LENS = MathUtils.degToRad(18.8);
const LENS_WIDE = [MathUtils.degToRad(18), MathUtils.degToRad(27)]; // to the sides, tall .. wide screen

const flight = (from, to, leave, arrive, t) => {
  const s = 1 - t;
  return s * s * ((1 + 2 * t) * from + t * leave) + t * t * ((3 - 2 * t) * to - s * arrive);
};
// The lens stays as long as it is by the car. Only when the window fills the picture it opens, and
// it is wide open when the camera has just climbed in. In parts of the flight, 1 = in the window
const OPENS = [0.7, 1.16];
export const LENS_END = OPENING_END * OPENS[1];
const smooth = (t) => t * t * (3 - 2 * t);
const _angles = new Euler(0, 0, 0, "YXZ");

/**
 * Turns the pose of the path at the window into the pose of the flight.
 * lean: where the cursor is, the camera moves a few centimeters with it, so near and far part.
 */
export function flyIn(position, quaternion, lean) {
  const t = MathUtils.clamp(opening.place / OPENING_END, 0, 1);
  for (const axis of ["x", "y", "z"]) position[axis] = flight(START[axis], position[axis], LEAVE[axis], ARRIVE[axis], t);
  const near = 1 - smooth(t);
  position.x += lean.yaw * 0.9 * near;
  position.y -= lean.pitch * 0.5 * near;

  // on the way the long lens keeps the window in the middle of the picture
  const [x, y, z] = [position.x - WINDOW.x, WINDOW.y - position.y, position.z - WINDOW.z];
  const aim = 0.85 * MathUtils.smootherstep(t, 0.12, 0.6) * (1 - MathUtils.smoothstep(t, 0.6, 1));
  _angles.setFromQuaternion(quaternion, "YXZ");
  _angles.set(
    MathUtils.lerp(flight(START.pitch, _angles.x, LEAVE.pitch, ARRIVE.pitch, t), Math.atan2(y, Math.hypot(x, z)), aim),
    MathUtils.lerp(flight(START.yaw, _angles.y, LEAVE.yaw, ARRIVE.yaw, t), Math.atan2(x, z), aim),
    flight(0, _angles.z, LEAVE.roll, ARRIVE.roll, t),
  );
  quaternion.setFromEuler(_angles);
}

/** The zoom of the lens out there. zoom: what the path wants inside */
export function lensAt({ fov, zoom, aspect }) {
  const [tall, wide] = LENS_WIDE;
  const side = MathUtils.lerp(tall, wide, MathUtils.clamp(aspect - 0.5, 0, 1));
  const half = Math.max(Math.tan(LENS), Math.tan(side) / aspect);
  const first = Math.tan(MathUtils.degToRad(fov / 2)) / half;
  const t = MathUtils.smoothstep(opening.place / OPENING_END, ...OPENS);
  return first * (zoom / first) ** t;
}
