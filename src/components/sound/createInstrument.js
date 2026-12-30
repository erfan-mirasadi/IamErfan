import { BufferAttribute, BufferGeometry, Color, CustomBlending, MathUtils, Mesh, OneFactor, ShaderMaterial, SrcAlphaFactor, Vector3, ZeroFactor } from "three";
import { look } from "../blueprint/state";
import { known } from "../portfolio3d/touch";
import { layerUniforms, withLayers } from "../portfolio3d/scene/layers";
import { FIGURE, HELLO, nextStroke, stringOf } from "./melody";
import { pluck } from "./sound";
import { inTune } from "./strings";

// The tar and the setar can be played, and nobody has to aim at a string for it: a hand that moves
// anywhere over the body strikes them. The strokes come in time, faster for a faster hand, and carry a
// chahar mezrab (melody.js). One tap is one figure of it. Up the neck every spot is a note of the scale
// and the visitor is alone with them.

// strings: from the bridge to the nut, in the space of the node, just in front of the real ones. First
// the deep do, the sol and the high do, the way they are tuned, then what sounds along with the deep one
// open: how high they sound, in steps of the scale (strings.js)
// across: the way they swing. body: the part of a string that lies over the body, tail: how far that goes
// on behind the bridge, wide: half of its width. steps: up the neck
const INSTRUMENTS = {
  // three pairs, see STRINGS in scripts/tar/shape.py (millimeters)
  tar: {
    strings: [
      { bridge: [-14.7, 104, 18.5], nut: [-9.2, 753, 5.7], open: 0 },
      { bridge: [0, 104, 18.5], nut: [0, 753, 5.7], open: 4 },
      { bridge: [14.7, 104, 18.5], nut: [9.2, 753, 5.7], open: 7 },
    ],
    across: [111, 0, 0],
    wide: 109,
    tail: 0.18,
    body: 0.43,
    steps: 7,
  },
  // four strings, the two that lie close together are the deep do and the one an octave above it
  setar: {
    strings: [
      { bridge: [-0.402, 0.128, 0.9], nut: [-0.402, 0.104, -7.8], open: 0 },
      { bridge: [-0.402, -0.007, 0.9], nut: [-0.402, -0.007, -7.8], open: 4 },
      { bridge: [-0.402, -0.1, 0.9], nut: [-0.402, -0.085, -7.8], open: 7 },
      { bridge: [-0.402, 0.074, 0.9], nut: [-0.402, 0.058, -7.8], open: 7 },
    ],
    across: [0, 1, 0],
    wide: 1.16,
    tail: 0.08,
    body: 0.27,
    steps: 7,
  },
};
const HELLO_AFTER = 0.55; // seconds until the tar introduces itself
export const SLACK = { mouse: 30, touch: 40 }; // px around an instrument that still belong to it
const [SLOW, FAST] = [0.21, 0.092]; // seconds from stroke to stroke, for a slow hand and for a fast one
const TAP = 0.7; // how fast the hand of a tap is, 0..1: it plays one figure by itself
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

const _spot = new Vector3();

