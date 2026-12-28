"use client";

import { use, useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { loadHouseModel } from "../loading/sceneLoader";
import { createDaylightRig } from "./createDaylightRig";

// The night sky + the scene-wide part of day/night (see createDaylightRig).
// Mounted next to the house (world space), before SceneWarmup so it is compiled early.
export default function DayNightController() {
  const gl = useThree((state) => state.gl);
  const house = use(loadHouseModel());
  const rig = useMemo(() => createDaylightRig(gl, house), [gl, house]);

  useEffect(() => () => rig.dispose(), [rig]);

  useFrame((state, delta) => rig.update(state, delta));

  return <primitive object={rig.object} />;
}
