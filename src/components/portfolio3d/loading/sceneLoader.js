import { FileLoader, ImageLoader, LinearFilter, NoColorSpace, TextureLoader } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { HOUSE_SHAPE, BICYCLE_SHAPE, CAR_SHAPE, CAR_GOLD_URL, DRACO_DECODER_PATH, ENV_MAP_URL, ROOM_VIEW_URLS } from "./sceneAssets";
import { createLightMaps, downloadGate, downloadRest, hangPictures } from "./pictures";
import { mergeStaticMeshes } from "./mergeStaticMeshes";
import { createDepthFirst } from "./createDepthFirst";
import { KEEP_SEPARATE, PLANT_CORNER } from "../scene/model/houseNodes";
import { printBook } from "../scene/model/bookPages";
import { hangClips, hangTelevision, lightDoorLock, nameSkillScreens } from "../scene/model/screens";
import { applyBakedLight } from "../daylight/bakedLight";
import { unpackSky } from "./skyTexture";

// ---------------------------------------------------------------------------
// Raw loading facts. A plain mutable object on purpose: the Loader reads it once
// per animation frame, so hundreds of download events never re-render React.
// ---------------------------------------------------------------------------
export const loadingProgress = {
  assets: {
    model: { loaded: 0, total: 0, parsed: false },
    env: { loaded: 0, total: 0, parsed: false },
  },
  warmup: 0, // 0..1 shaders compiled + textures uploaded to the GPU
  ready: false, // first frames are on screen (behind the loader)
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
let bicyclePromise = null;
let lightMaps = null;
let modelPromise = null;
let envPromise = null;
let carPromise = null;

// the two panoramas of the living room: raw data (not colors), small enough to wait for
async function loadRoomViews() {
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
}

// A shape: a small description that servers compress well, and the geometry.
const downloadShape = (urls, onProgress) =>
  Promise.all([
    new FileLoader().setResponseType("json").loadAsync(urls.description),
    new FileLoader().setResponseType("arraybuffer").loadAsync(urls.geometry, onProgress),
  ]);

async function unpackShape(loader, [description, geometry]) {
  description.buffers[0].uri = URL.createObjectURL(new Blob([geometry]));
  const gltf = await loader.parseAsync(description, "");
  URL.revokeObjectURL(description.buffers[0].uri);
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
}

// From the gate nobody sees the bicycle, nor the tar that comes in the same file. So first the
// pictures of the gate get the whole line, then the bicycle, then the pictures of the rooms.
async function bringBicycle(loader) {
  await downloadGate();
  try {
    const files = await downloadShape(BICYCLE_SHAPE).catch(() => downloadShape(BICYCLE_SHAPE));
    await modelPromise; // the light of the house has to be there first
    const gltf = await unpackShape(loader, files);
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

/** The bicycle, ready to be put into the house (scene/model/Bicycle.jsx), or null. */
export const loadBicycle = () => loadHouseModel().then(() => bicyclePromise);

// The house (Draco geometry, its pictures still missing), loaded once and cached
export function loadHouseModel() {
  if (!modelPromise) {
    dracoLoader = new DRACOLoader().setDecoderPath(DRACO_DECODER_PATH);
    // fetch + compile the decoder while the geometry is still downloading (used to wait for it)
    dracoLoader.preload();
    const loader = new GLTFLoader().setDRACOLoader(dracoLoader);
    modelPromise = trackPromise(
      Promise.all([
        downloadShape(HOUSE_SHAPE, trackDownload("model")).then((files) => {
          bicyclePromise = bringBicycle(loader); // the line is free now, while the house is unpacked
          return unpackShape(loader, files);
        }),
        loadRoomViews(),
      ]).then(([gltf, views]) => {
        lightMaps = createLightMaps();
        gltf.bakedLight = { ...lightMaps, ...views };
        printBook(gltf.scene);
        nameSkillScreens(gltf.scene);
        hangTelevision(gltf.scene);
        applyBakedLight(gltf.scene, lightMaps);
        hangClips(gltf.scene);
        lightDoorLock(gltf.scene);
        gatherPlants(gltf.scene);
        // ~540 meshes -> one per material (draw calls are the main cost per frame)
        const { merged } = mergeStaticMeshes(gltf.scene, KEEP_SEPARATE);
        gltf.scene.add(createDepthFirst(merged.filter((mesh) => mesh.geometry.index)));
        hangPictures(gltf.scene, lightMaps, gltf.parser.textureLoader);
        forgetOriginals(gltf);
        markParsed("model");
        return gltf;
      })
    );
  }
  return modelPromise;
}

/** The car in the yard: its three meshes and the gold on it, or null if it does not arrive. */
export function loadCar() {
  if (!carPromise) {
    loadHouseModel(); // makes the decoder
    const loader = new GLTFLoader().setDRACOLoader(dracoLoader);
    carPromise = trackPromise(
      Promise.all([
        downloadShape(CAR_SHAPE)
          .catch(() => downloadShape(CAR_SHAPE))
          .then((files) => unpackShape(loader, files)),
        new TextureLoader().loadAsync(CAR_GOLD_URL),
      ]).then(
        ([gltf, gold]) => {
          gold.colorSpace = NoColorSpace; // distances
          forgetOriginals(gltf);
          return { scene: gltf.scene, gold };
        },
        (error) => {
          console.warn("[Loader] the yard stays empty", error);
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
  loadHouseModel();
  loadCar();
  loadEnvironmentMap();
}