/** kind: the name of its node. */
export function createInstrument(kind) {
  const { strings, across, wide, tail, body, steps } = INSTRUMENTS[kind];
  const object = createBlur(INSTRUMENTS[kind]);
  const swing = object.material.uniforms.uSwing.value;
  const hand = { x: 0, y: 0, haste: 0, next: 0, left: 0, pressedAt: 0, step: -1, string: -1, way: 0 };
  let held = 0; // seconds since the visitor opened it
  let greeted = false;

  const strike = (s, step, loudness, later = 0, up) => {
    if (!pluck({ kind, string: s, step, loudness, later, up })) return;
    swing[s] = Math.max(swing[s], 0.35 + 0.65 * loudness);
    // the deep do never sounds alone. On the tar the string an octave above it is in the recording already
    if (s === 0 && step === 0 && strings[3] && pluck({ kind, string: 3, step: 7, loudness: loudness * 0.4, later: later + 0.008, up })) swing[3] = swing[0] * 0.6;
  };

  const onScreen = (place, camera, size) => {
    const { x, y } = _spot.fromArray(place).applyMatrix4(object.matrixWorld).project(camera);
    return [(x * 0.5 + 0.5) * size.width, (0.5 - y * 0.5) * size.height];
  };

  /**
   * Where a point of the page is on it, or null: t along the strings (0 at the bridge, 1 at the nut),
   * side across them (from the high string, -1, to the deep one, 1), far how close it is to being off, 0..1.
   */
  function spotOf(x, y, camera, size, slack) {
    if (!object.parent) return null; // it is still on its way
    const { bridge, nut } = strings[1];
    const [ax, ay] = onScreen(bridge, camera, size);
    const [bx, by] = onScreen(nut, camera, size);
    const long = Math.hypot(bx - ax, by - ay);
    const [ux, uy] = [(bx - ax) / long, (by - ay) / long];
    const off = (px, py) => (px - ax) * uy - (py - ay) * ux;
    const t = ((x - ax) * ux + (y - ay) * uy) / long;
    const deep = Math.sign(off(...onScreen(strings[0].bridge, camera, size)));
    const half = Math.abs(off(...onScreen(bridge.map((v, i) => v + Math.sign(across[i]) * wide), camera, size)));
    const room = t < body ? half + slack : slack;
    const side = (off(x, y) * deep) / room;
    if (t < -tail - slack / long || t > 1 + slack / long || Math.abs(side) > 1) return null;
    return { t, side, far: Math.abs(side), long, off: off(x, y) };
  }

  /** The hand of the visitor is on it. */
  function play(spot, dt) {
    const { x, y, movedAt, pressedAt } = look.pointer;
    const now = performance.now() / 1000;
    const speed = Math.hypot(x - hand.x, y - hand.y) / Math.max(dt, 1e-3) / spot.long; // strings per second
    const moves = performance.now() - movedAt < 150; // the view drifts too, that alone plays nothing
    const pressed = pressedAt > hand.pressedAt;
    const turned = Math.abs(spot.off - hand.way) > 6; // px: a stroke across the neck
    Object.assign(hand, { x, y, pressedAt });
    hand.haste = MathUtils.damp(hand.haste, moves ? speed : 0, 5, dt);
    if (pressed) hand.left = FIGURE;
    if (!moves && !hand.left) return;
    greeted = true;
    known.add("tar"); // the visitor has found out, the mark around the strings stays away
    const haste = Math.max(MathUtils.smoothstep(hand.haste, 0.2, 3.5), hand.left ? TAP : 0);
    const loudness = 0.62 + 0.38 * haste;

    if (spot.t < body) {
      hand.step = -1;
      hand.next = Math.max(hand.next, now);
      // a little ahead of the picture, or the strokes would limp with it
      while (hand.next < now + Math.max(dt, 0.02)) {
        const { step, up, force } = nextStroke(hand.next);
        strike(stringOf(step), step, loudness * force, hand.next - now, up);
        hand.next += MathUtils.lerp(SLOW, FAST, haste);
        hand.left = Math.max(hand.left - 1, 0);
        if (!moves && !hand.left) break;
      }
      return;
    }
    const string = spot.side > 0.5 ? 0 : spot.side > 0.15 ? 1 : 2;
    const step = strings[string].open + Math.round(((1 - Math.min(spot.t, 1)) / (1 - body)) * steps);
    if (now < hand.next || !(pressed || turned || step !== hand.step || string !== hand.string)) return;
    Object.assign(hand, { step, string, way: spot.off, next: now + 0.06, left: 0 });
    strike(string, step, loudness);
  }

  return {
    object,
    spotOf,
    /** holds: it is open. spot: where the hand is on it, or null. */
    update(dt, time, holds, spot) {
      held = holds ? held + dt : 0;
      if (!holds) greeted = false;
      else {
        // it says hello, so nobody has to be told that it can be played
        if (kind === "tar" && !greeted && held > HELLO_AFTER && (inTune() || held > 5)) {
          greeted = true;
          for (const [step, later] of HELLO) strike(stringOf(step), step, 0.6, later);
        }
        if (held > 0.9 && spot) play(spot, dt);
        else Object.assign(hand, { x: look.pointer.x, y: look.pointer.y, pressedAt: look.pointer.pressedAt, step: -1, left: 0 });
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
