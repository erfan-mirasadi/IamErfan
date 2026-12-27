import { LinearFilter, RepeatWrapping, Texture } from "three";
import { LIGHT_MAPS, PICTURES_PATH } from "./sceneAssets";
import list from "./pictures.data.json";

// The pictures on the house are more than half of the download, and the drawing of the house
// needs none of them. So the visitor sees the house draw itself while they arrive: first what
// the gate shows, then the rest in the order of the walk. Until its picture is there, a surface
// wears a blur of it (scripts/lighting/5-split.mjs).

const lightMaps = Object.values(LIGHT_MAPS);
const gate = [...lightMaps, ...list.gate.map(([name, bytes]) => [PICTURES_PATH + name, bytes])];
const later = list.later.map(([name, bytes]) => [PICTURES_PATH + name, bytes]);
const GATE_BYTES = gate.reduce((sum, [, bytes]) => sum + bytes, 0);

// one frame hands about this many pixels to the graphics card (one large picture or four small)
const PIXELS_PER_FRAME = 1024 * 1024;

const missing = new Set(gate.map(([url]) => url)); // what the gate still waits for
const waiting = []; // downloaded and unpacked, on the way to the graphics card
const surfaces = new Map(); // url -> the textures that show it
let bytesHere = 0;

let hung;
const house = new Promise((resolve) => (hung = resolve));

/** 0..1, and 1 only when everything the gate shows is really on the house. */
export const paintProgress = () => (missing.size ? Math.min(0.99, bytesHere / GATE_BYTES) : 1);

async function fetchPicture(url, priority) {
  for (let attempt = 0; ; attempt++) {
    try {
      const answer = await fetch(url, { priority });
      if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
      return await answer.blob();
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
    }
  }
}

async function bring([url, bytes], priority) {
  try {
    const blob = await fetchPicture(url, priority);
    if (missing.has(url)) bytesHere += bytes;
    const loader = await house;
    if (!surfaces.has(url)) return missing.delete(url); // nothing on the house shows it
    // unpacked the way GLTFLoader does it: off the main thread where the browser can
    const address = URL.createObjectURL(blob);
    const picture = await loader.loadAsync(address);
    URL.revokeObjectURL(address);
    waiting.push({ url, image: picture.isTexture ? picture.image : picture });
  } catch (error) {
    console.warn("[Loader] a surface keeps its blur", error);
    missing.delete(url);
  }
}

/** What the gate shows. Resolves when all of it is downloaded and unpacked. */
export const downloadGate = () => Promise.all(gate.map((picture) => bring(picture, "high")));
/** The rooms further in. */
export const downloadRest = () => later.forEach((picture) => bring(picture, "low"));

/** The lightmaps: raw data (not colors), without mipmaps so their charts never bleed into each other. */
export function createLightMaps() {
  const blank = document.createElement("canvas");
  blank.width = blank.height = 1;
  const maps = {};
  for (const [key, [url]] of Object.entries(LIGHT_MAPS)) {
    const map = new Texture(blank);
    map.name = url;
    // their UVs follow the glTF convention (v = 0 at the top)
    map.flipY = false;
    if (!/^(day|lamp)Map$/.test(key)) map.wrapS = map.wrapT = RepeatWrapping;
    else Object.assign(map, { generateMipmaps: false, minFilter: LinearFilter });
    if (key === "boardMap") map.anisotropy = 8;
    map.needsUpdate = true;
    maps[key] = map;
  }
  return maps;
}

/** Finds out which surface under `scene` wants which picture. `loader` unpacks them. */
export function hangPictures(scene, maps, loader) {
  const add = (url, texture) => surfaces.set(url, (surfaces.get(url) ?? new Set()).add(texture));
  for (const map of Object.values(maps)) add(map.name, map);
  scene.traverse((object) => {
    for (const material of [object.material ?? []].flat()) {
      for (const value of Object.values(material)) {
        if (value?.isTexture && value.name) add(PICTURES_PATH + value.name, value);
      }
    }
  });
  hung(loader);
}

/** Every frame: gives the next pictures to the graphics card, never so many that the frame stops. */
export function showNextPictures(gl) {
  let pixels = 0;
  while (waiting.length && pixels < PIXELS_PER_FRAME) {
    const { url, image } = waiting.shift();
    pixels += image.width * image.height;
    const textures = [...surfaces.get(url)];
    // another size needs new memory on the card, so the blur goes first
    for (const texture of textures) texture.dispose();
    for (const texture of textures) {
      if (texture.image !== image) texture.image = image;
      texture.needsUpdate = true;
      gl.initTexture(texture);
    }
    missing.delete(url);
  }
}
