import * as THREE from "three";
import { createPierPlants } from "./createPierPlants";
import { createTerraceRail } from "./createTerraceRail";
import { createStringLights } from "./createStringLights";
import { createHangingVines } from "./createHangingVines";
import { createCanopy } from "./createCanopy";
import { createYard } from "./yard";
import { createPool } from "./createPool";
import { createCar } from "../car/createCar";
import { facadeUniforms } from "../../daylight/facade";

// Everything added onto the front terrace, in house model coordinates. The group lives next to
// the house and copies its place.
export function createTerrace(house, car, sky) {
  const group = new THREE.Group();
  group.name = "Terrace";
  group.matrixAutoUpdate = false;

  const plants = createPierPlants(house); // null if the model ever changes
  const rail = createTerraceRail(house);
  const lights = createStringLights(rail.postTops);
  const vines = createHangingVines();
  const canopy = (facadeUniforms.uCanopy.value = createCanopy());
  const yard = createYard(house);
  const pontiac = createCar(house, car, sky); // null if it did not arrive
  const pool = pontiac && createPool(); // it mirrors the same sky as the car
  const parts = [plants, rail, lights, vines, yard, pontiac, pool].filter(Boolean);
  parts.forEach((part) => group.add(part.object));

  const lastHouseMatrix = new THREE.Matrix4();
  const toHouse = new THREE.Matrix4();
  const cameraInHouse = new THREE.Vector3();

  return {
    object: group,
    // time: seconds, night: 0 (day) .. 1 (night)
    update(camera, time, night) {
      // the group is a direct child of the scene: copy the house's world matrix
      if (!lastHouseMatrix.equals(house.matrixWorld)) {
        lastHouseMatrix.copy(house.matrixWorld);
        toHouse.copy(house.matrixWorld).invert();
        group.matrix.copy(house.matrixWorld);
        group.matrixWorldNeedsUpdate = true;
      }
      cameraInHouse.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toHouse);
      plants?.update(cameraInHouse, time);
      lights?.update(time, night);
      vines.update(cameraInHouse);
      pontiac?.update(cameraInHouse, night);
      if (pool) pool.object.visible = pontiac.object.visible;
      facadeUniforms.uFacadeTime.value = time;
      facadeUniforms.uFacadeNight.value = night;
      facadeUniforms.uYardNight.value = night;
    },
    dispose() {
      parts.forEach((part) => part.dispose());
      canopy.dispose();
    },
  };
}
