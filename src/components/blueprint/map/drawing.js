import { INK, PAPER } from "../colors";
import { inkOf, ON_SCREEN, programOf, Wire } from "../../pages/house/wire";
import plan from "../plan.json";
import { AREAS, FLOOR, ROOMS, WAY } from "./views.mjs";

// The house of the pages (components/pages/house/wire.js) as a map: a floor under it, low walls one
// cannot look through, the walk, and one place at a time can light up.

const STEP = 0.005; // meters in one whole number of the file
const NOSE = 28; // the line of the walk starts beside the nose of the car
const PIECE = 0.25; // meters: the walk is drawn in pieces, so that it can end between two of them
const WALL = 0.9; // the walls end here, as in scripts/wireframe/map.mjs

const files = {};
/** The lines of one view, downloaded once. */
export function loadLines(view) {
  files[view] ??= fetch(`/models/map-${view}.bin`)
    .then((answer) => {
      if (!answer.ok) throw new Error(`map-${view}: ${answer.status}`);
      return answer.arrayBuffer();
    })
    .then((buffer) => unpack(new Int16Array(buffer)))
    .catch((error) => {
      delete files[view]; // the next try starts over
      throw error;
    });
  return files[view];
}

const inHouse = ([time, x, y]) => ({ time, x: x / 10 - 12, z: y / 10 - 15 });
/** The walk through the house: where one is at every moment, and how far one came. */
export const WALK = (() => {
  let length = 0;
  const points = plan.route.map(inHouse).map((point, i, all) => {
    if (i) length += Math.hypot(point.x - all[i - 1].x, point.z - all[i - 1].z);
    return { ...point, length };
  });
  return points.map((point) => ({ ...point, part: point.length / length }));
})();
export function walkAt(time) {
  const i = Math.max(1, WALK.findIndex((point) => point.time >= time));
  const [a, b] = time >= WALK.at(-1).time ? [WALK.at(-1), WALK.at(-1)] : [WALK[i - 1], WALK[i]];
  const t = b.time > a.time ? Math.min(Math.max((time - a.time) / (b.time - a.time), 0), 1) : 0;
  const mix = (key) => a[key] + (b[key] - a[key]) * t;
  return { x: mix("x"), z: mix("z"), part: mix("part") };
}
const START = WALK.find((point) => point.z <= NOSE);
/** Where the visitor stands on the map. In front of the car the wide one is at its end already, so
    whoever is still there stands at the start of the line. */
export function standingAt(time, view) {
  const spot = walkAt(time);
  return view === "wide" && spot.z > START.z ? START : spot;
}

function unpack(numbers) {
  const pieces = [];
  for (let i = 0; i < numbers.length; ) {
    const [count, whose] = [numbers[i], numbers[i + 1]];
    const point = (n) => [0, 1, 2].map((k) => numbers[i + 2 + n * 3 + k] * STEP);
    for (let n = 1; n < count; n++) pieces.push(...point(n - 1), ...point(n), -1, 0, whose);
    i += 2 + count * 3;
  }
  for (const [i, b] of WALK.entries()) {
    const a = WALK[i - 1];
    if (!i || a.z > NOSE) continue;
    const count = Math.max(1, Math.round((b.length - a.length) / PIECE));
    const at = (n) => a.part + ((b.part - a.part) * n) / count;
    const spot = (n) => [a.x + ((b.x - a.x) * n) / count, FLOOR + 0.05, a.z + ((b.z - a.z) * n) / count];
    for (let n = 1; n <= count; n++) pieces.push(...spot(n - 1), ...spot(n), at(n - 1), at(n), WAY);
  }
  return { data: new Float32Array(pieces), count: pieces.length / 9, numbers: 9 };
}

// kind: 0..7 = the floor of a place, -1 = the floor of the house, -2 and -3 = walls to the front and to the side
const FACES = (() => {
  const numbers = [];
  const face = (kind, a, b, c, d) => numbers.push(...[a, b, c, a, c, d].flatMap((point) => [...point, kind]));
  const floor = (kind, [x, z, x2, z2], y) => face(kind, [x, y, z], [x2, y, z], [x2, y, z2], [x, y, z2]);
  for (const room of ROOMS) floor(-1, room, FLOOR);
  AREAS.forEach((area, i) => area && floor(i, area, FLOOR + 0.01));
  const start = plan.walls.match(/^M([\d.]+) ([\d.]+)/).slice(1);
  let [x, y] = start.map(Number);
  for (const [, way, text] of `${plan.walls}H${start[0]}`.matchAll(/([HV])([\d.]+)/g)) {
    const to = way === "H" ? [Number(text), y] : [x, Number(text)];
    const [a, b] = [inHouse([0, x, y]), inHouse([0, ...to])];
    face(way === "H" ? -2 : -3, [a.x, FLOOR, a.z], [b.x, FLOOR, b.z], [b.x, WALL, b.z], [a.x, WALL, a.z]);
    [x, y] = to;
  }
  return new Float32Array(numbers);
})();

const vertexShader = /* glsl */ `#version 300 es
  layout( location = 0 ) in vec4 aCorner;
  ${ON_SCREEN}
  uniform vec3 uInk;
  uniform vec3 uPaper;
  uniform float uLit[ ${AREAS.length} ];
  uniform float uAlpha;
  out vec4 vColor;
  void main() {
    int kind = int( floor( aCorner.w + 0.5 ) );
    float ink = kind == -1 ? 0.055 : kind == -2 ? 0.02 : kind == -3 ? 0.035 : 1.0;
    float alpha = kind < 0 ? 1.0 : uLit[ max( kind, 0 ) ] * 0.13;
    vColor = vec4( mix( uPaper, uInk, ink ), 1.0 ) * alpha * uAlpha;
    gl_Position = onCanvas( onScreen( aCorner.xyz ).xy );
  }
`;
const fragmentShader = /* glsl */ `#version 300 es
  precision mediump float;
  in vec4 vColor;
  out vec4 color;
  void main() {
    color = vColor;
  }
`;

export class MapDrawing extends Wire {
  setUp() {
    super.setUp();
    const { gl } = this;
    this.brush = programOf(gl, vertexShader, fragmentShader);
    this.faces = gl.createVertexArray();
    gl.bindVertexArray(this.faces);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, FACES, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.useProgram(this.brush.program);
    gl.uniform3f(this.brush.at.uInk, ...inkOf(INK));
    gl.uniform3f(this.brush.at.uPaper, ...inkOf(PAPER));
  }

  /** lit: how much every place is lit up, 0..1. The rest as for the lines (wire.js). */
  draw({ lit, solid = 1, ...pose }) {
    const { gl, brush } = this;
    if (gl.isContextLost()) return;
    this.clear();
    this.look(brush, pose);
    gl.uniform1fv(brush.at.uLit, lit);
    gl.uniform1f(brush.at.uAlpha, solid);
    gl.bindVertexArray(this.faces);
    gl.drawArrays(gl.TRIANGLES, 0, FACES.length / 4);
    this.lines({ far: 0.4, ...pose });
  }

  /** Another view: the phone was turned. */
  change({ data, count }) {
    Object.assign(this, { data, count });
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.ink);
    this.fill();
  }

  /** Closed: the canvas gives its memory back, the lines stay on the card. */
  rest() {
    this.canvas.width = this.canvas.height = 1;
  }
}
