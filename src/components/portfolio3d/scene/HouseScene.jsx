"use client";

import { Suspense, use, useCallback, useEffect, useMemo, useRef } from "react";
import { Object3D } from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Center, PerformanceMonitor } from "@react-three/drei";
import {
  EffectComposer,
  Bloom,
  HueSaturation,
  Noise,
  ToneMapping,
  Vignette,
} from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";

import HouseModel from "./model/HouseModel";
import { MotionBlurEffect } from "./MotionBlurEffect";
import { loadHouseModel } from "../loading/sceneLoader";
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

// One broken pixel (infinite: the sun exactly on polished metal, or not a number) is spread
// over the whole screen by the bloom blur and turns everything black. It stops here.
function keepBloomSane(material) {
  const read = "vec4 texel=texture2D(inputBuffer,vUv);";
  if (!material.fragmentShader.includes(read)) return;
  material.fragmentShader = material.fragmentShader.replace(
    read,
    `${read}texel.rgb=mix(vec3(0.0),min(texel.rgb,vec3(1000.0)),greaterThanEqual(texel.rgb,vec3(0.0)));`,
  );
  material.needsUpdate = true;
}

export default function HouseScene({ blueprint }) {
  // Wait for the model BEFORE mounting <Center>: it measures its bounds only once,
  // and the Theatre camera keyframes were made with the house inside those bounds.
  use(loadHouseModel());
  const setDpr = useThree((state) => state.setDpr);

  // the composer only resizes its buffers when the canvas size changes: without this
  // a lower DPR shrank just the final copy, the scene itself still rendered full size
  const composerRef = useRef(null);
  const dpr = useThree((state) => state.viewport.dpr);
  const size = useThree((state) => state.size);
  useEffect(() => {
    composerRef.current?.setSize(size.width, size.height);
  }, [dpr, size]);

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
  const bloomRef = useRef(null);
  const vignetteRef = useRef(null);
  const dayRef = useRef(null);
  const motionBlur = useMemo(() => new MotionBlurEffect(), []);
  const appliedRef = useRef({ night: -1, adaptation: 1 });
  // callback refs: the effect wrappers JSON.stringify their props (a ref object would
  // end up holding the effect itself, which can't be stringified)
  const setBloom = useCallback((effect) => {
    bloomRef.current = effect;
    if (effect) keepBloomSane(effect.luminancePass.fullscreenMaterial);
  }, []);
  const setVignette = useCallback((effect) => {
    vignetteRef.current = effect;
  }, []);

  // One and the same element forever: a new one makes the composer build and compile all its
  // passes again. That was a hitch at every resolution change, and a crash (black for good)
  // when it happened while the browser had taken the graphics card away for a moment.
  const effects = useMemo(
    () => (
      <EffectComposer ref={composerRef} multisampling={4} disableNormalPass>
        <primitive object={motionBlur} />
        <Bloom ref={setBloom} intensity={0.25} />
        {/* film-like: bright things roll off softly instead of clipping to flat white */}
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <HueSaturation saturation={0.14} />
        <Noise opacity={0.04} />
        <Vignette ref={setVignette} eskil={false} offset={0.1} darkness={0.9} />
        {/* last, so the drawing keeps its exact colour */}
        <primitive object={blueprint} />
      </EffectComposer>
    ),
    [blueprint, motionBlur, setBloom, setVignette],
  );

  useFrame(({ camera }) => {
    motionBlur.camera = camera;
    const { night, houseZ } = daylight;
    const adaptation = adapted(houseZ, ADAPT.sun);
    if (night === appliedRef.current.night && adaptation === appliedRef.current.adaptation) return;
    const sun = sunRef.current;
    const fill = fillRef.current;
    const bloom = bloomRef.current;
    const vignette = vignetteRef.current;
    if (!sun || !fill || !bloom || !vignette) return;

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
    <Center>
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
      {/* Never drawn. A white ball used to stand here as the sun, and <Center> still needs it:
          the camera path was made with the ball inside the bounds of the house. */}
      <mesh visible={false} position={[-3.8, 2, 14]}>
        <sphereGeometry args={[2, 32, 32]} />
      </mesh>
      {/* only for what has no baked light: terrace plants, railing, vines */}
      <ambientLight ref={fillRef} color={"#e8b880"} intensity={0.8} />

      {/* main scene content */}
      <Suspense fallback={null}>
        <HouseModel />

        {/* multisampling: smooth edges, paid for by the lights and the refraction pass that are gone */}
        {effects}
      </Suspense>
    </Center>
  );
}
