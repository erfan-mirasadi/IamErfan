"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { prepareThings } from "../../../blueprint/Blueprint";
import { loadBicycle } from "../../loading/sceneLoader";
import { compileQuietly } from "../../loading/SceneWarmup";
import { castShadows } from "./castShadows";

/** Rolls the bicycle into the house while the visitor still stands at the gate. */
export default function Bicycle({ house }) {
  const get = useThree((state) => state.get);

  useEffect(() => {
    let left = false;
    (async () => {
      const bicycle = await loadBicycle();
      if (!bicycle || left) return;
      const { gl, scene, camera } = get();
      castShadows(bicycle);
      prepareThings(bicycle);
      // shaders first, so no frame has to wait for them
      await compileQuietly(gl, bicycle, camera, scene);
      if (left) return;
      house.add(bicycle);
      gl.shadowMap.needsUpdate = true; // drawn once, so its shadow has to be asked for
    })();
    return () => {
      left = true;
    };
  }, [get, house]);

  return null;
}
