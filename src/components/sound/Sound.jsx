"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils } from "three";
import { getUi, look, subscribeUi } from "../blueprint/state";
import { facadeUniforms } from "../portfolio3d/daylight/facade";
import { getMusic, hear, heard, houseIsReady, listen, tune } from "./sound";
import { createInstrument } from "./createInstrument";
import { loadBicycle } from "../portfolio3d/loading/sceneLoader";
import { SPEAKER_CONE } from "../portfolio3d/scene/model/houseNodes";

const STROKE = 0.2; // how much deeper and flatter the cone of the speaker gets, 1 = all of its depth

/** Ties the music to the house: what the visitor hears depends on where they are, and a few things
 *  move to it: the rays around the window, the string lights, the speaker it comes from. The light
 *  in the rooms stays calm. Only uniforms change, so it costs next to nothing. */
export default function Sound({ effect }) {
  const { scene, camera, size } = useThree();
  const instruments = useMemo(() => ["tar"].map((kind) => ({ kind, ...createInstrument(kind) })), []);
  const calm = useRef(false);
  const on = useRef(0);
  const hush = useRef(0);
  const cone = useRef(null);

  // the tar comes last, with the bicycle: its strings join it before the shaders are compiled (Rooms.jsx)
  useLayoutEffect(() => {
    let left = false;
    loadBicycle().then((late) => {
      if (left) return;
      cone.current = (late ?? scene).getObjectByName(SPEAKER_CONE);
      for (const { kind, object } of instruments) (late?.getObjectByName(kind) ?? scene.getObjectByName(kind))?.add(object);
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
    // its zero is in the plane of the edge: the edge stays, the middle swings the furthest
    if (cone.current) cone.current.scale.z = 1 + STROKE * (0.45 - bass) * dance;
    effect.uniforms.get("uSound").value.set(10 * bass, 8 * bands[5], 4 * bands[8]).multiplyScalar(dance);
  });

  return null;
}
