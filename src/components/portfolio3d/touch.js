import { Box3, MathUtils, Matrix4, Quaternion, Ray, Sphere, Vector3, Vector4 } from "three";
import { HOUSE_AT } from "./place";
import { LAMPS, fromCar } from "./scene/car/place";
import { DECK, RAIL_TOP, TERRACE_EDGE } from "./scene/outdoor/yard";
import { CHAIR, DOOR_LEAF } from "./scene/model/houseNodes";
import { getMusic, slideSound, thumpSound, tickSound, toggleBass, toggleMusic } from "../sound/sound";

// Small things that answer when somebody touches them. A quiet mark on the page gives them away
// (../blueprint/answers.js), nothing is downloaded for them, and as long as nobody touches one it
// costs nothing. Everything here is in house coordinates, every "when" is in the time of the scene.
const NEVER = -100;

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
export const wish = new Vector4(0, 1, 0, NEVER);
const WALL = { z: 12.1, top: 5.35 };
const WINDOW = { x: -3.77, y: 1.91, radius: 1.2 };

// ---------- the light behind the wall ----------
/** When it flared up. A uniform, see daylight/facade.js. */
export const flare = { value: NEVER };
const RAYS = { from: 1.77, to: 4.1 }; // around the round window

// ---------- the pool ----------
/** Where a finger went into the water (x, z) and when. A uniform, see scene/outdoor/createPool.js. */
export const splash = { value: new Vector3(0, 0, NEVER) };
const WATER = -1.2;
const CURB_TOP = -0.73; // around it, from the side of the yard it hides some of the water

// ---------- the string lights along the rail ----------
/** Where somebody pushed them and when. */
export const push = { at: new Vector3(), when: NEVER };
const RAIL = [
  [new Vector3(TERRACE_EDGE.x, RAIL_TOP, TERRACE_EDGE.z), new Vector3(DECK.right, RAIL_TOP, TERRACE_EDGE.z)],
  [new Vector3(DECK.right, RAIL_TOP, TERRACE_EDGE.z), new Vector3(DECK.right, RAIL_TOP, DECK.front)],
];

// ---------- a chair in the workshop ----------
const SEAT = new Box3(new Vector3(1.5, -1, 6.9), new Vector3(3.05, 1.05, 8.55));
const COLUMN = new Vector3(2.26, 0, 7.73); // it turns around this
const chair = { t: 1, part: null, at: new Matrix4() };

// ---------- the old speaker in the workshop ----------
// A touch switches its woofer off: the cone stands still and the music loses its bass. Without music the
// touch starts it, that is where it comes from. In millimeters of the speaker (scripts/speaker/shape.py),
// and where that stands in the house.
const BOX = new Box3(new Vector3(-181, 0, -346), new Vector3(181, 597, 4));
const SPEAKER = new Matrix4().compose(new Vector3(-7.56, -0.94, 9.1), new Quaternion(0, 0.98325, 0, -0.18224), new Vector3().setScalar(0.0025));
const INTO_BOX = SPEAKER.clone().invert();
const seesSpeaker = (place) => (place > 2.7 && place < 5) || (place > 9.2 && place < 9.92); // from the book, and from the workshop itself

// the car hides what is behind it: all of it up to the hood, and the cabin on top
const CAR_BODY = [
  new Box3(new Vector3(-11.6, -1, 14.8), new Vector3(-7, 1.3, 27)),
  new Box3(new Vector3(-11, 1.3, 14.8), new Vector3(-7.6, 2.15, 21.5)),
];

/** Those that were touched: nobody has to be told about them again. */
export const known = new Set();
/** Where the mark for each of them goes, and on which part of the way one sees it. `night`: only then, or only by day. */
export const SIGNS = [
  { what: "lamps", at: new Vector3(...fromCar(LAMPS[1][0], LAMPS[1][1], LAMPS[1][2])), to: 0.1 },
  { what: "wall", at: new Vector3(WINDOW.x + 2.0, WINDOW.y + 1.55, WALL.z), to: 0.42 },
  { what: "pool", at: new Vector3(0.5, WATER, 16.6), from: 0.05, to: 0.28 },
  { what: "strings", at: new Vector3(DECK.right, RAIL_TOP, 16.2), to: 0.3 },
  { what: "sky", at: new Vector3(-9, 5.8, WALL.z), to: 0.3, night: true },
  { what: "door", at: new Vector3(0.9, 1.5, -10.2), from: 2.1, to: 2.5 },
  { what: "sky", at: new Vector3(WINDOW.x, WINDOW.y + 0.4, WALL.z), from: 3, to: 3.8, night: true },
  { what: "speaker", at: new Vector3(0, 184, 0).applyMatrix4(SPEAKER), from: 2.9, to: 4.1 },
  { what: "speaker", at: new Vector3(0, 184, 0).applyMatrix4(SPEAKER), from: 9.5, to: 9.9 },
  { what: "chair", at: new Vector3(2.26, 0.4, 7.73), from: 2.9, to: 3.6 },
];
for (const { at } of SIGNS) at.add(new Vector3(...HOUSE_AT));

