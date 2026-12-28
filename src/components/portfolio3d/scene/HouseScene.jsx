"use client";

import { Suspense, use, useMemo, useRef } from "react";
import { Object3D } from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import HouseModel from "./model/HouseModel";
import { useFilm } from "./film";
import { loadHouseModel } from "../loading/sceneLoader";
import { HOUSE_AT } from "../place";
import { daylight } from "../daylight/daylight";
import { ADAPT, NIGHT, SUN, adapted, blendInto, captureDay, mix } from "../daylight/lighting";
import { createSunBeam } from "../daylight/createSunBeam";

// When a device can't keep up it renders a little fewer pixels instead. Turning lights
// or post-processing off (as before) changed the look and made every material compile
// its shaders again right when the device was already struggling (a long freeze).
const REDUCED_DPR = 0.75;

const BEAM = { color: "#ffc98a", strength: 0.16 };
const SUN_LENGTH = Math.hypot(...SUN.from);
const SUN_POSITION = SUN.aim.map((v, i) => v + (SUN.from[i] / SUN_LENGTH) * SUN.distance);

export default function HouseScene({ blueprint }) {
  use(loadHouseModel());
  const setDpr = useThree((state) => state.setDpr);

  const { motionBlur, bloom, vignette } = useFilm(blueprint);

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
  const dayRef = useRef(null);
  const appliedRef = useRef({ night: -1, adaptation: 1 });
  useFrame(({ camera }) => {
    motionBlur.camera = camera;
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
        bloom: bloom.intensity,
        vignette: vignette.darkness,
      };
    }
    const day = dayRef.current;
    appliedRef.current = { night, adaptation };

    sun.intensity = blendInto(sun.color, day.sun, NIGHT.sun, night) * adaptation;
    fill.intensity = blendInto(fill.color, day.fill, NIGHT.fill, night);
    beamLook.opacity.value = blendInto(beamLook.color.value, day.beam, NIGHT.beam, night);
    bloom.intensity = mix(day.bloom, NIGHT.bloom, night);
    vignette.darkness = mix(day.vignette, NIGHT.vignette, night);
  });

  return (
    <group position={HOUSE_AT}>
      <PerformanceMonitor
        flipflops={3}
        onDecline={() => setDpr(REDUCED_DPR)}
        onIncline={() => setDpr(1)}
        onFallback={() => setDpr(REDUCED_DPR)}
      />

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
      {/* only for what has no baked light: terrace plants, railing, vines */}
      <ambientLight ref={fillRef} color={"#e8b880"} intensity={0.8} />

      {/* main scene content */}
      <Suspense fallback={null}>
        <HouseModel />
      </Suspense>
    </group>
  );
}
