"use client";

import { useEffect, useRef } from "react";
import { PLACES } from "./things";
import { look, setUi } from "./state";
import { walkAt } from "./map/walk";
import { loadingProgress } from "../portfolio3d/loading/sceneLoader";

const END = 28.6; // meters: the visitor never stands farther away from the house than this, there the drawing ends
const PEEKS = 4; // so often it lifts by itself in a new room. Whoever opened the map knows
const PEEK = { translate: ["0 0", "-5% -4%", "0 0"], scale: [1, 1.06, 1] };

let isKnown = false; // the visitor has opened the map once
let peeks = 0;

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

const SMOOTH = 7.7; // per second: how fast the pen follows the downloads
const FINISH = 1.2; // parts of the way per second, on top of that, when nothing is missing any more
const STAY = 200; // ms: the finished drawing is seen, then it goes to its corner

/**
 * One drawing for three jobs: it draws itself while loading, shows where you are, and opens the map.
 * drawing: the house in lines, from the server (HouseDrawing.jsx). The pen and the lit floor are CSS
 * (blueprint.css), driven by --drawn and --here, only the visitor is moved here.
 * onDrawn: the pen has finished. onNear: somebody is about to open the large map (map/HouseMap.jsx).
 * The list of rooms is what a browser gets that cannot draw that one.
 */
export default function Plan({ drawing, view, step, sizes, onGo, onDrawn, onNear }) {
  const rootRef = useRef(null);
  const percentRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    const you = root.querySelector(".you");
    let frame = 0;
    let shown = 0;
    let written = ""; // where the visitor is drawn: written again only when it changes
    let doneAt = 0;
    let left = false;
    const startedAt = performance.now();
    let before = startedAt;
    const tick = () => {
      const now = performance.now();
      const dt = Math.min((now - before) / 1000, 0.1);
      before = now;
      if (shown < 1) {
        const goal = progressAt((now - startedAt) / 1000, sizes);
        shown = goal - (goal - shown) * Math.exp(-dt * SMOOTH);
        if (goal === 1) shown = Math.min(1, shown + dt * FINISH); // the house is there: what is missing in one stroke
        root.style.setProperty("--drawn", shown.toFixed(4));
        percentRef.current.textContent = `${Math.round(shown * 100)}%`;
        doneAt = now;
      } else if (now - doneAt > 1500) {
        percentRef.current.textContent = ""; // back on this screen later: nothing is downloading
      }
      if (shown === 1 && !left && now - doneAt >= STAY) {
        left = true;
        onDrawn();
      }
      frame = requestAnimationFrame(tick);
      const { x, z } = walkAt(look.scroll.at);
      const turn = `translate(${x.toFixed(2)} ${Math.min(z, END).toFixed(2)}) rotate(${((look.camera.yaw * 180) / Math.PI).toFixed(1)})`;
      if (turn === written) return;
      written = turn;
      you.setAttribute("transform", turn);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [sizes, onDrawn]);

  // in a new room it lifts for a moment by itself: without a word one sees that it can be picked up
  const isSmall = view === "small";
  useEffect(() => {
    if (!isSmall || isKnown || peeks >= PEEKS || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    peeks++;
    rootRef.current.querySelector("svg").animate(PEEK, { duration: 620, delay: 500, easing: "ease-in-out" });
  }, [isSmall, step]);

  const here = Math.max(0, PLACES.findIndex(({ id }) => id === step));
  return (
    <div ref={rootRef} className="bp-plan" data-view={view} style={{ "--here": here }}>
      {isSmall && (
        <button
          type="button"
          className="bp-plan-open"
          data-ui
          onPointerEnter={onNear}
          onTouchStart={onNear}
          onFocus={onNear}
          onClick={() => {
            isKnown = true;
            setUi({ map: true });
          }}
        >
          <span className="sr-only">Open the map of the house. You are at: {PLACES[here].name}</span>
        </button>
      )}
      {drawing}
      {/* beside the car: where one is */}
      {(isSmall || view === "away") && (
        <span key={here} className="bp-plan-name" aria-hidden="true">
          {PLACES[here].name}
        </span>
      )}
      {view === "large" && (
        <nav aria-label="Rooms">
          {PLACES.map((place, i) => (
            <button key={place.id} type="button" className="bp-plan-room" data-ui aria-current={i === here ? "step" : undefined} onClick={() => onGo(place)}>
              {place.name}
            </button>
          ))}
        </nav>
      )}
      <span ref={percentRef} className="bp-plan-percent" aria-hidden="true" />
    </div>
  );
}
