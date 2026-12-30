import { MathUtils, Vector3 } from "three";
import { idle } from "./engine";
import { loadPieces, playPiece } from "./pieces";

// The music plays inside the house, out of the old speaker in the workshop, and the visitor hears it
// from where they stand: through the glass while they are still on the terrace, open once they climb in,
// from the left or the right when they look around. While the house is a drawing the music is one
// too: thin, like out of a small radio. Everybody else only reads `heard`.

const TRACK = [
  { src: "/music/roscoe.webm", type: "audio/webm; codecs=opus" },
  { src: "/music/roscoe.m4a", type: "audio/mp4" },
];
const REMEMBER = "music";
const LOUD = 0.85;
const PLAYER = new Vector3(-6.41, -2.58, 9.41); // the middle of its big cone, in the world
const GLASS = 12.3; // z of the round window
const OUTSIDE = 900; // Hz: what the glass lets through
const NO_BASS = 650; // Hz: where the music begins while the woofer is switched off, small speakers let one hear it too

export const BANDS = 11; // from the bass to the cymbals
/** What the house hears, 0..1 each. All of it 0 while nothing plays. woofer: what the big cone plays right now, see createWoofer.js */
export const heard = { level: 0, bass: 0, bands: new Float32Array(BANDS), woofer: { push: 0, wave: 0 } };

let state = { playing: false }; // what the button shows
const listeners = new Set();
export const getMusic = () => state;
export const subscribeMusic = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const show = (playing) => {
  if (state.playing === playing) return;
  state = { playing };
  listeners.forEach((listener) => listener());
};

let wanted = true; // false once the visitor has muted it, also on the next visit
let ready = false; // the house has loaded: only now the music may use the line
let unlocked = false;
let audio = null;
let graph = null;
let pausing = 0;
let bassOff = false; // somebody touched the speaker (../portfolio3d/touch.js)
export const isBassOff = () => bassOff;
export const toggleBass = () => (bassOff = !bassOff);

const remember = () => {
  try {
    localStorage.setItem(REMEMBER, wanted ? "on" : "off");
  } catch {
    // private window: then only for this visit
  }
};

/** A moment of silence. It lets a click made while the house still loads count for later. */
function silence() {
  const [rate, samples] = [8000, 1600];
  const view = new DataView(new ArrayBuffer(44 + samples));
  const text = (at, word) => [...word].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // plain samples
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true); // bits
  text(36, "data");
  view.setUint32(40, samples, true);
  for (let i = 44; i < view.byteLength; i++) view.setUint8(i, 128);
  return URL.createObjectURL(new Blob([view], { type: "audio/wav" }));
}

/** An echo without a file: noise that dies away, darker toward the end. */
function room(context, seconds) {
  const buffer = context.createBuffer(2, context.sampleRate * seconds, context.sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side);
    let soft = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      soft += (Math.random() * 2 - 1 - soft) * (0.75 - 0.6 * t);
      data[i] = soft * (1 - t) ** 3.2;
    }
  }
  return buffer;
}

function build() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return null;
  const context = new Context({ latencyHint: "balanced" }); // the tar has to answer the hand
  const node = (name, values = {}) => {
    const made = context[`create${name}`]();
    for (const [key, value] of Object.entries(values)) {
      if (made[key] instanceof AudioParam) made[key].value = value;
      else made[key] = value;
    }
    return made;
  };
  const source = context.createMediaElementSource(audio);
  const ears = node("Analyser", { fftSize: 2048, smoothingTimeConstant: 0.4 });
  const low = node("BiquadFilter", { type: "lowpass", frequency: 700, Q: 0.4 });
  const high = node("BiquadFilter", { type: "highpass", frequency: 20, Q: 0.4 });
  const side = context.createStereoPanner ? node("StereoPanner") : node("Gain");
  const dry = node("Gain", { gain: 1 });
  const wet = node("Gain", { gain: 0.1 });
  const echo = node("Convolver", { buffer: room(context, 2.4) });
  const music = node("Gain", { gain: 0 });
  const strings = node("Gain", { gain: 0.9 });
  const out = node("DynamicsCompressor", { threshold: -10, ratio: 5, attack: 0.004, release: 0.2 });
  source.connect(ears); // before everything else: the house dances to the music itself
  // and what of it goes to the big cone. Only 20 ms are looked at, but it remembers what the visitor has not heard yet
  const cone = node("Analyser", { fftSize: 16384 });
  source.connect(node("BiquadFilter", { type: "highpass", frequency: 30, Q: 0.5 })).connect(node("BiquadFilter", { type: "lowpass", frequency: 120, Q: 0.7 })).connect(cone);
  source.connect(high).connect(low).connect(side);
  side.connect(dry).connect(music);
  side.connect(wet).connect(echo).connect(music);
  strings.connect(out);
  strings.connect(node("Gain", { gain: 0.35 })).connect(echo);
  music.connect(out).connect(context.destination);
  return { context, ears, cone, low, high, side, dry, wet, music, strings, bins: new Uint8Array(ears.frequencyBinCount) };
}

