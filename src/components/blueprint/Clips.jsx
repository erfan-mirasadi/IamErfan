"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { clips, loadStills, openVideo, showNextPicture } from "../portfolio3d/scene/model/screens";
import { loadRooms } from "../portfolio3d/loading/sceneLoader";
import { getUi, look, subscribeUi } from "./state";

const NEAR = 7.2; // where on the path the clips start to download: at the far end of the lab
const SECONDS = 1.5; // drawing -> real
const GAP = 0.35; // one screen after the other

/** Plays the project clips while the visitor is in the workshop, and only then. */
export default function Clips() {
  const still = useRef(false);
  const inside = useRef(0); // seconds since the visitor walked in

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    still.current = calm || Boolean(navigator.connection?.saveData);
    // the screens come with the rooms
    loadRooms().then(() => {
      loadStills();
      if (still.current)
        clips.forEach(({ live, texture }) => {
          live?.finish();
          texture.needsUpdate = true;
        });
    });
    const pause = () => clips.forEach(({ video }) => video?.pause());
    // an opened project starts from its first picture, drawn, then real
    let last = getUi().open;
    const stop = subscribeUi(() => {
      const { open } = getUi();
      if (open === last) return;
      last = open;
      const clip = open && clips.get(open.node);
      if (!clip) return;
      clip.shown.value = still.current ? 1 : 0;
      if (clip.video) clip.video.currentTime = 0;
    });
    return () => {
      stop();
      pause();
    };
  }, []);

  useFrame((_, delta) => {
    const { step, open, phase } = getUi();
    const here = phase === "real" && step === "Workshop";
    if (!still.current && look.scroll.at > NEAR) clips.forEach(openVideo);
    inside.current = here ? inside.current + Math.min(delta, 0.1) : 0;
    let i = 0;
    for (const [node, clip] of clips) {
      const turn = i++ * GAP;
      const on = here && (open ? open.node === node : inside.current > turn);
      if (clip.video && on === clip.video.paused) {
        if (on) clip.video.play().catch(() => {}); // not allowed: the still picture stays
        else clip.video.pause();
      }
      if (clip.live && on && !still.current && clip.live.type(Math.min(delta, 0.1))) clip.texture.needsUpdate = true;
      // gone from the room: back to a drawing for the next visit
      if (on) clip.shown.value = still.current ? 1 : Math.min(1, clip.shown.value + delta / SECONDS);
      else if (!here) clip.shown.value = 0;
    }
    showNextPicture();
  });
  return null;
}
