"use client";

import { use, useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { loadHouseModel } from "../../loading/sceneLoader";
import { createGateView } from "../../loading/gateView";
import { castShadows } from "./castShadows";
import Bicycle from "./Bicycle";

// the model is preloaded (with download progress) in loading/sceneLoader.js
export default function HouseModel({ onLoad, ...props }) {
  const { scene } = use(loadHouseModel());
  const world = useThree((state) => state.scene);
  const loadedRef = useRef(false);

  useLayoutEffect(() => {
    if (!scene || loadedRef.current) return;
    loadedRef.current = true;
    castShadows(scene);
    // trigger ready callback when model is fully processed
    if (onLoad) {
      onLoad();
    }
    // console.log("[Model] ✅ main.glb loaded & optimized");
  }, [scene, onLoad]);

  // from the terrace only what the round window shows is drawn
  useLayoutEffect(() => {
    world.onBeforeRender = createGateView(scene);
    return () => {
      world.onBeforeRender = () => {};
    };
  }, [world, scene]);

  return (
    <>
      <primitive object={scene} {...props} />
      <Bicycle house={scene} />
    </>
  );
}
