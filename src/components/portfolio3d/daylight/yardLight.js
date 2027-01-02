import { ShaderChunk, Vector3 } from "three";
import { carUniforms } from "../scene/car/carUniforms";

// Outside there is one sun and one sky, and everything stands in the same shade: the wall, the
// floor, the car, the plants, the rail. The sun is low and comes from the side, along the wall. The
// house next door already hides it from the yard: its shade ends in a line that runs down over the
// wall, so the car stands in the cool light of the sky and the sun is left for the window.
// Later in the day than in the rooms: the light rakes over the wall instead of hitting it flat
export const OUTSIDE_SUN = new Vector3(-0.8, 0.34, 0.49).normalize();
const SHADE = { x: -3.77, y: 1.22, fall: OUTSIDE_SUN.y / -OUTSIDE_SUN.x }; // where its edge is on the wall

const glsl = (v) => `vec3( ${v.toArray().map((n) => n.toFixed(4)).join(", ")} )`;

// for the string lights: where the railing turns (scene/outdoor/createTerraceRail.js), and how high they hang
const STRINGS = { x: -1.34, z: 15.58, y: 0.62 };

export const yardUniforms = { uYardSun: carUniforms.uSunLight, uYardSky: carUniforms.uSkyLight, uYardNight: { value: 0 } };
export const yardHead = /* glsl */ `
  const vec3 OUTSIDE_SUN = ${glsl(OUTSIDE_SUN)};
  uniform vec3 uYardSun;
  uniform vec3 uYardSky; // what a surface gets that sees all of it
  uniform float uYardNight;
  // the string lights along the railing: nearly white, and gone after a few steps
  vec3 stringLight( vec3 p, vec3 n ) {
    if ( uYardNight < 0.01 ) return vec3( 0.0 );
    vec3 side = vec3( ${STRINGS.x.toFixed(2)} - p.x, ${STRINGS.y.toFixed(2)} - p.y, 0.0 );
    vec3 front = vec3( 0.0, side.y, ${STRINGS.z.toFixed(2)} - p.z );
    float a = dot( side, side ), b = dot( front, front );
    float sum = ( 0.35 + 0.65 * max( dot( n, side ) / sqrt( a + 0.01 ), 0.0 ) ) * smoothstep( ${(STRINGS.z - 2).toFixed(1)}, ${(STRINGS.z + 1).toFixed(1)}, p.z ) / ( 0.35 + a );
    sum += ( 0.35 + 0.65 * max( dot( n, front ) / sqrt( b + 0.01 ), 0.0 ) ) * smoothstep( ${(STRINGS.x - 2).toFixed(1)}, ${(STRINGS.x + 1).toFixed(1)}, p.x ) / ( 0.35 + b );
    return vec3( 1.0, 0.76, 0.52 ) * 0.3 * sum * uYardNight;
  }
  // how much of the sun gets past the house next door
  float yardSun( vec3 p ) {
    float over = p.y - ${SHADE.y.toFixed(2)} + ${SHADE.fall.toFixed(4)} * ( p.x - ${SHADE.x.toFixed(2)} );
    return smoothstep( - 0.16, 0.16, over );
  }
  // under the moon nobody sees how green a leaf is
  vec3 byMoon( vec3 color ) { return mix( color, dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) * vec3( 0.94, 1.0, 0.94 ), 0.6 * uYardNight ); }
  // a leaf with the sun behind it glows: the light comes through yellower than it went in
  vec3 throughLeaf( vec3 n, vec3 color ) {
    return uYardSun * ( 1.0 - uYardNight ) * color * vec3( 1.5, 1.25, 0.45 ) * 0.22 * max( - dot( n, ( viewMatrix * vec4( OUTSIDE_SUN, 0.0 ) ).xyz ), 0.0 );
  }
`;

const change = (chunk, pairs) =>
  pairs.reduce((text, [from, to]) => {
    if (!(from.test ? from.test(text) : text.includes(from))) console.warn("yardLight: three.js changed its lights:", from);
    return text.replace(from, to);
  }, chunk);
const lights = (place, sun) =>
  change(ShaderChunk.lights_fragment_begin, [
    [
      "getDirectionalLightInfo( directionalLight, directLight );",
      `getDirectionalLightInfo( directionalLight, directLight );
      directLight.direction = ( viewMatrix * vec4( OUTSIDE_SUN, 0.0 ) ).xyz;
      directLight.color = uYardSun * ${sun};`,
    ],
    [/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*;/, ""],
    [
      "vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );",
      `vec3 skyward = inverseTransformDirection( geometryNormal, viewMatrix );
      vec3 irradiance = PI * ( uYardSky * ( 0.62 + 0.38 * skyward.y ) + stringLight( ${place}, skyward ) );`,
    ],
  ]);
// trees stand around it: what shines in it is darker than the open sky, and not that blue
const maps =
  change(ShaderChunk.lights_fragment_maps, [["iblIrradiance += getIBLIrradiance( geometryNormal );", ""]]) +
  "\nradiance = mix( 0.6 * mix( vec3( luminance( radiance ) ), radiance, 0.15 ), 0.5 * mix( vec3( luminance( radiance ) ), radiance, 0.2 ), uYardNight );";

/** One of three's own materials in the light of the yard. place: where it is, in the house. sun: how much gets there */
export function inYardLight(shader, place, sun = `yardSun( ${place} )`) {
  Object.assign(shader.uniforms, yardUniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <lights_pars_begin>", `#include <lights_pars_begin>\n${yardHead}`)
    .replace("#include <lights_fragment_begin>", lights(place, sun))
    .replace("#include <lights_fragment_maps>", maps);
}
