"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { daylight } from "../portfolio3d/daylight/daylight";
import { drawRecord } from "./record";
import { getMusic, heard, subscribeMusic, toggleMusic, waitForClick } from "./sound";

const SIZE = 78; // of the canvas, the same as the clock on the other side
const RADIUS = 34;
const SPEED = 0.12; // turns in a second
const SILENT = { playing: false };

/** Music on or off. The first click anywhere on the page starts it, this is where it can be stopped. */
export default function MusicSwitch() {
  const { playing } = useSyncExternalStore(subscribeMusic, getMusic, () => SILENT);
  const canvasRef = useRef(null);
  const goal = useRef(0);

  useEffect(() => waitForClick(), []);
  useEffect(() => void (goal.current = playing ? 1 : 0), [playing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let last = 0;
    let on = goal.current;
    let turn = 0.1;
    let shown = "";
    const draw = (now) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 30) return; // every second frame is enough for a record this small
      const delta = Math.min((now - last) / 1000, 0.05);
      last = now;
      on += Math.max(-delta * 3.5, Math.min(delta * 3.5, goal.current - on));
      const scale = Math.min(window.devicePixelRatio || 1, 3);
      const still = calm.matches || on === 0;
      const look = `${on.toFixed(3)} ${daylight.night.toFixed(2)} ${scale}`;
      if (still && look === shown) return; // nothing moves: nothing to draw
      shown = look;
      if (canvas.width !== Math.round(SIZE * scale)) canvas.width = canvas.height = Math.round(SIZE * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (!calm.matches) turn += SPEED * on * delta;
      drawRecord(ctx, SIZE, RADIUS, { on, turn, bass: heard.bass, night: daylight.night });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <button type="button" className="bp-light" data-ui data-music role="switch" aria-checked={playing} aria-label="Music" onClick={toggleMusic}>
      <canvas ref={canvasRef} width={SIZE} height={SIZE} aria-hidden="true" />
    </button>
  );
}
