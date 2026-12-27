import pictures from "./pictures.data.json";

// Static URLs of the heavy 3D assets.
// No three.js imports here, so Server Components (app/page.js) can import it too.

// The house with its baked light, built from main-draco.glb by scripts/lighting. Its shape comes
// first (the description and the geometry), the pictures on it follow, see pictures.js
const shapeOf = (name) => ({
  description: `/models/${name}.json?v=${pictures.version[name]}`,
  geometry: `/models/${name}.bin?v=${pictures.version[name]}`,
});
export const HOUSE_SHAPE = shapeOf("house");
export const BICYCLE_SHAPE = shapeOf("bicycle"); // comes last, see sceneLoader.js
export const PICTURES_PATH = "/textures/house/";
export const DRACO_DECODER_PATH = "/draco/";
// drei's "sunset" preset, packed from public/hdri/venice_sunset_1k.hdr by scripts/lighting
export const ENV_MAP_URL = "/textures/sky-day.webp";
// leaf cards of the hanging vines on the house front (scene/outdoor/createHangingVines.js)
export const VINE_LEAVES_URL = "/textures/vine-leaves.webp";
// baked light (daylight/bakedLight.js): two small panoramas of the living room ...
export const ROOM_VIEW_URLS = {
  dayView: "/textures/room-day.webp",
  lampView: "/textures/room-lamps.webp",
};
// ... and the lightmaps, which come with the pictures: [file, bytes]
export const LIGHT_MAPS = {
  dayMap: ["/textures/light-day.webp", 337034],
  lampMap: ["/textures/light-lamps.webp", 142048],
  detailMap: ["/textures/surface-detail.webp", 80158], // grain and scratches shared by all big surfaces
  boardMap: ["/textures/boards.webp", 154496], // the facade (daylight/facade.js)
  leafShade: ["/textures/leaf-shade.webp", 20000],
};

// <link rel="preload"> hints: the browser starts downloading these together with the
// HTML instead of waiting for the JS bundle to boot. three's FileLoader uses fetch()
// (cors + same-origin credentials), so they must be `as="fetch"` + crossOrigin="anonymous"
// or the browser would download everything twice.
export const SCENE_PRELOADS = [
  HOUSE_SHAPE.description,
  HOUSE_SHAPE.geometry,
  `${DRACO_DECODER_PATH}draco_wasm_wrapper.js`,
  `${DRACO_DECODER_PATH}draco_decoder.wasm`,
].map((href) => ({ href, as: "fetch", crossOrigin: "anonymous" }));
// three's image loaders read these through an <img crossorigin="anonymous">
for (const href of [ENV_MAP_URL, VINE_LEAVES_URL, ...Object.values(ROOM_VIEW_URLS)]) {
  SCENE_PRELOADS.push({ href, as: "image", crossOrigin: "anonymous" });
}

// Files whose download progress drives the real part of the loading bar
export const TRACKED_ASSETS = {
  model: HOUSE_SHAPE.geometry,
  env: ENV_MAP_URL,
};
