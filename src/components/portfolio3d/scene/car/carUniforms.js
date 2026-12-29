import { Color, Vector3 } from "three";

export const carUniforms = {
  uCarHere: { value: 0 },
  uCarLights: { value: 0 }, // the headlights, 0..1
  uSky: { value: null },
  uCarShade: { value: null }, // its shadow on the floor, see carShade.js
  uGold: { value: null },
  uLamps: { value: null },
  uLampSight: { value: new Vector3() },
  uEye: { value: new Vector3() }, // the camera, in house coordinates
  uHouseOrigin: { value: new Vector3() },
  uSunLight: { value: new Color() },
  uSkyLight: { value: new Color() },
  uSkyDay: { value: 0.75 }, // how much of the sky the car mirrors
};
