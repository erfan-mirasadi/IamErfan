// The 3D house in lines, for the pages around it. No Three.js: a few thousand lines need one small
// shader, and a page to read should not carry a 3D engine. The lines come out of the real models
// (scripts/wireframe/build.mjs), so what turns here is the house one walks into.
//
// Lying flat, seen from right above and without perspective, it covers the floor plan exactly
// (blueprint/Plan.jsx): that is how the plan can stand up and become the house, and lie down again.
import { INK } from "../../blueprint/colors";

const FILE = "/models/wire.bin";
const STEP = 0.005; // meters in one whole number of the file
export const PLAN = { wide: 214, high: 476, perMeter: 10, x: 12, z: 15 }; // the floor plan and its place in the house
const PIVOT = [PLAN.wide / 2 / PLAN.perMeter - PLAN.x, 1.2, PLAN.high / 2 / PLAN.perMeter - PLAN.z]; // the middle of the plan
const GATE = [-7.4, 0, 31]; // the pen starts where the visitor stands
export const FLAT = Math.PI / 2;

const vertexShader = /* glsl */ `#version 300 es
  layout( location = 0 ) in vec3 aFrom;
  layout( location = 1 ) in vec3 aTo;
  layout( location = 2 ) in vec2 aWhen; // the pen passes here between these two moments
  uniform vec2 uSize; // CSS pixels
  uniform vec2 uCenter;
  uniform vec4 uTurn; // cos and sin of yaw, cos and sin of pitch
  uniform float uScale; // CSS pixels per meter
  uniform float uDeep; // perspective, 0 = none
  uniform float uDrawn;
  uniform float uWide;
  uniform float uSharp; // screen pixels per CSS pixel
  out float vAcross;
  out float vAlpha;

  vec3 onScreen( vec3 p ) {
    p -= vec3( ${PIVOT.map((v) => v.toFixed(4)).join(", ")} );
    float x = p.x * uTurn.x - p.z * uTurn.y;
    float z = p.x * uTurn.y + p.z * uTurn.x;
    float up = p.y * uTurn.z - z * uTurn.w;
    float near = p.y * uTurn.w + z * uTurn.z;
    float size = 1.0 / max( 1.0 - uDeep * near, 0.05 );
    return vec3( uCenter + vec2( x, - up ) * uScale * size, near );
  }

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
    float half_ = uWide * 0.5 + 1.0 / uSharp; // room for a soft edge
    vec2 at = mix( a.xy, b.xy, end ) + across * side * half_ + along * ( end * 2.0 - 1.0 ) * 0.25;
    vAcross = side * half_;
    // what is further away is fainter, as with a hard pencil
    float near = mix( a.z, b.z, end );
    vAlpha = pen > 0.0 ? mix( 1.0, clamp( 0.62 + near * 0.034, 0.2, 1.0 ), clamp( uDeep * 90.0, 0.0, 1.0 ) ) : 0.0;
    gl_Position = pen > 0.0 ? vec4( at / uSize * vec2( 2.0, - 2.0 ) + vec2( - 1.0, 1.0 ), 0.0, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
  }
`;

const fragmentShader = /* glsl */ `#version 300 es
  precision highp float;
  uniform vec3 uInk;
  uniform float uWide;
  uniform float uSharp;
  uniform float uAlpha;
  in float vAcross;
  in float vAlpha;
  out vec4 color;
  void main() {
    float inside = clamp( ( uWide * 0.5 - abs( vAcross ) ) * uSharp + 0.5, 0.0, 1.0 );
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

export class Wire {
  constructor(canvas, { data, count }) {
    this.canvas = canvas;
    this.data = data;
    this.count = count;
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
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragmentShader]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.at = (name) => gl.getUniformLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.STATIC_DRAW);
    for (const [slot, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 32, offset);
      gl.vertexAttribDivisor(slot, 1);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(INK.slice(i, i + 2), 16) / 255);
    gl.uniform3f(this.at("uInk"), r, g, b);
    this.places = Object.fromEntries(
      ["uSize", "uCenter", "uTurn", "uScale", "uDeep", "uDrawn", "uWide", "uSharp", "uAlpha"].map((name) => [name, this.at(name)]),
    );
  }

  /** x, y: where the middle of the plan is, in CSS pixels. scale: CSS pixels per meter. */
  draw({ x, y, scale, yaw, pitch, deep, drawn = 1, wide = 1, alpha = 1 }) {
    const { gl, canvas, places } = this;
    if (gl.isContextLost()) return;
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
    gl.uniform2f(places.uSize, width, height);
    gl.uniform2f(places.uCenter, x, y);
    gl.uniform4f(places.uTurn, Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch));
    gl.uniform1f(places.uScale, scale);
    gl.uniform1f(places.uDeep, deep);
    gl.uniform1f(places.uDrawn, drawn);
    gl.uniform1f(places.uWide, wide);
    gl.uniform1f(places.uSharp, sharp);
    gl.uniform1f(places.uAlpha, alpha);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
  }
}
