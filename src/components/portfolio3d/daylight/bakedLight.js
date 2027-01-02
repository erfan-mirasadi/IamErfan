import * as THREE from "three";
import data from "./bakedLight.data.json";
import { facadeHead, facadeMirror, facadeSurface, facadeUniforms } from "./facade";
import { addLayers } from "../scene/layers";

// The house light is path traced offline (scripts/lighting) and only looked up here: soft
// contact shadows, light bouncing off the floor, screens glowing on the desk. It comes in
// two layers, so day and night are just two mixes of the same files:
//   day   the sky through the windows + the bounces of the sun
//   lamp  everything that glows inside: light strips, screens, cables
// Big surfaces read it from a lightmap, small detailed things from their own vertices.
// It replaces the ambient, window and plant lights the shaders used to compute per pixel.

const uniforms = {
  uDayMap: { value: null },
  uLampMap: { value: null },
  uDetailMap: facadeUniforms.uDetailMap,
  uDayLight: { value: new THREE.Vector3(1, 1, 1) },
  uLampLight: { value: new THREE.Vector3() },
  uHouseOrigin: { value: new THREE.Vector3() }, // place.js: it is moved, never turned
  uRoomLight: { value: 1 },
  uSurface: { value: 1 },
  uDepth: { value: 0 },
};
/**
 * surface: how much of the fine grain and the scratches one sees on everything in the rooms.
 * depth: how much darker a corner is than the light that was baked for it, 0 = not at all.
 * strips: the colour of the light strips, halo: of the light behind the wall outside.
 */
export function setRooms({ surface, depth, strips, halo }) {
  uniforms.uSurface.value = surface;
  uniforms.uDepth.value = depth;
  shining.strips = strips;
  for (const [material, color] of shining.materials) material.emissive.fromArray(color.map((value, i) => value * strips[i]));
  shining.halo ??= facadeUniforms.uHaloColor.value.toArray();
  facadeUniforms.uHaloColor.value.fromArray(shining.halo.map((value, i) => value * halo[i]));
}
const shining = { materials: new Map(), strips: [1, 1, 1], halo: null };

// stored as 8 bit logarithms: the same precision in a dark corner and next to a window
const decode = /* glsl */ `
  vec3 decodeLight( vec3 stored ) {
    return exp2( stored * float( ${data.stops} ) + float( ${data.darkest} ) ) - exp2( float( ${data.darkest} ) );
  }
`;
const glslVec3 = (v) => `vec3( ${v.map((n) => n.toFixed(4)).join(", ")} )`;

// One shader for all of it: a mesh has either the one or the other, uInMap says which. Two
// shaders would do the same work twice as long before the first picture.
const vertexHead = /* glsl */ `
  attribute vec2 uv1;
  attribute vec4 _bakedday;
  attribute vec4 _bakedlamp;
  uniform float uInMap;
  varying vec4 vBakedDay; // the light, and in w the place in the lightmap
  varying vec4 vBakedLamp;
  ${decode}
  varying vec3 vHousePlace;
  uniform vec3 uHouseOrigin;
  invariant gl_Position; // has to land exactly on the depth of loading/createDepthFirst.js
`;

const vertexBody = /* glsl */ `
  vBakedDay = vec4( 0.0, 0.0, 0.0, uv1.x );
  vBakedLamp = vec4( 0.0, 0.0, 0.0, uv1.y );
  if ( uInMap < 0.5 ) {
    vBakedDay.rgb = decodeLight( _bakedday.rgb );
    vBakedLamp.rgb = decodeLight( _bakedlamp.rgb );
    vBakedDay.w = _bakedday.w; // how open the place is, see scene/occlusion.js
  }
  vHousePlace = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz - uHouseOrigin;
`;

