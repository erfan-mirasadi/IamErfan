import {
  CanvasTexture,
  Color,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  NoColorSpace,
  Quaternion,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
} from "three";
import { createLiveCode } from "./liveCode";
import { INK, PAPER } from "@/components/blueprint/colors";
import { CLIPS } from "@/components/blueprint/things";
import { fillBlanks } from "../../daylight/bakedLight";
import { SKILL_SCREENS } from "./houseNodes";

// The screens of the house. In the lab the glass of a few monitors is told apart, so it can be
// opened. In the workshop every project plays its own short clip: a drawing of itself in the
// lines of the house first, then a wave turns it real (`shown` 0 -> 1).

const glassOf = (node) => {
  let glass = null;
  node?.traverse((object) => {
    if (object.isMesh && object.material.name.includes("ScreensGraphics")) glass = object;
  });
  return glass;
};

/** Before the merging: names the glass of the skill monitors, so it stays its own mesh. */
export function nameSkillScreens(house) {
  for (const { name, node } of SKILL_SCREENS) {
    const glass = glassOf(house.getObjectByName(node));
    if (glass) glass.name = name;
  }
}

// One television more than the model has: a monitor of the lab hung over the code screen,
// in the space of the model. It looks at the place where the visitor stops.
const TELEVISION = { from: "Monitor_11", at: [-8.16, 2.33, 9.3], eye: [-7.62, 0.42, 6.92], size: 1.32 };

/** Before the baked light and the merging. */
export function hangTelevision(house) {
  const model = house.getObjectByName(TELEVISION.from);
  const glass = glassOf(model);
  if (!glass) return;
  const television = model.clone();
  television.name = "Television";
  const own = glassOf(television);
  own.name = "Project_5";
  own.geometry = own.geometry.clone();
  own.geometry.userData = glass.geometry.userData;

  // turn the front of the glass to the visitor, upright
  const up = new Vector3(0, 1, 0);
  const facing = (direction) => new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(direction, new Vector3(), up));
  const front = new Vector3().fromBufferAttribute(glass.geometry.attributes.normal, 0);
  television.position.fromArray(TELEVISION.at);
  const eye = new Vector3().fromArray(TELEVISION.eye).sub(television.position).normalize();
  television.quaternion.copy(facing(eye)).multiply(facing(front).invert());
  television.scale.setScalar(TELEVISION.size);
  house.add(television);
}

const clipFragment = /* glsl */ `
  #ifdef USE_EMISSIVEMAP
  {
    vec2 texel = 1.4 / vec2( textureSize( emissiveMap, 0 ) );
    #define CLIP( x, y ) dot( texture2D( emissiveMap, vEmissiveMapUv + texel * vec2( x, y ) ).rgb, vec3( 0.3, 0.6, 0.1 ) )
    vec3 clip = texture2D( emissiveMap, vEmissiveMapUv ).rgb;
    vec2 slope = vec2( CLIP( 1.0, 0.0 ) - CLIP( -1.0, 0.0 ), CLIP( 0.0, 1.0 ) - CLIP( 0.0, -1.0 ) );
    vec3 drawn = mix( uPaper, uInk, smoothstep( 0.05, 0.3, length( slope ) ) * 0.9 );
    float reach = length( vEmissiveMapUv - 0.5 ) / 0.72;
    float front = uShown * 1.12;
    float rim = smoothstep( front - 0.05, front, reach ) * step( reach, front ) * step( 0.001, uShown );
    clip = pow( clip, vec3( 2.2 ) ); // the picture is stored for screens, the light here is linear
    totalEmissiveRadiance *= mix( mix( clip, drawn, step( front, reach ) ), uInk, rim );
  }
  #endif
`;

/** After the baked light: one own material per project screen, with the clip on its glass. */
function clipMaterial(source, clip) {
  const material = source.clone();
  Object.assign(material, { map: null, normalMap: null, roughnessMap: null, metalnessMap: null });
  Object.assign(material, { color: new Color(0x050506), roughness: 0.45, metalness: 0 });
  Object.assign(material, { emissive: new Color(0xffffff), emissiveMap: clip.texture, emissiveIntensity: 1.25 });
  material.defines = { ...source.defines };
  material.onBeforeCompile = (shader, gl) => {
    source.onBeforeCompile.call(material, shader, gl);
    Object.assign(shader.uniforms, { uShown: clip.shown, uPaper: { value: new Color(PAPER) }, uInk: { value: new Color(INK) } });
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uShown;\nuniform vec3 uPaper;\nuniform vec3 uInk;")
      .replace("#include <emissivemap_fragment>", clipFragment)
      // matte glass: black in the clip has to stay black
      .replace("totalDiffuse + totalSpecular", "( totalDiffuse + totalSpecular ) * 0.2");
  };
  material.customProgramCacheKey = () => `${source.customProgramCacheKey()}|clip`;
  return material;
}

