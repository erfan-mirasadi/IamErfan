"use client";

import { Suspense, use, useCallback, useLayoutEffect, useState, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ScrollControls, useScroll } from "@react-three/drei";
import * as THREE from "three";
import { setConsoleFunction } from "three";
import HouseScene from "./scene/HouseScene";
import TerraceLife from "./scene/TerraceLife";
import DayNightController from "./daylight/DayNightController";
import { getProject } from "@theatre/core";
import { SheetProvider, PerspectiveCamera } from "@theatre/r3f";
import animationState from "../../lib/Portfolio.theatre-project-state.json";
import Blueprint, { useBlueprintEffect } from "../blueprint/Blueprint";
import Clips from "../blueprint/Clips";
import Sound from "../sound/Sound";
import Interface from "../blueprint/Interface";
import { PLACES } from "../blueprint/things";
import { PAGES, placeAt } from "./journey";
import { opening, OPENING_END } from "./opening";
import SmoothKeyboardNavigation from "./SmoothKeyboardNavigation";
import CameraDragOrbit from "./CameraDragOrbit";
import SceneWarmup from "./loading/SceneWarmup";
import SceneErrorBoundary from "./loading/SceneErrorBoundary";
import {
  loadEnvironmentMap,
  preloadSceneAssets,
} from "./loading/sceneLoader";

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

// Start downloading the model, Draco decoder and environment map as soon as
// this module runs in the browser (before React even renders the Canvas)
preloadSceneAssets();

// Initialize Theatre.js project and sheet
const project = getProject("Portfolio", { state: animationState });
const sheet = project.sheet("Scene");

// Scroll feel: the camera glides to the scroll position in ~0.2s instead of jumping
// with every wheel notch, and never rushes through the house faster than ~3 screens/s
const SCROLL_DAMPING = 0.2;
const SCROLL_MAX_SPEED = 3 / PAGES;

// drives the module-level `sheet` (the same one SheetProvider hands to the camera)
function AnimatedScene({ onActiveStepUpdate }) {
  const scroll = useScroll();
  const currentActiveStepRef = useRef("intro");
  const lastPositionRef = useRef(-1);
  // self-hosted "sunset" HDR (null if it failed, the scene still works without it)
  const envMap = use(loadEnvironmentMap());
  const scene = useThree((state) => state.scene);
  useLayoutEffect(() => {
    scene.background = scene.environment = envMap;
  }, [scene, envMap]);

  useFrame(() => {
    if (!sheet) return;
    const position = placeAt(scroll.offset);
    // the scroll stands still most of the time: nothing to recompute then
    if (position === lastPositionRef.current) return;
    lastPositionRef.current = position;
    // until the camera is in the window it follows the opening shot, see opening.js
    opening.place = position;
    sheet.sequence.position = Math.max(position, OPENING_END);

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

  return <PerspectiveCamera theatreKey="Camera" makeDefault />;
}

export default function PortfolioViewer({ assetBytes }) {
  const [activeStep, setActiveStep] = useState("intro");
  // sceneWarm: shaders compiled + textures uploaded -> start the render loop
  // sceneReady: first frames are drawn behind the loader -> loader can leave
  const [sceneWarm, setSceneWarm] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const blueprint = useBlueprintEffect();

  const canvasProps = useMemo(
    () => ({
      shadows: { enabled: true, type: THREE.PCFShadowMap },
      dpr: [1, 1],
      gl: {
        antialias: false,
        preserveDrawingBuffer: false,
        powerPreference: "high-performance",
      },
    }),
    [],
  );

  const handleSceneWarm = useCallback(() => setSceneWarm(true), []);
  const handleSceneReady = useCallback(() => setSceneReady(true), []);

  return (
    <>
      {/* The Canvas is mounted once and never unmounted while assets load */}
      <div
        style={{
          width: "100%",
          height: "100vh",
          position: "relative",
        }}
      >
        <SceneErrorBoundary onError={setLoadError}>
          <Canvas
            {...canvasProps}
            // nothing is drawn while loading, rendering starts after the warm-up
            frameloop={sceneWarm ? "always" : "never"}
          >
            {/* lower resolution on slow devices: see PerformanceMonitor in HouseScene */}
            <ScrollControls
              pages={PAGES}
              damping={SCROLL_DAMPING}
              maxSpeed={SCROLL_MAX_SPEED}
            >
              <SheetProvider sheet={sheet}>
                <Suspense fallback={null}>
                  <HouseScene blueprint={blueprint} />
                  {/* before SceneWarmup, so their shaders are compiled behind the loader */}
                  <DayNightController />
                  <TerraceLife />
                  <AnimatedScene onActiveStepUpdate={setActiveStep} />
                  <SmoothKeyboardNavigation />
                  <CameraDragOrbit />
                  <Blueprint effect={blueprint} />
                  <Clips />
                  <Sound effect={blueprint} />
                  <SceneWarmup
                    onWarm={handleSceneWarm}
                    onReady={handleSceneReady}
                  />
                </Suspense>
              </SheetProvider>
            </ScrollControls>
          </Canvas>
        </SceneErrorBoundary>

        <Interface activeStep={activeStep} ready={sceneReady} failed={Boolean(loadError)} sizes={assetBytes} />
      </div>
    </>
  );
}