const fragmentHead = /* glsl */ `
  uniform vec3 uDayLight;
  uniform vec3 uLampLight;
  uniform float uInMap;
  uniform sampler2D uDayMap;
  uniform sampler2D uLampMap;
  varying vec4 vBakedDay;
  varying vec4 vBakedLamp;
  ${decode}
  vec3 readBakedLight() {
    if ( uInMap < 0.5 ) return vBakedDay.rgb * uDayLight + vBakedLamp.rgb * uLampLight;
    vec2 at = vec2( vBakedDay.w, vBakedLamp.w );
    return decodeLight( texture2D( uDayMap, at ).rgb ) * uDayLight + decodeLight( texture2D( uLampMap, at ).rgb ) * uLampLight;
  }
  uniform sampler2D uSeenMap;
  float howOpen() { return uInMap < 0.5 ? vBakedDay.w : texture2D( uSeenMap, vec2( vBakedDay.w, vBakedLamp.w ) ).r; }
  #ifdef BAKED_ROOM
    uniform float uRoomLight;
    uniform float uGrain; // 0: a mirror, a glass: nothing on it
    uniform float uGloss;
    uniform float uSurface;
    uniform float uDepth;
    uniform float uAlpha; // 0: this one stays real in the drawing, see Blueprint.jsx
  #endif
  uniform sampler2D uDetailMap;
  varying vec3 vHousePlace;
`;

// The model's textures are 512px and go soft up close. One shared tile of grain and hairline
// scratches, projected straight onto the surface, brings back what the eye expects there.
// Mipmaps average it to nothing further away.
const fragmentDetail = /* glsl */ `
  #include <normal_fragment_maps>
  #ifdef USE_NORMALMAP
  if ( uGrain > 0.0 ) {
    vec3 facing = abs( inverseTransformDirection( nonPerturbedNormal, viewMatrix ) );
    bool onX = facing.x > facing.y && facing.x > facing.z;
    bool onY = ! onX && facing.y > facing.z;
    vec2 at = onX ? vHousePlace.zy : ( onY ? vHousePlace.xz : vHousePlace.xy );
    vec3 detail = ( texture2D( uDetailMap, at * 1.7 ).xyz * 2.0 - 1.0 ) * uSurface;
    vec3 slope = onX ? vec3( 0.0, detail.y, detail.x ) : ( onY ? vec3( detail.x, 0.0, detail.y ) : vec3( detail.xy, 0.0 ) );
    normal = normalize( normal + ( viewMatrix * vec4( slope, 0.0 ) ).xyz * 0.16 );
    roughnessFactor = clamp( roughnessFactor * ( 1.0 + detail.z * 0.55 ), 0.05, 1.0 );
    diffuseColor.rgb *= 1.0 + detail.z * 0.22;
  }
  #endif
`;

// The sun is the only live light, and most pixels never see it: they face away from it (there
// the grain of the normal map must not catch it either, it would sparkle through the wall) or
// lie too deep in the house. Those skip its shadow and its shading.
const SUN_REACH = -1; // no sunbeam gets further than this house z
const swap = (chunk, from, to) => {
  if (!chunk.includes(from)) console.warn("bakedLight: three.js changed its light loop:", from);
  return chunk.replace(from, to);
};
const fragmentSun = [
  [
    "#pragma unroll_loop_start\n\tfor ( int i = 0; i < NUM_DIR_LIGHTS",
    /* glsl */ `float facesSun = vHousePlace.z > float( ${SUN_REACH} )
      ? smoothstep( 0.0, 0.12, dot( nonPerturbedNormal, directionalLights[ 0 ].direction ) ) : 0.0;
    if ( facesSun > 0.0 ) {
    #pragma unroll_loop_start\n\tfor ( int i = 0; i < NUM_DIR_LIGHTS`,
  ],
  ["getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= facesSun;"],
].reduce((chunk, [from, to]) => swap(chunk, from, to), THREE.ShaderChunk.lights_fragment_begin);
// close the branch right after the loop over the directional lights
const loopEnd = "#pragma unroll_loop_end";
const sunLoopEnd = fragmentSun.indexOf(loopEnd, fragmentSun.indexOf("facesSun")) + loopEnd.length;
const fragmentLights = `
  #ifndef USE_SPECULAR
    material.specularColor *= uGloss;
    material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
  #endif
  ${fragmentSun.slice(0, sunLoopEnd)}\n\t}\n${fragmentSun.slice(sunLoopEnd)}`;

