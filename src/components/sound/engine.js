import { MathUtils, Vector3 } from "three";

// The car in the yard idles: an old V8, recorded at its tailpipe (scripts/engine, credits in README.md).
// One hears it only outside, under the music, so quiet that one notices it only when it is gone. It loads
// when the visitor has sound and stands in the yard: nobody waits for it.

const FILE = "/sounds/idle.mp3";
const [FROM, LONG] = [0.25, 12.4997]; // seconds: the loop inside the file, there is a little more of it on both sides
const LOUD = 0.35; // about 8 dB under the music, the way an ear hears it
const PLACE = new Vector3(-9.3, -0.6, 20.6); // the middle of the car
const RESTLESS = 0.012; // how much it hunts for its speed: no old engine holds it

let file; // the bytes, then the sound
let source = null; // what runs right now
let gain = null;
let side = null;
let nextTurn = 0;
let loudness = 0;

const _to = new Vector3();
const _right = new Vector3();

async function load(context) {
  file = { buffer: null };
  try {
    const answer = await fetch(FILE);
    if (answer.ok) file.buffer = await context.decodeAudioData(await answer.arrayBuffer());
  } catch {
    // no engine then
  }
}

function start(context, out) {
  source = context.createBufferSource();
  Object.assign(source, { buffer: file.buffer, loop: true, loopStart: FROM, loopEnd: FROM + LONG });
  gain = context.createGain();
  gain.gain.value = 0;
  side = context.createStereoPanner?.() ?? context.createGain();
  source.connect(gain).connect(side).connect(out);
  source.start(0, FROM + Math.random() * LONG);
  loudness = 0;
}

function stop() {
  source.stop();
  side.disconnect();
  source = gain = side = null;
}

/** outside: 1 = in the yard, 0 = inside the house or while everything is a drawing. */
export function idle(context, out, camera, outside) {
  if (outside > 0 && !file) load(context);
  if (!file?.buffer) return;
  const now = context.currentTime;
  if (!source) {
    if (outside < 0.01) return;
    start(context, out);
  }
  _to.copy(PLACE).sub(camera.position);
  const far = _to.length();
  const goal = LOUD * outside * MathUtils.lerp(1, 0.6, MathUtils.smoothstep(far, 5, 16));
  if (Math.abs(goal - loudness) > 0.002 || (goal === 0 && loudness !== 0)) {
    loudness = goal;
    gain.gain.setTargetAtTime(goal, now, 0.35);
    nextTurn = Math.min(nextTurn, now);
  }
  if (now < nextTurn) return;
  // a few times a second is enough for the rest
  nextTurn = now + 0.25;
  if (loudness === 0 && gain.gain.value < 0.0005) return stop();
  _right.setFromMatrixColumn(camera.matrixWorld, 0);
  side.pan?.setTargetAtTime(MathUtils.clamp((_to.dot(_right) / Math.max(far, 2)) * 0.7, -0.7, 0.7), now, 0.2);
  const hunt = Math.sin(now * 0.61) * 0.6 + Math.sin(now * 1.37 + 1) * 0.4;
  source.playbackRate.setTargetAtTime(1 + RESTLESS * hunt, now, 0.5);
}
