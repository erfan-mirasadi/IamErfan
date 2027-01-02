import { DoubleSide, FileLoader, ImageLoader, LinearFilter, MeshBasicMaterial, NoColorSpace, TextureLoader } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { HOUSE_SHAPE, ROOMS_SHAPE, ROOMS_BYTES, BICYCLE_SHAPE, CAR_SHAPE, CAR_GOLD_URL, CAR_LAMPS_URL, CAR_BODY_URL, CAR_SHADE_URL, CAR_AROUND_URL, CAR_PICTURE_URL, WALL_LIGHT_URL, DRACO_DECODER_PATH, ENV_MAP_URL, ROOM_VIEW_URLS } from "./sceneAssets";
import { createLightMaps, downloadLight, downloadRest, downloadWindow, downloadYard, hangPictures } from "./pictures";
import { mergeStaticMeshes, staticMeshes } from "./mergeStaticMeshes";
import { createDepthFirst } from "./createDepthFirst";
import { KEEP_SEPARATE, PLANT_CORNER } from "../scene/model/houseNodes";
import { printBook } from "../scene/model/bookPages";
import { LEAVES, bendLeaves, repairPlant } from "../scene/model/leaves";
import { hangClips, hangTelevision, lightDoorLock, nameSkillScreens } from "../scene/model/screens";
import { applyBakedLight, plainOf } from "../daylight/bakedLight";
import { unpackSky, unpackSurroundings } from "./skyTexture";

// ---------------------------------------------------------------------------
// Raw loading facts. A plain mutable object on purpose: the Loader reads it once
// per animation frame, so hundreds of download events never re-render React.
// ---------------------------------------------------------------------------
export const loadingProgress = {
  assets: {
    model: { loaded: 0, total: 0, parsed: false },
    env: { loaded: 0, total: 0, parsed: false },
    car: { loaded: 0, total: 0, parsed: false },
  },
  warmup: 0, // 0..1 shaders compiled + textures uploaded to the GPU
  ready: false, // first frames are on screen (behind the loader)
  rooms: 0, // 0..1 how much of the rooms is here, after the first picture
};

const trackDownload = (key) => (event) => {
  const asset = loadingProgress.assets[key];
  asset.loaded = event.loaded;
  if (event.lengthComputable && event.total) asset.total = event.total;
};

const markParsed = (key) => {
  loadingProgress.assets[key].parsed = true;
};

// React's use() reads status/value straight from the promise, so once it is
// resolved every component gets the result synchronously (no extra suspend).
function trackPromise(promise) {
  promise.status = "pending";
  promise.then(
    (value) => {
      promise.status = "fulfilled";
      promise.value = value;
    },
    (reason) => {
      promise.status = "rejected";
      promise.reason = reason;
    }
  );
  return promise;
}

let dracoLoader = null;
let shapeLoader = null;
let roomsPromise = null;
let bicyclePromise = null;
let lightMaps = null;
let modelPromise = null;
let envPromise = null;
let carPromise = null;

const once = (load) => {
  let promise = null;
  return () => (promise ??= load());
};

/** What the house is made of. It is here long before its shape. */
export const loadDescription = once(() => new FileLoader().setResponseType("json").loadAsync(HOUSE_SHAPE.description));

// the two panoramas of the living room: raw data (not colors), small enough to wait for
export const loadRoomViews = once(async () => {
  const loader = new TextureLoader();
  const entries = await Promise.all(
    Object.entries(ROOM_VIEW_URLS).map(async ([key, url]) => {
      const texture = await loader.loadAsync(url);
      texture.generateMipmaps = false;
      texture.minFilter = LinearFilter;
      return [key, texture];
    }),
  );
  return Object.fromEntries(entries);
});

// A shape: a small description that servers compress well, and the geometry.
const downloadShape = (urls, onProgress) =>
  Promise.all([
    urls === HOUSE_SHAPE ? loadDescription() : new FileLoader().setResponseType("json").loadAsync(urls.description),
    new FileLoader().setResponseType("arraybuffer").loadAsync(urls.geometry, onProgress),
  ]);

// `file`: its number in scripts/lighting/occlusion.mjs, for whoever has to find its meshes again
async function unpackShape(loader, [description, geometry], file = null) {
  const uri = URL.createObjectURL(new Blob([geometry]));
  const gltf = await loader.parseAsync({ ...description, buffers: [{ ...description.buffers[0], uri }] }, "");
  URL.revokeObjectURL(uri);
  if (file !== null) {
    gltf.scene.traverse((mesh) => {
      const { meshes, primitives = 0 } = gltf.parser.associations.get(mesh) ?? {};
      if (mesh.isMesh && meshes !== undefined) mesh.geometry.userData.madeOf = [(file * 1024 + meshes) * 16 + primitives];
    });
  }
  return gltf;
}

