import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CubeCamera,
  DoubleSide,
  HalfFloatType,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  NoBlending,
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
import { bakedVariant, createRoomReflections, expectReflections, reflectionMaterials } from "../daylight/bakedLight";
import { skyMaterial, starsMaterial } from "../daylight/createNightSky";
import { createCarMaterials } from "../scene/car/carShader";
import { flareMaterial } from "../scene/car/createFlare";
import { LEAVES, repairPlant } from "../scene/model/leaves";
import { ivyMaterial } from "../scene/outdoor/createHangingVines";
import { stonePlanter, windyLeaves } from "../scene/outdoor/createPierPlants";
import { poolMaterial } from "../scene/outdoor/createPool";
import { gullMaterial } from "../scene/outdoor/createSeagulls";
import { bulbMaterial } from "../scene/outdoor/createStringLights";
import { yardLightMaterials } from "../scene/outdoor/createTerraceRail";
import { paintedSkyMaterial } from "../scene/paintedSky";
import { unpackPicturesWith } from "./pictures";
import { loadDescription, loadEnvironmentMap, loadRoomViews } from "./sceneLoader";

// The shape of the house is most of what the first picture waits for, and while it is on its way
// the graphics card had nothing to do. When it was here, the shaders were made, and that took as
// long again. But what the house is made of is a tiny file that arrives at once. So all shaders of
// the yard are made from that, on things without a shape, and the real things find them ready:
// three.js keeps one of each. A shader that is missing here is made later, like before.

let reflections = null;
let started = null;

/** When they are asked for, and the first few made. From then on everything knows its surroundings. Never fails. */
export const earlyStart = () => started ?? Promise.resolve();
/** And when they are made. */
export const earlyShaders = () => earlyStart().then((early) => early?.ready);

/** What the rooms mirror, if it is made already. Whoever takes it looks after it. */
export function takeReflections() {
  const taken = reflections;
  reflections = null;
  return taken;
}

export function startEarly(gl, scene, camera, film) {
  started ??= prepare(gl, scene, camera, film).catch((error) => console.warn("[Loader] no early start", error));
}

// no corners, but three.js wants to know that there will be normals
const nothing = new BufferGeometry().setAttribute("normal", new BufferAttribute(new Float32Array(3), 3));

/**
 * What blurs a panorama for the reflections. three.js asks for these shaders one by one, when it needs
 * them, and the page stands still for each: they go to `stage` instead, to be made all at once. There is
 * no public way to get at them, so this needs a look with every new version of three.js.
 */
function prepareBlur(gl, { image }, stage) {
  const blur = new PMREMGenerator(gl);
  blur._setSize(image.width / 4);
  const target = blur._allocateTargets();
  const previous = gl.getRenderTarget();
  gl.setRenderTarget(target);
  blur.compileEquirectangularShader();
  gl.setRenderTarget(previous);
  for (const material of [blur._equirectMaterial, blur._ggxMaterial]) stage.add(new Mesh(nothing, material));
  return { blur, target };
}

/** What WebGLCubeRenderTarget.fromEquirectangularTexture() does, but its shader can be made before it is needed. */
function prepareCube(sky) {
  const { type, colorSpace, minFilter, magFilter, generateMipmaps } = sky;
  const cube = new WebGLCubeRenderTarget(sky.image.height, { type, colorSpace, minFilter, magFilter, generateMipmaps });
  const uniforms = { tEquirect: { value: sky } };
  const dome = new Mesh(
    new BoxGeometry(5, 5, 5),
    new ShaderMaterial({ ...ShaderLib.equirect, uniforms, side: BackSide, blending: NoBlending }),
  );
  return { cube, dome, draw: (gl) => new CubeCamera(1, 10, cube).update(gl, dome) };
}

