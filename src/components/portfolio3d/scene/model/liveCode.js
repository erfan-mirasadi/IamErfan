// A code editor that somebody is really typing in: key by key, in human rhythm, with a slip
// now and then. Drawn on a small canvas, only the line that changes is painted again.
const SIZE = [576, 848];
const FONT = 'px ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
const TEXT = { size: 20, line: 31, left: 58, top: 62 };
const COLORS = {
  back: "#1b1b1d",
  bar: "#29292c",
  line: "#242427",
  number: "#5c5c62",
  plain: "#d6d3cc",
  comment: "#7a9a68",
  string: "#d59a72",
  word: "#c08bd0",
  type: "#6cb0e0",
  call: "#e2d694",
  digit: "#b4cfa4",
};

const FILES = [
  {
    name: "next-one.js",
    written: 13, // lines that are already there when the visitor walks in
    text: `// Next one. Still in the lab.
import * as THREE from "three";
import { ink, paper } from "./colors";

const clock = new THREE.Clock();
const near = 4;
const far = 9;

const smooth = (a, b, x) => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

export function draw(scene, camera) {
  const time = clock.getElapsedTime();

  scene.traverse((part) => {
    if (!part.isMesh) return;
    const away = part.position
      .distanceTo(camera.position);

    // close things are real,
    // the rest is still a drawing
    const real = 1 - smooth(near, far, away);
    part.material.uniforms.uReal.value =
      real + 0.02 * Math.sin(time);
  });

  renderer.setClearColor(paper);
  renderer.render(scene, camera);
}`,
  },
  {
    name: "wave.frag",
    written: 8,
    text: `uniform sampler2D uHouse;
uniform sampler2D uDepth;
uniform vec3 uInk;
uniform vec3 uPaper;
uniform float uWave;
varying vec2 vUv;

float edge(vec2 p) {
  vec2 px = 1.0 / vec2(1920.0, 1080.0);
  float a = texture2D(uDepth, p + px).r;
  float b = texture2D(uDepth, p - px).r;
  return smoothstep(0.02, 0.2, abs(a - b));
}

void main() {
  vec3 real = texture2D(uHouse, vUv).rgb;
  vec3 lines = mix(uPaper, uInk, edge(vUv));
  float front = length(vUv - 0.5);

  // the wave turns the drawing real
  float on = step(front, uWave);
  gl_FragColor.rgb = mix(lines, real, on);
  gl_FragColor.a = 1.0;
}`,
  },
];

const PARTS =
  /(\/\/.*$)|("[^"]*"?)|\b(import|from|as|const|export|function|return|if|new|void|uniform|varying)\b|\b(THREE|Math|sampler2D|vec2|vec3|float)\b|([A-Za-z_]\w*)(?=\()|\b(\d[\d.]*)\b/g;
const KINDS = ["comment", "string", "word", "type", "call", "digit"];

/** One line of code -> pieces with their colour. */
function colorize(line) {
  const pieces = [];
  let last = 0;
  for (const match of line.matchAll(PARTS)) {
    if (match.index > last) pieces.push([line.slice(last, match.index), COLORS.plain]);
    pieces.push([match[0], COLORS[KINDS[match.slice(1).findIndex(Boolean)]]]);
    last = match.index + match[0].length;
  }
  pieces.push([line.slice(last), COLORS.plain]);
  return pieces;
}

