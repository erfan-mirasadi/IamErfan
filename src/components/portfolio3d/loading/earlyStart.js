import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  HalfFloatType,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  PMREMGenerator,
  Points,
  Scene,
  ShaderLib,
  ShaderMaterial,
  Texture,
  WebGLCubeRenderTarget,
  WebGLRenderTarget,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { bakedVariant, createRoomReflections } from "../daylight/bakedLight";
import { skyMaterial, starsMaterial } from "../daylight/createNightSky";
import { ONE_LIGHT } from "../daylight/yardLight";
import { createCarMaterials } from "../scene/car/carShader";
import { flareMaterial } from "../scene/car/createFlare";
import { LEAVES, repairPlant } from "../scene/model/leaves";
import { ivyMaterial } from "../scene/outdoor/createHangingVines";
import { stonePlanter, windyLeaves } from "../scene/outdoor/createPierPlants";
import { poolMaterial } from "../scene/outdoor/createPool";
import { gullMaterial } from "../scene/outdoor/createSeagulls";
import { bulbMaterial } from "../scene/outdoor/createStringLights";
import { yardLightMaterials } from "../scene/outdoor/createTerraceRail";
import { unpackPicturesWith } from "./pictures";
import { loadDescription, loadEnvironmentMap, loadRoomViews } from "./sceneLoader";

// The shape of the house is most of what the first picture waits for, and while it is on its way
// the graphics card had nothing to do. When it was here, the shaders were made, and that took as
// long again. But what the house is made of is a tiny file that arrives at once. So all shaders of
// the yard are made from that, on things without a shape, and the real things find them ready:
// three.js keeps one of each. A shader that is missing here is made later, like before.

let reflections = null;
let started = null;

/** When the shaders that were asked for early are made. Never fails. */
export const earlyShaders = () => started ?? Promise.resolve();

/** What the rooms mirror, if it is made already. Whoever takes it looks after it. */
export function takeReflections() {
  const taken = reflections;
  reflections = null;
  return taken;
}

export function startEarly(gl, scene, camera, film) {
  started ??= prepare(gl, scene, camera, film).catch((error) => console.warn("[Loader] no early start", error));
}

async function prepare(gl, scene, camera, film) {
  const [sky, views, description] = await Promise.all([loadEnvironmentMap(), loadRoomViews(), loadDescription()]);

  // The page has to wait for these few, so they go first: behind the big ones they would take
  // as long as all of them together
  const hangSky = (pmrem) => {
    if (!sky) return;
    scene.background = new WebGLCubeRenderTarget(sky.image.height).fromEquirectangularTexture(gl, sky).texture;
    scene.environment = pmrem.fromEquirectangular(sky).texture;
  };
  const pmrem = new PMREMGenerator(gl);
  hangSky(pmrem);
  reflections = createRoomReflections(gl, views, pmrem);
  reflections.update();
  pmrem.dispose();
  // a lost + restored WebGL context comes back with empty ones
  gl.domElement.addEventListener("webglcontextrestored", () => {
    const again = new PMREMGenerator(gl);
    hangSky(again);
    again.dispose();
  });

  const { materials, loader } = await materialsOf(description);
  unpackPicturesWith(loader);

  // no corners, but three.js wants to know that there will be normals
  const nothing = new BufferGeometry().setAttribute("normal", new BufferAttribute(new Float32Array(3), 3));
  const world = new Scene();
  const add = (material, kind = Mesh) => {
    const thing = kind === InstancedMesh ? new InstancedMesh(nothing, material, 1) : new kind(nothing, material);
    world.add(thing);
    return thing;
  };

  // the house
  for (const [material, places] of materials) for (const place of places) add(bakedVariant(material, place));
  add(new MeshBasicMaterial({ side: DoubleSide }));
  // the yard
  const named = (name) => [...materials.keys()].find((material) => material.name === name);
  const leaves = named(LEAVES);
  if (leaves) add(windyLeaves(leaves).material, InstancedMesh);
  add(stonePlanter(), InstancedMesh);
  const rail = named("KB3D_CPI_MetalsTrimA");
  if (ONE_LIGHT) for (const material of yardLightMaterials(named)) add(material);
  else if (rail) add(rail);
  add(bulbMaterial(), InstancedMesh);
  add(new LineBasicMaterial(), LineSegments);
  add(new MeshBasicMaterial());
  add(ivyMaterial(), InstancedMesh).setColorAt(0, named("Facade")?.color ?? bulbMaterial().color);
  add(poolMaterial());
  add(skyMaterial());
  add(starsMaterial(), Points);
  add(gullMaterial(), InstancedMesh);
  for (const material of Object.values(createCarMaterials())) add(material);
  add(flareMaterial());
  // the shadow of the sun, and the sky behind everything
  add(new MeshDepthMaterial({ side: DoubleSide }));
  const { vertexShader, fragmentShader } = ShaderLib.backgroundCube;
  const behind = new ShaderMaterial({ vertexShader, fragmentShader, side: BackSide, depthTest: false, depthWrite: false, fog: false });
  behind.envMap = scene.background;
  add(behind);

  const { bloom, composer } = film;
  const glow = new Scene();
  for (const material of [bloom.luminancePass.fullscreenMaterial, bloom.mipmapBlurPass.downsamplingMaterial, bloom.mipmapBlurPass.upsamplingMaterial]) {
    glow.add(new Mesh(nothing, material));
  }
  const last = new Scene().add(new Mesh(nothing, composer.passes.at(-1).fullscreenMaterial));

  await Promise.all([
    makeShaders(gl, world, camera, scene),
    makeShaders(gl, scene, camera, scene), // what stands there already
    makeShaders(gl, glow, camera),
    makeShaders(gl, last, camera, null, true),
  ]);
  return world;
}

/** The materials of the house as they will be, without their pictures: a Map to where they are used. */
async function materialsOf({ asset, samplers, materials, textures = [], meshes }) {
  const loader = new GLTFLoader().register(() => ({ name: "no pictures", loadTexture: () => Promise.resolve(new Texture()) }));
  const { parser } = await loader.parseAsync({ asset, samplers, materials, textures: textures.map(() => ({})) }, "");
  const made = await parser.getDependencies("material");
  const places = new Map(made.map((material) => [repairPlant(material), []]));
  for (const { primitives } of meshes) {
    for (const { material, extras } of primitives) if (extras?.light) places.get(made[material]).push(extras);
  }
  return { materials: places, loader: parser.textureLoader };
}

/**
 * Asks for the shaders of `object` without stopping the page. EffectComposer draws the scene into
 * a render target, so one is bound here to get exactly the same shader variants (linear output, no
 * tone mapping). `scene`: where its lights are, if it isn't in there yet.
 */
export async function makeShaders(gl, object, camera, scene = null, toScreen = false) {
  const target = toScreen ? null : new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const previous = gl.getRenderTarget();
  let compiling;
  try {
    gl.setRenderTarget(target);
    compiling = gl.compileAsync(object, camera, scene);
  } finally {
    gl.setRenderTarget(previous);
  }
  await compiling;
  target?.dispose();
}
