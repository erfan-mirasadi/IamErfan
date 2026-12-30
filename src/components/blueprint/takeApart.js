import { FINAL, fitLayers, showLayers } from "../portfolio3d/scene/layers";
import { loadOcclusion, spreadOcclusion } from "../portfolio3d/scene/occlusion";
import { createWireframe } from "../portfolio3d/scene/wireframe";
import { getUi, look, setUi } from "./state";

// "See how I built this house": what moves the line over the picture. The house can be taken apart
// anywhere on the way through it, so the visitor walks on in clay or in bare light if they like.

const WORK = 5; // milliseconds a frame can spare for the lines
const FIRST = 1.5; // seconds the wireframe stands there before the rest comes
const STEP = 2.1; // seconds for one step when it goes by itself
const REST = 0.55; // of them it stands still
const GRIP = 34; // pixels between the middle of the grip and the edge, at least

let wire = null;
let arrived = false; // the occlusion is downloaded
let spreading = null; // and on its way to the house
let ready = false; // and there
let waited = 0;
let playing = null; // seconds since it started to go by itself
let hand = null; // somebody drags the line: the step it started from, and where the hand is (0..1)

const isCalm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** From the button in a story. The line starts by itself, until somebody takes it. */
export function openMaking() {
  look.making.at = 0;
  look.making.goal = null;
  look.making.held = false;
  waited = 0;
  playing = isCalm() ? null : -FIRST;
  // again for whatever has come into the house since the last time
  wire?.goOn();
  spreading = null;
  ready = false;
  loadOcclusion().then(() => (arrived = true));
  setUi({ open: null, map: false, making: true });
}

/** Something came into the house while it is taken apart: the rooms, or the bicycle. */
export function takeNew() {
  if (!getUi().making) return;
  wire?.goOn();
  spreading = null;
  ready = false;
}

export function closeMaking() {
  goToStep(FINAL);
  look.making.seconds = Math.min(look.making.seconds, 0.9);
  setUi({ making: false });
}

/** The whole house at once: the page goes away, or the graphics card did. */
export function forgetMaking() {
  playing = hand = null;
  Object.assign(look.making, { at: FINAL, goal: null, held: false });
  showLayers(FINAL, 1);
}

/** Again from the wireframe, after `pause` seconds: somewhere else, for example. */
export function playMaking(pause = FIRST) {
  look.making.at = 0;
  look.making.goal = null;
  playing = isCalm() ? null : -pause;
}

/** The visitor takes over, with a button or a key. */
export function goToStep(step) {
  playing = hand = null;
  const { making } = look;
  making.goal = Math.min(Math.max(step, 0), FINAL);
  making.seconds = isCalm() ? 0.01 : 0.5 + 0.45 * Math.abs(making.goal - making.at);
  making.from = making.at;
  making.t = 0;
}

/** Or with a hand anywhere on the picture. `x`: where it is, 0..1. `way`: 1 to the right, -1 to the left. */
export function dragLine(x, way) {
  const { making } = look;
  if (!hand) {
    playing = making.goal = null;
    making.held = true;
    // no line to be seen: to the right it brings the next step, to the left the one before
    const isWhole = Math.abs(making.at - Math.round(making.at)) < 0.004;
    const step = isWhole ? Math.round(making.at) - (way < 0 ? 1 : 0) : Math.floor(making.at);
    hand = { step: Math.min(Math.max(step, 0), FINAL - 1), x };
  }
  hand.x = Math.min(Math.max(x, 0), 1);
}
export function dropLine() {
  if (!hand) return;
  const { step, x } = hand;
  hand = null;
  look.making.held = false;
  // almost across: the rest of the way it goes alone
  if (x > 0.93) goToStep(step + 1);
  else if (x < 0.07) goToStep(step);
}

export const triangles = () => wire?.triangles() ?? 0;

// a pause at every whole step, and a soft way between them
function byItself(seconds) {
  const step = Math.floor(seconds / STEP);
  if (step >= FINAL) return FINAL;
  const t = Math.min((seconds - step * STEP) / (STEP - REST), 1);
  return step + t * t * (3 - 2 * t);
}

/** Every frame. Costs nothing while the house is whole. */
export function stepMaking(dt, { scene, camera, gl, size }) {
  const { making } = look;
  const open = getUi().making;
  if (!open && making.at === FINAL) return;

  if (wire?.scene !== scene) {
    wire = createWireframe(scene);
    const before = scene.onBeforeRender; // loading/gateView.js
    scene.onBeforeRender = (...now) => {
      before(...now);
      fitLayers(...now);
    };
  }
  const hasLines = wire.work(WORK);
  if (!ready && arrived) {
    spreading ??= spreadOcclusion(scene);
    ready = spreading.next().done;
  }
  if (!ready) waited += dt;

  if (hand) {
    making.at += (hand.step + hand.x - making.at) * (1 - Math.exp(-dt / 0.06));
  } else if (playing !== null && hasLines && look.scroll.goal === null) {
    // the third step has to be there first. It is small, but nobody waits longer than a few seconds
    if (playing < 1 || ready || waited > 6) playing += dt;
    making.at = Math.max(byItself(Math.max(playing, 0)), making.at);
    if (making.at === FINAL) playing = null;
  } else if (making.goal !== null) {
    making.t = Math.min((making.t ?? 0) + dt / making.seconds, 1);
    const s = making.t;
    making.at = making.from + (making.goal - making.from) * s * s * (3 - 2 * s);
    if (s === 1) {
      making.at = making.goal;
      making.goal = null;
    }
  }
  showLayers(making.at, (camera.projectionMatrix.elements[5] * gl.domElement.height) / 2);
  wire.update();

  const step = Math.min(Math.round(making.at), FINAL);
  if (open && getUi().made !== step) setUi({ made: step });
  const line = document.getElementById("wipe");
  if (!line) return;
  line.parentElement.style.setProperty("--at", making.at.toFixed(4));
  // the grip never leaves the picture: beside the edge it waits for a hand
  const x = making.at === FINAL ? size.width : (making.at % 1) * size.width;
  line.style.transform = `translate3d(${Math.min(Math.max(x, GRIP), size.width - GRIP).toFixed(1)}px, 0, 0)`;
}
