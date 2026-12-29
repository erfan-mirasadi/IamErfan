import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { look } from "../../blueprint/state";
import { loadBicycle } from "../loading/sceneLoader";

// How many pixels the house is drawn with. A device that can't keep up gets fewer of them: turning
// lights or effects off changes the look and compiles shaders right when it is already struggling.
// One that has no trouble at all gets more, as far as its screen can show them: first a few more,
// and a computer that does not even notice those gets all of them.
// Every change needs new memory on the graphics card and the picture stops for a moment. So it
// waits until nobody moves, and more pixels have to be free: the moment they cost anything they are
// gone for good.
const LEVELS = [2, 1.4, 1, 0.8, 0.62];
const START = 2;
const MOST = 4.2e6; // so many pixels in all, however big the window is
const SLOW = 48; // pictures a second
const FREE = 0.92; // of what the screen can show at most: 60, or 120 on some
const WINDOW = 2; // seconds of one measurement
const PATIENCE = 1; // so many smooth ones before it tries more pixels
const SURE = 6; // and so many short ones before it tries all of them
const STILL = 1.2; // seconds without scrolling or moving the cursor

/** What the canvas has to be told whenever it renders again, or it goes back to its first value. */
export const sharpness = { now: 1 };

function pixelsAt(level) {
  const most = level === 0 ? Math.sqrt(MOST / (window.innerWidth * window.innerHeight)) : Infinity;
  return Math.min(LEVELS[level], window.devicePixelRatio || 1, most);
}

export function useSharpness() {
  const setDpr = useThree((state) => state.setDpr);
  const state = useRef({ ready: false, level: START, time: 0, frames: 0, smooth: 0, slow: 0, trial: null, best: 0, full: 0, place: 0, movedAt: 0 });

  // while the house still moves in, slow pictures say nothing about the device
  useEffect(() => {
    let gone = false;
    let timer;
    const computer = window.matchMedia("(pointer: fine)").matches; // a phone would only get warm
    state.current.best = !(window.devicePixelRatio >= 1.3) ? START : computer && pixelsAt(0) > 1.55 ? 0 : 1;
    loadBicycle().then(() => {
      if (!gone) timer = setTimeout(() => (state.current.ready = true), 1500);
    });
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);

  useFrame((_, delta) => {
    const s = state.current;
    const now = performance.now();
    if (look.scroll.at !== s.place) [s.place, s.movedAt] = [look.scroll.at, now];
    if (!s.ready) return;
    if (delta > 0.4) return void ([s.time, s.frames] = [0, 0]); // the page was in the background
    s.time += delta;
    if (s.time < 0) return; // the first moments after a change
    s.frames++;
    const sharp = s.level < START;
    if (s.time < (sharp ? 0.5 : WINDOW)) return;
    const rate = s.frames / s.time;
    const still = now - Math.max(s.movedAt, look.pointer.movedAt) > STILL * 1000;
    const go = (level) => {
      s.level = level;
      sharpness.now = pixelsAt(level);
      setDpr(sharpness.now);
      [s.time, s.frames, s.smooth, s.slow] = [-0.3, 0, 0, 0];
    };
    [s.time, s.frames] = [0, 0];
    s.full = Math.max(s.full, Math.min(rate, 125));

    if (sharp) {
      // half a second can go wrong for any reason, a whole one can't
      s.slow = rate < s.full * FREE ? s.slow + 1 : 0;
      s.smooth = s.slow ? 0 : s.smooth + 1;
      if (s.smooth >= SURE && s.level > s.best && still) return go(s.level - 1);
      if (s.slow < 2) return;
      s.best = s.level + 1;
      return go(s.best);
    }
    if (s.trial) {
      // fewer pixels did not help: a phone that saves its battery, or a busy processor
      const { from, rate: before } = s.trial;
      s.trial = null;
      if (rate < before * 1.2) {
        s.stuck = true;
        return go(from);
      }
    }
    s.slow = rate < SLOW ? s.slow + 1 : 0;
    if (s.slow && s.level < LEVELS.length - 1 && !s.stuck && (still || rate < 30 || s.slow > 2)) {
      s.best = Math.max(s.best, s.level + 1);
      s.trial = { from: s.level, rate };
      return go(s.level + 1);
    }
    s.smooth = rate > Math.max(s.full * FREE, 55) ? s.smooth + 1 : 0;
    if (s.smooth >= PATIENCE && s.level > s.best && still) go(s.level - 1);
  });
}
