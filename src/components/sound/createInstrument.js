import { BufferAttribute, BufferGeometry, Color, CustomBlending, Mesh, OneFactor, ShaderMaterial, SrcAlphaFactor, Vector3, ZeroFactor } from "three";
import { layerUniforms, withLayers } from "../portfolio3d/scene/layers";
import { stringOf } from "./melody";
import { clock, pluck } from "./sound";

// The tar and the setar can be played, and nobody has to aim at a string for it: while a hand moves
// anywhere over one of them it plays (melody.js).

// strings: from the bridge to the nut, in the space of the node, just in front of the real ones. First
// the deep do, the sol and the high do, the way they are tuned, then what sounds along with the deep one
// across: the way they swing. body: the part of a string that lies over the body, tail: how far that goes
// on behind the bridge, wide: half of its width
const INSTRUMENTS = {
  // three pairs, see STRINGS in scripts/tar/shape.py (millimeters)
  tar: {
    strings: [
      { bridge: [-14.7, 104, 18.5], nut: [-9.2, 753, 5.7] },
      { bridge: [0, 104, 18.5], nut: [0, 753, 5.7] },
      { bridge: [14.7, 104, 18.5], nut: [9.2, 753, 5.7] },
    ],
    across: [111, 0, 0],
    wide: 109,
    tail: 0.18,
    body: 0.43,
  },
  // four strings, the two that lie close together are the deep do and the one an octave above it
  setar: {
    strings: [
      { bridge: [-0.402, 0.128, 0.9], nut: [-0.402, 0.104, -7.8] },
      { bridge: [-0.402, -0.007, 0.9], nut: [-0.402, -0.007, -7.8] },
      { bridge: [-0.402, -0.1, 0.9], nut: [-0.402, -0.085, -7.8] },
      { bridge: [-0.402, 0.074, 0.9], nut: [-0.402, 0.058, -7.8] },
    ],
    across: [0, 1, 0],
    wide: 1.16,
    tail: 0.08,
    body: 0.27,
  },
};
export const SLACK = { mouse: 30, touch: 40 }; // px around an instrument that still belong to it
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
  const { strings, across, wide, tail, body } = INSTRUMENTS[kind];
  const object = createBlur(INSTRUMENTS[kind]);
  const swing = object.material.uniforms.uSwing.value;
  const soon = []; // strokes that are set but have not sounded yet: the string waits for its sound

  const onScreen = (place, camera, size) => {
    const { x, y } = _spot.fromArray(place).applyMatrix4(object.matrixWorld).project(camera);
    return [(x * 0.5 + 0.5) * size.width, (0.5 - y * 0.5) * size.height];
  };

  return {
    kind,
    object,
    /** One stroke. at: when, on the clock of the sound card. */
    strike({ step, up, force, at }) {
      const s = stringOf(step);
      if (!pluck({ kind, string: s, step, loudness: force, at, up })) return;
      const far = 0.35 + 0.65 * force;
      soon.push({ s, far, at });
      // the deep do never sounds alone. On the tar the string an octave above it is in the recording already
      if (step === 0 && strings[3] && pluck({ kind, string: 3, step: 7, loudness: force * 0.4, at: at + 0.008, up })) soon.push({ s: 3, far: far * 0.6, at });
    },
    /** How far this spot of the page is from the middle of its strings: 0..1, or null if it is not on it. */
    reach(x, y, camera, size, slack) {
      if (!object.parent) return null; // it is still on its way
      const { bridge, nut } = strings[1];
      const [ax, ay] = onScreen(bridge, camera, size);
      const [bx, by] = onScreen(nut, camera, size);
      const long = Math.hypot(bx - ax, by - ay);
      const [ux, uy] = [(bx - ax) / long, (by - ay) / long];
      const off = (px, py) => Math.abs((px - ax) * uy - (py - ay) * ux);
      const t = ((x - ax) * ux + (y - ay) * uy) / long; // 0 at the bridge, 1 at the nut
      if (t < -tail - slack / long || t > 1 + slack / long) return null;
      const half = off(...onScreen(bridge.map((v, i) => v + Math.sign(across[i]) * wide), camera, size));
      const far = off(x, y) / (t < body ? half + slack : slack);
      return far > 1 ? null : far;
    },
    update(dt, time) {
      for (let s = 0; s < 4; s++) swing[s] *= Math.exp(-dt / 0.55);
      const now = clock() ?? Infinity;
      while (soon[0]?.at <= now) {
        const { s, far } = soon.shift();
        swing[s] = Math.max(swing[s], far);
      }
      const most = Math.max(...swing);
      object.visible = most > 0.01;
      object.material.uniforms.uTime.value = time;
    },
    dispose() {
      object.geometry.dispose();
      object.material.dispose();
    },
  };
}
