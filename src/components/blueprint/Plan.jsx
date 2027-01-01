"use client";

import { useEffect, useRef } from "react";
import { PLACES } from "./things";
import { look, setUi } from "./state";
import { walkAt } from "./map/walk";

const END = 28.6; // meters: the visitor never stands farther away from the house than this, there the drawing ends
const PEEKS = 4; // so often it lifts by itself in a new room. Whoever opened the map knows
const PEEK = { translate: ["0 0", "-5% -4%", "0 0"], scale: [1, 1.06, 1] };

let isKnown = false; // the visitor has opened the map once
let peeks = 0;

/**
 * The house small in its corner: it shows where you are, and opens the map.
 * drawing: the house in lines, from the server (HouseDrawing.jsx). The lit floor is CSS (blueprint.css),
 * driven by --here, only the visitor is moved here. onNear: somebody is about to open the large map
 * (map/HouseMap.jsx). The list of rooms is what a browser gets that cannot draw that one.
 */
export default function Plan({ drawing, view, step, onGo, onNear }) {
  const rootRef = useRef(null);

  useEffect(() => {
    const you = rootRef.current.querySelector(".you");
    let frame = 0;
    let written = ""; // where the visitor is drawn: written again only when it changes
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const { x, z } = walkAt(look.scroll.at);
      const turn = `translate(${x.toFixed(2)} ${Math.min(z, END).toFixed(2)}) rotate(${((look.camera.yaw * 180) / Math.PI).toFixed(1)})`;
      if (turn === written) return;
      written = turn;
      you.setAttribute("transform", turn);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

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
    </div>
  );
}