// the parser keeps every original mesh referenced, let those go
function forgetOriginals({ parser }) {
  parser?.cache?.removeAll();
  parser?.associations?.clear();
}

// the shelf, the curtain and the pots join the plants, with one mesh per material again
function gatherPlants(house) {
  const plants = house.getObjectByName("Plants");
  if (!plants) return;
  house.updateMatrixWorld(true);
  for (const name of PLANT_CORNER) {
    const part = house.getObjectByName(name);
    if (part) plants.attach(part);
  }
  mergeStaticMeshes(plants, []);
  plants.traverse((mesh) => mesh.material?.name === LEAVES && bendLeaves(mesh));
}


// The first download has no walls for what is behind the camera and nothing for the rooms one does
// not see: only the shadow they throw, as bare triangles. Until the rooms are there.
const SHADE = "shade";
function hangShade(house) {
  const shade = house.getObjectByName(SHADE);
  if (shade) shade.material = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide });
}
export const dropShade = (house) => house.getObjectByName(SHADE)?.removeFromParent();

const keepsOwnPlace = [...KEEP_SEPARATE, SHADE];
/**
 * Draws the shape of everything that never moves first. Again when there is more of it: `late` is
 * what comes into the house next. Pauses like mergeSlowly() and gives the same { mesh, swap }.
 */
export function* depthSlowly(house, late = null) {
  const before = house.getObjectByName("depthFirst");
  const parts = [house, late].flatMap((root) =>
    // the merged ones, and the few that had nothing to be merged with
    root ? staticMeshes(root, keepsOwnPlace).filter(({ geometry, matrix, parent }) => geometry.index && parent === root && isNoMove(matrix)) : [],
  );
  for (const mesh of createDepthFirst(parts)) {
    if (!mesh) yield null;
    else {
      const swap = () => {
        before?.removeFromParent();
        before?.geometry.dispose();
        house.add(mesh);
      };
      yield { mesh, swap };
    }
  }
}
const isNoMove = ({ elements }) => elements.every((x, i) => Math.abs(x - (i % 5 ? 0 : 1)) < 1e-6);

/** What comes later wears the materials of the house wherever it has the same: one shader, one picture. */
function shareMaterials(house, late) {
  const known = new Map();
  house.traverse(({ material }) => {
    const plain = material && plainOf(material);
    if (plain?.name && !known.has(plain.name)) known.set(plain.name, plain);
  });
  late.traverse((object) => {
    if (object.isMesh) object.material = known.get(object.material.name) ?? object.material;
  });
}

const download = (shape, onProgress, attempt = 0) =>
  downloadShape(shape, onProgress).catch(async (error) => {
    // the visitor is in the yard already and waits for this: never give up
    console.warn("[Loader] once more", error);
    await new Promise((resolve) => setTimeout(resolve, 1000 * Math.min(++attempt, 8)));
    return download(shape, onProgress, attempt);
  });

// Nothing may slow the first picture down, so the rooms are only unpacked once it is there.
let picture;
const firstPicture = new Promise((resolve) => (picture = resolve));
export const firstPictureIsDone = () => picture();

// When the yard has all it needs, the rooms get the whole line, with the light on their walls.
async function bringRooms() {
  await downloadYard();
  downloadWindow();
  const [files, { scene: house }] = await Promise.all([
    download(ROOMS_SHAPE, ({ loaded }) => (loadingProgress.rooms = Math.min(loaded / ROOMS_BYTES, 0.99))),
    modelPromise,
    downloadLight(),
    firstPicture,
  ]);
  bicyclePromise = bringBicycle(house);
  const gltf = await unpackShape(shapeLoader, files, 1);
  const rooms = gltf.scene;
  shareMaterials(house, rooms);
  printBook(rooms);
  nameSkillScreens(rooms);
  hangTelevision(rooms);
  applyBakedLight(rooms, lightMaps);
  hangClips(rooms);
  lightDoorLock(rooms);
  hangPictures(rooms, {}, gltf.parser.textureLoader);
  forgetOriginals(gltf);
  return rooms;
}

