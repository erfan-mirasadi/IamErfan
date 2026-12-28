"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { prepareThings } from "../../../blueprint/Blueprint";
import { openTheRooms } from "../../journey";
import { drawDepthFirst, dropShade, loadBicycle, loadingProgress, loadRooms } from "../../loading/sceneLoader";
import { planMerge } from "../../loading/mergeStaticMeshes";
import { compileQuietly } from "../../loading/SceneWarmup";
import { castShadows } from "./castShadows";
import { KEEP_SEPARATE } from "./houseNodes";

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Builds the rooms into the house while the visitor looks around in the yard, a little in every
 * frame so none of them stops. Then the way through the window is free, and the bicycle rolls in.
 */
export default function Rooms({ house }) {
  const get = useThree((state) => state.get);

  useEffect(() => {
    let left = false;
    const isGone = () => left;
    (async () => {
      const { gl, scene, camera } = get();
      // shaders first, so no frame has to wait for them
      const prepare = async (part) => {
        castShadows(part);
        prepareThings(part);
        await compileQuietly(gl, part, camera, scene);
      };
      const rooms = await loadRooms();
      if (isGone()) return;
      await prepare(rooms);
      for (const step of planMerge(house, KEEP_SEPARATE, rooms)) {
        await nextFrame();
        if (isGone()) return;
        step();
      }
      await nextFrame();
      if (isGone()) return;
      dropShade(house);
      for (const thing of [...rooms.children]) house.add(thing);
      drawDepthFirst(house);
      gl.shadowMap.needsUpdate = true; // drawn once, so the new shadows have to be asked for
      loadingProgress.rooms = 1;
      openTheRooms();

      const bicycle = await loadBicycle();
      if (!bicycle || isGone()) return;
      await prepare(bicycle);
      if (isGone()) return;
      house.add(bicycle);
      gl.shadowMap.needsUpdate = true;
    })();
    return () => {
      left = true;
    };
  }, [get, house]);

  return null;
}
