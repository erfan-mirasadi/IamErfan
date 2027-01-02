import { Mesh, PlaneGeometry, ShaderMaterial } from "three";
import { facadeHead, facadeUniforms } from "../../daylight/facade";
import { carUniforms } from "../car/carUniforms";
import { splash } from "../../touch";
import { DECK } from "./yard";
import { layerUniforms, withLayers } from "../layers";

// Where the terrace and the yard end there is water: a pool of dark blue tiles, lit from inside
// at night. One flat piece, everything in it is drawn by the shader: the light that dances on
// the ground, the edge of the wood above it, and the wall and the sky it mirrors.
const TERRACE_FRONT = 15.716;
const LEVEL = -1.2; // house y of the water, a hand below the wood
const POOL = { left: DECK.right - 0.6, right: 26, back: TERRACE_FRONT - 0.7, front: DECK.front + 2 };

const vertexShader = /* glsl */ `
  varying vec3 vPlace;
  uniform vec3 uHouseOrigin;
  void main() {
    vec4 world = modelMatrix * vec4( position, 1.0 );
    vPlace = world.xyz - uHouseOrigin;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  #include <common>
  uniform sampler2D uDetailMap;
  uniform sampler2D uSky;
  uniform vec3 uEye;
  uniform vec3 uSunLight;
  uniform vec3 uSkyLight;
  uniform vec3 uSplash; // a finger in the water: x, z, when
  varying vec3 vPlace;
  ${facadeHead}

  // bright nets of light, the way small waves throw them on the ground
  float caustics( vec2 p, float time ) {
    vec2 i = p;
    float sum = 1.0;
    for ( int n = 0; n < 4; n ++ ) {
      float t = time * ( 1.0 - 3.5 / float( n + 1 ) );
      i = p + vec2( cos( t - i.x ) + sin( t + i.y ), sin( t - i.y ) + cos( t + i.x ) );
      sum += 1.0 / length( vec2( p.x / ( sin( i.x + t ) * 200.0 ), p.y / ( cos( i.y + t ) * 200.0 ) ) );
    }
    return pow( abs( 1.17 - pow( sum / 4.0, 1.4 ) ), 8.0 );
  }

  void main() {
    vec3 look = normalize( vPlace - uEye );
    float far = length( vPlace - uEye );
    float time = uFacadeTime;
    // small slow waves, calmer where they get smaller than a pixel
    vec2 p = vPlace.xz;
    vec2 wave = vec2( sin( p.x * 2.3 + time * 0.8 + sin( p.y * 1.1 ) ) + 0.6 * sin( p.x * 3.1 - p.y * 4.3 + time * 1.3 ), sin( p.y * 2.0 - time * 0.7 + sin( p.x * 1.4 ) ) + 0.6 * sin( p.x * 4.1 + p.y * 2.9 - time * 1.1 ) );
    float ring = 0.0;
    float age = time - uSplash.z;
    if ( age < 6.0 ) {
      // rings run away from the finger and grow faint
      vec2 from = p - uSplash.xy;
      float d = length( from );
      float behind = age * 1.9 - d;
      ring = sin( behind * 8.0 ) * exp( - pow2( ( behind - 0.55 ) * 1.2 ) ) * exp( - age * 0.5 );
      wave += from / max( d, 0.05 ) * ring * 9.0;
    }
    vec3 n = normalize( vec3( wave.x * 0.016, 1.0, wave.y * 0.016 ) );

    // down through the water to the tiles
    vec3 down = refract( look, n, 0.75 );
    const float DEEP = 2.6;
    float t = DEEP / max( - down.y, 0.2 );
    vec3 ground = vPlace + down * t;
    float pixel = far * 0.0016;
    vec2 tile = abs( fract( ground.xz / 0.32 ) - 0.5 ) * 0.32;
    float joint = ( 1.0 - smoothstep( 0.0, 0.012 + pixel, min( 0.16 - tile.x, 0.16 - tile.y ) ) ) * ( 1.0 - smoothstep( 0.01, 0.07, pixel ) );
    float tone = hash1( floor( ground.xz / 0.32 ) );
    vec3 color = mix( vec3( 0.075, 0.28, 0.33 ), vec3( 0.05, 0.21, 0.27 ), tone ) * ( 1.0 - 0.45 * joint );
    // the wood above throws a shadow into the water
    float edge = min( ground.x - ${DECK.right.toFixed(2)}, ground.z - ${TERRACE_FRONT.toFixed(2)} );
    float open = 0.25 + 0.75 * smoothstep( - 0.2, 2.6, edge );
    float net = caustics( mod( ground.xz * 2.4, 6.2831853 ) - 250.0, time * 0.45 );
    vec3 light = uSkyLight * mix( 2.0, 0.7, uFacadeNight ) * open + uSunLight * mix( 0.2, 0.014, uFacadeNight ) * open * ( 0.35 + 3.4 * net );
    // at night lamps in its walls, every few steps along the edge
    float lamp = exp( - max( edge, 0.0 ) * 0.32 ) * ( 0.75 + 0.25 * cos( ( edge == ground.x - ${DECK.right.toFixed(2)} ? ground.z : ground.x ) * 1.26 ) );
    light += vec3( 0.055, 0.068, 0.08 ) * uFacadeNight * ( 0.55 + 1.7 * lamp ) * ( 0.25 + 6.0 * net );
    vec3 water = vec3( 0.28, 0.72, 0.80 );
    color = color * light * pow( water, vec3( t * 0.22 ) ) + water * light * 0.012;

    // what it mirrors: the wall of the house, and the sky
    vec3 up = reflect( look, n );
    up.y = abs( up.y );
    vec3 seen;
    vec2 at = vec2( atan( up.z, up.x ) * RECIPROCAL_PI2 + 0.5, asin( clamp( up.y, 0.0, 1.0 ) ) * RECIPROCAL_PI + 0.5 );
    seen = textureLod( uSky, at, 1.5 ).rgb * ( 1.0 - uFacadeNight ) + vec3( 0.006, 0.010, 0.032 ) * uFacadeNight;
    if ( up.z < - 0.01 ) {
      float back = ( 10.84 - vPlace.z ) / up.z;
      vec2 hit = ( vPlace + up * back ).xy;
      float s = 0.04 * back;
      seen = mix( seen, uWallColor * ( uSkyLight * 0.55 + uSunLight * 0.12 + HALO * 0.4 ), ( 1.0 - smoothstep( 5.3 - s, 5.3 + s, hit.y ) ) * ( 1.0 - smoothstep( 8.7 - s, 8.7 + s, hit.x ) ) );
    }
    seen *= mix( 0.45, 1.0, uFacadeNight ); // under trees there is not much sky to mirror
    float facing = saturate( dot( n, - look ) );
    float shine = 0.02 + 0.98 * pow( 1.0 - facing, 5.0 );
    // right under the wood it sees nothing but the wood
    float under = smoothstep( - 0.25, 0.35, min( vPlace.x - ${DECK.right.toFixed(2)}, vPlace.z - ${TERRACE_FRONT.toFixed(2)} ) );
    color = mix( color, seen * under, shine );
    // a ring bundles the light like a lens, and its crest catches the sky
    color = color * ( 1.0 + 0.8 * ring ) + ( uSkyLight * 0.3 + vec3( 0.05, 0.12, 0.14 ) * uFacadeNight ) * pow2( max( ring, 0.0 ) );
    // and the string lights along the edge, broken into flakes
    float beads = exp( - pow2( ( vPlace.x - ${(DECK.right + 1.1).toFixed(2)} + wave.x * 0.16 ) * 1.7 ) ) * smoothstep( 0.35, 1.0, sin( vPlace.z * 9.0 + wave.y * 2.2 ) );
    color += vec3( 1.0, 0.78, 0.55 ) * beads * shine * 0.07 * uFacadeNight * step( ${TERRACE_FRONT.toFixed(2)}, vPlace.z );
    gl_FragColor = vec4( color, 1.0 );
  }
`;

// before it is water
const FLAT = "gl_FragColor = vec4( layer < 3.0 ? bareLayer( layer, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz, 1.0 ) : 0.8 * uSkyLight, 1.0 );";

export function poolMaterial() {
  const material = new ShaderMaterial({ name: "Pool", vertexShader, fragmentShader: withLayers(fragmentShader, 4, FLAT) });
  material.uniforms = { ...facadeUniforms, ...carUniforms, ...layerUniforms, uSplash: splash }; // shared with the wall and the car, so not a copy
  return material;
}

export function createPool() {
  const material = poolMaterial();
  const geometry = new PlaneGeometry(POOL.right - POOL.left, POOL.front - POOL.back).rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, material);
  mesh.name = "Pool";
  mesh.position.set((POOL.left + POOL.right) / 2, LEVEL, (POOL.back + POOL.front) / 2);
  return {
    object: mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