// The bicycle and the tar stand deep in the house, so they come after the rooms, and then the pictures.
async function bringBicycle(house) {
  try {
    const files = await downloadShape(BICYCLE_SHAPE).catch(() => downloadShape(BICYCLE_SHAPE));
    const gltf = await unpackShape(shapeLoader, files, 2);
    shareMaterials(house, gltf.scene);
    applyBakedLight(gltf.scene, lightMaps);
    mergeStaticMeshes(gltf.scene, KEEP_SEPARATE);
    hangPictures(gltf.scene, {}, gltf.parser.textureLoader);
    forgetOriginals(gltf);
    return gltf.scene;
  } catch (error) {
    console.warn("[Loader] the house stays without its bicycle", error);
    return null;
  } finally {
    downloadRest();
  }
}

/** Everything behind the wall, ready to be put into the house (scene/model/Rooms.jsx). */
export const loadRooms = () => loadHouseModel().then(() => roomsPromise);
/** The bicycle, ready for the same, or null. After the rooms. */
export const loadBicycle = () => loadRooms().then(() => bicyclePromise);

// What the yard shows of the house (Draco geometry, small pictures), loaded once and cached
export function loadHouseModel() {
  if (!modelPromise) {
    dracoLoader = new DRACOLoader().setDecoderPath(DRACO_DECODER_PATH);
    // fetch + compile the decoder while the geometry is still downloading (used to wait for it)
    dracoLoader.preload();
    shapeLoader = new GLTFLoader().setDRACOLoader(dracoLoader);
    modelPromise = trackPromise(
      Promise.all([
        downloadShape(HOUSE_SHAPE, trackDownload("model")).then((files) => {
          roomsPromise = bringRooms(); // the line is free now, while the house is unpacked
          return unpackShape(shapeLoader, files, 0);
        }),
        loadRoomViews(),
      ]).then(([gltf, views]) => {
        lightMaps = createLightMaps();
        gltf.bakedLight = { ...lightMaps, ...views };
        hangShade(gltf.scene);
        // before the light is on them: every copy of the material is made after this one
        gltf.scene.traverse(({ material }) => repairPlant(material));
        applyBakedLight(gltf.scene, lightMaps);
        gatherPlants(gltf.scene);
        // one mesh per material (draw calls are the main cost per frame)
        mergeStaticMeshes(gltf.scene, keepsOwnPlace);
        for (const depth of depthSlowly(gltf.scene)) depth?.swap();
        hangPictures(gltf.scene, lightMaps, gltf.parser.textureLoader);
        forgetOriginals(gltf);
        markParsed("model");
        return gltf;
      })
    );
  }
  return modelPromise;
}

/** The car in the yard: its three meshes the gold on it and its lamps, or null if it does not arrive. */
export function loadCar() {
  if (!carPromise) {
    loadHouseModel(); // makes the decoder
    carPromise = trackPromise(
      Promise.all([
        downloadShape(CAR_SHAPE, trackDownload("car"))
          .catch(() => downloadShape(CAR_SHAPE, trackDownload("car")))
          .then((files) => unpackShape(shapeLoader, files)),
        ...[CAR_GOLD_URL, CAR_LAMPS_URL, CAR_BODY_URL, CAR_SHADE_URL, CAR_PICTURE_URL, WALL_LIGHT_URL].map((url) => new TextureLoader().loadAsync(url)),
        new ImageLoader().loadAsync(CAR_AROUND_URL).then(unpackSurroundings),
      ]).then(
        ([gltf, gold, lamps, body, shade, picture, wallLight, around]) => {
          gold.colorSpace = NoColorSpace; // distances
          body.flipY = false; // the points of the model count from its top
          shade.flipY = shade.generateMipmaps = false;
          shade.minFilter = LinearFilter;
          forgetOriginals(gltf);
          markParsed("car");
          return { scene: gltf.scene, gold, lamps, body, shade, picture, wallLight, around };
        },
        (error) => {
          console.warn("[Loader] the yard stays empty", error);
          markParsed("car");
          return null;
        },
      ),
    );
  }
  return carPromise;
}

// The sunset sky used for lighting + background, loaded once and cached.
// It never rejects: without it the house still renders with the direct lights.
export function loadEnvironmentMap() {
  if (!envPromise) {
    envPromise = trackPromise(
      new ImageLoader().loadAsync(ENV_MAP_URL).then(
        (image) => {
          const texture = unpackSky(image);
          markParsed("env");
          return texture;
        },
        (error) => {
          console.warn("[Loader] environment map failed, continuing without it", error);
          markParsed("env");
          return null;
        }
      )
    );
  }
  return envPromise;
}

// Start every download as soon as the JS runs (the <link rel="preload"> tags
// already started them with the HTML, these fetches just pick them up).
export function preloadSceneAssets() {
  if (typeof window === "undefined") return;
  downloadYard();
  loadHouseModel();
  loadCar();
  loadEnvironmentMap();
}
