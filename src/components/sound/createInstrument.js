import { BufferAttribute, BufferGeometry, Color, CustomBlending, MathUtils, Mesh, OneFactor, ShaderMaterial, SrcAlphaFactor, Vector3, ZeroFactor } from "three";
import { layerUniforms, withLayers } from "../portfolio3d/scene/layers";
import { strikes } from "./pieces";

// The tar and the setar play under the visitor's hand, and nobody has to aim at a string for it: wherever
// it lies on one of them, that one plays (pieces.js, Sound.jsx). The strings one sees swing are the ones
// that are struck in the recording.

// strings: from the bridge to the nut, in the space of the node, just in front of the real ones. First
// the deep do, the sol and the high do, the way they are tuned, then what sounds along with the deep one.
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
  const onScreen = (place, camera, size) => {
    const { x, y } = _spot.fromArray(place).applyMatrix4(object.matrixWorld).project(camera);
    return [(x * 0.5 + 0.5) * size.width, (0.5 - y * 0.5) * size.height];
  };

  /** Is a point of the page on it? far: how close it is to being off, 0..1. Otherwise null. */
  function spotOf(x, y, camera, size, slack) {
    if (!object.parent) return null; // it is still on its way
    const { bridge, nut } = strings[1];
    const [ax, ay] = onScreen(bridge, camera, size);
    const [bx, by] = onScreen(nut, camera, size);
    const long = Math.hypot(bx - ax, by - ay);
    const [ux, uy] = [(bx - ax) / long, (by - ay) / long];
    const off = (px, py) => (px - ax) * uy - (py - ay) * ux;
    const t = ((x - ax) * ux + (y - ay) * uy) / long;
    const half = Math.abs(off(...onScreen(bridge.map((v, i) => v + Math.sign(across[i]) * wide), camera, size)));
    const far = Math.abs(off(x, y)) / (t < body ? half + slack : slack);
    return t < -tail - slack / long || t > 1 + slack / long || far > 1 ? null : { far };
  }

  return {
    object,
    spotOf,
    update(dt, time) {
      strikes(kind, swing);
      swing[3] = swing[0] * 0.6; // the octave string beside the deep do goes along with it
      let most = 0;
      for (let s = 0; s < 4; s++) {
        swing[s] *= Math.exp(-dt / 0.4);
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