const setTracks = () => {
  if (audio.src) URL.revokeObjectURL(audio.src);
  audio.removeAttribute("src");
  for (const track of TRACK) audio.append(Object.assign(document.createElement("source"), track));
  audio.load();
};

/** Has to run inside a click or a key press, browsers allow sound only then. */
async function play() {
  if (!audio) {
    audio = Object.assign(new Audio(), { loop: true, preload: "none" });
    if (ready) setTracks();
    else audio.src = silence();
  }
  graph ??= build();
  graph?.context.resume();
  clearTimeout(pausing);
  try {
    await audio.play();
  } catch {
    return false; // that was no real click yet, the next one is
  }
  unlocked = true;
  graph?.music.gain.setTargetAtTime(LOUD, graph.context.currentTime, 0.5);
  if (ready) show(true);
  return true;
}

function pause() {
  show(false);
  if (!audio) return;
  graph?.music.gain.setTargetAtTime(0, graph.context.currentTime, 0.12);
  clearTimeout(pausing);
  pausing = setTimeout(() => audio.pause(), graph ? 600 : 0);
}

export function toggleMusic() {
  wanted = !state.playing;
  remember();
  if (wanted) play();
  else pause();
}

/** The first click or key anywhere starts the music. Nothing asks for it and nothing loads before. */
export function waitForClick() {
  try {
    wanted = localStorage.getItem(REMEMBER) !== "off";
  } catch {
    // no storage: as if it were the first visit
  }
  const events = ["pointerup", "click", "keydown", "touchend"];
  let trying = false;
  const start = async (e) => {
    if (trying || unlocked || !wanted) return;
    if (e?.target instanceof Element && e.target.closest("[data-music]")) return; // the button does it itself
    trying = true;
    await play();
    trying = false;
  };
  for (const name of events) window.addEventListener(name, start, { passive: true });
  if (navigator.userActivation?.hasBeenActive) start(); // clicked before this code was here
  // nobody wants music out of a page they don't see
  const seen = () => {
    if (!state.playing) return;
    if (document.hidden) {
      audio.pause();
      graph?.context.suspend(); // the car as well
    } else {
      graph?.context.resume();
      audio.play().catch(() => show(false));
    }
  };
  document.addEventListener("visibilitychange", seen);
  return () => {
    for (const name of events) window.removeEventListener(name, start);
    document.removeEventListener("visibilitychange", seen);
    pause();
  };
}

/** The house is there: the line is free. A click from before starts the music now. */
export function houseIsReady() {
  if (ready) return;
  ready = true;
  if (!audio) return;
  setTracks();
  if (unlocked && wanted) play();
}

// ---------- what the visitor hears ----------
const _to = new Vector3();
const _right = new Vector3();
const last = {};
const glide = (name, param, value, seconds) => {
  if (Math.abs(value - (last[name] ?? Infinity)) < Math.abs(value) * 0.004 + 1e-4) return;
  last[name] = value;
  param.setTargetAtTime(value, graph.context.currentTime, seconds);
};

/** drawn: how much of the house is a drawing (0..1). hush: the music steps back for the tar and the setar, 1 = it is not heard. */
export function listen(camera, { drawn, hush }) {
  if (!graph || !state.playing) return;
  _to.copy(PLAYER).sub(camera.position);
  const far = _to.length();
  _right.setFromMatrixColumn(camera.matrixWorld, 0);
  const aside = _to.dot(_right) / Math.max(far, 1.5);
  // the glass opens in the last meter and a half, that is the moment of climbing in
  const inside = 1 - MathUtils.smoothstep(camera.position.z, GLASS - 0.4, GLASS + 1.4);
  const near = 1 - MathUtils.smoothstep(far, 3, 24);
  const open = MathUtils.lerp(4200, 19000, near);
  const tone = Math.exp(MathUtils.lerp(Math.log(OUTSIDE), Math.log(open), inside)); // the ear counts in octaves
  glide("low", graph.low.frequency, MathUtils.lerp(tone, Math.min(tone, 2600), drawn), 0.12);
  glide("high", graph.high.frequency, Math.max(20 * 32 ** drawn, bassOff ? NO_BASS : 0), 0.08);
  if (graph.side.pan) glide("side", graph.side.pan, MathUtils.clamp(aside * 0.6, -0.6, 0.6) * inside, 0.1);
  const quiet = 1 - hush;
  glide("dry", graph.dry.gain, MathUtils.lerp(0.62, 1, near) * MathUtils.lerp(1.25, 1, inside) * (1 + 0.5 * drawn) * quiet, 0.15);
  glide("wet", graph.wet.gain, MathUtils.lerp(0.34, 0.1, near) * inside * quiet, 0.3);
  idle(graph.context, graph.music, camera, (1 - inside) * (1 - drawn));
}

