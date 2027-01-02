"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { RADIUS, SIZE } from "../blueprint/light";
import { daylight } from "../portfolio3d/daylight/daylight";
import { createRecord } from "./record";
import { getMusic, heard, subscribeMusic, toggleMusic, waitForClick } from "./sound";

const SPEED = 0.12; // turns in a second
const SILENT = { playing: false };

/**
 * Music on or off. The first click anywhere on the page starts it, this is where it can be stopped. Under
 * the pointer the grooves of the record swing to what it plays.
 */
export default function MusicSwitch() {
  const { playing } = useSyncExternalStore(subscribeMusic, getMusic, () => SILENT);
  const canvasRef = useRef(null);
  const goal = useRef(0);
  const near = useRef(false); // the pointer is on it

  useEffect(() => waitForClick(), []);
  useEffect(() => void (goal.current = playing ? 1 : 0), [playing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const drawRecord = createRecord(SIZE, RADIUS);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let last = 0;
    let on = goal.current;
    let turn = 0.1;
    let stir = 0;
    let shown = "";
    const draw = (now) => {
      frame = requestAnimationFrame(draw);
      if (now - last < (stir ? 12 : 30)) return; // 30 pictures a second are enough for a record this small, 60 when it swings
      const delta = Math.min((now - last) / 1000, 0.05);
      last = now;
      on += Math.max(-delta * 3.5, Math.min(delta * 3.5, goal.current - on));
      const scale = Math.min(window.devicePixelRatio || 1, 3);
      if (!calm.matches) stir = Math.max(0, Math.min(1, stir + (near.current ? 5 : -3) * delta));
      const still = calm.matches || (on === 0 && stir === 0);
      const look = `${on.toFixed(3)} ${stir} ${daylight.night.toFixed(2)} ${scale}`;
      if (still && look === shown) return; // nothing moves: nothing to draw
      shown = look;
      if (canvas.width !== Math.round(SIZE * scale)) canvas.width = canvas.height = Math.round(SIZE * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (!calm.matches) turn += SPEED * on * delta;
      drawRecord(ctx, { on, turn, stir, time: now / 1000, bass: heard.bass, bands: heard.bands, night: daylight.night });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <button
      type="button"
      className="bp-light"
      data-ui
      data-music
      role="switch"
      aria-checked={playing}
      aria-label="Music"
      onPointerEnter={(e) => (near.current = e.pointerType === "mouse")}
      onPointerLeave={() => (near.current = false)}
      onClick={toggleMusic}
    >
      <canvas ref={canvasRef} width={SIZE} height={SIZE} aria-hidden="true" />
    </button>
  );
}
