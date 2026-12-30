// The 3D house in lines, for the pages around it. No Three.js: a few thousand lines need one small
// shader, and a page to read should not carry a 3D engine. The lines come out of the real models
// (scripts/wireframe/build.mjs), so what turns here is the house one walks into.
//
// Lying flat, seen from right above and without perspective, it covers the floor plan exactly
// (blueprint/Plan.jsx): that is how the plan can stand up and become the house, and lie down again.
// The map inside the house (blueprint/map) is drawn with it too, there every line belongs to a place.
import { INK } from "../../blueprint/colors";

const FILE = "/models/wire.bin";
const STEP = 0.005; // meters in one whole number of the file
export const PLAN = { wide: 214, high: 476, perMeter: 10, x: 12, z: 15 }; // the floor plan and its place in the house
const PIVOT = [PLAN.wide / 2 / PLAN.perMeter - PLAN.x, 1.2, PLAN.high / 2 / PLAN.perMeter - PLAN.z]; // the middle of the plan
const GATE = [-7.4, 0, 31]; // the pen starts where the visitor stands
export const FLAT = Math.PI / 2;
export const WHOSE = 11; // so many kinds of lines the map knows (blueprint/map/views.mjs), the last one is the way

/** The house lying flat as the floor plan inside a box on the screen. */
export const flatIn = ({ left, top, width, height }) => ({
  x: left + width / 2,
  y: top + height / 2,
  scale: (width / PLAN.wide) * PLAN.perMeter,
  yaw: 0,
  pitch: FLAT,
  deep: 0,
  wide: 1,
});

/** Where a point of the house is on the screen: the same sums as in the shader. */
export function onScreen({ x, y, scale, yaw, pitch, deep }, point) {
  const [px, py, pz] = point.map((v, i) => v - PIVOT[i]);
  const z = px * Math.sin(yaw) + pz * Math.cos(yaw);
  const near = py * Math.sin(pitch) + z * Math.cos(pitch);
  const size = scale / Math.max(1 - deep * near, 0.05);
  return [x + (px * Math.cos(yaw) - pz * Math.sin(yaw)) * size, y - (py * Math.cos(pitch) - z * Math.sin(pitch)) * size];
}

export const ON_SCREEN = /* glsl */ `
  uniform vec2 uSize; // CSS pixels
  uniform vec2 uCenter;
  uniform vec4 uTurn; // cos and sin of yaw, cos and sin of pitch
  uniform float uScale; // CSS pixels per meter
  uniform float uDeep; // perspective, 0 = none

  vec3 onScreen( vec3 p ) {
    p -= vec3( ${PIVOT.map((v) => v.toFixed(4)).join(", ")} );
    float x = p.x * uTurn.x - p.z * uTurn.y;
    float z = p.x * uTurn.y + p.z * uTurn.x;
    float up = p.y * uTurn.z - z * uTurn.w;
    float near = p.y * uTurn.w + z * uTurn.z;
    float size = 1.0 / max( 1.0 - uDeep * near, 0.05 );
    return vec3( uCenter + vec2( x, - up ) * uScale * size, near );
  }
  vec4 onCanvas( vec2 at ) {
    return vec4( at / uSize * vec2( 2.0, - 2.0 ) + vec2( - 1.0, 1.0 ), 0.0, 1.0 );
  }
`;

const vertexShader = /* glsl */ `#version 300 es
  layout( location = 0 ) in vec3 aFrom;
  layout( location = 1 ) in vec3 aTo;
  layout( location = 2 ) in vec2 aWhen; // the pen passes here between these two moments
  layout( location = 3 ) in float aWhose; // the place a line belongs to, only on the map
  ${ON_SCREEN}
  uniform float uDrawn;
  uniform float uWide;
  uniform float uSharp; // screen pixels per CSS pixel
  uniform float uInks[ ${WHOSE} ]; // how strong the lines of every place are
  uniform float uFar; // how much fainter things get with the distance
  uniform float uWalked; // how much of the way has been walked, on the map
  out float vAcross;
  out float vAlpha;
  out float vWide;

  void main() {
    float pen = clamp( ( uDrawn - aWhen.x ) / ( aWhen.y - aWhen.x ), 0.0, 1.0 );
    vec3 a = onScreen( aFrom );
    vec3 b = onScreen( mix( aFrom, aTo, pen ) );
    vec2 along = b.xy - a.xy;
    float far = length( along );
    along = far > 1e-4 ? along / far : vec2( 1.0, 0.0 );
    vec2 across = vec2( - along.y, along.x );
    float side = float( gl_VertexID & 1 ) * 2.0 - 1.0;
    float end = float( gl_VertexID >> 1 );
    float ink = uInks[ int( aWhose ) ];
    if ( int( aWhose ) == ${WHOSE - 1} && aWhen.x < uWalked ) ink = 0.95;
    vWide = uWide * max( ink, 1.0 ); // more than all the ink there is: a thicker line
    float half_ = vWide * 0.5 + 1.0 / uSharp; // room for a soft edge
    vec2 at = mix( a.xy, b.xy, end ) + across * side * half_ + along * ( end * 2.0 - 1.0 ) * 0.25;
    vAcross = side * half_;
    // what is further away is fainter, as with a hard pencil
    float near = mix( a.z, b.z, end );
    vAlpha = pen > 0.0 ? mix( 1.0, clamp( 0.62 + near * 0.034, 0.2, 1.0 ), uFar * clamp( uDeep * 90.0, 0.0, 1.0 ) ) : 0.0;
    vAlpha *= min( ink, 1.0 );
    gl_Position = pen > 0.0 ? onCanvas( at ) : vec4( 2.0, 2.0, 2.0, 1.0 );
  }
`;

