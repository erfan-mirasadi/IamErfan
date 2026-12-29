import { daylight, getMode } from "./daylight";
import { ADAPT, BAKED, NIGHT, adapted, mix, mixAll } from "./lighting";
import { createRoomReflections, placeBakedLight, setBakedLight } from "./bakedLight";
import { createNightSky } from "./createNightSky";
import { takeReflections } from "../loading/earlyStart";
import { theLook, tinted } from "../scene/looks";

const SMOOTHING = 0.35; // seconds: the switch starts at once and settles in about a second
const PEEK = 0.45; // how far the light leans over while the pointer is on the switch

// Drives `daylight.night` toward the current mode and applies the parts of the night
// look that belong to the whole scene: the sky dome, the light coming from the sky and the
// mix of the baked light in the rooms.
// (The house lights and post effects are blended in HouseScene, where they live.)
export function createDaylightRig(gl, house) {
  const sky = createNightSky();
  let reflections = takeReflections() ?? createRoomReflections(gl, house.bakedLight);

  // open the page straight in the right mode, no fade on load
  daylight.night = getMode() === "night" ? 1 : 0;
  let applied = -1;
  let appliedBackground = 1;

  const applyBaked = (night) => {
    const { dayLayer, lampLayer } = BAKED;
    setBakedLight(
      tinted("sky", mixAll(dayLayer.day, dayLayer.night, night), night),
      tinted("lamps", mixAll(lampLayer.day, lampLayer.night, night), night),
    );
    reflections.update();
  };
  applyBaked(daylight.night);

  // a lost + restored WebGL context comes back with empty render targets
  const rebuild = () => {
    reflections.dispose();
    reflections = createRoomReflections(gl, house.bakedLight);
    applied = -1;
  };
  gl.domElement.addEventListener("webglcontextrestored", rebuild);

  return {
    object: sky.object,
    update(state, delta) {
      const mode = getMode() === "night" ? 1 : 0;
      const target = daylight.peek ? mix(mode, 1 - mode, PEEK) : mode;
      const k = 1 - Math.exp(-Math.min(delta, 0.1) / SMOOTHING);
      let night = daylight.night + (target - daylight.night) * k;
      if (Math.abs(night - target) < 0.002) night = target;
      daylight.night = night;

      sky.update(state.camera, state.gl, state.clock.elapsedTime, night);
      const origin = placeBakedLight(house.scene);
      daylight.houseZ = state.camera.position.z - origin.z;

      const { scene } = state;
      let background = mix(adapted(daylight.houseZ, ADAPT.sky), NIGHT.background, night);
      // a sky is painted over it out there: where it still shines through, at the edge of a leaf, it must not be brighter
      const { oneLight } = theLook();
      if (oneLight) background *= mix(1, oneLight.behind, (ADAPT.sky - adapted(daylight.houseZ, ADAPT.sky)) / (ADAPT.sky - 1));
      // also re-apply if something else (e.g. <Environment>) reset the scene values
      if (scene.backgroundIntensity !== appliedBackground || background !== appliedBackground) {
        scene.backgroundIntensity = appliedBackground = background;
        scene.environmentIntensity = mix(1, NIGHT.environment, night);
      }
      if (night === applied) return;
      applyBaked(night);
      applied = night;
    },
    dispose() {
      gl.domElement.removeEventListener("webglcontextrestored", rebuild);
      sky.dispose();
      reflections.dispose();
    },
  };
}
