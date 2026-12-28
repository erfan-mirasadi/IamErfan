"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils } from "three";
import { getUi, look, subscribeUi } from "../blueprint/state";
import { facadeUniforms } from "../portfolio3d/daylight/facade";
import { swellLamps } from "../portfolio3d/daylight/bakedLight";
import { daylight } from "../portfolio3d/daylight/daylight";
import { getMusic, hear, heard, houseIsReady, listen, tune } from "./sound";
import { createInstrument } from "./createInstrument";
import { loadRooms } from "../portfolio3d/loading/sceneLoader";

/** Ties the music to the house: what the visitor hears depends on where they are, and the house
 *  moves to it. Only uniforms change, so it costs next to nothing. */
export default function Sound({ effect }) {
  const { scene, camera, size } = useThree();
  const instruments = useMemo(() => ["setar", "tar"].map((kind) => ({ kind, ...createInstrument(kind) })), []);
  const calm = useRef(false);
  const on = useRef(0);
  const hush = useRef(0);

  // The setar comes with the rooms, before their shaders are compiled (Rooms.jsx). The tar comes
  // even later, its strings join it when it is opened: they share their shader with these.
  useLayoutEffect(() => {
    let left = false;
    loadRooms().then((rooms) => {
      if (!left) (rooms.getObjectByName("setar") ?? scene.getObjectByName("setar"))?.add(instruments[0].object);
    });
    return () => {
      left = true;
      for (const { object, dispose } of instruments) {
        object.removeFromParent();
        dispose();
      }
    };
  }, [scene, instruments]);

  // the music may only load once the house has: it never makes anybody wait
  useEffect(() => {
    calm.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const check = () => getUi().phase === "real" && houseIsReady();
    check();
    return subscribeUi(check);
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const { open, step } = getUi();
    const playing = getMusic().playing;
    const held = instruments.filter(({ kind }) => kind === open?.node || kind === open?.with);
    for (const { kind, object } of held) if (!object.parent) scene.getObjectByName(kind)?.add(object);
    if (held.length || step === "Art") tune();
    on.current = MathUtils.damp(on.current, playing ? 1 : 0, 3, dt);
    if (on.current < 0.002) on.current = 0;
    hush.current = MathUtils.damp(hush.current, held.length ? 1 : 0, 3, dt);
    hear(dt);
    listen(camera, { drawn: look.wave.t, hush: hush.current });
    for (const instrument of instruments) instrument.update(dt, state.clock.elapsedTime, held.includes(instrument), camera, size);

    const dance = calm.current ? 0 : on.current;
    facadeUniforms.uMusic.value = dance;
    facadeUniforms.uBands.value.set(heard.bands);
    const { bands, bass } = heard;
    effect.uniforms.get("uSound").value.set(10 * bass, 8 * bands[5], 4 * bands[8]).multiplyScalar(dance);
    swellLamps(1 + (bass - 0.35) * MathUtils.lerp(0.14, 0.34, daylight.night) * dance);
  });

  return null;
}
