import { DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping } from "three";
import { facadeUniforms } from "../../daylight/facade";
import { createCarMaterials } from "./carShader";
import { carUniforms } from "./carUniforms";
import { createFlare } from "./createFlare";
import { LAMP_SIGHT, METER, fromCar } from "./place";
import { flashed } from "../../touch";
import { LOOK, at } from "../look";

const INSIDE = 11.6; // house z: from in here nobody sees it, and the sunset in the window stays free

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
  const flare = createFlare();
  flare.visible = false; // until the lights are on
  group.add(flare);
  carUniforms.uGold.value = car.gold;
  carUniforms.uPicture.value = car.picture;
  facadeUniforms.uWallLight.value = car.wallLight;
  carUniforms.uLamps.value = car.lamps;
  carUniforms.uCarBody.value = car.body;
  carUniforms.uCarShade.value = car.shade;
  carUniforms.uLampSight.value.set(...fromCar(...LAMP_SIGHT));
  carUniforms.uSky.value = mirrorSky(sky);
  [carUniforms.uAroundDay.value, carUniforms.uAroundNight.value] = car.around.map(mirrorSky);

  return {
    object: group,
    update(eye, night) {
      const { uSunLight, uSkyLight, uCarLights, uHouseOrigin } = carUniforms;
      // not before now: the house gets its place after the car is built
      uHouseOrigin.value.setFromMatrixPosition(house.matrixWorld);
      uSunLight.value.setRGB(...at(LOOK.outdoors.sun, night));
      uSkyLight.value.setRGB(...at(LOOK.outdoors.sky, night));
      group.visible = eye.z > INSIDE;
      carUniforms.uCarHere.value = group.visible ? 1 : 0;
      if (!group.visible) return;
      carUniforms.uEye.value.copy(eye);
      // they come on when it gets dark, not all at once like the sky
      uCarLights.value = flashed(Math.min(Math.max((night - 0.35) / 0.4, 0), 1));
      flare.visible = uCarLights.value > 0;
    },
    dispose() {
      Object.values(materials).forEach((material) => material.dispose());
      flare.geometry.dispose();
      flare.material.dispose();
      for (const { value } of [carUniforms.uSky, carUniforms.uAroundDay, carUniforms.uAroundNight]) value?.dispose();
      carUniforms.uSky.value = carUniforms.uAroundDay.value = carUniforms.uAroundNight.value = null;
      carUniforms.uCarHere.value = 0;
    },
  };
}