const fragmentShader = /* glsl */ `#version 300 es
  precision highp float;
  uniform vec3 uInk;
  uniform float uSharp;
  uniform float uAlpha;
  in float vAcross;
  in float vAlpha;
  in float vWide;
  out vec4 color;
  void main() {
    float inside = clamp( ( vWide * 0.5 - abs( vAcross ) ) * uSharp + 0.5, 0.0, 1.0 );
    float alpha = inside * vAlpha * uAlpha;
    color = vec4( uInk * alpha, alpha );
  }
`;

let file;
/** The lines of the house, downloaded once. */
export function loadWire() {
  file ??= fetch(FILE)
    .then((answer) => {
      if (!answer.ok) throw new Error(`${FILE}: ${answer.status}`);
      return answer.arrayBuffer();
    })
    .then((buffer) => unpack(new Int16Array(buffer)))
    .catch((error) => {
      file = undefined; // the next try starts over
      throw error;
    });
  return file;
}

/** Every piece of a line is eight numbers: from, to, and when the pen draws it. */
function unpack(numbers) {
  const pieces = [];
  const point = (i) => [numbers[i] * STEP, numbers[i + 1] * STEP, numbers[i + 2] * STEP];
  const away = ([x, y, z]) => Math.hypot(x - GATE[0], y - GATE[1], z - GATE[2]);
  let furthest = 0;
  for (let i = 0; i < numbers.length; ) {
    const count = numbers[i++];
    const start = i;
    const begin = away(point(start));
    furthest = Math.max(furthest, begin);
    for (let n = 1; n < count; n++) {
      const [a, b] = [point(start + (n - 1) * 3), point(start + n * 3)];
      // a long line is one stroke: its pieces follow each other
      pieces.push([...a, ...b, begin, (n - 1) / (count - 1), n / (count - 1)]);
    }
    i += count * 3;
  }
  const STROKE = 0.3; // part of the whole time one line takes
  const data = new Float32Array(pieces.length * 8);
  pieces.forEach(([ax, ay, az, bx, by, bz, begin, from, to], i) => {
    const late = (begin / furthest) * (1 - STROKE);
    data.set([ax, ay, az, bx, by, bz, late + from * STROKE, late + to * STROKE], i * 8);
  });
  return { data, count: pieces.length };
}

/** Colours as the graphics card wants them. */
export const inkOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** A program and the places of its uniforms. */
export function programOf(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
  const at = {};
  for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
    const name = gl.getActiveUniform(program, i).name.replace("[0]", "");
    at[name] = gl.getUniformLocation(program, name);
  }
  return { program, at };
}

export class Wire {
  /** data: eight numbers for every piece of a line, nine if it also says whose it is. */
  constructor(canvas, { data, count, numbers = 8 }) {
    Object.assign(this, { canvas, data, count, numbers });
    this.setUp = this.setUp.bind(this);
    this.setUp();
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", this.setUp);
  }

  setUp() {
    const gl = this.canvas.getContext("webgl2", {
      antialias: false,
      depth: false,
      powerPreference: "low-power",
      failIfMajorPerformanceCaveat: process.env.NODE_ENV === "production", // as in Viewer.jsx
    });
    if (!gl) throw new Error("no WebGL 2, or only a slow one");
    this.gl = gl;
    this.pen = programOf(gl, vertexShader, fragmentShader);
    this.pieces = gl.createVertexArray();
    gl.bindVertexArray(this.pieces);
    this.ink = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ink);
    this.fill();
    for (const [slot, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 1, 32]].slice(0, this.numbers === 9 ? 4 : 3)) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, this.numbers * 4, offset);
      gl.vertexAttribDivisor(slot, 1);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.pen.program);
    gl.uniform3f(this.pen.at.uInk, ...inkOf(INK));
  }

  fill() {
    this.gl.bufferData(this.gl.ARRAY_BUFFER, this.data, this.gl.STATIC_DRAW);
  }

  /** An empty sheet in the size of the window. */
  clear() {
    const { gl, canvas } = this;
    const [width, height] = [window.innerWidth, canvas.clientHeight || window.innerHeight];
    // sharp enough on every screen, and never more than about four million pixels
    const sharp = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / (width * height)));
    const [w, h] = [Math.round(width * sharp), Math.round(height * sharp)];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    Object.assign(this, { width, height, sharp });
  }

  /** From where one looks. x, y: where the middle of the plan is, in CSS pixels. scale: CSS pixels per meter. */
  look({ program, at }, { x, y, scale, yaw, pitch, deep }) {
    const { gl } = this;
    gl.useProgram(program);
    gl.uniform2f(at.uSize, this.width, this.height);
    gl.uniform2f(at.uCenter, x, y);
    gl.uniform4f(at.uTurn, Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch));
    gl.uniform1f(at.uScale, scale);
    gl.uniform1f(at.uDeep, deep);
  }

  /** The pose, and: drawn 0..1, inks: how strong the lines of every place are, walked: 0..1 of the way. */
  lines({ drawn = 1, wide = 1, alpha = 1, inks = ALL, walked = 0, far = 1, ...pose }) {
    const { gl, pen } = this;
    this.look(pen, pose);
    gl.uniform1f(pen.at.uDrawn, drawn);
    gl.uniform1f(pen.at.uWide, wide);
    gl.uniform1f(pen.at.uSharp, this.sharp);
    gl.uniform1f(pen.at.uAlpha, alpha);
    gl.uniform1fv(pen.at.uInks, inks);
    gl.uniform1f(pen.at.uWalked, walked);
    gl.uniform1f(pen.at.uFar, far);
    gl.bindVertexArray(this.pieces);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
  }

  draw(pose) {
    if (this.gl.isContextLost()) return;
    this.clear();
    this.lines(pose);
  }
}
const ALL = new Float32Array(WHOSE).fill(1);
