import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { loadBicycle } from "../loading/sceneLoader";

// How many pixels the house is drawn with. A device that can't keep up gets fewer of them: turning
// lights or effects off changes the look and compiles shaders right when it is already struggling.
// One that has no trouble at all gets more, as far as its screen can show them.
const LEVELS = [1.4, 1, 0.8, 0.62];
const START = 1;
const SLOW = 42; // pictures a second
const SMOOTH = 56;
const WINDOW = 2; // seconds of one measurement
const PATIENCE = 3; // so many smooth ones before it tries more pixels

/** What the canvas has to be told whenever it renders again, or it goes back to its first value. */
export const sharpness = { now: 1 };

export function useSharpness() {
  const setDpr = useThree((state) => state.setDpr);
  const state = useRef({ ready: false, level: START, time: 0, frames: 0, smooth: 0, trial: null, best: 0 });

  // while the house still moves in, slow pictures say nothing about the device
  useEffect(() => {
    let gone = false;
    let timer;
    state.current.best = window.devicePixelRatio >= 1.3 ? 0 : START;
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
    if (!s.ready) return;
    if (delta > 0.4) return void ([s.time, s.frames] = [0, 0]); // the page was in the background
    s.time += delta;
    if (s.time < 0) return; // the first moments after a change
    s.frames++;
    const more = s.trial && s.trial.to < s.trial.from;
    if (s.time < (more ? 0.5 : WINDOW)) return;
    const rate = s.frames / s.time;
    const go = (level) => {
      s.level = level;
      sharpness.now = Math.min(LEVELS[level], window.devicePixelRatio || 1);
      setDpr(sharpness.now);
      [s.time, s.frames, s.smooth] = [-0.3, 0, 0];
    };
    [s.time, s.frames] = [0, 0];

    if (more) {
      // more pixels: the moment they cost anything they are gone, for good
      if (rate < SMOOTH - 4) {
        s.best = s.trial.from;
        s.trial = null;
        return go(s.best);
      }
      if (++s.trial.passed > 4) s.trial = null;
      return;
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
    if (rate < SLOW && s.level < LEVELS.length - 1 && !s.stuck) {
      s.best = Math.max(s.best, s.level + 1);
      s.trial = { from: s.level, to: s.level + 1, rate };
      return go(s.level + 1);
    }
    s.smooth = rate > SMOOTH ? s.smooth + 1 : 0;
    if (s.smooth >= PATIENCE && s.level > s.best) {
      s.trial = { from: s.level, to: s.level - 1, passed: 0 };
      go(s.level - 1);
    }
  });
}
