"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { daylight } from "../portfolio3d/daylight/daylight";
import { getMusic, heard, SONG, subscribeMusic, toggleMusic, waitForClick } from "./sound";

const SIZE = 58; // of the canvas, the same as the clock on the other side
const RADIUS = 21;
const TAU = Math.PI * 2;
const DAY = [255, 233, 196]; // warm by day, cool by night, like the clock
const NIGHT = [216, 227, 255];
const SILENT = { playing: false };

/** on: 0..1, how much the music plays. At 0 the ring lies still and a line crosses the note. */
function drawNote(ctx, on, night, time) {
  const light = DAY.map((c, i) => Math.round(c + (NIGHT[i] - c) * night)).join(" ");
  const ink = (alpha) => `rgb(${light} / ${alpha})`;
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.save();
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.lineCap = ctx.lineJoin = "round";

  // the ring is a string in a circle: low notes bend it in long waves, high ones in short waves
  const { bands, bass } = heard;
  ctx.beginPath();
  for (let i = 0; i < 120; i++) {
    const turn = (i / 120) * TAU;
    const swing =
      2.6 * bass * Math.sin(turn * 3 + time * 2.6) * Math.sin(turn * 2 - time * 1.9) +
      2.6 * bands[5] * Math.sin(turn * 5 - time * 4.3) * Math.sin(turn * 4 + time * 3.1) +
      1.6 * bands[8] * Math.sin(turn * 11 + time * 7) * Math.sin(turn * 3 - time * 2.2);
    const r = RADIUS + swing * on;
    ctx.lineTo(Math.cos(turn) * r, Math.sin(turn) * r);
  }
  ctx.closePath();
  ctx.shadowColor = ink(0.9);
  ctx.shadowBlur = 5 * on * ctx.getTransform().a;
  ctx.strokeStyle = ink(0.4 + 0.6 * on);
  ctx.lineWidth = 1.1 + 0.5 * on;
  ctx.stroke();

  // two notes under one beam
  const hop = -bass * 1.6 * on;
  ctx.translate(-0.4, hop);
  ctx.shadowBlur = 0;
  ctx.fillStyle = ctx.strokeStyle = ink(0.62 + 0.38 * on);
  for (const [x, y] of [[-4.6, 6.2], [5, 4.3]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, 3.3, 2.5, -0.38, 0, TAU);
    ctx.fill();
  }
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-2, 5.6);
  ctx.lineTo(-2, -6.4);
  ctx.moveTo(7.6, 3.7);
  ctx.lineTo(7.6, -8.3);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-2.7, -7);
  ctx.lineTo(8.3, -9.2);
  ctx.lineTo(8.3, -5.7);
  ctx.lineTo(-2.7, -3.5);
  ctx.fill();
  ctx.translate(0.4, -hop);

  if (on < 0.99) {
    // the line that crosses it out is drawn by the switch, first a gap and then the line
    const to = 1 - on;
    const [a, b] = [-11.5, -11.5 + 23 * to];
    const line = (width) => {
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(a, a);
      ctx.lineTo(b, b);
      ctx.stroke();
    };
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "#000";
    line(5);
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = ink(0.95);
    line(1.6);
  }
  ctx.restore();
}

/** Music on or off. The first click anywhere on the page starts it, this is where it can be stopped.
    As long as it plays, it says beside the button whose song it is. */
export default function MusicSwitch({ dark }) {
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
    let shown = "";
    const draw = (now) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 30) return; // every second frame is enough for a ring this small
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
      drawNote(ctx, on, daylight.night, now / 1000);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <>
      <button type="button" className="bp-light" data-ui data-music data-dark={dark && daylight.night > 0.5} role="switch" aria-checked={playing} aria-label="Music" onClick={toggleMusic}>
        <canvas ref={canvasRef} width={SIZE} height={SIZE} aria-hidden="true" />
      </button>
      <p className="bp-song" data-on={playing && dark}>
        <b>{SONG.name}</b> by {SONG.by}
      </p>
    </>
  );
}
