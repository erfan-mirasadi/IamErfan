import { AddEquation, BufferAttribute, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, ShaderMaterial, ZeroFactor } from "three";
import { carUniforms } from "./carUniforms";
import { INNER_LAMP, LAMPS, inBeam } from "./place";
import { layerUniforms, withLayers } from "../layers";

// What a strong light does inside a real lens, not in the scene: a veil of light around it, fine
// uneven rays from the blades and the dust on the glass, and a thin streak.
const VEIL = 0;
const STREAK = 1;
// kind, how big (1 = half the height of the picture), how strong, color
const HEADLIGHTS = [
  [VEIL, 0.6, 0.4, [1.0, 0.92, 0.82]],
  [STREAK, 0.9, 0.15, [0.42, 0.66, 1.0]],
];

const vertexShader = /* glsl */ `
  attribute vec3 lamp;
  attribute vec3 part; // kind, size, strength
  attribute vec3 tint;
  uniform float uCarLights;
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
    float strength = clip.w > 0.1 ? uCarLights * inBeam( toEye ) * part.z * seen : 0.0;
    float aspect = projectionMatrix[ 1 ][ 1 ] / projectionMatrix[ 0 ][ 0 ];
    float upright = min( 0.35 + 0.4 * aspect, 1.0 ); // the car is half as big on a phone, so is its glare
    float size = part.y * clamp( 9.0 / far, 0.3, 1.25 );
    vec2 wide = size * ( part.x == 1.0 ? vec2( 1.5, 0.05 ) : vec2( 1.0 ) );
    vAt = position.xy;
    vLight = vec4( tint * strength, part.x );
    vTurn = lamp.z * 7.0 + at.x * 0.9; // the rays move a little with the camera
    gl_Position = strength > 0.001 ? vec4( at + position.xy * wide * upright / vec2( aspect, 1.0 ), 0.0, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 vAt;
  varying vec4 vLight;
  varying float vTurn;
  void main() {
    float r = length( vAt );
    if ( r >= 1.0 && vLight.w < 0.5 ) discard;
    float light;
    vec3 tint = vec3( 1.0 );
    if ( vLight.w < 0.5 ) {
      float edge = ( 1.0 - r ) * ( 1.0 - r );
      float turn = atan( vAt.y, vAt.x ) + vTurn;
      float rays = pow( 0.5 + 0.5 * sin( turn * 9.0 + 1.7 * sin( turn * 4.0 ) ), 7.0 ) * 0.7 + pow( 0.5 + 0.5 * sin( turn * 23.0 + 2.3 * sin( turn * 7.0 ) ), 5.0 ) * 0.5 + pow( abs( sin( turn * 3.0 ) ), 40.0 );
      light = ( 0.0018 / ( r * r + 0.02 ) + 0.01 * edge + rays * 0.004 / ( r + 0.05 ) ) * edge;
      // colors part a little on the way out
      tint = mix( vec3( 1.0 ), vec3( 1.12, 0.86, 0.78 ), smoothstep( 0.1, 0.55, r ) );
    } else {
      float x = 1.0 - abs( vAt.x );
      light = x * x * x * exp( - vAt.y * vAt.y * 14.0 ) * ( 0.35 + 0.65 * exp( - abs( vAt.x ) * 7.0 ) );
    }
    gl_FragColor = vec4( vLight.rgb * tint * light, 0.0 );
  }
`;

export const flareMaterial = () =>
  new ShaderMaterial({
    name: "CarFlare",
    vertexShader,
    fragmentShader: withLayers(fragmentShader, 5),
    uniforms: { ...layerUniforms, uCarLights: carUniforms.uCarLights },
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
  const lamps = HEADLIGHTS.flatMap(([kind, size, strong, tint]) => LAMPS.map((lamp, i) => [lamp, [kind, size, i % 2 ? strong : strong * INNER_LAMP, tint]])); // inner, outer, inner, outer
  const attribute = (size, value) => new InstancedBufferAttribute(new Float32Array(lamps.flatMap(value)), size);
  geometry.setAttribute("lamp", attribute(3, ([lamp]) => lamp));
  geometry.setAttribute("part", attribute(3, ([, part]) => part.slice(0, 3)));
  geometry.setAttribute("tint", attribute(3, ([, part]) => part[3]));
  geometry.instanceCount = lamps.length;
  const material = flareMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.name = "Headlight flare";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  return mesh;
}
