import { BufferAttribute, BufferGeometry, Color, CustomBlending, Mesh, OneFactor, ShaderMaterial, SrcAlphaFactor, Vector3, ZeroFactor } from "three";
import { look } from "../blueprint/state";
import { known } from "../portfolio3d/touch";
import { layerUniforms, withLayers } from "../portfolio3d/scene/layers";
import { HELLO, createMelody } from "./melody";
import { pluck } from "./sound";
import { inTune } from "./strings";

// The tar can be played: moving over its strings plucks them. Over the body the strokes play a piece
// (melody.js), up the neck every step is one note of its scale and the visitor is alone with them.

// strings: from the bridge to the nut, in the space of the node, just in front of the real ones
// open: how high they sound, in steps of the scale (strings.js). The last one is the high string.
// across: the way they swing, body: the part of a string that lies over the body, steps: up the neck,
// hello: seconds until it introduces itself
const INSTRUMENTS = {
  // three pairs, see STRINGS in scripts/tar/shape.py (millimeters)
  tar: {
    strings: [
      { bridge: [-14.7, 104, 18.5], nut: [-9.2, 753, 5.7], open: 0 },
      { bridge: [0, 104, 18.5], nut: [0, 753, 5.7], open: 4 },
      { bridge: [14.7, 104, 18.5], nut: [9.2, 753, 5.7], open: 7 },
    ],
    across: [111, 0, 0],
    body: 0.33,
    steps: 7,
    hello: 0.55,
  },
};
const DRONE = 0.55; // how loud the deeper strings answer
const PIECES = 40;

/** A string that sounds is a blur: a spindle, wide in the middle and still at both ends. */
function createBlur({ strings, across }) {
  const place = [];
  const along = [];
  const index = [];
  strings.forEach(({ bridge, nut }, s) => {
    for (let i = 0; i <= PIECES; i++) {
      const t = i / PIECES;
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) place.push(bridge[k] + (nut[k] - bridge[k]) * t);
        along.push(t, side, s);
      }
      const at = (s * (PIECES + 1) + i) * 2;
      if (i < PIECES) index.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(place), 3));
  geometry.setAttribute("aAlong", new BufferAttribute(new Float32Array(along), 3));
  geometry.setIndex(index);
  const material = new ShaderMaterial({
    uniforms: { ...layerUniforms, uSwing: { value: new Float32Array(4) }, uTime: { value: 0 }, uAcross: { value: new Vector3(...across) }, uColor: { value: new Color("#ffe2b0") } },
    vertexShader: /* glsl */ `
      attribute vec3 aAlong; // along the string, side, which one
      uniform float uSwing[ 4 ];
      uniform float uTime;
      uniform vec3 uAcross;
      varying vec2 vAcross;
      void main() {
        float swing = uSwing[ int( aAlong.z ) ];
        float wide = sin( aAlong.x * 3.14159 ) + 0.35 * sin( aAlong.x * 9.42478 + uTime * 9.0 ) * swing;
        vec3 at = position + uAcross * aAlong.y * ( 0.006 + 0.05 * swing * abs( wide ) );
        vAcross = vec2( aAlong.y, swing );
        gl_Position = projectionMatrix * modelViewMatrix * vec4( at, 1.0 );
      }
    `,
    fragmentShader: withLayers(/* glsl */ `
      uniform vec3 uColor;
      varying vec2 vAcross;
      void main() {
        // it spends most of its time at the turning points: the blur is brightest at its edges
        float edge = 0.35 + 0.65 * smoothstep( 0.4, 0.95, abs( vAcross.x ) );
        gl_FragColor = vec4( uColor * 1.4, edge * min( vAcross.y * 3.0, 1.0 ) * 0.75 );
      }
    `, 4),
    transparent: true,
    depthWrite: false,
    side: 2,
    // adds light but leaves the alpha of the picture alone: that is where the thing marks itself as real
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  });
  const mesh = new Mesh(geometry, material);
  mesh.raycast = () => {};
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

const _a = new Vector3();
const _b = new Vector3();

