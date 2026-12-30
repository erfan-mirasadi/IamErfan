"use client";

import { useEffect, useRef, useState } from "react";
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

// While loading one pen draws the walls, then the yard, then the car, and it is at the end of the last
// line when everything is there. [line, from, to] in parts of the whole way. The two mirrors of the car
// are too small to wait for.
const lengthOf = (line) => {
  let length = 0;
  let [x, y] = [0, 0];
  let start = [0, 0];
  for (const [, way, numbers] of line.matchAll(/([MLHVZ])([^MLHVZ]*)/g)) {
    const [a, b] = numbers.trim().split(" ").map(Number);
    const to = { H: [a, y], V: [x, a], Z: start }[way] ?? [a, b];
    if (way === "M") start = to;
    else length += Math.hypot(to[0] - x, to[1] - y);
    [x, y] = to;
  }
  return length;
};
const INK = (() => {
  const lines = [plan.walls, plan.yard, plan.car].map((line) => [line, lengthOf(line)]);
  const whole = lines.reduce((sum, [, length]) => sum + length, 0);
  let from = 0;
  return lines.map(([line, length]) => [line, from, (from += length / whole)]);
})();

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

const SMOOTH = 7.7; // per second: how fast the pen follows the downloads
const FINISH = 1.2; // parts of the way per second, on top of that, when nothing is missing any more
const STAY = 200; // ms: the finished drawing is seen, then it goes to its corner

/** A line that reads on every background: matte black with paper white in the middle, like tape. */
function Cased({ ref, className, ...line }) {
  return (
    <>
      <path className={`${className} bp-case`} {...line} />
      <path ref={ref} className={className} {...line} />
    </>
  );
}

/**
 * One drawing for three jobs: it draws itself while loading, shows where you are, and is the menu.
 * In its corner it stands up and is a small model of the house (corner/Model.jsx), which comes after
 * the first download. Until then, and wherever that does not work, the flat plan does the same.
 * onDrawn: the pen has finished. onNear: somebody is about to open the large map (map/HouseMap.jsx).
 * The menu here is what a browser gets that cannot draw that one. isLeaving: the next page has the
 * flat plan in this corner, so it lies down again.
 */
export default function Plan({ view, step, sizes, isLeaving, onGo, onDrawn, onNear }) {
  const rootRef = useRef(null);
  const inkRef = useRef(null);
  const walkedRef = useRef(null);
  const youRef = useRef(null);
  const birdRef = useRef(null);
  const percentRef = useRef(null);

  const [Model, setModel] = useState(null);
  const isLoading = view === "loading";
  useEffect(() => {
    if (!isLoading) import("./corner/Model").then((model) => setModel(() => model.default), () => {});
  }, [isLoading]);

  useEffect(() => {
    let frame = 0;
    let shown = 0;
    let written = ""; // what the drawing shows: written again only when it changes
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
        percentRef.current.textContent = `${Math.round(shown * 100)}%`;
        doneAt = now;
      } else if (now - doneAt > 1500) {
        percentRef.current.textContent = ""; // back on this screen later: nothing is downloading
      }
      if (shown === 1 && !left && now - doneAt >= STAY) {
        left = true;
        onDrawn();
      }
      if (inkRef.current) {
        for (const [i, line] of Array.from(inkRef.current.children).entries()) {
          const [, from, to] = INK[i];
          line.style.strokeDashoffset = 1 - Math.min(Math.max((shown - from) / (to - from), 0), 1);
        }
        birdRef.current.style.fillOpacity = 0.32 + 0.68 * shown; // from pencil to ink with the download
      }
      frame = requestAnimationFrame(tick);
      if (rootRef.current.dataset.stands === "true") return; // the model shows it
      const here = along(look.scroll.at);
      const turn = `translate(${here.x.toFixed(1)} ${here.y.toFixed(1)}) rotate(${((look.camera.yaw * 180) / Math.PI).toFixed(1)})`;
      if (turn === written) return;
      written = turn;
      youRef.current.setAttribute("transform", turn);
      walkedRef.current.style.strokeDashoffset = ROUTE_LENGTH - here.length;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [sizes, onDrawn]);

  const place = PLACES.find(({ id }) => id === step) ?? PLACES[0];
  return (
    <div ref={rootRef} className="bp-plan" data-view={view}>
      <svg viewBox={`0 0 ${WIDE} ${HIGH}`} aria-hidden="true">
        {/* there from the first paint, before any script: the pencil lines under the ink */}
        {view === "loading" && <path className="bp-plan-pencil" d={plan.walls + plan.rooms + plan.yard + plan.car} />}
        {view === "loading" ? (
          <g ref={inkRef}>
            {INK.map(([line]) => (
              <path key={line} className="bp-plan-walls" pathLength="1" d={line} />
            ))}
          </g>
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

      {Model && <Model look={look} isUp={(view === "small" || view === "away") && !isLeaving} step={step} />}

      {view === "small" && (
        <button
          type="button"
          className="bp-plan-open"
          data-ui
          onPointerEnter={onNear}
          onTouchStart={onNear}
          onFocus={onNear}
          onClick={() => setUi({ map: true })}
        >
          <span className="sr-only">Open the floor plan. You are at: </span>
          <span className="bp-plan-name">
            {place.name}
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M7 1.2H10.8V5M10.8 1.2L6.9 5.1" />
              <path d="M5 10.8H1.2V7M1.2 10.8L5.1 6.9" />
            </svg>
          </span>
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
