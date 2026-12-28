import { Box3, MathUtils, Ray, Sphere, Vector3, Vector4 } from "three";
import { HOUSE_AT } from "./place";
import { LAMPS, fromCar } from "./scene/car/place";
import { DOOR_LEAF } from "./scene/model/houseNodes";
import { slideSound, tickSound } from "../sound/sound";

// Small things that answer when somebody touches them. Nothing on the page tells about them, nothing
// is downloaded for them, and as long as nobody touches one it costs nothing.
// Everything here is in house coordinates.

// ---------- the sliding door of the bathroom ----------
const DOOR_GLASS = ["739", "744", "745", "746", "747"].map((n) => `KB3D_CPI_IntApartments${n}`);
const LEAF = new Box3(new Vector3(0.76, -0.95, -11.25), new Vector3(1.08, 3.09, -9.14)); // as it stands in the model: half open
const SHUT = 1.1;
const OPEN = -0.62;
const door = { at: 0, from: 0, to: 0, t: 1, parts: null };

// ---------- the headlights of the car ----------
const lamps = LAMPS.map(([x, y, z]) => new Sphere(new Vector3(...fromCar(x, y, z)), 0.24));
let flash = -1; // seconds since somebody touched them, below 0: nobody did
const FLASH = [[0, 0.16], [0.3, 0.62]]; // twice, like a driver who lets somebody go first
/** What the touch makes out of the light they have now, 0..1. */
export function flashed(light) {
  if (flash < 0) return light;
  const on = Math.max(...FLASH.map(([from, to]) => MathUtils.smoothstep(flash, from, from + 0.05) * (1 - MathUtils.smoothstep(flash, to, to + 0.16))));
  return light + (light > 0.5 ? -0.8 : 1) * on;
}

// ---------- the night sky ----------
/** Where a shooting star was asked for, and when (w, in the time of the sky). */
export const wish = new Vector4(0, 1, 0, -100);
const WALL = { z: 12.1, top: 5.35 };
const WINDOW = { x: -3.77, y: 1.91, radius: 1.2 };

const _ray = new Ray();
const _hit = new Vector3();

/** What is under this ray (from the camera, in the world)? */
function under(ray, place, night) {
  _ray.copy(ray);
  _ray.origin.sub(_hit.fromArray(HOUSE_AT));
  const { origin, direction } = _ray;
  if (place > 1.2 && place < 3.1) {
    _ray.origin.z -= door.at;
    const hit = _ray.intersectsBox(LEAF);
    _ray.origin.z += door.at;
    if (hit) return "door";
  }
  if (origin.z > WALL.z && lamps.some((lamp) => _ray.intersectsSphere(lamp))) return "lamps";
  if (night > 0.6) {
    // over the wall, or from inside through the round window
    _ray.at((WALL.z - origin.z) / direction.z, _hit);
    const ahead = (WALL.z - origin.z) * direction.z > 0;
    if (origin.z > WALL.z && direction.y > 0.05 && (!ahead || _hit.y > WALL.top)) return "sky";
    if (origin.z < WALL.z && ahead && place > 2.8 && place < 4.8 && Math.hypot(_hit.x - WINDOW.x, _hit.y - WINDOW.y) < WINDOW.radius) return "sky";
  }
  return null;
}

/** For the pointer: a hand where something would answer. */
export const wouldAnswer = (ray, place, night) => under(ray, place, night) !== null;

export function touch(ray, place, night, time, house) {
  door.parts ??= house && [DOOR_LEAF, ...DOOR_GLASS].map((name) => house.getObjectByName(name)).filter(Boolean).map((part) => [part, part.position.z]);
  const what = under(ray, place, night);
  if (what === "door") {
    [door.from, door.t] = [door.at, 0];
    door.to = door.to === SHUT ? OPEN : SHUT;
    slideSound(1.1);
  }
  if (what === "lamps") {
    flash = 0;
    tickSound(0);
    tickSound(0.3);
  }
  if (what === "sky") wish.set(ray.direction.x, ray.direction.y, ray.direction.z, time);
  return what;
}

/** Every frame, and done at once if nothing moves. */
export function answer(delta) {
  if (flash >= 0 && (flash += delta) > 1) flash = -1;
  if (door.t >= 1) return;
  door.t = Math.min(1, door.t + delta / 1.1);
  // pushed quickly, then it rolls out and stops softly
  door.at = MathUtils.lerp(door.from, door.to, 1 - (1 - door.t) ** 3 * (1 + 0.6 * door.t));
  for (const [part, z] of door.parts) part.position.z = z + door.at;
}