/** kind: the name of its node. */
export function createInstrument(kind) {
  const { strings, body, steps, hello } = INSTRUMENTS[kind];
  const object = createBlur(INSTRUMENTS[kind]);
  const swing = object.material.uniforms.uSwing.value;
  const before = { x: 0, y: 0 };
  const sides = new Float32Array(4);
  const melody = createMelody();
  const high = strings.length - 1;
  let held = 0; // seconds since the visitor opened it
  let greeted = false;

  const strike = (s, step, loudness, later = 0) => {
    if (pluck({ kind, string: s, step, loudness, later })) swing[s] = Math.max(swing[s], 0.35 + 0.65 * loudness);
  };

  /** A stroke over the body: the high string plays the next note of the piece, the others stay open. */
  const perform = (s, loudness, later) => {
    if (s !== high) return strike(s, strings[s].open, loudness * DRONE, later);
    const { step, way, fresh } = melody.next(performance.now() / 1000);
    if (way === "lean") {
      strike(s, step + 1, loudness * 0.7, later);
      return strike(s, step, loudness, later + 0.075);
    }
    if (way === "roll") for (const [i, soft] of [0.5, 0.6].entries()) strike(s, step, loudness * soft, later + i * 0.058);
    strike(s, step, fresh ? loudness : loudness * 0.72, later + (way === "roll" ? 0.116 : 0));
  };

  const onScreen = (target, place, camera, size) => {
    target.fromArray(place).applyMatrix4(object.matrixWorld).project(camera);
    target.x = (target.x * 0.5 + 0.5) * size.width;
    target.y = (0.5 - target.y * 0.5) * size.height;
  };

  /** Plucks every string the pointer has crossed since the last frame. */
  function play(camera, size, dt) {
    const { x, y, movedAt } = look.pointer;
    const speed = Math.hypot(x - before.x, y - before.y) / dt / Math.max(size.width, size.height); // screens per second
    const moves = performance.now() - movedAt < 150; // the view drifts too, that alone plays nothing
    Object.assign(before, { x, y });
    strings.forEach(({ bridge, nut }, s) => {
      onScreen(_a, bridge, camera, size);
      onScreen(_b, nut, camera, size);
      const [sx, sy] = [_b.x - _a.x, _b.y - _a.y];
      const long = sx * sx + sy * sy;
      const side = (x - _a.x) * sy - (y - _a.y) * sx; // which side of the string the pointer is on
      const was = sides[s];
      sides[s] = side;
      if (!moves || !was || Math.sign(side) === Math.sign(was)) return;
      const t = ((x - _a.x) * sx + (y - _a.y) * sy) / long; // where on the string
      if (t < -0.04 || t > 1.02) return;
      greeted = true;
      known.add(kind); // the visitor has found out, the mark around the strings stays away
      const when = Math.abs(was) / (Math.abs(was) + Math.abs(side)); // strings follow each other, also within one frame
      const [loudness, later] = [Math.min(0.4 + speed * 0.35, 1), when * Math.min(dt, 0.05)];
      if (t < body) perform(s, loudness, later);
      else strike(s, strings[s].open + Math.round(((1 - t) / (1 - body)) * steps), loudness, later);
    });
  }

  return {
    object,
    update(dt, time, holds, camera, size) {
      held = holds ? held + dt : 0;
      if (!holds) {
        greeted = false;
        sides.fill(0);
      }
      else {
        // it says hello, so nobody has to be told that it can be played
        if (!greeted && held > hello && (inTune() || held > 5)) {
          greeted = true;
          for (const [s, step, later] of HELLO) strike(s, step, s === high ? 0.7 : 0.5, later);
        }
        if (held > 0.9) play(camera, size, dt);
      }
      let most = 0;
      for (let s = 0; s < 4; s++) {
        swing[s] *= Math.exp(-dt / 0.55);
        most = Math.max(most, swing[s]);
      }
      object.visible = most > 0.01;
      object.material.uniforms.uTime.value = time;
    },
    dispose() {
      object.geometry.dispose();
      object.material.dispose();
    },
  };
}
