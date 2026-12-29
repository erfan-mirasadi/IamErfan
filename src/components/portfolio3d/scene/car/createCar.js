import { Color, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping } from "three";
import { captureDay, blendInto } from "../../daylight/lighting";
import { createCarMaterials } from "./carShader";
import { createCarShade } from "./carShade";
import { carUniforms } from "./carUniforms";
import { createFlare } from "./createFlare";
import { LAMP_SIGHT, METER, fromCar } from "./place";
import { flashed } from "../../touch";
import { at, theLook } from "../looks";

const INSIDE = 11.6; // house z: from in here nobody sees it, and the sunset in the window stays free
// what falls on it by day and by night
const SUN = [new Color("#f2c183"), 5.2];
const MOON = ["#9db2ff", 0.9];
const SKY = [new Color("#c9b7ad"), 0.62];
const DARK = ["#3b4668", 0.085];

/** The sky again, with smaller copies of itself: paint mirrors it sharp, rubber only softly. */
function mirrorSky(sky) {
  const { data, width, height } = sky.image;
  const texture = new DataTexture(data, width, height, sky.format, sky.type);
  texture.wrapS = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function createCar(house, car, sky) {
  if (!car || !sky) return null;
  const group = new Group();
  group.name = "Pontiac";
  group.position.set(...fromCar(0, 0, 0));
  group.rotation.y = -Math.PI / 2;
  group.scale.setScalar(METER);
  const materials = createCarMaterials();
  for (const name of ["body", "lens", "glass"]) {
    // a copy: React may build this twice, and then the parts have to be there again
    const mesh = car.scene.getObjectByName(`pontiac-${name}`).clone();
    mesh.material = materials[name];
    mesh.castShadow = mesh.receiveShadow = false; // its shadow is written into the floor, see carGround.js
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  const shape = new Mesh(group.getObjectByName("pontiac-body").geometry, materials.shape);
  shape.name = "pontiac-shape";
  shape.renderOrder = -2;
  shape.frustumCulled = false;
  group.add(shape);
  const shade = createCarShade();
  const flare = createFlare();
  group.add(flare);
  carUniforms.uGold.value = car.gold;
  carUniforms.uLamps.value = car.lamps;
  carUniforms.uLampSight.value.set(...fromCar(...LAMP_SIGHT));
  carUniforms.uHouseOrigin.value.setFromMatrixPosition(house.matrixWorld);
  carUniforms.uSky.value = mirrorSky(sky);
  const day = { sun: captureDay(...SUN), sky: captureDay(...SKY) };

  return {
    object: group,
    update(eye, night, gl) {
      const { uSunLight, uSkyLight, uCarLights } = carUniforms;
      const { oneLight } = theLook();
      if (oneLight) {
        uSunLight.value.setRGB(...at(oneLight.sun, night));
        uSkyLight.value.setRGB(...at(oneLight.sky, night));
        carUniforms.uSkyDay.value = oneLight.mirrored;
      }
      group.visible = eye.z > INSIDE;
      carUniforms.uCarHere.value = group.visible ? 1 : 0;
      if (!group.visible) return;
      shade.draw(gl);
      carUniforms.uEye.value.copy(eye);
      if (!oneLight) {
        uSunLight.value.multiplyScalar(blendInto(uSunLight.value, day.sun, MOON, night));
        uSkyLight.value.multiplyScalar(blendInto(uSkyLight.value, day.sky, DARK, night));
      }
      // they come on when it gets dark, not all at once like the sky
      uCarLights.value = flashed(Math.min(Math.max((night - 0.35) / 0.4, 0), 1));
      flare.visible = uCarLights.value > 0;
    },
    dispose() {
      Object.values(materials).forEach((material) => material.dispose());
      shade.dispose();
      flare.geometry.dispose();
      flare.material.dispose();
      carUniforms.uSky.value?.dispose();
      carUniforms.uSky.value = null;
      carUniforms.uCarHere.value = 0;
    },
  };
}