// outside the sun stands lower and shines through the palms (facade.js)
const facadeLights = [
  [
    "DirectionalLight directionalLight;",
    "vec3 sunOutside = mix( vec3( luminance( directionalLights[ 0 ].color ) ), directionalLights[ 0 ].color, mix( 0.62, 1.0, uFacadeNight ) ) * mix( 1.25, 1.0, uFacadeNight );\n\tDirectionalLight directionalLight;",
  ],
  [
    "getDirectionalLightInfo( directionalLight, directLight );",
    /* glsl */ `getDirectionalLightInfo( directionalLight, directLight );
      directLight.direction = ( viewMatrix * vec4( OUTSIDE_SUN, 0.0 ) ).xyz;
      directLight.color = sunOutside;
      float facesSun = smoothstep( 0.0, 0.12, dot( nonPerturbedNormal, directLight.direction ) ) * facadeShade;
      directLight.color = uYardSun;
      facadeSun = facesSun > 0.0 ? leafLight( vHousePlace ) * portalLight( vHousePlace ) : 0.0;
      if ( facadeFloor && facadeSun > 0.0 ) facadeSun *= carSun( vHousePlace );
      directLight.color *= facesSun * facadeSun;`,
  ],
  // most of the yard lies in the shade
  [/RE_Direct\( directLight/g, "if ( facadeSun > 0.0 ) RE_Direct( directLight"],
  // its shadows are written there too
  [/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*;/, ""],
].reduce((chunk, [from, to]) => {
  if (!(from.test ? from.test(chunk) : chunk.includes(from))) console.warn("facade: three.js changed its light loop:", from);
  return chunk.replace(from, to);
}, THREE.ShaderChunk.lights_fragment_begin);

const WINDOW = { at: [-3.65, 1.91, 12], r: 1.4, bright: 5 };
const LACQUER = ["Bike", "tar"]; // materials that mirror it
const fragmentLight = /* glsl */ `
  vec3 bakedLight = max( readBakedLight(), 0.0 ); // an edge pixel can read a little past its triangle
  bakedLight *= pow( clamp( luminance( bakedLight ) / 0.8, 0.02, 2.5 ), uDepth );

  // the baked light only knows the flat surface: let the normal map catch it from above
  vec3 lightFrom = normalize( ( viewMatrix * vec4( 0.15, 0.9, 0.4, 0.0 ) ).xyz );
  float relief = clamp( 1.0 + 0.9 * dot( normal - nonPerturbedNormal, lightFrom ), 0.35, 1.8 );
  irradiance = bakedLight * relief * PI;

  #ifdef BAKED_ROOM
    // reflections of the room itself, moved to where this pixel really is
    vec3 mirror = reflect( - geometryViewDir, geometryNormal );
    #ifdef LACQUER
      vec3 straight = inverseTransformDirection( mirror, viewMatrix );
    #endif
    mirror = normalize( mix( mirror, geometryNormal, pow4( material.roughness ) ) );
    mirror = inverseTransformDirection( mirror, viewMatrix );
    vec3 place = clamp( vHousePlace, ROOM_MIN + 0.05, ROOM_MAX - 0.05 );
    vec3 toWalls = ( mix( ROOM_MIN, ROOM_MAX, step( 0.0, mirror ) ) - place )
      / ( mix( vec3( - 1.0 ), vec3( 1.0 ), step( 0.0, mirror ) ) * max( abs( mirror ), 1e-4 ) );
    float reach = min( min( toWalls.x, toWalls.y ), toWalls.z );
    mirror = mix( place + mirror * reach - ROOM_EYE, mirror, 0.25 * material.roughness );
    radiance += textureCubeUV( envMap, normalize( mirror ), material.roughness ).rgb;
    // a dark corner has nothing bright to reflect either
    float seen = clamp( luminance( bakedLight ) / uRoomLight, 0.0, 1.6 );
    radiance *= mix( 1.0, seen, 0.45 + 0.4 * material.roughness );
    #ifdef LACQUER
      // the round window is far brighter than the small picture of the room can hold: on paint and
      // varnish it is a hard spot of light, on rubber a soft one
      if ( straight.z > 0.01 ) {
        float away = ( ${WINDOW.at[2].toFixed(1)} - vHousePlace.z ) / straight.z;
        float beside = length( vHousePlace.xy + straight.xy * away - vec2( ${WINDOW.at[0]}, ${WINDOW.at[1]} ) ) - ${WINDOW.r.toFixed(2)};
        float soft = 0.05 + away * material.roughness * material.roughness * 1.3;
        radiance += uDayLight * ( ${WINDOW.bright.toFixed(1)} * smoothstep( soft, - soft, beside ) / ( 1.0 + soft * soft ) );
      }
    #endif
  #elif defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
    radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
  #endif
`;

const facadeLight = /* glsl */ `
  vec3 bakedLight = uYardSky * ( 0.62 + 0.38 * inverseTransformDirection( nonPerturbedNormal, viewMatrix ).y );
  vec3 lightFrom = normalize( ( viewMatrix * vec4( 0.15, 0.9, 0.4, 0.0 ) ).xyz );
  float relief = clamp( 1.0 + 0.9 * dot( normal - nonPerturbedNormal, lightFrom ), 0.35, 1.8 );
  irradiance = ( bakedLight * relief * facadeShade + facadeHalo + facadeBeams ) * PI;
  ${facadeMirror}
`;

// floors and walls seen at a flat angle stay sharp instead of melting into a blur
const ANISOTROPY = 2;

// Screens came with a glow of 5 and light strips with 50. What they give to the room is baked,
// so here they only have to look bright: closer to white they lose their color and their
// edges turn jagged.
const STRIP = 10;
const glowOf = (intensity) => (intensity > STRIP ? 3.6 : Math.min(intensity, 2.6));

const STICKERS = "KB3D_CPI_DecalGraphics";
const OPAQUE = { value: 1 };

const variants = new Map(); // source material + where it is used -> its baked version
// Baked version -> source material. Never in its userData: every clone() writes that out as text,
// and with a material in there all of its pictures too. That cost phones a second of loading.
const sources = new WeakMap();
/** The material without the light that was baked for one place in the house. */
export const plainOf = (material) => sources.get(material) ?? material;
/** A copy that still knows where it comes from. */
export function copyOf(material) {
  const copy = material.clone();
  copy.defines = { ...material.defines }; // clone() leaves out what was added
  if (sources.has(material)) sources.set(copy, sources.get(material));
  return copy;
}
const roomMaterials = new Set();
let roomView = null; // what they mirror, see createRoomReflections

// The model has a surface with a picture for its color but none for its bumps, one with bumps but
// no color, and so on: 35 shaders, and nothing can be shown before the slowest is ready. With a
// single neutral pixel in the place of what is missing they are all the same: 8 are left.
const pixel = (...color) => {
  const texture = new THREE.DataTexture(new Uint8Array([...color, 255]), 1, 1);
  texture.userData.blank = true;
  texture.needsUpdate = true;
  return texture;
};
const WHITE = pixel(255, 255, 255);
const FLAT = pixel(128, 128, 255);
/** After every change of the pictures on a baked material. */
export function fillBlanks(material) {
  material.map ??= WHITE;
  material.normalMap ??= FLAT;
  material.roughnessMap ??= WHITE;
  material.metalnessMap ??= WHITE;
  if (material.transparent) material.emissiveMap ??= WHITE;
  material.userData.grain = material.normalMap === FLAT ? 0 : 1;
  return material;
}

// The glazed pots had a picture that made them a little less shiny. This much on average
const POT = 0.55;
function plainCopy(source) {
  if (!source.isMeshPhysicalMaterial) return source.clone();
  const material = THREE.MeshStandardMaterial.prototype.copy.call(new THREE.MeshStandardMaterial(), source);
  material.userData.gloss = POT;
  return material;
}

/** The version of a material that reads the light baked for one place in the house. */
export function bakedVariant(source, { light, zone }) {
  const inMap = light === "map";
  const inRoom = zone !== "outside";
  const key = `${source.uuid}|${inMap}|${inRoom}`;
  if (variants.has(key)) return variants.get(key);

  if (source.map) source.map.anisotropy = ANISOTROPY;
  const material = plainCopy(source);
  material.name = source.name;
  material.emissiveIntensity = glowOf(source.emissiveIntensity);
  if (source.emissiveIntensity > STRIP) {
    shining.materials.set(material, source.emissive.toArray());
    material.emissive.fromArray(source.emissive.toArray().map((value, i) => value * shining.strips[i]));
  }
  sources.set(material, source);
  material.userData.attributes = inMap ? ["uv1"] : ["_bakedday", "_bakedlamp"];
  material.defines = {
    ...material.defines,
    ...(inRoom && {
      BAKED_ROOM: "",
      ROOM_MIN: glslVec3(data.room.min),
      ROOM_MAX: glslVec3(data.room.max),
      ROOM_EYE: glslVec3(data.room.eye),
      ...(LACQUER.includes(source.name) && { LACQUER: "" }),
    }),
  };
  if (!inRoom) {
    // written in the shader, see facade.js
    material.map = material.normalMap = material.roughnessMap = material.metalnessMap = null;
    material.defines.FACADE = "";
  } else {
    fillBlanks(material);
    // a sticker is flat: no need to draw its back first and its front once more
    if (material.transparent) material.forceSinglePass = source.name === STICKERS;
  }
  material.userData.inMap = inMap ? 1 : 0;
  material.userData.clear = Boolean(material.transparent) && /glass/i.test(source.name);
  material.onBeforeCompile = function (shader) {
    const { inMap, grain = 1, gloss = 1, clear } = this.userData;
    Object.assign(shader.uniforms, uniforms, inRoom ? { uAlpha: OPAQUE } : facadeUniforms);
    Object.assign(shader.uniforms, { uInMap: { value: inMap }, uGrain: { value: grain }, uGloss: { value: gloss } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${vertexHead}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\n${vertexBody}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <lights_pars_begin>", `#include <lights_pars_begin>\n${fragmentHead}${inRoom ? "" : facadeHead}`)
      .replace("#include <normal_fragment_maps>", inRoom ? fragmentDetail : facadeSurface)
      .replace("#include <lights_fragment_begin>", inRoom ? fragmentLights : facadeLights)
      .replace("#include <lights_fragment_maps>", inRoom ? fragmentLight : facadeLight)
      .replace("#include <emissivemap_fragment>", inRoom ? "#include <emissivemap_fragment>" : "totalEmissiveRadiance += facadeGlow;")
      .replace("#include <dithering_fragment>", inRoom ? "#include <dithering_fragment>\n#ifdef OPAQUE\ngl_FragColor.a = uAlpha;\n#endif" : "#include <dithering_fragment>");
    // (the outside has its relief in the shader, so clay shows that one)
    addLayers(shader, inRoom ? { seen: "howOpen()", clear } : { seen: "howOpen() * facadeShade", shape: "normal" });
  };
  material.customProgramCacheKey = () => (inRoom ? "baked-light" : "facade");
  if (inRoom) {
    roomMaterials.add(material);
    if (roomView) material.envMap = roomView.texture; // a late one, like the bicycle
  }
  variants.set(key, material);
  return material;
}

/** Gives every surface of the house the material version that reads its baked light. */
export function applyBakedLight(house, { dayMap, lampMap, detailMap, boardMap }) {
  facadeUniforms.uBoardMap.value = boardMap;
  uniforms.uDetailMap.value = detailMap;
  uniforms.uDayMap.value = dayMap;
  uniforms.uLampMap.value = lampMap;
  house.traverse((object) => {
    const info = object.geometry?.userData;
    if (object.isMesh && info?.light) object.material = bakedVariant(object.material, info);
  });
}

// ---------- reflections of the room ----------
// Two small panoramas (day, lamps) of the living room, prefiltered once. A third one holds
// the current mix, so the shaders read a single texture and a change costs one draw call.
const quadVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4( position.xy, 0.0, 1.0 );
  }
`;

const pass = (fragmentShader, values) =>
  new THREE.ShaderMaterial({
    vertexShader: quadVertex,
    fragmentShader,
    uniforms: Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value }])),
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
const unpackView = () =>
  pass(
    /* glsl */ `
      uniform sampler2D tView;
      varying vec2 vUv;
      ${decode}
      void main() { gl_FragColor = vec4( decodeLight( texture2D( tView, vUv ).rgb ), 1.0 ); }
    `,
    { tView: null },
  );
const mixViews = () =>
  pass(
    /* glsl */ `
      uniform sampler2D tDay;
      uniform sampler2D tLamp;
      uniform vec3 uDayLight;
      uniform vec3 uLampLight;
      varying vec2 vUv;
      void main() {
        gl_FragColor = vec4( texture2D( tDay, vUv ).rgb * uDayLight + texture2D( tLamp, vUv ).rgb * uLampLight, 1.0 );
      }
    `,
    { tDay: null, tLamp: null, uDayLight: uniforms.uDayLight.value, uLampLight: uniforms.uLampLight.value },
  );

/** For the early start: the shaders that make the reflections ... */
export const reflectionMaterials = () => [unpackView(), mixViews()];
/** ... and where they will be, so that the shaders of the rooms don't have to wait for them. */
export function expectReflections(target) {
  roomView ??= target;
  for (const material of roomMaterials) material.envMap = roomView.texture;
}

export function createRoomReflections(gl, { dayView, lampView }, generator = null) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const scene = new THREE.Scene().add(quad);
  const draw = (material, target) => {
    const previous = gl.getRenderTarget();
    const autoClear = gl.autoClear;
    quad.material = material;
    gl.autoClear = false;
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(previous);
    gl.autoClear = autoClear;
  };

  const pmrem = generator ?? new THREE.PMREMGenerator(gl);
  const unpack = unpackView();
  const prefilter = (view) => {
    const { width, height } = view.image;
    const panorama = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      generateMipmaps: false,
    });
    panorama.texture.mapping = THREE.EquirectangularReflectionMapping;
    unpack.uniforms.tView.value = view;
    draw(unpack, panorama);
    const result = pmrem.fromEquirectangular(panorama.texture);
    panorama.dispose();
    return result;
  };
  const day = prefilter(dayView);
  const lamp = prefilter(lampView);
  unpack.dispose();
  // the same one for good: the things in the lenses wear copies of these materials
  expectReflections(day.clone());
  const mixed = roomView;
  if (!generator) pmrem.dispose();

  const blend = mixViews();
  blend.uniforms.tDay.value = day.texture;
  blend.uniforms.tLamp.value = lamp.texture;

  return {
    update: () => draw(blend, mixed),
    dispose() {
      for (const target of [day, lamp, mixed]) target.dispose();
      blend.dispose();
      quad.geometry.dispose();
    },
  };
}

const luminance = (v) => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z;

/** dayLight / lampLight: linear [r, g, b] strength of each layer. */
export function setBakedLight(dayLight, lampLight) {
  uniforms.uDayLight.value.fromArray(dayLight);
  uniforms.uLampLight.value.fromArray(lampLight);
  uniforms.uRoomLight.value =
    data.average.day * luminance(uniforms.uDayLight.value) +
    data.average.lamp * luminance(uniforms.uLampLight.value);
}

export function placeBakedLight(house) {
  return uniforms.uHouseOrigin.value.setFromMatrixPosition(house.matrixWorld);
}
