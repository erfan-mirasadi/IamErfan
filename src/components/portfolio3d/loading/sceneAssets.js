import pictures from "./pictures.data.json";
import pontiac from "../scene/car/pontiac.data.json";

// Static URLs of the heavy 3D assets.
// No three.js imports here, so Server Components (app/page.js) can import it too.

// The house with its baked light, built from main-draco.glb by scripts/lighting. First comes the
// shape of what the yard shows, then the rooms behind the wall, see sceneLoader.js
const shapeOf = (name) => ({
  description: `/models/${name}.json?v=${pictures.version[name]}`,
  geometry: `/models/${name}.bin?v=${pictures.version[name]}`,
});
export const HOUSE_SHAPE = shapeOf("house");
export const ROOMS_SHAPE = shapeOf("rooms");
export const ROOMS_BYTES = pictures.size.rooms;
export const BICYCLE_SHAPE = shapeOf("bicycle");
// the car in the yard, the first thing one sees (scripts/pontiac)
export const CAR_SHAPE = {
  description: `/models/pontiac.json?v=${pontiac.version}`,
  geometry: `/models/pontiac.bin?v=${pontiac.version}`,
};
export const CAR_GOLD_URL = `/textures/pontiac-gold.webp?v=${pontiac.version}`;
export const CAR_LAMPS_URL = `/textures/pontiac-lamps.webp?v=${pontiac.version}`;
// the seams between its panels and the shadows in its folds, where the points of the paint say
export const CAR_BODY_URL = `/textures/pontiac-body.webp?v=${pontiac.version}`;
// what it takes away from the floor: sun above sky (scripts/pontiac/shade.py)
export const CAR_SHADE_URL = "/textures/pontiac-shade.webp";
// what its paint mirrors, day above night (scripts/pontiac/around.mjs)
export const CAR_AROUND_URL = "/textures/pontiac-around.webp";
export const CAR_AROUND_WIDTH = 768;
// its paint and its windshield in the opening view, by day (scripts/pontiac/picture.py)
export const CAR_PICTURE_URL = "/textures/pontiac-picture.webp";
// and the light on the wall behind it in the same picture (scripts/pontiac/wall.py)
export const WALL_LIGHT_URL = "/textures/yard-wall.webp";
export const PICTURES_PATH = "/textures/house/";
export const DRACO_DECODER_PATH = "/draco/";
// drei's "sunset" preset, packed from public/hdri/venice_sunset_1k.hdr by scripts/lighting
export const ENV_MAP_URL = "/textures/sky-day.webp";
// baked light (daylight/bakedLight.js): two small panoramas of the living room ...
export const ROOM_VIEW_URLS = {
  dayView: "/textures/room-day.webp",
  lampView: "/textures/room-lamps.webp",
};
// ... and the pictures the first view cannot do without: [file, bytes]
const [day, lamps] = pictures.light.map(([name, bytes]) => [`/textures/${name}`, bytes]);
export const YARD_MAPS = {
  dayMap: day, // the lightmaps, with nothing but the part that the yard shows
  lampMap: lamps,
  detailMap: ["/textures/surface-detail.webp", 80158], // grain and scratches shared by all big surfaces
  boardMap: ["/textures/boards.webp", 88478], // the terrace floor (daylight/facade.js)
};

// the lightmaps of the whole house, they come with the rooms
export const HOUSE_MAPS = {
  dayMap: ["/textures/light-day.webp", 336452],
  lampMap: ["/textures/light-lamps.webp", 141414],
};

// how open every spot of the house is, only for "See how I built this house" (scene/occlusion.js)
export const OCCLUSION_WALLS_URL = `/textures/occlusion.webp?v=${pictures.version.rooms}`;
export const OCCLUSION_POINTS_URL = `/models/occlusion.bin?v=${pictures.version.rooms}`;

// <link rel="preload"> hints: the browser starts downloading these together with the
// HTML instead of waiting for the JS bundle to boot. three's FileLoader uses fetch()
// (cors + same-origin credentials), so they must be `as="fetch"` + crossOrigin="anonymous"
// or the browser would download everything twice.
// They come in this order and after the code: that arrived last, although nothing can start
// without it, because browsers put a file for fetch() before a script.
export const SCENE_PRELOADS = [
  HOUSE_SHAPE.description,
  `${DRACO_DECODER_PATH}draco_wasm_wrapper.js`,
  `${DRACO_DECODER_PATH}draco_decoder.wasm`,
  HOUSE_SHAPE.geometry,
  CAR_SHAPE.description,
  CAR_SHAPE.geometry,
].map((href) => ({ href, as: "fetch", crossOrigin: "anonymous" }));
// three's image loaders read these through an <img crossorigin="anonymous">
for (const href of [ENV_MAP_URL, CAR_GOLD_URL, CAR_LAMPS_URL, CAR_BODY_URL, CAR_SHADE_URL, CAR_AROUND_URL, CAR_PICTURE_URL, ...Object.values(ROOM_VIEW_URLS)]) {
  SCENE_PRELOADS.push({ href, as: "image", crossOrigin: "anonymous" });
}

// the pictures of the first view (loading/pictures.js), so the line is never idle in between
for (const [href] of Object.values(YARD_MAPS)) SCENE_PRELOADS.push({ href, as: "fetch", crossOrigin: "anonymous" });
for (const file of SCENE_PRELOADS) file.fetchPriority = "low";

// Files whose download progress drives the real part of the loading bar
export const TRACKED_ASSETS = {
  model: HOUSE_SHAPE.geometry,
  env: ENV_MAP_URL,
  car: CAR_SHAPE.geometry,
};
