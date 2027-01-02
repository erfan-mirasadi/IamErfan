"use client";

import { Suspense, useCallback, useEffect, useState, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ScrollControls, useScroll } from "@react-three/drei";
import * as THREE from "three";
import { setConsoleFunction } from "three";
import HouseScene from "./scene/HouseScene";
import HouseModel from "./scene/model/HouseModel";
import { HOUSE_AT } from "./place";
import { sharpness } from "./scene/useSharpness";
import TerraceLife from "./scene/TerraceLife";
import DayNightController from "./daylight/DayNightController";
import Blueprint, { useBlueprintEffect } from "../blueprint/Blueprint";
import Clips from "../blueprint/Clips";
import Sound from "../sound/Sound";
import Interface from "../blueprint/Interface";
import { look } from "../blueprint/state";
import { PLACES } from "../blueprint/things";
import { PAGES, placeNow, walkOn } from "./journey";
import { opening, OPENING_END } from "./opening";
import { createPathCamera, poseCamera } from "./cameraPath";
import SmoothKeyboardNavigation from "./SmoothKeyboardNavigation";
import CameraDragOrbit from "./CameraDragOrbit";
import { isTouchDevice } from "./gyroLook";
import SceneWarmup from "./loading/SceneWarmup";
import SceneErrorBoundary from "./loading/SceneErrorBoundary";
import { preloadSceneAssets } from "./loading/sceneLoader";

// Uses the official Three.js setConsoleFunction API.
const suppressedWarnings = [
  "Clock",
  "PCFSoftShadowMap",
  // the loading warm-up just falls back to normal compiling without this extension
  "KHR_parallel_shader_compile",
];
setConsoleFunction((type, message, ...params) => {
  if (
    type === "warn" &&
    typeof message === "string" &&
    suppressedWarnings.some((w) => message.includes(w))
  )
    return;
  console[type](message, ...params);
});

// Asking every shader whether it was made well stops the page until it is: only while developing
const trustShaders = ({ gl }) => {
  gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
};

// Start downloading the model, Draco decoder and environment map as soon as
// this module runs in the browser (before React even renders the Canvas)
preloadSceneAssets();

// Scroll feel: the camera glides to the scroll position in ~0.2s instead of jumping
// with every wheel notch, and never rushes through the house faster than ~3 screens/s
const SCROLL_DAMPING = 0.2;
const SCROLL_MAX_SPEED = 3 / PAGES;
// Under a finger the page already glides by itself. There the camera stays with it: a picture that
// comes later than the hand makes one dizzy
const FINGER_DAMPING = 0.04;
const FINGER_MAX_SPEED = 6 / PAGES;

function followFinger(scroll, delta) {
  const { scrollTop, scrollHeight, clientHeight } = scroll.el;
  const ahead = scrollTop / (scrollHeight - clientHeight) - scroll.offset;
  const most = FINGER_MAX_SPEED * delta;
  scroll.offset += THREE.MathUtils.clamp(ahead * (1 - Math.exp(-delta / FINGER_DAMPING)), -most, most);
}

// takes the camera along its path
function AnimatedScene({ onActiveStepUpdate }) {
  const scroll = useScroll();
  const [inHand] = useState(isTouchDevice);
  const currentActiveStepRef = useRef("intro");
  const lastPositionRef = useRef(-1);
  useFrame(({ camera }, delta) => {
    if (inHand && look.scroll.goal === null) followFinger(scroll, Math.min(delta, 0.1)); // not on a trip from the map
    walkOn(scroll.offset, Math.min(delta, 0.1));
    const position = placeNow(scroll.offset);
    // the scroll stands still most of the time: nothing to recompute then
    if (position === lastPositionRef.current) return;
    lastPositionRef.current = position;
    // until the camera is in the window it follows the opening shot, see opening.js
    opening.place = position;
    poseCamera(camera, Math.max(position, OPENING_END));

    // Find active step
    let newActiveStep = "intro";
    for (let i = PLACES.length - 1; i >= 0; i--) {
      if (position >= PLACES[i].time) {
        newActiveStep = PLACES[i].id;
        break;
      }
    }

    if (newActiveStep !== currentActiveStepRef.current && onActiveStepUpdate) {
      onActiveStepUpdate(newActiveStep);
      currentActiveStepRef.current = newActiveStep;
    }
  });

  return null;
}

export default function PortfolioViewer({ assetBytes }) {
  const [activeStep, setActiveStep] = useState("intro");
  // sceneWarm: shaders compiled + textures uploaded -> start the render loop
  const [sceneWarm, setSceneWarm] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const blueprint = useBlueprintEffect();
  const stage = useRef(null);

  // No WebGL, or only a slow one: the Canvas fails inside a promise, so the error boundary never hears of it
  useEffect(() => {
    const { current } = stage;
    current.addEventListener("webglcontextcreationerror", setLoadError, true);
    return () => current.removeEventListener("webglcontextcreationerror", setLoadError, true);
  }, []);

  const canvasProps = useMemo(
    () => ({
      shadows: { enabled: true, type: THREE.PCFShadowMap },
      camera: createPathCamera(OPENING_END),
      gl: {
        // the canvas only gets the finished picture (scene/film.js): nothing shines through it, nothing is sorted in it
        antialias: false,
        alpha: false,
        depth: false,
        preserveDrawingBuffer: false,
        powerPreference: "high-performance",
        // Drawn by the processor the page freezes for many seconds, and Google's crawler has nothing
        // else. Allowed while developing, for a machine without a graphics card.
        failIfMajorPerformanceCaveat: process.env.NODE_ENV === "production",
      },
    }),
    [],
  );

  const handleSceneWarm = useCallback(() => setSceneWarm(true), []);

  return (
    <>
      {/* The Canvas is mounted once and stays while assets load */}
      <div
        ref={stage}
        style={{
          width: "100%",
          height: "100vh",
          position: "relative",
        }}
      >
        <SceneErrorBoundary onError={setLoadError}>
          {/* gone after an error: a second try would get the slow context that the first one refused */}
          {!loadError && (
            <Canvas
              {...canvasProps}
              dpr={sharpness.now} // see useSharpness in HouseScene
              // nothing is drawn while loading, rendering starts after the warm-up
              frameloop={sceneWarm ? "always" : "never"}
              onCreated={trustShaders}
            >
              <ScrollControls
                pages={PAGES}
                damping={SCROLL_DAMPING}
                maxSpeed={SCROLL_MAX_SPEED}
              >
                <HouseScene blueprint={blueprint} />
                <Suspense fallback={null}>
                  <group position={HOUSE_AT}>
                    <HouseModel />
                  </group>
                  {/* before SceneWarmup, so their shaders are compiled behind the loader */}
                  <DayNightController />
                  <TerraceLife />
                  <AnimatedScene onActiveStepUpdate={setActiveStep} />
                  <SmoothKeyboardNavigation />
                  <CameraDragOrbit />
                  <Blueprint effect={blueprint} />
                  <Clips />
                  <Sound effect={blueprint} />
                  <SceneWarmup onWarm={handleSceneWarm} />
                </Suspense>
              </ScrollControls>
            </Canvas>
          )}
        </SceneErrorBoundary>

        <Interface activeStep={activeStep} failed={Boolean(loadError)} sizes={assetBytes} />
      </div>
    </>
  );
}
