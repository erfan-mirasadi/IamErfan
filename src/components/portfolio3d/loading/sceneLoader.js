import { ImageLoader, LinearFilter, RepeatWrapping, TextureLoader } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { MODEL_URL, DRACO_DECODER_PATH, ENV_MAP_URL, BAKED_LIGHT_URLS } from "./sceneAssets";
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
let modelPromise = null;
let envPromise = null;

// lightmaps + room panoramas: raw data (not colors), read without mipmaps so the charts of
// the lightmap never bleed into each other
async function loadBakedLight() {
  const loader = new TextureLoader();
  const entries = await Promise.all(
    Object.entries(BAKED_LIGHT_URLS).map(async ([key, url]) => {
      const texture = await loader.loadAsync(url);
      if (key === "detailMap") {
        texture.wrapS = texture.wrapT = RepeatWrapping;
        return [key, texture];
      }
      texture.generateMipmaps = false;
      texture.minFilter = LinearFilter;
      // lightmap UVs follow the glTF convention (v = 0 at the top), panoramas three's
      texture.flipY = key.endsWith("View");
      return [key, texture];
    }),
  );
  return Object.fromEntries(entries);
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

// The house GLB (Draco geometry + WebP/JPEG textures), loaded once and cached
export function loadHouseModel() {
  if (!modelPromise) {
    dracoLoader = new DRACOLoader().setDecoderPath(DRACO_DECODER_PATH);
    // fetch + compile the decoder while the GLB is still downloading (used to wait for it)
    dracoLoader.preload();
    const loader = new GLTFLoader().setDRACOLoader(dracoLoader);
    modelPromise = trackPromise(
      Promise.all([
        loader.loadAsync(MODEL_URL, trackDownload("model")),
        loadBakedLight(),
      ]).then(([gltf, bakedLight]) => {
        gltf.bakedLight = bakedLight;
        printBook(gltf.scene);
        nameSkillScreens(gltf.scene);
        hangTelevision(gltf.scene);
        applyBakedLight(gltf.scene, bakedLight);
        hangClips(gltf.scene);
        lightDoorLock(gltf.scene);
        gatherPlants(gltf.scene);
        // ~540 meshes -> one per material (draw calls are the main cost per frame)
        const { merged } = mergeStaticMeshes(gltf.scene, KEEP_SEPARATE);
        gltf.scene.add(createDepthFirst(merged.filter((mesh) => mesh.geometry.index)));
        // the parser keeps every original mesh referenced, let those go
        gltf.parser?.cache?.removeAll();
        gltf.parser?.associations?.clear();
        markParsed("model");
        return gltf;
      })
    );
  }
  return modelPromise;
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
  loadEnvironmentMap();
}
