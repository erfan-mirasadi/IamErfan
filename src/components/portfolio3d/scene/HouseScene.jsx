"use client";

import { useEffect, useMemo, useRef } from "react";
import { Object3D } from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useFilm } from "./film";
import { useSharpness } from "./useSharpness";
import { startEarly } from "../loading/earlyStart";
import { HOUSE_AT } from "../place";
import { daylight } from "../daylight/daylight";
import { ADAPT, NIGHT, SUN, adapted, blendInto, captureDay } from "../daylight/lighting";
import { setRooms } from "../daylight/bakedLight";
import { LOOK, at, tinted } from "./look";
import { OUTSIDE, createPaintedSky } from "./paintedSky";
import { createSunBeam } from "../daylight/createSunBeam";

const BEAM = { color: "#ffc98a", strength: 0.16 };
const RAW = 0.8; // how bright the steps before the grading are, next to the finished picture (layers.js)
const SUN_LENGTH = Math.hypot(...SUN.from);
const SUN_POSITION = SUN.aim.map((v, i) => v + (SUN.from[i] / SUN_LENGTH) * SUN.distance);

/** The light on the house and the film it is seen on. They are here before the house is. */
export default function HouseScene({ blueprint }) {
  useSharpness();
  const film = useFilm(blueprint);
  const { motionBlur, haze, bloom, look } = film;

  // day <-> night for the house lights and post effects: colors and intensities only
  // (uniforms), never adding or hiding a light, so nothing has to recompile
  const sunRef = useRef(null);
  const fillRef = useRef(null);
  const sunTarget = useMemo(() => new Object3D(), []);
  const beam = useMemo(() => {
    const mesh = createSunBeam();
    mesh.material.uniforms.color.value.set(BEAM.color);
    mesh.material.uniforms.opacity.value = BEAM.strength;
    return mesh;
  }, []);
  const sky = useMemo(createPaintedSky, []);
  const dayRef = useRef(null);
  const appliedRef = useRef({ night: -1, adaptation: 1 });
  useFrame(({ camera }) => {
    motionBlur.camera = camera;
    haze.look(camera);
    sky.visible = camera.position.z > OUTSIDE;
    const { night, houseZ } = daylight;
    const adaptation = adapted(houseZ, ADAPT.sun);
    if (night === appliedRef.current.night && adaptation === appliedRef.current.adaptation) return;
    const sun = sunRef.current;
    const fill = fillRef.current;
    if (!sun || !fill) return;

    const beamLook = beam.material.uniforms;
    // the day look is whatever is declared below, read once before the first change
    if (!dayRef.current) {
      dayRef.current = {
        sun: captureDay(sun.color, sun.intensity),
        fill: captureDay(fill.color, fill.intensity),
        beam: captureDay(beamLook.color.value, beamLook.opacity.value),
      };
    }
    const day = dayRef.current;
    appliedRef.current = { night, adaptation };

    sun.intensity = blendInto(sun.color, day.sun, NIGHT.sun, night) * adaptation;
    fill.intensity = blendInto(fill.color, day.fill, NIGHT.fill, night);
    beamLook.opacity.value = blendInto(beamLook.color.value, day.beam, NIGHT.beam, night);

    const yard = (ADAPT.sun - adaptation) / (ADAPT.sun - 1);
    for (const light of [sun, fill]) light.color.fromArray(tinted("sun", light.color.toArray(), night, yard));
    look.expose(night, yard);
    blueprint.uniforms.get("uExposure").value = RAW * look.uniforms.get("uGain").value.y;
    haze.settle(night, yard);
    bloom.intensity = at(LOOK.bloom, night, yard);
    setRooms({
      surface: LOOK.surface,
      depth: at(LOOK.depth, night, yard),
      strips: tinted("strips", [1, 1, 1], night),
      halo: tinted("halo", [1, 1, 1], night, yard),
    });
  });

  // with the lights in place the shaders can be made
  const get = useThree((state) => state.get);
  useEffect(() => {
    const { gl, scene, camera } = get();
    startEarly(gl, scene, camera, film);
  }, [get, film]);

  return (
    <group position={HOUSE_AT}>
      {/* The only light computed live: the sun. Everything else (sky, bounces, lamps,
          screens) is baked, see daylight/bakedLight.js */}
      <primitive object={sunTarget} position={SUN.aim} />
      <directionalLight
        ref={sunRef}
        castShadow
        color={"#f2c183"}
        intensity={6}
        position={SUN_POSITION}
        target={sunTarget}
        shadow-bias={-0.0006}
        shadow-normalBias={0.02}
        shadow-radius={2.5}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-13}
        shadow-camera-right={13}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-camera-near={1}
        shadow-camera-far={50}
      />
      {/* sunlight in the air, from the round window down to the floor */}
      <primitive object={beam} />
      <primitive object={sky} />
      {/* only for what has no baked light: terrace plants, railing, vines */}
      <ambientLight ref={fillRef} color={"#e8b880"} intensity={0.8} />
    </group>
  );
}