export function createLiveCode() {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = SIZE;
  const ctx = canvas.getContext("2d");
  ctx.textBaseline = "middle";
  ctx.font = `${TEXT.size}${FONT}`;
  const letter = ctx.measureText("0").width;
  const rows = Math.floor((SIZE[1] - TEXT.top - 34) / TEXT.line);

  let file = 0;
  let source; // the finished lines
  let lines; // what is on the screen so far
  let first; // the line at the top
  let wait = 0; // seconds until the next key
  let slip = ""; // a wrong key that has to go again
  let blink = 0;

  function paintLine(index, caret) {
    const y = TEXT.top + (index - first) * TEXT.line;
    if (index < first || index >= first + rows) return;
    const current = index === lines.length - 1;
    ctx.fillStyle = current ? COLORS.line : COLORS.back;
    ctx.fillRect(0, y, SIZE[0], TEXT.line);
    if (index >= lines.length) return;
    const middle = y + TEXT.line / 2 + 1;
    ctx.fillStyle = current ? COLORS.plain : COLORS.number;
    ctx.textAlign = "right";
    ctx.fillText(String(index + 1), TEXT.left - 18, middle);
    ctx.textAlign = "left";
    let x = TEXT.left;
    for (const [text, color] of colorize(lines[index])) {
      ctx.fillStyle = color;
      ctx.fillText(text, x, middle);
      x += text.length * letter;
    }
    if (current && caret) {
      ctx.fillStyle = COLORS.plain;
      ctx.fillRect(x, y + 5, 2.5, TEXT.line - 10);
    }
  }

  function paintAll() {
    ctx.fillStyle = COLORS.back;
    ctx.fillRect(0, 0, ...SIZE);
    ctx.fillStyle = COLORS.bar;
    ctx.fillRect(0, 0, SIZE[0], 44);
    ctx.fillRect(0, SIZE[1] - 30, SIZE[0], 30);
    let x = 0;
    FILES.forEach(({ name }, i) => {
      const width = name.length * letter + 40;
      ctx.fillStyle = i === file ? COLORS.back : COLORS.bar;
      ctx.fillRect(x, 0, width, 44);
      ctx.fillStyle = i === file ? COLORS.plain : COLORS.number;
      ctx.fillText(name, x + 20, 24);
      x += width;
    });
    for (let i = first; i < first + rows; i++) paintLine(i, true);
    paintStatus();
  }

  function paintStatus() {
    ctx.fillStyle = COLORS.bar;
    ctx.fillRect(0, SIZE[1] - 30, SIZE[0], 30);
    ctx.fillStyle = COLORS.number;
    ctx.fillText(`Ln ${lines.length}, Col ${lines.at(-1).length + 1}`, TEXT.left, SIZE[1] - 14);
  }

  function openFile(index, whole = false) {
    file = index;
    source = FILES[file].text.split("\n");
    lines = source.slice(0, whole ? undefined : FILES[file].written);
    first = Math.max(0, lines.length - rows);
    wait = 0.8;
    paintAll();
  }

  /** The next key, and how long the hand rests after it. */
  function press() {
    const row = lines.length - 1;
    const now = lines[row];
    if (slip) {
      lines[row] = now.slice(0, -1);
      slip = "";
      return 0.16;
    }
    const goal = source[row];
    if (now.length < goal.length) {
      const key = goal[now.length];
      if (/[a-z]/.test(key) && Math.random() < 0.018) {
        slip = String.fromCharCode(97 + Math.floor(Math.random() * 26));
        lines[row] += slip;
        return 0.34; // seen it
      }
      lines[row] += key;
      const pause = /[ ,.(]/.test(key) ? 0.06 : 0;
      return 0.045 + Math.random() * 0.075 + pause + (Math.random() < 0.02 ? 0.6 : 0);
    }
    if (row === source.length - 1) return null;
    // enter: the editor sets the indent itself
    lines.push(source[row + 1].match(/^\s*/)[0]);
    return goal.trim() ? 0.22 + Math.random() * 0.45 : 0.12;
  }

  openFile(0);
  return {
    canvas,
    /** Shows a finished page, for visitors who asked for less motion. */
    finish: () => openFile(0, true),
    /** Returns true when the picture changed. */
    type(delta) {
      blink += delta;
      wait -= delta;
      if (wait > 0) {
        // the caret blinks while the hand rests
        const on = blink % 1.06 < 0.53;
        const was = (blink - delta) % 1.06 < 0.53;
        if (on !== was) paintLine(lines.length - 1, on);
        return on !== was;
      }
      const row = lines.length - 1;
      const rest = press();
      if (rest === null) {
        openFile((file + 1) % FILES.length);
        wait = 1.2;
        return true;
      }
      wait = rest;
      blink = 0;
      if (lines.length - first > rows) {
        first++;
        paintAll();
      } else {
        if (lines.length - 1 !== row) paintLine(row, false);
        paintLine(lines.length - 1, true);
        paintStatus();
      }
      // the end of a file: look at it for a while before the next one
      if (lines.length === source.length && lines.at(-1) === source.at(-1)) wait = 3.5;
      return true;
    },
  };
}
