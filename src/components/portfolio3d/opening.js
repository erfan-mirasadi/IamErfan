import { Euler, MathUtils, Quaternion } from "three";
import { createPathCamera } from "./cameraPath.js";

// The first shot: at the nose of the car, just high enough to see the eagle on its hood, the house behind it. Scrolling takes the camera past
// the headlight and straight on to the round window, where the path through the house takes over.
// So up to this place the camera path waits, and the flight here is laid over it. It goes through
// the very middle of the window and looks straight ahead, so the lens opens around it. Behind the
// window the camera slowly turns to what the path wants to show at the door.
export const OPENING_END = 0.566; // on the path: the camera is in the window
export const opening = { place: 0 };

const WINDOW = { x: -2.61, y: -0.19, z: 12.36 };
const START = { x: -6.495, y: -0.852, z: 31.66, yaw: 0, pitch: -0.0864 };
// The very first picture stands a little more to the right and looks further right, so the lit window
// comes to the middle. Not on a phone held upright: there the car would leave the picture. All of it
// is gone long before the camera reaches the window, from there on the flight is what it was
const FIRST = { x: 0.31, yaw: -0.0765, gone: 0.5 };
// how fast everything moves at both ends, for the whole flight. The end is the speed with which the
// path goes on, so nobody feels the joint
const LEAVE = { x: 6.4, y: 0.2, z: -9, yaw: -0.1, pitch: 0.02 };
const ARRIVE = { x: 1.845, y: 0.2, z: -17.6 };
const SWING = { yaw: -0.356, pitch: -0.178, yawEnd: 0.158, pitchEnd: -0.367 }; // around the nose of the car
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
// Back to the path, in places on it: first to where it stands (nobody sees these few centimeters
// at that speed), then, more slowly, to where it looks
const STAND = [OPENING_END, 0.78];
const TURN = [0.6, 1.17];
export const PATH_ALONE = TURN[1]; // from here on nothing is laid over the path
const DEEP = 24; // straight ahead means: at something this far behind the window
const onPath = createPathCamera(OPENING_END).position;
const beside = { x: WINDOW.x - onPath.x, y: WINDOW.y - onPath.y, z: 0 }; // how far it misses the middle
const _angles = new Euler(0, 0, 0, "YXZ");
const _straight = new Quaternion();

/**
 * Lays the flight over the pose of the path (which waits at the window while the camera is outside).
 * lean: where the cursor is, the camera moves a few centimeters with it, so near and far part.
 * aspect: of the screen, width / height
 */
export function flyIn(position, quaternion, lean, aspect) {
  const t = MathUtils.clamp(opening.place / OPENING_END, 0, 1);
  const middle = MathUtils.smootherstep(t, 0.44, 1) * (1 - MathUtils.smootherstep(opening.place, ...STAND));
  for (const axis of ["x", "y", "z"]) {
    if (t < 1) position[axis] = flight(START[axis], position[axis], LEAVE[axis], ARRIVE[axis], t);
    position[axis] += beside[axis] * middle;
  }
  const near = 1 - smooth(t);
  const first = (1 - MathUtils.smootherstep(t, 0, FIRST.gone)) * MathUtils.smoothstep(aspect, 0.7, 1.3);
  position.x += FIRST.x * first;
  position.x += lean.yaw * 0.9 * near;
  position.y -= lean.pitch * 0.5 * near;

  if (t < 1) {
    // on the way the long lens keeps the window in the middle of the picture. The closer it comes,
    // the further behind the window it looks, or it would swing around in the last moment
    const deep = DEEP * MathUtils.smoothstep(t, 0.72, 1);
    const [x, y, z] = [position.x - WINDOW.x, WINDOW.y - position.y, position.z - WINDOW.z + deep];
    const aim = MathUtils.smootherstep(t, 0.12, 0.62);
    _angles.x = MathUtils.lerp(flight(START.pitch, SWING.pitch, LEAVE.pitch, SWING.pitchEnd, t), Math.atan2(y, Math.hypot(x, z)), aim);
    _angles.y = MathUtils.lerp(flight(START.yaw, SWING.yaw, LEAVE.yaw, SWING.yawEnd, t), Math.atan2(x, z), aim) + FIRST.yaw * first;
  } else _angles.set(0, 0, 0);
  _straight.setFromEuler(_angles).slerp(quaternion, MathUtils.smoothstep(opening.place, ...TURN));
  quaternion.copy(_straight);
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
