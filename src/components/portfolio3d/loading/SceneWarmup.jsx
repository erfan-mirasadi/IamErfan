"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { getUi } from "../../blueprint/state";
import { earlyShaders, earlyStart, makeShaders } from "./earlyStart";
import { loadingProgress } from "./sceneLoader";
import { showNextPictures } from "./pictures";
import { createRehearsal } from "./rehearse";

const WARMUP_TIMEOUT = 15000; // a slow driver must never keep the loader up forever
const TEXTURES_PER_FRAME = 32; // tiny ones, the real pictures come later (pictures.js)
const FRAMES_BEFORE_REVEAL = 3;
const AT_ONCE = 4; // things drawn for the first time together
const AT_A_TIME = 8; // milliseconds of that before the page gets its turn
// The only refractive surfaces are fully frosted (roughness 1), so the copy of the
// scene they blur can be half size: same picture, a quarter of the pixels to draw.
const TRANSMISSION_SCALE = 0.5;

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function collectTextures(scene) {
  const textures = new Set();
  if (scene.background?.isTexture) textures.add(scene.background);
  scene.traverse((object) => {
    if (!object.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value?.isTexture) textures.add(value);
      }
    }
  });
  return [...textures];
}

/** Makes the shaders of `object`. Whatever happens, it goes on after a while. */
export function compileQuietly(gl, object, camera, scene = null) {
  const making = makeShaders(gl, object, camera, scene).catch((error) => console.warn("[Loader] shader warm-up skipped", error));
  return Promise.race([making, delay(WARMUP_TIMEOUT)]);
}

/**
 * Draws everything once, each thing as soon as its shader is made. The graphics card puts the two
 * together then, one after the other, and that takes as long as making the shaders: now it does both
 * at the same time.
 */
async function drawAsTheyCome(gl, scene, camera, isGone) {
  const rehearsal = createRehearsal(gl, scene, camera);
  const waiting = [];
  scene.traverse((object) => (object.isMesh || object.isLine || object.isPoints) && waiting.push(object));
  const isReady = ({ material }) => [material].flat().every((one) => gl.properties.get(one).currentProgram?.isReady());
  let since = performance.now();
  const end = since + WARMUP_TIMEOUT;
  while (waiting.length && since < end && !isGone()) {
    const next = waiting.filter(isReady).slice(0, AT_ONCE);
    if (next.length) rehearsal.play(next);
    for (const thing of next) waiting.splice(waiting.indexOf(thing), 1);
    if (next.length && performance.now() - since < AT_A_TIME) continue;
    await delay(next.length ? 0 : 10);
    since = performance.now();
  }
  rehearsal.end();
}

/**
 * Runs once the shape of the house is there, while the Loader still covers the canvas:
 * 1. compiles every shader (in parallel where KHR_parallel_shader_compile exists)
 * 2. uploads the small stand-ins of all textures to the GPU
 * 3. starts the render loop (onWarm) and says that the house can open (loadingProgress.ready) only
 *    after real frames were drawn, never a black canvas or a frozen first frame
 * 4. hands the real pictures to the GPU as they arrive, a few per frame
 */
export default function SceneWarmup({ onWarm }) {
  const get = useThree((state) => state.get);
  const framesRef = useRef(-1); // -1 = still warming up

  useEffect(() => {
    let cancelled = false;
    framesRef.current = -1;

    (async () => {
      const { gl, scene, camera } = get();

      // Nothing that casts a shadow ever moves, so the sun's shadow map is drawn
      // once on the first frame instead of every frame (it was ~480 draw calls).
      gl.shadowMap.autoUpdate = false;
      gl.shadowMap.needsUpdate = true;
      gl.transmissionResolutionScale = TRANSMISSION_SCALE;

      // 1) all shaders, most of them are asked for already (earlyStart.js)
      await Promise.race([earlyStart(), delay(WARMUP_TIMEOUT)]);
      if (cancelled) return;
      const shaders = compileQuietly(gl, scene, camera);
      await drawAsTheyCome(gl, scene, camera, () => cancelled);
      await shaders;
      await Promise.race([earlyShaders(), delay(WARMUP_TIMEOUT)]);
      if (cancelled) return;
      loadingProgress.warmup = 0.1;

      // 2) upload textures now, so rooms deeper in the house don't stutter on first view
      const textures = collectTextures(scene);
      for (let i = 0; i < textures.length; i++) {
        if (cancelled) return;
        try {
          gl.initTexture(textures[i]);
        } catch {
          // falls back to uploading on first render
        }
        loadingProgress.warmup = 0.1 + 0.9 * ((i + 1) / textures.length);
        if ((i + 1) % TEXTURES_PER_FRAME === 0) await nextFrame();
      }
      if (cancelled) return;

      // 3) start rendering, useFrame below reveals after a few drawn frames
      loadingProgress.warmup = 1;
      framesRef.current = 0;
      onWarm?.();
    })();

    return () => {
      cancelled = true;
    };
  }, [get, onWarm]);

  // a lost + restored WebGL context comes back with empty shadow maps
  useEffect(() => {
    const canvas = get().gl.domElement;
    const redrawShadows = () => {
      get().gl.shadowMap.needsUpdate = true;
    };
    canvas.addEventListener("webglcontextrestored", redrawShadows);
    return () => canvas.removeEventListener("webglcontextrestored", redrawShadows);
  }, [get]);

  useFrame(({ gl }) => {
    if (framesRef.current < 0) return;
    showNextPictures(gl, getUi().phase);
    if (framesRef.current >= FRAMES_BEFORE_REVEAL) return;
    framesRef.current += 1;
    if (framesRef.current === FRAMES_BEFORE_REVEAL) {
      loadingProgress.ready = true;
      earlyShaders().then((stage) => stage?.traverse(({ material }) => material?.dispose())); // the real things hold them now
    }
  });

  return null;
}
