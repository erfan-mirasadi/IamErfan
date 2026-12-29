import { AddEquation, BufferAttribute, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, ShaderMaterial, ZeroFactor } from "three";
import { carUniforms } from "./carUniforms";
import { LAMPS } from "./place";
import { theLook } from "../looks";

// What a strong light does inside a real lens, not in the scene: a veil of light around it, fine
// uneven rays from the blades and the dust on the glass, a thin streak, and the light that bounces
// between the glasses and lands on the other side of the picture as faint colored spots.
const VEIL = 0;
const STREAK = 1;
const GHOST = 2;
// kind, where on the line through the middle of the picture (1 = on the light, - 1 = opposite),
// how big (1 = half the height of the picture), how strong, color
const PARTS = [
  [VEIL, 1, 0.78, 1.15, [1.0, 0.8, 0.56]],
  [STREAK, 1, 1.0, 0.42, [0.72, 0.82, 1.0]],
  [GHOST, -0.3, 0.1, 0.035, [0.35, 0.8, 0.62]],
  [GHOST, -0.55, 0.05, 0.03, [0.6, 0.72, 1.0]],
  [GHOST, -0.85, 0.17, 0.034, [0.86, 0.42, 0.62]],
  [GHOST, -1.3, 0.075, 0.045, [0.5, 0.75, 1.0]],
];

const vertexShader = /* glsl */ `
  attribute vec3 lamp;
  attribute vec4 part; // kind, along, size, strength
  attribute vec3 tint;
  uniform float uCarLights;
  varying vec2 vAt;
  varying vec4 vLight; // color, kind
  varying float vTurn;
  void main() {
    vec4 world = modelMatrix * vec4( lamp, 1.0 );
    vec3 toEye = cameraPosition - world.xyz;
    float far = length( toEye );
    vec4 clip = projectionMatrix * viewMatrix * world;
    vec2 at = clip.xy / max( clip.w, 1e-3 );
    // only for whoever stands in front of the car, and gone when the light leaves the picture
    float into = smoothstep( 0.35, 0.97, dot( toEye / far, normalize( mat3( modelMatrix ) * vec3( 1.0, - 0.02, 0.0 ) ) ) );
    float seen = 1.0 - smoothstep( 1.0, 1.25, max( abs( at.x ), abs( at.y ) ) );
    float strength = clip.w > 0.1 ? uCarLights * part.w * into * seen : 0.0;
    float aspect = projectionMatrix[ 1 ][ 1 ] / projectionMatrix[ 0 ][ 0 ];
    float upright = min( 0.35 + 0.4 * aspect, 1.0 ); // the car is half as big on a phone, so is its glare
    float size = part.z * ( part.x > 1.5 ? 1.0 : clamp( 9.0 / far, 0.3, 1.25 ) );
    vec2 wide = part.x > 0.5 && part.x < 1.5 ? vec2( size * 1.5, size * 0.05 ) : vec2( size );
    vAt = position.xy;
    vLight = vec4( tint * strength, part.x );
    vTurn = lamp.z * 7.0 + at.x * 0.9; // the rays move a little with the camera
    gl_Position = strength > 0.001 ? vec4( at * part.y + position.xy * wide * upright / vec2( aspect, 1.0 ), 0.0, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
  }
`;

const fragmentShader = /* glsl */ `
  #define HAZE ${theLook().oneLight ? "0.0" : "0.13"} // what lies over the whole nose: with one light outside its black stays black
  varying vec2 vAt;
  varying vec4 vLight;
  varying float vTurn;
  void main() {
    float r = length( vAt );
    if ( r >= 1.0 && vLight.w != 1.0 ) discard;
    float light;
    vec3 tint = vec3( 1.0 );
    if ( vLight.w < 0.5 ) {
      float edge = ( 1.0 - r ) * ( 1.0 - r );
      float turn = atan( vAt.y, vAt.x ) + vTurn;
      float rays = pow( 0.5 + 0.5 * sin( turn * 9.0 + 1.7 * sin( turn * 4.0 ) ), 7.0 ) * 0.7 + pow( 0.5 + 0.5 * sin( turn * 23.0 + 2.3 * sin( turn * 7.0 ) ), 5.0 ) * 0.5 + pow( abs( sin( turn * 3.0 ) ), 40.0 );
      light = ( 0.010 / ( r * r + 0.012 ) + HAZE * edge + rays * 0.013 / ( r + 0.05 ) ) * edge * ( HAZE > 0.0 ? 1.0 : edge );
      // colors part a little on the way out
      tint = mix( vec3( 1.0 ), vec3( 1.12, 0.86, 0.78 ), smoothstep( 0.1, 0.55, r ) );
    } else if ( vLight.w < 1.5 ) {
      float x = 1.0 - abs( vAt.x );
      light = x * x * x * exp( - vAt.y * vAt.y * 14.0 ) * ( 0.35 + 0.65 * exp( - abs( vAt.x ) * 7.0 ) );
    } else {
      // a disc with a brighter rim, as if out of focus
      light = ( 0.55 + 0.45 * smoothstep( 0.55, 0.95, r ) ) * ( 1.0 - smoothstep( 0.9, 1.0, r ) );
      tint = mix( vec3( 1.0 ), vec3( 0.8, 1.0, 1.15 ), smoothstep( 0.6, 1.0, r ) );
    }
    gl_FragColor = vec4( vLight.rgb * tint * light, 0.0 );
  }
`;

export const flareMaterial = () =>
  new ShaderMaterial({
    name: "CarFlare",
    vertexShader,
    fragmentShader,
    uniforms: { uCarLights: carUniforms.uCarLights },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // adds light and leaves the alpha alone, that one marks what stays real (Blueprint.jsx)
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  });

/** The headlights on the lens. One draw call, in the space of the car. */
export function createFlare() {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  // every lamp has its own veil, but the bounces of a pair are one
  // one light outside (looks.js): a clean lens, only the glare itself is left and less of it
  const { glare } = theLook().oneLight ?? {};
  const parts = glare ? PARTS.filter(([kind]) => kind !== GHOST).map(([kind, along, size, strength, tint]) => [kind, along, size, strength * glare, tint]) : PARTS;
  const all = parts.flatMap((part) => (part[0] === GHOST ? [between(0, 1), between(2, 3)] : LAMPS).map((lamp) => [lamp, part]));
  const attribute = (size, value) => new InstancedBufferAttribute(new Float32Array(all.flatMap(value)), size);
  geometry.setAttribute("lamp", attribute(3, ([lamp]) => lamp));
  geometry.setAttribute("part", attribute(4, ([, part]) => part.slice(0, 4)));
  geometry.setAttribute("tint", attribute(3, ([, part]) => part[4]));
  geometry.instanceCount = all.length;
  const material = flareMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.name = "Headlight flare";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  return mesh;
}

function between(a, b) {
  return LAMPS[a].map((n, i) => (n + LAMPS[b][i]) / 2);
}
