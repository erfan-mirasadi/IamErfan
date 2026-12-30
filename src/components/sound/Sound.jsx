"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils } from "three";
import { getUi, look, subscribeUi } from "../blueprint/state";
import { facadeUniforms } from "../portfolio3d/daylight/facade";
import { known } from "../portfolio3d/touch";
import { getMusic, hear, heard, houseIsReady, isBassOff, listen, perform, tune } from "./sound";
import { rewind } from "./pieces";
import { SLACK, createInstrument } from "./createInstrument";
import { createWoofer } from "./createWoofer";
import { loadBicycle } from "../portfolio3d/loading/sceneLoader";
import { SPEAKER_CONE } from "../portfolio3d/scene/model/houseNodes";

const isOpen = (kind) => {
  const { open } = getUi();
  return kind === open?.node || kind === open?.with;
};

const SITS = 900; // ms until the visitor has sat down in front of the instruments
const LINGERS = 700; // ms an instrument goes on after the hand has left it
const BY_ITSELF = 0.8; // how loud the tar is then, a hand on it makes it 1

/** Ties the music to the house: what the visitor hears depends on where they are, and a few things
 *  move to it: the rays around the window, the string lights, the speaker it comes from. The light
 *  in the rooms stays calm. Only uniforms and the few points of one cone change: next to no cost. */
export default function Sound({ effect }) {
  const { scene, camera, size, get } = useThree();
  const instruments = useMemo(() => ["tar", "setar"].map((kind) => ({ kind, ...createInstrument(kind) })), []);
  const calm = useRef(false);
  const on = useRef(0);
  const hush = useRef(0);
  const woofer = useRef(null);
  const hand = useRef(null); // the instrument it is on
  // who plays. from: a hand that has moved since then counts, left: when it left, ends: how often the tar had been played through
  const player = useRef({ kind: null, greets: false, from: 0, left: 0, ends: {} });

  // the tar comes last, with the bicycle: the strings join them before the shaders are compiled (Rooms.jsx)
  useLayoutEffect(() => {
    let left = false;
    loadBicycle().then((late) => {
      if (left) return;
      const cone = (late ?? scene).getObjectByName(SPEAKER_CONE);
      if (cone) woofer.current ??= createWoofer(cone);
      for (const { kind, object } of instruments) (late?.getObjectByName(kind) ?? scene.getObjectByName(kind))?.add(object);
    });
    // a click beside an instrument leaves the story, one on it does not, nor one that just missed it
    look.onStrings = (x, y) => {
      const { camera, size } = get();
      return instruments.some(({ kind, spotOf }) => isOpen(kind) && spotOf(x, y, camera, size, SLACK.touch + 10));
    };
    return () => {
      left = true;
      look.onStrings = () => false;
      for (const { object, dispose } of instruments) {
        object.removeFromParent();
        dispose();
      }
    };
  }, [scene, instruments, get]);

  // the music may only load once the house has: it never makes anybody wait
  useEffect(() => {
    calm.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const check = () => getUi().phase === "real" && houseIsReady();
    check();
    return subscribeUi(check);
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const { step } = getUi();
    const playing = getMusic().playing;
    const holds = instruments.some(({ kind }) => isOpen(kind));
    const now = performance.now();
    const me = player.current;
    if (holds || step === "Art") tune();
    on.current = MathUtils.damp(on.current, playing ? 1 : 0, 3, dt);
    if (on.current < 0.002) on.current = 0;
    // two melodies at once are none: the music steps back, and is silent while one of them plays
    hush.current = MathUtils.damp(hush.current, holds ? (me.kind ? 1 : 0.75) : 0, 3, dt);
    hear(dt);
    listen(camera, { drawn: look.wave.t, hush: hush.current });
    // they lie side by side: the hand is on the one it is nearer to, and a hand that plays stays with its own
    const { x, y, touch, movedAt, pressedAt } = look.pointer;
    let [mine, spot] = [null, null];
    if (holds) {
      const plays = now - movedAt < 400;
      for (const instrument of instruments) {
        const here = instrument.spotOf(x, y, camera, size, touch ? SLACK.touch : SLACK.mouse);
        if (here && plays && instrument === hand.current) here.far = -1;
        if (here && here.far < (spot?.far ?? 2)) [mine, spot] = [instrument, here];
      }
    }
    // the tar begins by itself, once. From then on the one plays that the hand is on, each piece to its end
    if (!holds) Object.assign(me, { kind: null, from: 0 });
    else if (!me.from) {
      Object.assign(me, { greets: true, from: now + SITS });
      for (const { kind } of instruments) rewind(kind);
    } else if (now > me.from || me.kind) {
      if (mine && Math.max(movedAt, pressedAt) > me.from) {
        Object.assign(me, { kind: mine.kind, greets: false, left: now });
        known.add("tar"); // the visitor has found out, the mark around the strings stays away
      } else if (me.greets) me.kind = "tar";
      else if (!mine && now - me.left > LINGERS) me.kind = null;
    }
    for (const { kind, update } of instruments) {
      const ends = perform(kind, me.kind !== kind ? 0 : me.greets ? BY_ITSELF : 1);
      if (me.kind === kind && ends > (me.ends[kind] ?? 0)) Object.assign(me, { kind: null, greets: false, from: now });
      me.ends[kind] = Math.max(ends, 0);
      update(dt, state.clock.elapsedTime);
    }
    if (hand.current !== mine) {
      hand.current = mine;
      document.body.style.cursor = mine ? "pointer" : "";
    }

    const dance = calm.current ? 0 : on.current * (1 - hush.current); // nothing moves to a music that nobody hears
    facadeUniforms.uMusic.value = dance;
    facadeUniforms.uBands.value.set(heard.bands);
    const { bands, bass } = heard;
    const works = isBassOff() ? 0 : dance;
    woofer.current?.(dt, heard.woofer, dance, isBassOff());
    effect.uniforms.get("uSound").value.set(10 * bass * works, 8 * bands[5] * dance, 4 * bands[8] * dance);
  });

  return null;
}
