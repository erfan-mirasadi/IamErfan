// The woofer of the old speaker moves like a real one: the paper goes out and in as a whole, hung on its
// folds of cloth, whose outer edge is glued to the frame. It has a weight, so it swings a little too far
// and comes back. Everything in millimeters of the speaker (scripts/speaker/shape.py), z to the front.

const REACH = 16; // how far a strong beat pushes it
const [FRAME, PAPER] = [133, 117]; // from the middle: where the cloth is glued, where the paper begins
const SPRING = 2 * Math.PI * 6.5; // how fast it swings by itself
const DAMPING = 0.55; // 1 = it does not swing at all
const PUNCH = 3.4; // how much a beat has to stand out of the rest
const STEP = 1 / 120; // seconds
const POP = 1.7; // how hard it jumps when it is connected or disconnected

export function createWoofer(cone) {
  const { position } = cone.geometry.attributes;
  const rest = Float32Array.from({ length: position.count }, (_, i) => position.getZ(i));
  const follows = rest.map((_, i) => Math.min(Math.max((FRAME - Math.hypot(position.getX(i), position.getY(i))) / (FRAME - PAPER), 0), 1));
  let usual = 0.5; // the bass of the last moments: only what is more or less than that moves it
  let at = 0;
  let speed = 0;
  let shown = 0;
  let wasOff = false;

  /** bass and dance (is there music, may it move): 0..1. off: somebody has switched it off */
  return function update(dt, bass, dance, off) {
    if (off !== wasOff) speed += (off ? -POP : POP) * SPRING * dance;
    wasOff = off;
    usual += (bass - usual) * (1 - Math.exp(-dt / 1.5));
    const goal = Math.tanh(PUNCH * (bass - usual)) * (off ? 0 : dance);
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
