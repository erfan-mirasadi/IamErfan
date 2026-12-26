// Static URLs of the heavy 3D assets.
// No three.js imports here, so Server Components (app/page.js) can import it too.

// the house with its baked light, built from main-draco.glb by scripts/lighting
export const MODEL_URL = "/models/house.glb";
export const DRACO_DECODER_PATH = "/draco/";
// drei's "sunset" preset, packed from public/hdri/venice_sunset_1k.hdr by scripts/lighting
export const ENV_MAP_URL = "/textures/sky-day.webp";
// leaf cards of the hanging vines on the house front (scene/outdoor/createHangingVines.js)
export const VINE_LEAVES_URL = "/textures/vine-leaves.webp";
// baked light (daylight/bakedLight.js): two lightmaps and two panoramas of the living room
export const BAKED_LIGHT_URLS = {
  dayMap: "/textures/light-day.webp",
  lampMap: "/textures/light-lamps.webp",
  dayView: "/textures/room-day.webp",
  lampView: "/textures/room-lamps.webp",
  detailMap: "/textures/surface-detail.webp", // grain and scratches shared by all big surfaces
};

// <link rel="preload"> hints: the browser starts downloading these together with the
// HTML instead of waiting for the JS bundle to boot. three's FileLoader uses fetch()
// (cors + same-origin credentials), so they must be `as="fetch"` + crossOrigin="anonymous"
// or the browser would download everything twice.
export const SCENE_PRELOADS = [
  MODEL_URL,
  `${DRACO_DECODER_PATH}draco_wasm_wrapper.js`,
  `${DRACO_DECODER_PATH}draco_decoder.wasm`,
].map((href) => ({ href, as: "fetch", crossOrigin: "anonymous" }));
// three's image loaders read these through an <img crossorigin="anonymous">
for (const href of [ENV_MAP_URL, VINE_LEAVES_URL, ...Object.values(BAKED_LIGHT_URLS)]) {
  SCENE_PRELOADS.push({ href, as: "image", crossOrigin: "anonymous" });
}

// Files whose download progress drives the real part of the loading bar
export const TRACKED_ASSETS = {
  model: MODEL_URL,
  env: ENV_MAP_URL,
};
