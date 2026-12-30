// The woofer of the old speaker moves like a real one: the paper goes out and in as a whole, hung on its
// folds of cloth, whose outer edge is glued to the frame. Every beat of the bass throws it out, at once,
// and it falls back to its place while the beat dies away. It has a weight, so it swings a little too far,
// and it trembles with the wave it plays. Everything in millimeters of the speaker
// (scripts/speaker/shape.py), z to the front.

const REACH = 16; // how far a strong beat pushes it
const [FRAME, PAPER] = [133, 117]; // from the middle: where the cloth is glued, where the paper begins
const SPRING = 2 * Math.PI * 14; // how fast it swings by itself: it is there within one or two pictures
const DAMPING = 0.42; // 1 = it does not swing at all
const FALLS = 0.06; // seconds a beat needs to let go of it
const LASTS = 1.6; // seconds after which a tone that does not stop holds it no more
const TREMBLE = 0.14; // how much of the wave itself one sees
const STEP = 1 / 240; // seconds
const POP = 1.7; // how hard it jumps when it is connected or disconnected

export function createWoofer(cone) {
  const { position } = cone.geometry.attributes;
  const rest = Float32Array.from({ length: position.count }, (_, i) => position.getZ(i));
  const follows = rest.map((_, i) => Math.min(Math.max((FRAME - Math.hypot(position.getX(i), position.getY(i))) / (FRAME - PAPER), 0), 1));
  let beat = 0; // how hard the bass pushes
  let hum = 0; // the part of it that never stops
  let at = 0;
  let speed = 0;
  let shown = 0;
  let wasOff = false;

  /** push: how loud the bass is, 0..1, wave: where its wave stands, -1..1 (sound.js). dance: is there music, may it move, 0..1. off: somebody has switched it off */
  return function update(dt, { push, wave }, dance, off) {
    if (off !== wasOff) speed += (off ? -POP : POP) * SPRING * dance;
    wasOff = off;
    const strong = push ** 1.3;
    beat = strong > beat ? strong : beat + (strong - beat) * (1 - Math.exp(-dt / FALLS));
    hum = beat < hum ? beat : hum + (beat - hum) * (1 - Math.exp(-dt / LASTS));
    const goal = ((beat - hum) / (1.15 - hum) + TREMBLE * wave * strong) * (off ? 0 : dance);
    const steps = Math.ceil(dt / STEP);
    for (let i = 0; i < steps; i++) {
      speed += ((goal - at) * SPRING * SPRING - 2 * DAMPING * SPRING * speed) * (dt / steps);
      at += speed * (dt / steps);
    }
    if (Math.abs(at - shown) < 0.003) return;
    shown = at;
    for (let i = 0; i < rest.length; i++) position.setZ(i, rest[i] + REACH * at * follows[i]);
    position.needsUpdate = true; // about a thousand points, and only while one can see it
  };
}
