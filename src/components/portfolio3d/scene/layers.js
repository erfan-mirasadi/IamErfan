import { Color, Texture, Vector3 } from "three";
import { LINE, PAPER } from "../../blueprint/colors";

// "See how I built this house": the picture can stop at every step it is made of, and a line that
// wipes across it shows two steps next to each other. Nothing is rendered twice for that and
// nothing is a prepared picture: every surface knows the step at its pixel and leaves out what
// comes later. While nobody looks at it, that is one comparison with a uniform.
//
//   0 wireframe            the meshes themselves, see wireframe.js
//   1 clay render          only their shape, under one lamp
//   2 ambient occlusion    how open every spot is, see occlusion.js
//   3 baked lighting       all the light of the house, on white surfaces
//   4 materials            colour, grain and mirrors: what comes out of the scene
//   5 final render         and what the camera and the grading make of it (film.js)
export const FINAL = 5;

// x: how far the house is built. Between 2 and 3 the picture is step 3 on the left and still step 2 on the right.
// y: one pixel. z: how many pixels a metre is wide that is one metre away
const view = new Vector3(FINAL, 1, 1);
export const seenMap = new Texture();
export const layerUniforms = {
  uLayers: { value: view },
  uSeenMap: { value: seenMap },
  uLayerPaper: { value: new Color(PAPER) },
  uLayerLine: { value: new Color(LINE) },
  uWire: { value: 0 }, // for lines: how long they are, in metres
};

/** `at`: 0..5, whole numbers are a whole picture of one step. */
export function showLayers(at, sharp) {
  view.x = at;
  view.z = sharp;
}
/** onBeforeRender of the scene: the picture can get another size at any time (useSharpness.js). */
export function fitLayers(renderer, scene, camera, target) {
  view.y = 1 / (target ?? renderer.domElement).width;
}
/** Is anything of this step in the picture? */
export const isShown = (step) => view.x < step + 1 && view.x + 1 > step;

export const layerHead = /* glsl */ `
  uniform vec3 uLayers;
  uniform vec3 uLayerPaper;
  uniform vec3 uLayerLine;
  uniform float uWire;
  float layerHere() {
    return uLayers.x >= ${FINAL}.0 ? ${FINAL}.0 : floor( uLayers.x + 1.0 - gl_FragCoord.x * uLayers.y );
  }
  // where many short lines meet they would be one bright spot, so they get darker there
  vec3 wireHere() { return mix( uLayerPaper, uLayerLine, clamp( uWire * uLayers.z * gl_FragCoord.w / 11.0, 0.16, 1.0 ) ); }
  // grey clay under a soft lamp above the left shoulder of the camera. n: as the camera sees it
  vec3 clay( vec3 n ) {
    if ( ! ( dot( n, n ) > 0.5 ) ) n = vec3( 0.0, 0.0, 1.0 ); // a few triangles are too thin to have one
    float lamp = max( dot( n, vec3( - 0.43, 0.70, 0.57 ) ), 0.0 );
    float sky = 0.5 + 0.5 * n.y;
    float rim = pow( 1.0 - clamp( n.z, 0.0, 1.0 ), 3.0 );
    return vec3( 0.52, 0.485, 0.445 ) * ( 0.13 + 0.22 * sky + 0.92 * lamp + 0.16 * rim );
  }
  // the first three need nothing but the shape. seen: 0..1, how open the spot is
  vec3 bareLayer( float layer, vec3 n, float seen ) {
    if ( layer < 0.5 ) return uLayerPaper;
    return layer < 1.5 ? clay( n ) : vec3( seen * seen );
  }
`;
const main = "void main() {";
// the lines wear the material of the thing they belong to, so they bend and move like it
const orWire = (otherwise) => /* glsl */ `
  void main() {
    if ( uWire > 0.0 ) gl_FragColor = vec4( wireHere(), 1.0 );
    else ${otherwise}
  }`;

/**
 * Gives a standard material its steps. `seen`: how open a spot is (glsl). `shape`: the normal that
 * clay shows. `clear`: true for glass, which is not there before it is a material.
 * No `discard` and no way out of the middle: with one of them many cards would work harder for every
 * wall, also while nobody looks at this.
 */
export function addLayers(shader, { seen = "1.0", shape = "nonPerturbedNormal", clear = false } = {}) {
  Object.assign(shader.uniforms, layerUniforms, { uClear: { value: clear ? 1 : 0 }, uWire: { value: 0 } });
  shader.fragmentShader = shader.fragmentShader
    .replace(main, "void finished() {")
    .replace("#include <common>", `#include <common>\nuniform float uClear;\n${layerHead}`)
    .replace(
      "#include <lights_physical_fragment>",
      /* glsl */ `
      float layer = layerHere();
      vec3 layerShape = ${shape};
      if ( layer < 4.0 ) {
        diffuseColor = vec4( vec3( 0.8 ), uClear > 0.5 || diffuseColor.a < 0.3 ? 0.0 : 1.0 );
        metalnessFactor = 0.0;
        roughnessFactor = 1.0;
        #ifdef USE_EMISSIVEMAP
          totalEmissiveRadiance = vec3( 0.0 ); // what a screen shows is no light of the room
        #endif
        normal = layerShape;
      }
      #include <lights_physical_fragment>
      if ( layer < 4.0 ) {
        material.specularColor = material.specularColorBlended = vec3( 0.0 );
        material.specularF90 = 0.0;
      }`,
    )
    .replace(
      "#include <dithering_fragment>",
      /* glsl */ `#include <dithering_fragment>
      if ( layer < 3.0 ) gl_FragColor.rgb = bareLayer( layer, layerShape, ${seen} );`,
    );
  shader.fragmentShader += orWire("finished();");
}

/** The same for a shader written by hand. `bare`: what it is before step 4 (glsl), or it is not there yet. */
export function withLayers(shader, from, bare = "discard;") {
  const code = shader.replace(main, `${layerHead}\n  float layer;\n  void finished() {`);
  return `${code}\n${orWire(`{
      layer = layerHere();
      if ( layer < ${from}.0 ) { ${bare} }
      else finished();
    }`)}`;
}
