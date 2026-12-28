"use client";

import { use, useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { loadCar, loadEnvironmentMap, loadHouseModel } from "../loading/sceneLoader";
import { daylight } from "../daylight/daylight";
import { createTerrace } from "./outdoor/createTerrace";
import { createSeagulls } from "./outdoor/createSeagulls";

const OUTSIDE = 11; // house z: from in here nobody sees the sky over the roof

// Life around the house: potted palms (instanced copies of the kitchen palm) swaying in the
// wind, a low curb with a railing and string lights on the edges (lit at night), a pool behind
// it, and by day birds in the sky over the roof.
// Mounted next to the house, in world space.
export default function TerraceLife() {
  const { scene: house } = use(loadHouseModel());
  const car = use(loadCar());
  const sky = use(loadEnvironmentMap());
  const terrace = useMemo(() => createTerrace(house, car, sky), [house, car, sky]);
  const gulls = useMemo(() => createSeagulls(), []);

  useEffect(
    () => () => {
      terrace.dispose();
      gulls.dispose();
    },
    [terrace, gulls],
  );

  useFrame((state) => {
    const time = state.clock.elapsedTime;
    terrace.update(state.camera, time, daylight.night, state.gl);
    gulls.update(time, daylight.night, daylight.houseZ > OUTSIDE);
  });

  return (
    <>
      <primitive object={terrace.object} />
      <primitive object={gulls.object} />
    </>
  );
}
