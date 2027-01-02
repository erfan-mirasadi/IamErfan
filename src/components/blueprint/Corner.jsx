"use client";

import { PLACES } from "./things";
import { setUi } from "./state";

/**
 * The corner the small house stands in: where one is, and the way to the map. map/HouseMap.jsx draws the house
 * here, children is a picture of it for when that one is not there. Then the rooms are a list under the picture.
 * view: "away", "small" or "large" (only without HouseMap).
 */
export default function Corner({ view, step, onGo, children }) {
  const here = Math.max(0, PLACES.findIndex(({ id }) => id === step));
  return (
    <div className="corner bp-corner" data-view={view}>
      {view === "small" && (
        <button type="button" className="bp-corner-open" data-ui onClick={() => setUi({ map: true })}>
          <span className="sr-only">Open the map of the house. You are at: {PLACES[here].name}</span>
        </button>
      )}
      {children}
      {view !== "large" && (
        <span key={here} className="corner-name" aria-hidden="true">
          {PLACES[here].name}
        </span>
      )}
      {view === "large" && (
        <nav aria-label="Rooms">
          {PLACES.map((place, i) => (
            <button key={place.id} type="button" data-ui aria-current={i === here ? "step" : undefined} onClick={() => onGo(place)}>
              {place.name}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
