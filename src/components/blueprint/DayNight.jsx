"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { daylight, getMode, getServerMode, subscribe, toggleMode } from "../portfolio3d/daylight/daylight";
import { createDial } from "./dial";
import { RADIUS, SIZE } from "./light";

const other = (mode) => (mode === "night" ? "day" : "night");

/**
 * Day and night in the house: a small clock made of light, with the time of the visitor. Under the
 * pointer it runs twelve hours ahead, its sun turns into the moon (or back) and the house already
 * leans to that light: that is what a click does.
 */
export default function DayNight() {
  const mode = useSyncExternalStore(subscribe, getMode, getServerMode);
  const [ahead, setAhead] = useState(false); // shows what a click would do
  const shown = ahead ? other(mode) : mode;
  const canvasRef = useRef(null);
  const goal = useRef(0); // 0 = day, 1 = night: half a day further on the clock

  useEffect(() => {
    goal.current = shown === "night" ? 1 : 0;
    daylight.peek = ahead;
    return () => void (daylight.peek = false);
  }, [shown, ahead]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const drawDial = createDial(SIZE, RADIUS);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let last = 0;
    let at = goal.current;
    let speed = 0;
    const draw = (now) => {
      frame = requestAnimationFrame(draw);
      const moving = Math.abs(goal.current - at) > 0.0005 || Math.abs(speed) > 0.0005;
      if (last && now - last < (moving ? 0 : calm.matches ? 1000 : 100)) return;
      const delta = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (calm.matches || !moving) [at, speed] = [goal.current, 0];
      else {
        // a spring without overshoot
        speed += ((goal.current - at) * 30 - speed * 11) * delta;
        at += speed * delta;
      }
      const scale = Math.min(window.devicePixelRatio || 1, 3);
      if (canvas.width !== Math.round(SIZE * scale)) canvas.width = canvas.height = Math.round(SIZE * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const time = new Date(); // the visitor's own time, the house starts with the light of that hour
      const second = time.getSeconds() + (calm.matches ? 0 : time.getMilliseconds() / 1000);
      const minute = time.getMinutes() + Math.floor(second / 2) / 30; // in steps too small to see, each one draws the whole face again
      drawDial(ctx, {
        hour: (time.getHours() + minute / 60) / 12 + at,
        minute: minute / 60 + at * 3,
        second: second / 60,
        night: Math.min(1, Math.max(0, at)),
      });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <button
      type="button"
      className="bp-light"
      data-ui
      role="switch"
      aria-checked={mode === "night"}
      aria-label="Night in the house"
      onPointerEnter={(e) => e.pointerType === "mouse" && setAhead(true)}
      onPointerLeave={() => setAhead(false)}
      onClick={() => {
        setAhead(false); // stays as it is shown
        toggleMode();
      }}
    >
      <canvas ref={canvasRef} width={SIZE} height={SIZE} aria-hidden="true" />
    </button>
  );
}
