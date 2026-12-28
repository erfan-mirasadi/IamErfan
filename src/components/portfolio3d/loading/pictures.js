import { LinearFilter, RepeatWrapping, Texture } from "three";
import { HOUSE_MAPS, PICTURES_PATH, YARD_MAPS } from "./sceneAssets";
import list from "./pictures.data.json";

// The pictures on the house are more than half of the download, and the first view needs hardly
// any: the yard is painted in the shader, and the rooms are small and far away behind the round
// window. So it waits for the light on the walls and a few patterns, everything else comes while
// the visitor looks around, in the order of the walk. Until its picture is there, a surface wears
// a small copy of it (scripts/lighting/5-split.mjs).

const yard = Object.values(YARD_MAPS);
const lightMaps = Object.values(HOUSE_MAPS);
const early = list.early.map(([name, bytes]) => [PICTURES_PATH + name, bytes]);
const late = list.late.map(([name, bytes]) => [PICTURES_PATH + name, bytes]);
const YARD_BYTES = yard.reduce((sum, [, bytes]) => sum + bytes, 0);

// one frame hands about this many pixels to the graphics card (one large picture or four small)
const PIXELS_PER_FRAME = 1024 * 1024;

const missing = new Set(yard.map(([url]) => url)); // what the first view still waits for
const waiting = []; // downloaded and unpacked, on the way to the graphics card
const surfaces = new Map(); // url -> the textures that show it
const unpacked = new Map(); // url -> its picture, for surfaces that come later than it
let bytesHere = 0;

let hung;
const house = new Promise((resolve) => (hung = resolve));

/** 0..1, and 1 only when everything the first view needs is really on the house. */
export const paintProgress = () => (missing.size ? Math.min(0.99, bytesHere / YARD_BYTES) : 1);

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
    // unpacked the way GLTFLoader does it: off the main thread where the browser can
    const address = URL.createObjectURL(blob);
    const picture = await loader.loadAsync(address);
    URL.revokeObjectURL(address);
    unpacked.set(url, picture.isTexture ? picture.image : picture);
    if (surfaces.has(url)) waiting.push({ url, textures: [...surfaces.get(url)] });
    else missing.delete(url); // nothing that is there yet shows it
  } catch (error) {
    console.warn("[Loader] a surface keeps its blur", error);
    missing.delete(url);
  }
}

/** What the first view needs. Resolves, like the others, when all of it is there and unpacked. */
export const downloadYard = () => Promise.all(yard.map((picture) => bring(picture, "high")));
/** What the round window shows, sharp. */
export const downloadWindow = () => Promise.all(early.map((picture) => bring(picture, "low")));
/** The light of all the rooms, nobody may go in without it. */
export const downloadLight = () => Promise.all(lightMaps.map((picture) => bring(picture, "high")));
/** The pictures in the rooms. */
export const downloadRest = () => Promise.all(late.map((picture) => bring(picture, "low")));

/** The lightmaps: raw data (not colors), without mipmaps so their charts never bleed into each other. */
export function createLightMaps() {
  const blank = document.createElement("canvas");
  blank.width = blank.height = 1;
  const maps = {};
  for (const [key, [url]] of Object.entries(YARD_MAPS)) {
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
  const add = (url, texture) => {
    if (surfaces.get(url)?.has(texture)) return;
    surfaces.set(url, (surfaces.get(url) ?? new Set()).add(texture));
    if (unpacked.has(url)) waiting.push({ url, textures: [texture] });
  };
  for (const [key, map] of Object.entries(maps)) {
    add(map.name, map);
    if (HOUSE_MAPS[key]) add(HOUSE_MAPS[key][0], map);
  }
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
    const { url, textures } = waiting.shift();
    const image = unpacked.get(url);
    pixels += image.width * image.height;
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
