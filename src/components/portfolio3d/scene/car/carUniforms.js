import { Color, Vector3 } from "three";

export const carUniforms = {
  uCarHere: { value: 0 },
  uCarLights: { value: 0 }, // the headlights, 0..1
  uSky: { value: null }, // for the pool and the wet boards
  uAroundDay: { value: null }, // what the paint mirrors
  uAroundNight: { value: null },
  uCarShade: { value: null }, // what it takes away from the floor, see carGround.js
  uGold: { value: null },
  uPicture: { value: null }, // the paint and the windshield as they are photographed by day
  uCarBody: { value: null }, // the seams and folds of the paint
  uLamps: { value: null },
  uLampSight: { value: new Vector3() },
  uEye: { value: new Vector3() }, // the camera, in house coordinates
  uHouseOrigin: { value: new Vector3() },
  uSunLight: { value: new Color() },
  uSkyLight: { value: new Color() },
  uSkyDay: { value: 0.75 }, // how much of the sky the car mirrors
};
