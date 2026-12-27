import * as THREE from "three";
import { facadeUniforms, OUTSIDE_SUN, VINE_SHADE, WALL_Z } from "../../daylight/facade";

// Ivy that spills over the roof edges of the house front. Every leaf is a real one: a small
// folded shape with five lobes that hangs from a stem by its stalk, turned to the light like
// a leaf turns. The stems grow over the edge and hang from it, side shoots leave them, leaves
// get smaller and younger toward the tip. No pictures: nothing to download, and nothing
// transparent that would paint the same pixel again and again.
// All of it is one instanced mesh (a piece of stem is a leaf too, a long thin one): one draw
// call. The breeze lives in the vertex shader. What the leaves take from each other in light,
// and the shadow they throw on the wall, is worked out once, here.

// house model coordinates (same space as the GLB, see createTerraceRail)
const EDGES = [
  // main wall: cornice front at z 12.22, wall face 12.10, roof top 5.29. From the right of the
  // round window to the corner of the block: a few loose strands, then a cascade at the corner.
  {
    top: 5.29,
    edge: 12.22,
    far: 1,
    clumps: [
      { x: -2.5, wide: 0.24, strands: 5, length: [0.3, 0.95] }, // the one a phone held upright sees
      { x: -1.7, wide: 0.28, strands: 5, length: [0.35, 1.0] },
      { x: -0.95, wide: 0.34, strands: 7, length: [0.4, 2.1] },
      { x: -0.2, wide: 0.34, strands: 6, length: [0.4, 1.3] },
      { x: 0.55, wide: 0.32, strands: 9, length: [0.7, 2.5] },
      { x: 1.0, wide: 0.2, strands: 8, length: [1.0, 3.1] },
    ],
  },
  // lower block on the right: upper band front at z 11.27, roof top 5.12
  {
    top: 5.12,
    edge: 11.27,
    far: 1.4, // further from the visitor: fewer leaves, bigger ones
    clumps: [
      { x: 1.95, wide: 0.35, strands: 4, length: [0.6, 1.8] },
      { x: 3.3, wide: 0.4, strands: 4, length: [0.4, 1.4] },
      { x: 4.9, wide: 0.45, strands: 4, length: [0.6, 2.0] },
      { x: 6.7, wide: 0.5, strands: 4, length: [0.4, 1.5] },
    ],
  },
];

const NODE = 0.05; // from leaf to leaf along a stem (m)
const LEAF = [0.13, 0.05]; // length of a blade: at the edge, at the tip of a strand

// ---------- one leaf ----------
// Lies in x/y, its stalk ends at the origin, the tip is at y 1, the upper side looks to +z.
// Folded a little along its middle and bent back at the tip.
const HALF = [
  [0.13, -0.15],
  [0.36, -0.08],
  [0.25, 0.14],
  [0.52, 0.36],
  [0.24, 0.52],
];
const OUTLINE = [[0, 0], ...HALF, [0, 1], ...HALF.map(([x, y]) => [-x, y]).reverse()];

