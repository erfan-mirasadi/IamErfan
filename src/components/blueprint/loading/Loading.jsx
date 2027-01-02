"use client";

import { useEffect, useRef } from "react";
import { loadingProgress } from "../../portfolio3d/loading/sceneLoader";
import "./loading.css";

const LAMPS = 14; // and one more for all of them, see maket.css
const SMOOTH = 7.7; // per second: how fast the number follows the downloads
const FINISH = 1.2; // parts of the way per second, on top of that, when nothing is missing any more
const STAY = 450; // ms: the whole house is lit for a moment before it opens

// real progress of the downloads, never slower than a gentle crawl
function progressAt(seconds, sizes) {
  const { assets, warmup, ready } = loadingProgress;
  if (ready) return 1;
  let loaded = 0;
  let total = 0;
  for (const [key, asset] of Object.entries(assets)) {
    const size = sizes?.[key] || asset.total || 1;
    total += size;
    loaded += asset.parsed ? size : Math.min(asset.loaded, size);
  }
  const real = 0.8 * (total ? loaded / total : 0) + 0.18 * warmup;
  return Math.min(0.98, Math.max(real, 0.55 * (1 - Math.exp(-seconds / 3))));
}

/**
 * The house as a miniature in the dark. Its lamps go on one after the other while the real one arrives.
 * All of it is there with the first paint: two pictures and styles, nothing is drawn by a script. This
 * only says how far the downloads are, and then that the house can open.
 * isTaken: there is a canvas (map/HouseMap.jsx) that goes on with the same picture then.
 */
export default function Loading({ sizes, isTaken, onDone }) {
  const ref = useRef(null);

  useEffect(() => {
    const { current } = ref;
    // the styles have counted until now: it goes on from there
    let written = Number(getComputedStyle(current).getPropertyValue("--percent"));
    let shown = written / 100;
    current.style.setProperty("--percent", written);
    current.style.animation = "none";
    let frame = 0;
    let timer = 0;
    const startedAt = performance.now();
    let before = startedAt;
    const tick = () => {
      const now = performance.now();
      const dt = Math.min((now - before) / 1000, 0.1);
      before = now;
      const goal = Math.max(shown, progressAt((now - startedAt) / 1000, sizes));
      shown = goal - (goal - shown) * Math.exp(-dt * SMOOTH);
      if (goal === 1) shown = Math.min(1, shown + dt * FINISH); // the house is there: what is missing in one go
      const percent = Math.round(shown * 100);
      if (percent !== written) current.style.setProperty("--percent", (written = percent));
      if (shown === 1) {
        current.dataset.done = true;
        timer = setTimeout(onDone, STAY);
      } else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [sizes, onDone]);

  return (
    <div ref={ref} className="loading" data-taken={isTaken} aria-hidden="true">
      <div className="maket">
        {Array.from({ length: LAMPS + 1 }, (_, i) => (
          <i key={i} />
        ))}
      </div>
      <span className="loading-percent" />
    </div>
  );
}
