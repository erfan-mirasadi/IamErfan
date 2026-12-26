"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getMode, getServerMode, subscribe, toggleMode } from "../portfolio3d/daylight/daylight";
import { Cased } from "./Plan";

const readMinutes = () => {
  const now = new Date(); // the visitor's own time, the house starts with the light of that hour
  return now.getHours() * 60 + now.getMinutes();
};
const TICKS = [0, 90, 180, 270].map((turn) => {
  const [x, y] = [Math.sin((turn * Math.PI) / 180), -Math.cos((turn * Math.PI) / 180)];
  return `M${28 + x * 15.5} ${28 + y * 15.5}L${28 + x * 17.5} ${28 + y * 17.5}`;
}).join("");

/** The time where the visitor is, drawn like the floor plan. The dot on the ring is the sun: a click swings it under. */
export default function Clock() {
  const night = useSyncExternalStore(subscribe, getMode, getServerMode) === "night";
  const [minutes, setMinutes] = useState(readMinutes);
  useEffect(() => {
    const timer = setInterval(() => setMinutes(readMinutes()), 1000); // renders once a minute
    return () => clearInterval(timer);
  }, []);
  const time = [Math.floor(minutes / 60), minutes % 60].map((part) => String(part).padStart(2, "0")).join(":");

  return (
    <button type="button" className="bp-clock" data-ui role="switch" aria-checked={night} aria-label={`Night. It is ${time}`} onClick={toggleMode}>
      <svg viewBox="0 0 56 56" aria-hidden="true">
        <Cased className="bp-clock-ring" d="M28 6a22 22 0 1 1 0 44a22 22 0 1 1 0-44" />
        <Cased className="bp-clock-tick" d={TICKS} />
        <Cased className="bp-clock-hand" d="M28 28V18.5" transform={`rotate(${minutes / 2} 28 28)`} />
        <Cased className="bp-clock-hand" d="M28 28V13.5" transform={`rotate(${(minutes % 60) * 6} 28 28)`} />
        <circle className="bp-clock-sun" cx="28" cy="6" r="4.6" />
      </svg>
    </button>
  );
}
