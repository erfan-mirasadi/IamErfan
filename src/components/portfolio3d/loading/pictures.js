import { LinearFilter, RepeatWrapping, Source, Texture } from "three";
import { HOUSE_MAPS, PICTURES_PATH, YARD_MAPS } from "./sceneAssets";
import list from "./pictures.data.json";

// The pictures on the house are more than half of the download, and the first view needs hardly
// any: the yard is painted in the shader, and the rooms are small and far away behind the round
// window. So it waits for the light on the walls and a few patterns, everything else comes while
// the visitor looks around, in the order of the walk. Until its picture is there, a surface wears
// a small copy of it (scripts/lighting/5-split.mjs).

const AS_IT_IS = { premultiplyAlpha: "none", colorSpaceConversion: "none" };

const yard = Object.values(YARD_MAPS);
const lightMaps = Object.values(HOUSE_MAPS);
const early = list.early.map(([name, bytes]) => [PICTURES_PATH + name, bytes]);
const late = list.late.map(([name, bytes]) => [PICTURES_PATH + name, bytes]);
const YARD_BYTES = yard.reduce((sum, [, bytes]) => sum + bytes, 0);

// One frame hands about this many pixels to the graphics card. Behind the loader nobody sees a
// frame that stops, so there it is about being ready sooner. Later it is a strip of a large
// picture or a few small ones: a whole large one held up a frame for 60 ms, right beside the car.
const PIXELS_PER_FRAME = { loading: 8e6, shrinking: 2e6, lines: 2e6, real: 512 * 1024 };

const missing = new Set(yard.map(([url]) => url)); // what the first view still waits for
const waiting = []; // downloaded and unpacked, on the way to the graphics card
const surfaces = new Map(); // url -> the textures that show it
const unpacked = new Map(); // url -> its picture, for surfaces that come later than it
let bytesHere = 0;

/** Unpacks pictures the way GLTFLoader does it: off the main thread where the browser can. */
export let unpackPicturesWith;
const unpacker = new Promise((resolve) => (unpackPicturesWith = resolve));
let isHung = false; // the house is here, and it is known which surface wants which picture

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

async function unpack(blob, loader) {
  if (loader.isImageBitmapLoader) return createImageBitmap(blob, AS_IT_IS);
  // an address for a file in memory: the page stands still while the browser makes one
  const address = URL.createObjectURL(blob);
  const { image } = await loader.loadAsync(address);
  URL.revokeObjectURL(address);
  return image;
}

async function bring([url, bytes], priority) {
  try {
    const blob = await fetchPicture(url, priority);
    if (missing.has(url)) bytesHere += bytes;
    unpacked.set(url, await unpack(blob, await unpacker));
    if (surfaces.has(url)) waiting.push({ url, textures: [...surfaces.get(url)] });
    else if (isHung) missing.delete(url); // nothing that is there yet shows it
  } catch (error) {
    console.warn("[Loader] a surface keeps its blur", error);
    missing.delete(url);
  }
}

/** What the first view needs. Resolves, like the others, when all of it is there and unpacked. */
export const downloadYard = () => (yardIsHere ??= Promise.all(yard.map((picture) => bring(picture, "high"))));
let yardIsHere = null;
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
  unpackPicturesWith(loader); // if nobody did it earlier
  isHung = true;
  for (const url of missing) if (unpacked.has(url) && !surfaces.has(url)) missing.delete(url);
}

function hangWhole(gl, { url, textures }) {
  const image = unpacked.get(url);
  // another size needs new memory on the card, so the blur goes first
  for (const texture of textures) texture.dispose();
  for (const texture of textures) {
    if (texture.image !== image) texture.image = image;
    texture.needsUpdate = true;
    gl.initTexture(texture);
  }
  missing.delete(url);
}

// A large picture gets its own memory first and is filled strip by strip. Until the last one is
// there the surface keeps its blur, then all that show the picture share it.
let filling = null;

function startFilling(gl, job, atOnce) {
  const image = unpacked.get(job.url);
  const fresh = job.textures[0].clone();
  fresh.source = new Source(image);
  fresh.source.dataReady = false; // only the memory for now
  fresh.needsUpdate = true;
  gl.initTexture(fresh);
  filling = { ...job, image, fresh, row: 0, rows: Math.max(1, Math.floor(atOnce / image.width)), strip: null };
  cutNextStrip(filling);
}

function cutNextStrip(job) {
  job.strip = null;
  const { image, row, rows } = job;
  createImageBitmap(image, 0, row, image.width, Math.min(rows, image.height - row), AS_IT_IS).then(
    (strip) => (job.strip = strip),
    () => (job.strip = "whole"), // this browser can't: all of it at once then
  );
}

function fillNextStrip(gl, job) {
  const { fresh, image, strip } = job;
  if (!strip) return 0;
  if (strip === "whole") {
    fresh.dispose();
    hangWhole(gl, job);
    filling = null;
    return image.width * image.height;
  }
  const context = gl.getContext();
  const { TEXTURE_2D, RGBA, UNSIGNED_BYTE } = context;
  gl.state.bindTexture(TEXTURE_2D, gl.properties.get(fresh).__webglTexture);
  context.pixelStorei(context.UNPACK_FLIP_Y_WEBGL, false);
  context.pixelStorei(context.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  context.pixelStorei(context.UNPACK_COLORSPACE_CONVERSION_WEBGL, context.NONE);
  context.texSubImage2D(TEXTURE_2D, 0, 0, job.row, RGBA, UNSIGNED_BYTE, strip);
  const pixels = strip.width * strip.height;
  job.row += strip.height;
  strip.close();
  if (job.row < image.height) {
    cutNextStrip(job);
    return pixels;
  }
  if (fresh.generateMipmaps) context.generateMipmap(TEXTURE_2D);
  gl.state.unbindTexture();
  fresh.source.dataReady = true;
  for (const texture of job.textures) {
    texture.dispose();
    texture.source = fresh.source;
    texture.version++; // look again, but nothing has to be sent
    gl.initTexture(texture);
  }
  fresh.dispose();
  missing.delete(job.url);
  filling = null;
  return pixels;
}

/** Every frame: gives the next pictures to the graphics card, never so many that the frame stops. */
export function showNextPictures(gl, phase) {
  const atOnce = PIXELS_PER_FRAME[phase];
  let left = atOnce;
  if (filling) left -= fillNextStrip(gl, filling);
  while (waiting.length && !filling && left > 0) {
    const image = unpacked.get(waiting[0].url);
    const pixels = image.width * image.height;
    // only what is unpacked already can be cut
    if (pixels > atOnce && image instanceof ImageBitmap) return startFilling(gl, waiting.shift(), atOnce);
    if (pixels > left && left < atOnce) return; // the next frame starts with it
    hangWhole(gl, waiting.shift());
    left -= pixels;
  }
}