async function prepare(gl, scene, camera, film) {
  const [sky, views, description] = await Promise.all([loadEnvironmentMap(), loadRoomViews(), loadDescription()]);
  const { materials, loader } = await materialsOf(description);
  unpackPicturesWith(loader);

  // The few shaders behind the reflections go first. All the others only have to know how big the
  // reflections will be, so they don't wait for them
  const mirrors = new Scene();
  const ofRooms = prepareBlur(gl, views.dayView, mirrors);
  const ofSky = sky && prepareBlur(gl, sky, mirrors);
  for (const material of reflectionMaterials()) mirrors.add(new Mesh(nothing, material));
  const behind = sky && prepareCube(sky);
  if (sky) mirrors.add(behind.dome);
  const mirrorsReady = makeShaders(gl, mirrors, camera);
  // and the one of the sun's shadow: without it nothing that lies in the sun can be drawn
  const shadow = new Mesh(nothing, new MeshDepthMaterial({ side: DoubleSide }));
  const shadowReady = makeShaders(gl, new Scene().add(shadow), camera, scene);
  expectReflections(ofRooms.target);
  if (sky) {
    scene.background = behind.cube.texture;
    scene.environment = ofSky.target.texture;
    // a lost + restored WebGL context comes back with empty ones
    gl.domElement.addEventListener("webglcontextrestored", () => {
      const again = new PMREMGenerator(gl);
      behind.draw(gl);
      scene.environment = again.fromEquirectangular(sky).texture;
      again.dispose();
    });
  }

  const world = new Scene();
  const add = (material, kind = Mesh) => {
    const thing = kind === InstancedMesh ? new InstancedMesh(nothing, material, 1) : new kind(nothing, material);
    world.add(thing);
    return thing;
  };

  // the car first: its shaders take the longest
  for (const material of Object.values(createCarMaterials())) add(material);
  // the house
  for (const [material, places] of materials) for (const place of places) add(bakedVariant(material, place));
  add(new MeshBasicMaterial({ side: DoubleSide }));
  // the yard
  const named = (name) => [...materials.keys()].find((material) => material.name === name);
  const leaves = named(LEAVES);
  if (leaves) add(windyLeaves(leaves).material, InstancedMesh);
  add(stonePlanter(), InstancedMesh);
  for (const material of yardLightMaterials(named)) add(material);
  add(bulbMaterial(), InstancedMesh);
  add(new LineBasicMaterial(), LineSegments);
  add(new MeshBasicMaterial());
  add(ivyMaterial(), InstancedMesh).setColorAt(0, named("Facade")?.color ?? bulbMaterial().color);
  add(poolMaterial());
  add(skyMaterial());
  add(starsMaterial(), Points);
  add(paintedSkyMaterial());
  add(gullMaterial(), InstancedMesh);
  add(flareMaterial());
  world.add(shadow);
  // the sky behind everything
  const { vertexShader, fragmentShader } = ShaderLib.backgroundCube;
  const background = new ShaderMaterial({ vertexShader, fragmentShader, side: BackSide, depthTest: false, depthWrite: false, fog: false });
  background.envMap = scene.background;
  add(background);

  const { bloom, composer } = film;
  const glow = new Scene();
  for (const material of [bloom.luminancePass.fullscreenMaterial, bloom.mipmapBlurPass.downsamplingMaterial, bloom.mipmapBlurPass.upsamplingMaterial]) {
    glow.add(new Mesh(nothing, material));
  }
  const last = new Scene().add(new Mesh(nothing, composer.passes.at(-1).fullscreenMaterial));

  const made = Promise.all([
    makeShaders(gl, world, camera, scene),
    makeShaders(gl, scene, camera, scene), // what stands there already
    makeShaders(gl, glow, camera),
    makeShaders(gl, last, camera, null, true),
  ]);

  const drawMirrors = async () => {
    await mirrorsReady;
    behind?.draw(gl);
    ofSky?.blur.fromEquirectangular(sky, ofSky.target);
    reflections = createRoomReflections(gl, views, ofRooms.blur);
    reflections.update(); // holds on to its shader before the line below lets go of it
    for (const one of [ofSky, ofRooms]) one?.blur.dispose();
    mirrors.traverse(({ material }) => material?.dispose());
  };
  const ready = Promise.all([drawMirrors(), made])
    .then(() => world)
    .catch((error) => console.warn("[Loader] no early reflections", error));
  await shadowReady;
  return { ready };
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
