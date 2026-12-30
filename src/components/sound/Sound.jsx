"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils } from "three";
import { getUi, look, subscribeUi } from "../blueprint/state";
import { facadeUniforms } from "../portfolio3d/daylight/facade";
import { known } from "../portfolio3d/touch";
import { getMusic, hear, heard, houseIsReady, isBassOff, listen, tune } from "./sound";
import { SLACK, createInstrument } from "./createInstrument";
import { createWoofer } from "./createWoofer";
import { createPlayer } from "./melody";
import { inTune } from "./strings";
import { loadBicycle } from "../portfolio3d/loading/sceneLoader";
import { SPEAKER_CONE } from "../portfolio3d/scene/model/houseNodes";

const HELLO = 0.55; // seconds until the tar introduces itself: nobody has to be told that it can be played
const MOVES = 150; // ms: the view drifts too, that alone plays nothing

const isOpen = (kind) => {
  const { open } = getUi();
  return kind === open?.node || kind === open?.with;
};

/** Ties the music to the house: what the visitor hears depends on where they are, and a few things
 *  move to it: the rays around the window, the string lights, the speaker it comes from. The light
 *  in the rooms stays calm. Only uniforms and the few points of one cone change: next to no cost. */
export default function Sound({ effect }) {
  const { scene, camera, size, get } = useThree();
  const instruments = useMemo(() => ["tar", "setar"].map(createInstrument), []);
  const player = useMemo(createPlayer, []);
  const calm = useRef(false);
  const on = useRef(0);
  const hush = useRef(0);
  const woofer = useRef(null);
  const hand = useRef({ mine: null, x: 0, y: 0, haste: 0, pressedAt: 0, held: 0, greeted: false }); // mine: the instrument it is on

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
      return instruments.some(({ kind, reach }) => isOpen(kind) && reach(x, y, camera, size, SLACK.touch + 10) !== null);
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

  const holdHand = (mine) => {
    if (hand.current.mine === mine) return;
    hand.current.mine = mine;
    document.body.style.cursor = mine ? "pointer" : "";
  };

  /** They are open. The hand only keeps the player going: time and notes are its own. */
  function touchStrings(dt) {
    const mind = hand.current;
    const { x, y, touch, movedAt, pressedAt } = look.pointer;
    const now = performance.now();
    // they lie side by side: the hand is on the one it is nearer to, and a hand that plays stays with its own
    let mine = null;
    let best = 2;
    for (const instrument of instruments) {
      let far = instrument.reach(x, y, camera, size, touch ? SLACK.touch : SLACK.mouse);
      if (far === null) continue;
      if (instrument === mind.mine && now - movedAt < 400) far = -1;
      if (far < best) [mine, best] = [instrument, far];
    }
    holdHand(mine);

    const speed = Math.hypot(x - mind.x, y - mind.y) / Math.max(dt, 1e-3) / size.height; // pages per second
    const pressed = pressedAt > mind.pressedAt;
    mind.haste = MathUtils.damp(mind.haste, MathUtils.smoothstep(speed, 0.1, 1.6), 5, dt);
    Object.assign(mind, { x, y, pressedAt, held: mind.held + dt });
    if (!inTune() && mind.held < 5) return;
    if (!mind.greeted && mind.held > HELLO) {
      mind.greeted = true;
      player.keep(instruments[0], 0.3, 1.2); // two bars
    }
    if (mind.held < 0.9) return;
    if (!mine) player.rest();
    else if (pressed || now - movedAt < MOVES) {
      known.add("tar"); // the visitor has found out, the mark around the strings stays away
      player.keep(mine, mind.haste);
    }
  }

  function leaveStrings() {
    holdHand(null);
    if (!hand.current.held) return;
    Object.assign(hand.current, { held: 0, greeted: false, haste: 0 });
    player.stop();
  }

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const { step } = getUi();
    const playing = getMusic().playing;
    const holds = instruments.some(({ kind }) => isOpen(kind));
    if (holds || step === "Art") tune();
    on.current = MathUtils.damp(on.current, playing ? 1 : 0, 3, dt);
    if (on.current < 0.002) on.current = 0;
    hush.current = MathUtils.damp(hush.current, holds ? 1 : 0, 3, dt);
    hear(dt);
    listen(camera, { drawn: look.wave.t, hush: hush.current });
    if (holds) touchStrings(dt);
    else leaveStrings();
    player.play();
    for (const instrument of instruments) instrument.update(dt, state.clock.elapsedTime);

    const dance = calm.current ? 0 : on.current * (1 - hush.current); // nothing moves to what nobody hears
    facadeUniforms.uMusic.value = dance;
    facadeUniforms.uBands.value.set(heard.bands);
    const { bands, bass } = heard;
    const works = isBassOff() ? 0 : dance;
    woofer.current?.(dt, bass, dance, isBassOff());
    effect.uniforms.get("uSound").value.set(10 * bass * works, 8 * bands[5] * dance, 4 * bands[8] * dance);
  });

  return null;
}
