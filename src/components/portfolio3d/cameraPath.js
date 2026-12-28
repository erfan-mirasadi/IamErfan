import { PerspectiveCamera } from "three";
import saved from "../../lib/Portfolio.theatre-project-state.json" with { type: "json" }; // Node reads it too: scripts/lighting/first-picture.mjs

// The walk through the house was made in Theatre.js and exported from there. To play it one does
// not need the whole animation library: every value of the camera is a row of keyframes with a
// curve in between, and that fits on this page. A new export can simply replace the file.
const { trackIdByPropPath, trackData } = saved.sheetsById.Scene.sequence.tracksByObject.Camera;
const tracks = Object.entries(trackIdByPropPath).map(([path, id]) => [JSON.parse(path), trackData[id].keyframes]);

/** The curve of an animation from (0, 0) to (1, 1) with the handles (x1, y1) and (x2, y2). */
function bezier(x1, y1, x2, y2, x) {
  const at = (a, b, t) => ((1 - 3 * b + 3 * a) * t + 3 * b - 6 * a) * t * t + 3 * a * t;
  let [low, high] = [0, 1];
  let t = x;
  for (let i = 0; i < 40; i++) {
    const off = at(x1, x2, t) - x;
    if (Math.abs(off) < 1e-9) break;
    if (off > 0) high = t;
    else low = t;
    const slope = 3 * (1 - 3 * x2 + 3 * x1) * t * t + 2 * (3 * x2 - 6 * x1) * t + 3 * x1;
    const next = t - off / slope;
    t = next > low && next < high ? next : (low + high) / 2;
  }
  return at(y1, y2, t);
}

function valueAt(keyframes, place) {
  let i = keyframes.length - 1;
  while (i > 0 && keyframes[i].position > place) i--;
  const [from, to] = [keyframes[i], keyframes[i + 1]];
  if (!to || !from.connectedRight || place <= from.position) return from.value;
  if (from.type === "hold") return from.value;
  const t = (place - from.position) / (to.position - from.position);
  const [, , x1, y1] = from.handles;
  const [x2, y2] = to.handles;
  return from.value + (to.value - from.value) * bezier(x1, y1, x2, y2, t);
}

/** Puts the camera where it is at this place of the path, 0..10. */
export function poseCamera(camera, place) {
  for (const [path, keyframes] of tracks) {
    const value = valueAt(keyframes, place);
    if (path.length === 1) camera[path[0]] = value;
    else camera[path[0]][path[1]] = value;
  }
  camera.updateProjectionMatrix();
}

/** The camera of the canvas. What the path leaves out stays as it was in Theatre.js. */
export function createPathCamera(place) {
  const camera = new PerspectiveCamera();
  camera.far = saved.sheetsById.Scene.staticOverrides.byObject.Camera.far;
  poseCamera(camera, place);
  return camera;
}
