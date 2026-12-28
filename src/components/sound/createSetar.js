import { BufferAttribute, BufferGeometry, Color, CustomBlending, Mesh, OneFactor, ShaderMaterial, SrcAlphaFactor, Vector3, ZeroFactor } from "three";
import { look } from "../blueprint/state";
import { pluck } from "./sound";

// The setar can be played: moving over its strings plucks them. On the body the strings sound
// open, up the neck every step is one note of the scale.

// the strings of the model, from the bridge to the nut (space of the node "setar")
const [BRIDGE, NUT] = [0.9, -7.8];
const STRINGS = [
  { bridge: -0.1, nut: -0.085, open: 0 },
  { bridge: -0.007, nut: -0.007, open: 4 },
  { bridge: 0.074, nut: 0.058, open: 7 },
  { bridge: 0.128, nut: 0.104, open: 11 },
];
const FACE = -0.402; // just in front of them
const PIECES = 40;
const BODY = 0.27; // part of the string that lies over the body
const NOTES = 10; // steps up the neck

/** A string that sounds is a blur: a spindle, wide in the middle and still at both ends. */
function createBlur() {
  const place = [];
  const along = [];
  const index = [];
  STRINGS.forEach(({ bridge, nut }, s) => {
    for (let i = 0; i <= PIECES; i++) {
      const t = i / PIECES;
      for (const side of [-1, 1]) {
        place.push(FACE, bridge + (nut - bridge) * t, BRIDGE + (NUT - BRIDGE) * t);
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
    uniforms: { uSwing: { value: new Float32Array(4) }, uTime: { value: 0 }, uColor: { value: new Color("#ffe2b0") } },
    vertexShader: /* glsl */ `
      attribute vec3 aAlong; // along the string, side, which one
      uniform float uSwing[ 4 ];
      uniform float uTime;
      varying vec2 vAcross;
      void main() {
        float swing = uSwing[ int( aAlong.z ) ];
        float wide = sin( aAlong.x * 3.14159 ) + 0.35 * sin( aAlong.x * 9.42478 + uTime * 9.0 ) * swing;
        vec3 at = position;
        at.y += aAlong.y * ( 0.006 + 0.05 * swing * abs( wide ) );
        vAcross = vec2( aAlong.y, swing );
        gl_Position = projectionMatrix * modelViewMatrix * vec4( at, 1.0 );
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vAcross;
      void main() {
        // it spends most of its time at the turning points: the blur is brightest at its edges
        float edge = 0.35 + 0.65 * smoothstep( 0.4, 0.95, abs( vAcross.x ) );
        gl_FragColor = vec4( uColor * 1.4, edge * min( vAcross.y * 3.0, 1.0 ) * 0.75 );
      }
    `,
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

export function createSetar() {
  const object = createBlur();
  const swing = object.material.uniforms.uSwing.value;
  const before = { x: 0, y: 0 };
  const sides = new Float32Array(4);
  let held = 0; // seconds since the visitor opened it
  let greeted = false;

  const strike = (s, step, loudness, later = 0) => {
    if (pluck(STRINGS[s].open + step, loudness, later)) swing[s] = Math.max(swing[s], 0.35 + 0.65 * loudness);
  };

  const onScreen = (target, y, z, camera, size) => {
    target.set(FACE, y, z).applyMatrix4(object.matrixWorld).project(camera);
    target.x = (target.x * 0.5 + 0.5) * size.width;
    target.y = (0.5 - target.y * 0.5) * size.height;
  };

  /** Plucks every string the pointer has crossed since the last frame. */
  function play(camera, size, dt) {
    const { x, y, movedAt } = look.pointer;
    const speed = Math.hypot(x - before.x, y - before.y) / dt / Math.max(size.width, size.height); // screens per second
    const moves = performance.now() - movedAt < 150; // the view drifts too, that alone plays nothing
    Object.assign(before, { x, y });
    STRINGS.forEach(({ bridge, nut }, s) => {
      onScreen(_a, bridge, BRIDGE, camera, size);
      onScreen(_b, nut, NUT, camera, size);
      const [sx, sy] = [_b.x - _a.x, _b.y - _a.y];
      const long = sx * sx + sy * sy;
      const side = (x - _a.x) * sy - (y - _a.y) * sx; // which side of the string the pointer is on
      const was = sides[s];
      sides[s] = side;
      if (!moves || !was || Math.sign(side) === Math.sign(was)) return;
      const t = ((x - _a.x) * sx + (y - _a.y) * sy) / long; // where on the string
      if (t < -0.04 || t > 1.02) return;
      const step = t < BODY ? 0 : 1 + Math.round(((1 - t) / (1 - BODY)) * (NOTES - 1));
      const when = Math.abs(was) / (Math.abs(was) + Math.abs(side)); // strings follow each other, also within one frame
      strike(s, step, Math.min(0.4 + speed * 0.35, 1), when * Math.min(dt, 0.05));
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
        // it says hello with all four strings, so nobody has to be told that it can be played
        if (!greeted && held > 0.55) {
          greeted = true;
          STRINGS.forEach((_, s) => strike(s, 0, 0.7, s * 0.09));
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
