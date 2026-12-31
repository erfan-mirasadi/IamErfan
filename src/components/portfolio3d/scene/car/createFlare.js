import { AddEquation, BufferAttribute, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, ShaderMaterial, ZeroFactor } from "three";
import { carUniforms } from "./carUniforms";
import { GLINT, INNER_LAMP, LAMPS, inBeam } from "./place";
import { OUTSIDE_SUN } from "../../daylight/yardLight";
import { layerUniforms, withLayers } from "../layers";

// What a strong light does inside a real lens, not in the scene: a veil of light around it, fine
// uneven rays from the blades and the dust on the glass, a thin streak, and the light that bounces
// between the glasses and lands on the other side of the picture as faint colored spots.
const VEIL = 0;
const STREAK = 1;
const GHOST = 2;
const GLOW = 3;
// kind, where on the line through the middle of the picture (1 = on the light, - 1 = opposite),
// how big (1 = half the height of the picture), how strong, color
const HEADLIGHTS = [
  [VEIL, 1, 0.78, 1.05, [1.0, 0.86, 0.68]],
  [STREAK, 1, 1.0, 0.42, [0.72, 0.82, 1.0]],
  [GHOST, -0.3, 0.1, 0.035, [0.35, 0.8, 0.62]],
  [GHOST, -0.55, 0.05, 0.03, [0.6, 0.72, 1.0]],
  [GHOST, -0.85, 0.17, 0.034, [0.86, 0.42, 0.62]],
  [GHOST, -1.3, 0.075, 0.045, [0.5, 0.75, 1.0]],
];
// by day the sun in the hood: broken by the leaves it is only a warm haze, and hardly any spots
const SUN = [
  [GLOW, 1, 0.4, 0.08, [1.0, 0.68, 0.4]],
  [GHOST, -0.35, 0.09, 0.01, [1.0, 0.7, 0.4]],
  [GHOST, -0.62, 0.045, 0.012, [0.8, 0.85, 0.6]],
];
const glsl = (v) => `vec3( ${v.map((n) => n.toFixed(4)).join(", ")} )`;

const vertexShader = /* glsl */ `
  attribute vec3 lamp;
  attribute vec4 part; // kind, along, size, strength
  attribute vec3 tint;
  attribute float day; // 1 = the sun, 0 = a headlight
  uniform float uCarLights;
  uniform float uGlint;
  varying vec2 vAt;
  varying vec4 vLight; // color, kind
  varying float vTurn;
  ${inBeam}
  void main() {
    vec4 world = modelMatrix * vec4( lamp, 1.0 );
    vec3 toEye = cameraPosition - world.xyz;
    float far = length( toEye );
    vec4 clip = projectionMatrix * viewMatrix * world;
    vec2 at = clip.xy / max( clip.w, 1e-3 );
    // gone when the light leaves the picture
    float seen = 1.0 - smoothstep( 1.0, 1.25, max( abs( at.x ), abs( at.y ) ) );
    float shine = day < 0.5 ? uCarLights * inBeam( toEye ) : uGlint * smoothstep( 0.985, 0.998, dot( normalize( toEye / far + ${glsl(OUTSIDE_SUN.toArray())} ), ${glsl(GLINT.way)} ) );
    float strength = clip.w > 0.1 ? shine * part.w * seen : 0.0;
    float aspect = projectionMatrix[ 1 ][ 1 ] / projectionMatrix[ 0 ][ 0 ];
    float upright = min( 0.35 + 0.4 * aspect, 1.0 ); // the car is half as big on a phone, so is its glare
    float size = part.z * ( part.x == 2.0 ? 1.0 : clamp( 9.0 / far, 0.3, 1.25 ) );
    vec2 wide = size * ( part.x == 1.0 ? vec2( 1.5, 0.05 ) : part.x == 3.0 ? vec2( 1.0, 0.5 ) : vec2( 1.0 ) );
    vAt = position.xy;
    vLight = vec4( tint * strength, part.x );
    vTurn = lamp.z * 7.0 + at.x * 0.9; // the rays move a little with the camera
    gl_Position = strength > 0.001 ? vec4( at * part.y + position.xy * wide * upright / vec2( aspect, 1.0 ), 0.0, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
  }
`;

const fragmentShader = /* glsl */ `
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
      light = ( 0.0018 / ( r * r + 0.02 ) + 0.01 * edge + rays * 0.004 / ( r + 0.05 ) ) * edge;
      // colors part a little on the way out
      tint = mix( vec3( 1.0 ), vec3( 1.12, 0.86, 0.78 ), smoothstep( 0.1, 0.55, r ) );
    } else if ( vLight.w < 1.5 ) {
      float x = 1.0 - abs( vAt.x );
      light = x * x * x * exp( - vAt.y * vAt.y * 14.0 ) * ( 0.35 + 0.65 * exp( - abs( vAt.x ) * 7.0 ) );
    } else if ( vLight.w > 2.5 ) light = pow( 1.0 - r, 3.0 );
    else {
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
    fragmentShader: withLayers(fragmentShader, 5),
    uniforms: { ...layerUniforms, uCarLights: carUniforms.uCarLights, uGlint: carUniforms.uGlint },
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

/** The headlights and the sun on the lens. One draw call, in the space of the car. */
export function createFlare() {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  // every lamp has its own veil, but only the outer ones are strong enough to bounce
  const [innerLeft, outerLeft, innerRight, outerRight] = LAMPS;
  const lamps = HEADLIGHTS.flatMap(([kind, along, size, strong, tint]) => [
    ...[outerLeft, outerRight].map((lamp) => [lamp, [kind, along, size, strong, tint], 0]),
    ...(kind === GHOST ? [] : [innerLeft, innerRight].map((lamp) => [lamp, [kind, along, size, strong * INNER_LAMP, tint], 0])),
  ]);
  const all = [...lamps, ...SUN.map((part) => [GLINT.at, part, 1])];
  const attribute = (size, value) => new InstancedBufferAttribute(new Float32Array(all.flatMap(value)), size);
  geometry.setAttribute("lamp", attribute(3, ([lamp]) => lamp));
  geometry.setAttribute("part", attribute(4, ([, part]) => part.slice(0, 4)));
  geometry.setAttribute("tint", attribute(3, ([, part]) => part[4]));
  geometry.setAttribute("day", attribute(1, ([, , day]) => day));
  geometry.instanceCount = all.length;
  const material = flareMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.name = "Headlight flare";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  return mesh;
}
