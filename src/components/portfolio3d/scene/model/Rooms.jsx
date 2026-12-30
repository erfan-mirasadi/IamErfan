"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { prepareThings } from "../../../blueprint/Blueprint";
import { takeNew } from "../../../blueprint/takeApart";
import { openTheRooms } from "../../journey";
import { depthSlowly, dropShade, loadBicycle, loadingProgress, loadRooms } from "../../loading/sceneLoader";
import { mergeSlowly } from "../../loading/mergeStaticMeshes";
import { createRehearsal } from "../../loading/rehearse";
import { compileQuietly } from "../../loading/SceneWarmup";
import { castShadows } from "./castShadows";
import { KEEP_SEPARATE } from "./houseNodes";

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const WORK = 3; // milliseconds a frame can spare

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
      const rehearsal = createRehearsal(gl, scene, camera);

      // shaders first, so no frame has to wait for them. Until it is shown, a part stands in the
      // house already, but nobody sees it
      const prepare = async (part) => {
        castShadows(part);
        prepareThings(part);
        await compileQuietly(gl, part, camera, scene);
        part.traverse((object) => object.isMesh && rehearsal.hide(object));
        house.parent.add(part);
      };
      // work that pauses: as much of it as a frame can spare. True if nobody is here any more
      const slowly = async (work, whenDone) => {
        await nextFrame();
        let since = performance.now();
        for (const done of work) {
          if (done) {
            rehearsal.hide(done.mesh);
            house.parent.add(done.mesh);
            rehearsal.play([done.mesh]);
            whenDone(done);
          }
          if (!done && performance.now() - since < WORK) continue;
          await nextFrame();
          if (isGone()) return true;
          since = performance.now();
        }
      };
      const rehearse = async (part) => {
        const meshes = [];
        part.traverse((object) => object.isMesh && meshes.push(object));
        for (const some of rehearsal.inParts(meshes)) {
          await nextFrame();
          if (isGone()) return true;
          rehearsal.play(some);
        }
        return meshes;
      };

      const rooms = await loadRooms();
      if (isGone()) return;
      const merged = mergeSlowly(house, KEEP_SEPARATE, rooms);
      merged.next(); // finds out what belongs together while everything can still be seen
      await prepare(rooms);
      if (isGone()) return;
      const swapped = await slowly(merged, ({ mesh, swap }) => {
        swap();
        rehearsal.show(mesh);
      });
      if (swapped === true) return;
      const things = await rehearse(rooms);
      if (things === true) return;
      let depth;
      things.forEach(rehearsal.show);
      house.parent.remove(rooms);
      if ((await slowly(depthSlowly(house, rooms), (done) => (depth = done))) === true) return;
      await nextFrame();
      if (isGone()) return;
      // and all of it at once
      dropShade(house);
      for (const thing of [...rooms.children]) house.add(thing);
      depth.swap();
      rehearsal.show(depth.mesh);
      gl.shadowMap.needsUpdate = true; // drawn once, so the new shadows have to be asked for
      loadingProgress.rooms = 1;
      openTheRooms();
      takeNew();

      const bicycle = await loadBicycle();
      if (!bicycle || isGone()) return;
      await prepare(bicycle);
      if (isGone()) return;
      const wheels = await rehearse(bicycle);
      if (wheels === true) return;
      await nextFrame();
      wheels.forEach(rehearsal.show);
      house.add(bicycle);
      takeNew();
      gl.shadowMap.needsUpdate = true;
      rehearsal.end();
    })();
    return () => {
      left = true;
    };
  }, [get, house]);

  return null;
}