function leafGeometry() {
  const height = (x, y) => Math.abs(x) * 0.42 - y * y * 0.22;
  const points = [
    [0, 0],
    [0, 0.42],
    [0, 1],
    ...HALF,
    ...HALF.map(([x, y]) => [-x, y]),
    [-0.022, -0.5], // the stalk
    [0.022, -0.5],
  ];
  const index = [];
  const [base, middle, tip] = [0, 1, 2];
  for (const side of [0, 1]) {
    const [a, b, c, d, e] = [0, 1, 2, 3, 4].map((i) => 3 + side * HALF.length + i);
    const triangles = [
      [base, a, b],
      [base, b, c],
      [base, c, middle],
      [middle, c, d],
      [middle, d, e],
      [middle, e, tip],
    ];
    for (const [i, j, k] of triangles) index.push(...(side ? [i, k, j] : [i, j, k]));
  }
  const stalk = 3 + 2 * HALF.length;
  index.push(stalk, stalk + 1, base);

  const geometry = new THREE.BufferGeometry();
  const position = points.flatMap(([x, y]) => [x, y, y < -0.2 ? -0.12 : height(x, y)]);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// ---------- how it moves and how light treats it ----------
const VERTEX_HEAD = /* glsl */ `
  attribute vec4 aLeaf; // height of the roof edge, phase of the strand, sunlight, skylight
  uniform float uFacadeTime;
  uniform sampler2D uLeafShade;
  varying vec2 vBlade;
  varying vec3 vHousePlace;
  varying vec2 vOpen; // how much sun, how much sky
`;
const VERTEX_PLACE = /* glsl */ `
  vec4 mvPosition = instanceMatrix * vec4( transformed, 1.0 );
  vec3 root = instanceMatrix[ 3 ].xyz;
  float hang = max( aLeaf.x - root.y, 0.0 );
  // the whole strand swings, its end the most, and every leaf shivers on its stalk
  float swing = sin( uFacadeTime * 1.25 + aLeaf.y + hang * 1.6 );
  float shiver = sin( uFacadeTime * 4.7 + root.x * 37.0 + root.y * 53.0 ) * ( 0.7 + 0.3 * swing );
  mvPosition.xyz += vec3( swing * 0.022, 0.0, 0.014 + 0.014 * sin( uFacadeTime * 0.8 + aLeaf.y * 2.3 ) ) * pow( hang, 1.35 );
  mvPosition.xyz += normalize( instanceMatrix[ 2 ].xyz ) * shiver * 0.05 * max( position.y, 0.0 ) * length( instanceMatrix[ 1 ].xyz );
  vBlade = position.xy;
  vHousePlace = mvPosition.xyz;
  // the palms of the terrace stand between the sun and the ivy too (facade.js)
  vec2 at = mvPosition.xy + vec2( ${(OUTSIDE_SUN.x / OUTSIDE_SUN.z).toFixed(4)}, ${(OUTSIDE_SUN.y / OUTSIDE_SUN.z).toFixed(4)} ) * ( ${WALL_Z.toFixed(2)} - mvPosition.z );
  vOpen = vec2( aLeaf.z * ( 1.0 - 0.9 * textureLod( uLeafShade, at * 0.165 + vec2( 0.13, 0.30 ), 1.5 ).r ), aLeaf.w );
  mvPosition = modelViewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;
`;

const FRAGMENT_HEAD = /* glsl */ `
  uniform float uFacadeNight;
  uniform vec3 uHaloColor;
  varying vec2 vBlade;
  varying vec3 vHousePlace;
  varying vec2 vOpen;
`;
const FRAGMENT_COLOR = /* glsl */ `
  #include <color_fragment>
  {
    // veins: one down the middle, two to each side lobe. Lighter than the leaf between them
    float side = abs( vBlade.x );
    vec2 toLobe = normalize( vec2( 0.50, 0.36 ) );
    float away = min( side, abs( dot( vec2( side, vBlade.y ), vec2( toLobe.y, - toLobe.x ) ) ) );
    float thin = max( fwidth( vBlade.x ), fwidth( vBlade.y ) );
    float vein = ( 1.0 - smoothstep( 0.012, 0.03 + thin, away ) ) * clamp( 0.05 / ( thin + 0.02 ), 0.0, 1.0 );
    diffuseColor.rgb *= mix( 0.86 + 0.3 * side, 1.75, vein * 0.5 );
  }
`;
const SUN = "getDirectionalLightInfo( directionalLight, directLight );";
const FRAGMENT_LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(
  SUN,
  /* glsl */ `${SUN}
    directLight.direction = ( viewMatrix * vec4( ${OUTSIDE_SUN.toArray().map((n) => n.toFixed(3)).join(", ")}, 0.0 ) ).xyz;
    directLight.color *= vOpen.x;
    // a leaf with the sun behind it glows: the light comes through yellower than it went in
    reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3( 1.5, 1.25, 0.45 )
      * ( 0.22 * max( dot( - normal, directLight.direction ), 0.0 ) );`,
);
const FRAGMENT_SKY = /* glsl */ `
  #include <lights_fragment_end>
  {
    float open = vOpen.y * mix( 1.0, 0.3, uFacadeNight ); // the night fill is made for the palms
    reflectedLight.indirectDiffuse *= open;
    reflectedLight.indirectSpecular *= open;
    // at night the light behind the portal reaches the strands next to it
    vec2 toPortal = vHousePlace.xy - vec2( -3.77, 1.91 );
    reflectedLight.indirectDiffuse += uHaloColor * diffuseColor.rgb * vOpen.y * uFacadeNight * 1.6 * exp( - 0.75 * max( length( toPortal ) - 1.77, 0.0 ) );
  }
`;

function leafMaterial() {
  const material = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide,
    roughness: 0.52, // ivy leaves are waxy: a soft glint, not a shine
    metalness: 0,
    envMapIntensity: 0.4,
  });
  material.onBeforeCompile = (shader) => {
    const { uFacadeTime, uFacadeNight, uHaloColor, uLeafShade } = facadeUniforms;
    Object.assign(shader.uniforms, { uFacadeTime, uFacadeNight, uHaloColor, uLeafShade });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`)
      .replace("#include <project_vertex>", VERTEX_PLACE);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace("#include <color_fragment>", FRAGMENT_COLOR)
      .replace("#include <lights_fragment_begin>", FRAGMENT_LIGHTS)
      .replace("#include <lights_fragment_end>", FRAGMENT_SKY);
  };
  material.customProgramCacheKey = () => "hanging-ivy";
  return material;
}

// ---------- how it grows ----------
// small seeded random, the same plants on every visit
function random(seed) {
  let state = seed;
  return (min = 0, max = 1) => {
    state = (state * 16807) % 2147483647;
    return min + ((state - 1) / 2147483646) * (max - min);
  };
}

const UP = new THREE.Vector3(0, 1, 0);
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function grow() {
  const rand = random(20251107);
  const parts = []; // { matrix, color, edge, phase }
  const old = new THREE.Color(0.036, 0.066, 0.02);
  const young = new THREE.Color(0.1, 0.17, 0.034);
  const dry = new THREE.Color(0.19, 0.14, 0.045);
  const bark = new THREE.Color(0.06, 0.042, 0.026);

  const add = (at, tip, face, long, wide, color, strand) => {
    const y = tip.clone().normalize();
    const z = face.clone().addScaledVector(y, -face.dot(y)).normalize();
    const x = y.clone().cross(z);
    const matrix = new THREE.Matrix4().makeBasis(x.multiplyScalar(wide), y.multiplyScalar(long), z.multiplyScalar(long));
    parts.push({ matrix: matrix.setPosition(at), color, ...strand });
  };

  // age: 0 an old leaf at the edge .. 1 the newest at the tip
  const addLeaf = (node, out, age, strand, lift = 0) => {
    const long = THREE.MathUtils.lerp(...LEAF, age) * rand(0.72, 1.2) * Math.sqrt(strand.far);
    const tip = v(out.x * 0.55, -0.85 + lift, out.z * 0.5).add(v(rand(-0.4, 0.4), rand(-0.2, 0.2), rand(-0.15, 0.3)));
    const face = v(out.x * 0.7, 0.55 + lift, out.z * 0.9).add(v(rand(-0.35, 0.35), rand(-0.25, 0.3), rand(-0.2, 0.2)));
    const color = old.clone().lerp(young, THREE.MathUtils.clamp(age ** 1.6 + rand(-0.12, 0.3), 0, 1));
    if (rand() < 0.025) color.copy(dry);
    color.multiplyScalar(rand(0.78, 1.2));
    // the stalk (half a blade long) starts at the stem
    const at = node.clone().addScaledVector(tip.normalize(), long * 0.5).addScaledVector(out, long * 0.12);
    add(at, tip, face, long, long * rand(0.88, 1.12), color, strand);
  };

  const addStem = (from, to, thick, strand) => {
    const along = to.clone().sub(from);
    const long = along.length() * 1.25;
    // a leaf is half as wide as long: narrow enough, it is a piece of stem
    add(from, along, v(0.3, 0.1, 1), long, thick, bark, strand);
  };

  const hang = (start, direction, length, { edge, wall, strand, young: from = 0 }) => {
    let node = start.clone();
    let knot = node;
    let drift = 0;
    let turn = rand() < 0.5 ? 1 : -1;
    const steps = Math.ceil(length / (NODE * strand.far));
    const going = direction.clone();
    for (let i = 0; i < steps; i++) {
      const age = THREE.MathUtils.lerp(from, 1, i / steps);
      // gravity takes over, a little drift stays
      drift = drift * 0.86 + rand(-0.045, 0.045);
      going.lerp(v(drift, -1, 0), 0.3).normalize();
      const next = node.clone().addScaledVector(going, NODE * strand.far * rand(0.8, 1.15));
      next.z = Math.max(next.z, wall + 0.035);
      if (i % 2) {
        addStem(knot, next, THREE.MathUtils.lerp(0.013, 0.005, age), strand); // two nodes at once: a stem is almost straight
        knot = next;
      }
      turn *= -1;
      const angle = turn * rand(0.5, 1.45);
      addLeaf(next, v(Math.sin(angle), 0, Math.cos(angle)), age, strand);
      if (age < 0.6 && rand() < 0.35) {
        const other = -angle * rand(0.3, 1);
        addLeaf(next, v(Math.sin(other), 0, Math.cos(other)), age, strand);
      }
      if (from === 0 && age > 0.08 && age < 0.75 && rand() < 0.1) {
        const side = rand() < 0.5 ? 1 : -1;
        hang(next, v(side, 0.1, 0.35).normalize(), rand(0.12, 0.42), { edge, wall, strand, young: Math.max(age, 0.35) });
      }
      node = next;
    }
  };

  for (const { top, edge, far, clumps } of EDGES) {
    for (const { x, wide, strands, length } of clumps) {
      const wall = edge - 0.02;
      for (let i = 0; i < strands; i++) {
        // many short ones, few long ones
        const long = THREE.MathUtils.lerp(...length, (i / Math.max(strands - 1, 1)) ** 1.5) * rand(0.88, 1.1);
        const strand = { edge: top, phase: rand(0, Math.PI * 2), far };
        const start = v(x + rand(-1, 1) * wide, top + rand(0.0, 0.06), edge - rand(0.0, 0.05));
        hang(start, v(rand(-0.35, 0.35), 0.15, rand(0.6, 1.1)).normalize(), long, { edge, wall, strand });
      }
      // the cushion on the roof edge that all of them come out of
      const cushion = Math.round((95 * wide + 5 * strands) / far);
      for (let i = 0; i < cushion; i++) {
        const out = v(rand(-1, 1), rand(0.0, 0.8), rand(-0.1, 1)).normalize();
        const round = rand(-1, 1);
        const at = v(x + round * (wide + 0.12), top - 0.02 + out.y * 0.13 * (1.2 - round * round), edge - 0.07 + out.z * rand(0.06, 0.15));
        addLeaf(at, out, rand(0, 0.35), { edge: top, phase: 0, far }, rand(0.2, 0.9));
      }
    }
  }
  return parts;
}

/** How much of the light from there reaches each part: 1 = all, less for every leaf in front. */
function openTo(direction, parts, keep) {
  const CELL = 0.05;
  const side = v().crossVectors(UP, direction).normalize();
  const above = v().crossVectors(direction, side);
  const places = parts.map(({ matrix }, i) => {
    const at = v(0, 0.35, 0).applyMatrix4(matrix);
    return { i, near: at.dot(direction), cell: `${Math.round(at.dot(side) / CELL)},${Math.round(at.dot(above) / CELL)}` };
  });
  places.sort((a, b) => b.near - a.near);
  const left = new Map();
  const open = new Float32Array(parts.length);
  for (const { i, cell } of places) {
    open[i] = left.get(cell) ?? 1;
    left.set(cell, Math.max(open[i] * keep, 0.12));
  }
  return open;
}

/** The shadow of the ivy, seen along the sun: every leaf drawn once where it lands on the wall. */
function shadowOnWall(parts) {
  const { x, y, width, height, pixels } = VINE_SHADE;
  const canvas = document.createElement("canvas");
  canvas.width = pixels;
  canvas.height = Math.round((pixels * height) / width);
  const context = canvas.getContext("2d");
  context.fillStyle = "#000";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#fff";
  const scale = pixels / width;
  const at = v();
  context.beginPath();
  for (const { matrix } of parts) {
    OUTLINE.forEach(([px, py], i) => {
      at.set(px, py, 0).applyMatrix4(matrix);
      const reach = (WALL_Z - at.z) / OUTSIDE_SUN.z;
      const u = (at.x + OUTSIDE_SUN.x * reach - x) * scale;
      const w = canvas.height - (at.y + OUTSIDE_SUN.y * reach - y) * scale;
      if (i) context.lineTo(u, w);
      else context.moveTo(u, w);
    });
    context.closePath();
  }
  context.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.format = THREE.RedFormat;
  return texture;
}

export function createHangingVines() {
  const parts = grow();
  const sun = openTo(OUTSIDE_SUN, parts, 0.55);
  const sky = openTo(v(0, 0.55, 0.83).normalize(), parts, 0.72);

  const geometry = leafGeometry();
  const material = leafMaterial();
  const mesh = new THREE.InstancedMesh(geometry, material, parts.length);
  const leaves = new Float32Array(parts.length * 4);
  parts.forEach(({ matrix, color, edge, phase }, i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color);
    leaves.set([edge, phase, sun[i], sky[i]], i * 4);
  });
  geometry.setAttribute("aLeaf", new THREE.InstancedBufferAttribute(leaves, 4));
  mesh.name = "HangingVines";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.computeBoundingSphere();
  mesh.boundingSphere.radius += 0.2; // room for the sway

  const shade = shadowOnWall(parts);
  facadeUniforms.uVineShade.value = shade;

  return {
    object: mesh,
    // from inside the house nobody sees the roof edge
    update(camera) {
      mesh.visible = camera.z > WALL_Z;
    },
    dispose() {
      if (facadeUniforms.uVineShade.value === shade) facadeUniforms.uVineShade.value = null;
      shade.dispose();
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