const _ray = new Ray();
const _inBox = new Ray();
const _hit = new Vector3();

/** Does the speaker stand in front of something that far away on this ray? */
export function speakerCovers(ray, distance, place) {
  if (!seesSpeaker(place)) return false;
  _ray.copy(ray);
  _ray.origin.sub(_hit.fromArray(HOUSE_AT));
  const hit = _inBox.copy(_ray).applyMatrix4(INTO_BOX).intersectBox(BOX, _hit);
  return Boolean(hit) && hit.applyMatrix4(SPEAKER).distanceTo(_ray.origin) < distance;
}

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
  if (seesSpeaker(place) && _inBox.copy(_ray).applyMatrix4(INTO_BOX).intersectsBox(BOX)) return "speaker";
  if (origin.z < WALL.z && place > 2.8 && place < 6.4 && _ray.intersectsBox(SEAT)) return "chair";
  if (origin.z > WALL.z && place < 0.5) {
    if (lamps.some((lamp) => _ray.intersectsSphere(lamp))) return "lamps";
    if (CAR_BODY.some((box) => _ray.intersectsBox(box))) return null;
    if (RAIL.some(([from, to]) => _ray.distanceSqToSegment(from, to, null, _hit) < 0.05)) return "strings";
    if (direction.z < 0) {
      _ray.at((WALL.z - origin.z) / direction.z, _hit);
      const far = Math.hypot(_hit.x - WINDOW.x, _hit.y - WINDOW.y);
      if (_hit.y > -1 && _hit.y < WALL.top && far > RAYS.from && far < RAYS.to) return "wall";
    }
    if (direction.y < 0 && _ray.at((CURB_TOP - origin.y) / direction.y, _hit).x > DECK.right + 0.1) {
      _ray.at((WATER - origin.y) / direction.y, _hit);
      if (_hit.x > DECK.right && _hit.x < 26 && _hit.z > TERRACE_EDGE.z && _hit.z < DECK.front + 2) return "pool";
    }
  }
  if (night > 0.6) {
    // over the wall, or from inside through the round window
    _ray.at((WALL.z - origin.z) / direction.z, _hit);
    const ahead = (WALL.z - origin.z) * direction.z > 0;
    if (origin.z > WALL.z && direction.y > 0.05 && (!ahead || _hit.y > WALL.top)) return "sky";
    if (origin.z < WALL.z && ahead && place > 2.8 && place < 4.8 && Math.hypot(_hit.x - WINDOW.x, _hit.y - WINDOW.y) < WINDOW.radius) return "sky";
  }
  return null;
}

/** For the pointer: what would answer here, if anything. */
export const wouldAnswer = under;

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
  if (what === "speaker") {
    if (getMusic().playing) {
      toggleBass();
      thumpSound();
    } else toggleMusic();
    tickSound(0);
  }
  if (what === "sky") wish.set(ray.direction.x, ray.direction.y, ray.direction.z, time);
  if (what === "wall") flare.value = time;
  if (what === "pool") splash.value.set(_hit.x, _hit.z, time);
  if (what === "strings") {
    push.at.copy(_hit);
    push.when = time;
  }
  if (what === "chair" && chair.t >= 1) {
    chair.part ??= house?.getObjectByName(CHAIR);
    if (chair.part) {
      chair.part.updateMatrix();
      chair.at.copy(chair.part.matrix);
      chair.t = 0;
    }
  }
  if (what) known.add(what);
  return what;
}

const _turn = new Matrix4();
/** One push: a whole turn, slower and slower. It ends where it was, so the light in it is right. */
function turnChair(delta) {
  chair.t = Math.min(1, chair.t + delta / 3.4);
  const angle = Math.PI * 2 * (1 - (1 - chair.t) ** 2.6);
  _turn.makeRotationY(angle);
  _hit.copy(COLUMN).applyMatrix4(_turn);
  _turn.setPosition(COLUMN.x - _hit.x, 0, COLUMN.z - _hit.z).multiply(chair.at);
  _turn.decompose(chair.part.position, chair.part.quaternion, chair.part.scale);
}

/** Every frame, and done at once if nothing moves. */
export function answer(delta) {
  if (flash >= 0 && (flash += delta) > 1) flash = -1;
  if (chair.t < 1) turnChair(delta);
  if (door.t >= 1) return;
  door.t = Math.min(1, door.t + delta / 1.1);
  // pushed quickly, then it rolls out and stops softly
  door.at = MathUtils.lerp(door.from, door.to, 1 - (1 - door.t) ** 3 * (1 + 0.6 * door.t));
  for (const [part, z] of door.parts) part.position.z = z + door.at;
}