/** The part of the shared picture sheet that a glass showed becomes the whole clip. */
function fillGlass(geometry, mirrored) {
  const uv = geometry.attributes.uv.clone();
  const [u, v] = [[], []];
  for (let i = 0; i < uv.count; i++) {
    u.push(uv.getX(i));
    v.push(uv.getY(i));
  }
  const [u0, v0] = [Math.min(...u), Math.min(...v)];
  const [wide, tall] = [Math.max(...u) - u0, Math.max(...v) - v0];
  u.forEach((_, i) => {
    const across = (u[i] - u0) / wide;
    uv.setXY(i, mirrored ? 1 - across : across, (v[i] - v0) / tall);
  });
  geometry.setAttribute("uv", uv);
}

export const clips = new Map(); // node name -> { video, texture, shown }

export function hangClips(house) {
  for (const [node, { file, size, code, mirrored }] of Object.entries(CLIPS)) {
    const glass = glassOf(house.getObjectByName(node));
    if (!glass) continue;
    const live = code ? createLiveCode() : null;
    const blank = live?.canvas ?? document.createElement("canvas");
    if (size) [blank.width, blank.height] = size;
    // Video pixels go into a plain texture without colour space: the only way every browser
    // copies them on the graphics card. The shader above does the conversion.
    const texture = new Texture(blank);
    Object.assign(texture, { colorSpace: NoColorSpace, flipY: false, anisotropy: 4, needsUpdate: true });
    Object.assign(texture, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    const clip = { file, size, live, texture, shown: { value: 0 }, video: null };
    fillGlass(glass.geometry, mirrored);
    glass.material = clipMaterial(glass.material, clip);
    clips.set(node, clip);
  }
}

/** The logo of the site on the little display of the door lock: the round window with the sun in it. */
export function lightDoorLock(house) {
  // the lock has two lit parts, the keys and the display above them: the display is the higher one
  let glass = null;
  let top = -Infinity;
  house.getObjectByName("doorLock")?.traverse((object) => {
    if (!object.isMesh || !object.material.name.includes("ScreensGraphics")) return;
    object.geometry.computeBoundingBox();
    if (object.geometry.boundingBox.max.y > top) [glass, top] = [object, object.geometry.boundingBox.max.y];
  });
  if (!glass) return;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [336, 400];
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0b0b0c";
  ctx.fillRect(0, 0, 336, 400);
  ctx.translate(166, 200);
  ctx.scale(3.1, 3.1);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 12;
  ctx.stroke(new Path2D("M26.77 -22.55A35 35 0 1 0 26.77 22.55M-35 5H37"));
  ctx.fillStyle = "#ffcf8a";
  ctx.fill(new Path2D("M-13 -5A14 14 0 0 1 15 -5Z"));
  const texture = new CanvasTexture(canvas);
  Object.assign(texture, { colorSpace: SRGBColorSpace, flipY: false, anisotropy: 4 });
  fillGlass(glass.geometry);
  const source = glass.material;
  const material = source.clone();
  Object.assign(material, { map: null, normalMap: null, roughnessMap: null, metalnessMap: null });
  Object.assign(material, { color: new Color(0x050506), roughness: 0.45, metalness: 0 });
  Object.assign(material, { emissive: new Color(0xffffff), emissiveMap: texture, emissiveIntensity: 1.4 });
  material.defines = { ...source.defines };
  material.onBeforeCompile = source.onBeforeCompile;
  material.customProgramCacheKey = source.customProgramCacheKey;
  glass.material = fillBlanks(material);
}

/** The still picture of every clip, for the way there and for browsers that do not play by themselves. */
export function loadStills() {
  const loader = new TextureLoader();
  for (const clip of clips.values()) {
    if (!clip.file) continue;
    loader.load(`/videos/${clip.file}.webp`, ({ image }) => {
      if (clip.video) return;
      clip.texture.image = image;
      clip.texture.needsUpdate = true;
    });
  }
}

let turn = 0;
/** At most one new picture per frame of the house, in turns: four at once are felt while scrolling. */
export function showNextPicture() {
  const all = [...clips.values()];
  for (let i = 0; i < all.length; i++) {
    const clip = all[(turn + i) % all.length];
    if (!clip.fresh) continue;
    clip.fresh = false;
    clip.texture.image = clip.video;
    clip.texture.needsUpdate = true;
    turn = (turn + i + 1) % all.length;
    return;
  }
}

export function openVideo(clip) {
  if (clip.video || !clip.file) return clip.video;
  const video = document.createElement("video");
  [video.width, video.height] = clip.size;
  Object.assign(video, { muted: true, loop: true, playsInline: true, preload: "auto", src: `/videos/${clip.file}.mp4` });
  // every new picture of the clip goes to the graphics card once, not once per frame of the house
  const show = () => void (clip.fresh = true);
  if (video.requestVideoFrameCallback) {
    const next = () => {
      show();
      video.requestVideoFrameCallback(next);
    };
    video.requestVideoFrameCallback(next);
  } else video.addEventListener("timeupdate", show);
  return (clip.video = video);
}