// ---------- what the house hears ----------
const [QUIETEST, LOUDEST] = [-100, -30]; // dB, what 0 and 255 of the analyser mean
const FLOOR = 2.5e-5; // below this is silence, not a quiet note
const peaks = new Float32Array(BANDS).fill(FLOOR);
const EDGES = Array.from({ length: BANDS + 1 }, (_, i) => 45 * (7000 / 45) ** (i / BANDS)); // Hz

export function hear(delta) {
  const rise = 1 - Math.exp(-delta / 0.03);
  const fall = 1 - Math.exp(-delta / 0.2);
  const on = graph && state.playing;
  if (!on && heard.level < 0.001) return;
  if (on) graph.ears.getByteFrequencyData(graph.bins);
  const width = on ? graph.context.sampleRate / graph.ears.fftSize : 1;
  let level = 0;
  for (let i = 0; i < BANDS; i++) {
    let loudest = 0;
    if (on) for (let k = Math.max(1, Math.floor(EDGES[i] / width)); k <= Math.ceil(EDGES[i + 1] / width); k++) loudest = Math.max(loudest, graph.bins[k]);
    const strength = on ? 10 ** ((QUIETEST + (loudest / 255) * (LOUDEST - QUIETEST)) / 20) : 0;
    // every band measures itself by its own last loud moment, so quiet parts move the house too
    peaks[i] = Math.max(peaks[i] * Math.exp(-delta / 6), strength, FLOOR);
    const goal = (strength / peaks[i]) ** 1.8;
    heard.bands[i] += (goal - heard.bands[i]) * (goal > heard.bands[i] ? rise : fall);
    level += heard.bands[i] / BANDS;
  }
  heard.level = level;
  heard.bass = (heard.bands[0] + heard.bands[1] + heard.bands[2]) / 3;
  hearWoofer(delta, on);
}

const wave = new Float32Array(16384);
const PICTURE = 0.025; // seconds until a picture is on the screen
let loudest = 0.01; // the strongest bass of the last seconds

/** The bass exactly at the moment the visitor hears it: it leaves the computer a little later than it is known here. */
function hearWoofer(delta, on) {
  const { woofer } = heard;
  if (!on) return Object.assign(woofer, { push: 0, wave: 0 });
  const { context, cone } = graph;
  cone.getFloatTimeDomainData(wave);
  const late = Math.min(Math.max((context.outputLatency || 0) - PICTURE, 0), 0.25);
  const end = wave.length - Math.round(late * context.sampleRate);
  let most = 0;
  for (let i = end - Math.round(0.021 * context.sampleRate); i < end; i++) most = Math.max(most, Math.abs(wave[i]));
  loudest = Math.max(loudest * Math.exp(-delta / 5), most, 0.01);
  woofer.push = most / loudest;
  woofer.wave = wave[end - 1] / loudest;
}

// ---------- small noises of the house, made of nothing but noise ----------
function noise({ at, seconds, from, to, q, loudness, decay }) {
  if (!graph || !wanted || graph.context.state !== "running") return;
  const { context, strings } = graph;
  const start = context.currentTime + at;
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = new AudioBufferSourceNode(context, { buffer });
  const filter = new BiquadFilterNode(context, { type: "bandpass", frequency: from, Q: q });
  filter.frequency.linearRampToValueAtTime(to, start + seconds);
  const gain = new GainNode(context, { gain: 0 });
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(loudness, start + Math.min(0.12, seconds * 0.1));
  gain.gain.setTargetAtTime(0, start + Math.min(0.14, seconds * 0.12), decay);
  source.connect(filter).connect(gain).connect(strings);
  source.start(start);
}

/** A door rolls on its rail and stops. */
export function slideSound(seconds) {
  noise({ at: 0, seconds, from: 620, to: 260, q: 1.1, loudness: 0.16, decay: seconds * 0.3 });
  noise({ at: seconds * 0.86, seconds: 0.09, from: 240, to: 150, q: 1.4, loudness: 0.5, decay: 0.02 });
}

/** A relay. */
/** What a woofer says when somebody connects or disconnects it. */
export const thumpSound = () => noise({ at: 0, seconds: 0.22, from: 130, to: 45, q: 1.2, loudness: 0.9, decay: 0.05 });
export const tickSound = (at) => noise({ at, seconds: 0.03, from: 2600, to: 1800, q: 2, loudness: 0.22, decay: 0.006 });

// ---------- the tar and the setar ----------
/** The visitor comes near them: time to fetch what they play. */
export const tune = () => {
  if (graph && wanted) loadPieces(graph.context);
};

/** Every frame: how loud one of them plays, 0..1. What comes back is explained in pieces.js. */
export const perform = (kind, loudness) =>
  graph ? playPiece(kind, wanted && graph.context.state === "running" ? loudness : 0, graph.context, graph.strings) : -1;
