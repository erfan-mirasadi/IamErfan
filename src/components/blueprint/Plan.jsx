"use client";

import { useEffect, useRef } from "react";
import plan from "./plan.json";
import { PLACES } from "./things";
import { look, setUi } from "./state";
import { loadingProgress } from "../portfolio3d/loading/sceneLoader";

// The house, the yard in front of it and the car, all in the same scale: one unit of the model is ten here
const WIDE = 214;
const HIGH = 476;

// the camera path on the floor plan, with the length walked so far at every point
const ROUTE = (() => {
  let length = 0;
  return plan.route.map(([time, x, y], i, all) => {
    if (i) length += Math.hypot(x - all[i - 1][1], y - all[i - 1][2]);
    return { time, x, y, length };
  });
})();
const ROUTE_LENGTH = ROUTE[ROUTE.length - 1].length;
const ROUTE_LINE = ROUTE.map(({ x, y }, i) => `${i ? "L" : "M"}${x} ${y}`).join("");

function along(time) {
  let i = ROUTE.findIndex((point) => point.time >= time);
  if (i < 0) i = ROUTE.length - 1;
  const b = ROUTE[i];
  const a = ROUTE[Math.max(0, i - 1)];
  const t = b.time > a.time ? (time - a.time) / (b.time - a.time) : 0;
  const mix = (key) => a[key] + (b[key] - a[key]) * t;
  return { x: mix("x"), y: mix("y"), length: mix("length") };
}
const STOPS = PLACES.map((place) => ({ ...place, x: place.at[0], y: place.at[1] }));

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

/** A line that reads on every background: matte black with paper white in the middle, like tape. */
function Cased({ ref, className, ...line }) {
  return (
    <>
      <path className={`${className} bp-case`} {...line} />
      <path ref={ref} className={className} {...line} />
    </>
  );
}

/** One drawing for three jobs: it draws itself while loading, shows where you are, and is the menu. */
export default function Plan({ view, step, sizes, onGo }) {
  const wallsRef = useRef(null);
  const walkedRef = useRef(null);
  const youRef = useRef(null);
  const birdRef = useRef(null);
  const percentRef = useRef(null);

  useEffect(() => {
    let frame = 0;
    let shown = 0;
    let doneAt = 0;
    const startedAt = performance.now();
    const tick = () => {
      if (shown < 0.9995) {
        const goal = progressAt((performance.now() - startedAt) / 1000, sizes);
        shown += (goal - shown) * 0.12;
        if (goal === 1 && shown > 0.995) shown = 1;
        percentRef.current.textContent = `${Math.round(shown * 100)}%`;
        doneAt = performance.now();
      } else if (performance.now() - doneAt > 1500) {
        percentRef.current.textContent = ""; // back on this screen later: nothing is downloading
      }
      if (wallsRef.current) wallsRef.current.style.strokeDashoffset = 1 - shown;
      birdRef.current.style.fillOpacity = 0.32 + 0.68 * shown; // from pencil to ink with the download
      const time = look.scroll.at;
      const here = along(time);
      youRef.current.setAttribute(
        "transform",
        `translate(${here.x.toFixed(1)} ${here.y.toFixed(1)}) rotate(${((look.camera.yaw * 180) / Math.PI).toFixed(1)})`,
      );
      walkedRef.current.style.strokeDashoffset = ROUTE_LENGTH - here.length;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [sizes]);

  const place = PLACES.find(({ id }) => id === step) ?? PLACES[0];
  return (
    <div className="bp-plan" data-view={view}>
      <svg viewBox={`0 0 ${WIDE} ${HIGH}`} aria-hidden="true">
        {/* there from the first paint, before any script: the pencil lines under the ink */}
        {view === "loading" && <path className="bp-plan-pencil" d={plan.walls + plan.rooms + plan.yard + plan.car} />}
        {view === "loading" ? (
          <path ref={wallsRef} className="bp-plan-walls" pathLength="1" d={plan.walls + plan.yard + plan.car} />
        ) : (
          <Cased className="bp-plan-walls" d={plan.walls + plan.yard} />
        )}
        <Cased className="bp-plan-rooms" d={plan.rooms} />
        <Cased className="bp-plan-car" d={plan.car} />
        <path className="bp-plan-car bp-plan-glass" d={plan.carLines} />
        {/* the bird on its hood, simpler where it is only a few pixels wide */}
        {(view === "small" || view === "away") && <path className="bp-plan-bird" d={plan.birdSmall} />}
        <path ref={birdRef} className="bp-plan-bird bp-plan-bird-full" d={plan.bird} />
        <path className="bp-plan-things" d={plan.things} />
        <path className="bp-plan-route" d={ROUTE_LINE} />
        <path
          ref={walkedRef}
          className="bp-plan-walked"
          d={ROUTE_LINE}
          strokeDasharray={ROUTE_LENGTH}
          strokeDashoffset={ROUTE_LENGTH}
        />
        {STOPS.map(({ id, x, y }) => (
          <circle key={id} className="bp-plan-stop" data-here={id === step} cx={x} cy={y} r="2.6" />
        ))}
        <g ref={youRef} className="bp-plan-you">
          <path d="M0 0L-19 -34A39 39 0 0 1 19 -34Z" />
          <circle r="6" />
        </g>
      </svg>

      {view === "small" && (
        <button type="button" className="bp-plan-open" data-ui onClick={() => setUi({ map: true })}>
          <span className="sr-only">Open the floor plan. You are at: </span>
          <span className="bp-plan-name">{place.name}</span>
        </button>
      )}
      {view === "large" && (
        <nav aria-label="Rooms">
          {STOPS.map((stop) => (
            <button
              key={stop.id}
              type="button"
              className="bp-plan-room"
              data-ui
              data-side={stop.side}
              aria-current={stop.id === step ? "step" : undefined}
              style={{ left: `${(stop.x / WIDE) * 100}%`, top: `${(stop.y / HIGH) * 100}%` }}
              onClick={() => onGo(stop)}
            >
              {stop.name}
            </button>
          ))}
        </nav>
      )}
      <span ref={percentRef} className="bp-plan-percent" aria-hidden="true" />
    </div>
  );
}
