"use client";

import { useEffect } from "react";
import { closeMaking, goToStep, playMaking, triangles } from "./takeApart";
import { look } from "./state";
import { MAKING, PLACES } from "./things";

const [CAR, LAB] = ["intro", "laboratory"].map((name) => PLACES.find(({ id }) => id === name));

/** What stands on the picture while the house is taken apart (takeApart.js moves the line). */
export default function Making({ step, outside, onGo }) {
  useEffect(() => {
    const onKey = ({ key }) => {
      const { at, goal } = look.making;
      const now = goal ?? at;
      if (key === "Escape") closeMaking();
      if (key === "ArrowRight") goToStep(Math.floor(now + 1.01));
      if (key === "ArrowLeft") goToStep(Math.ceil(now - 1.01));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // a finger to the side moves the line, up and down it still walks through the house
  useEffect(() => {
    const { el } = look.scroll;
    if (!el) return;
    const { touchAction, cursor } = el.style;
    Object.assign(el.style, { touchAction: "pan-y", cursor: "ew-resize" });
    return () => void Object.assign(el.style, { touchAction, cursor });
  }, []);

  const walk = () => {
    playMaking();
    onGo(outside ? LAB : CAR);
  };
  const { name, text } = MAKING[step];
  return (
    <div className="bp-making">
      <div id="wipe" className="bp-wipe" aria-hidden="true">
        <i />
      </div>
      <section aria-label="How I built this house">
        <div className="bp-steps">
          {MAKING.map((part, i) => (
            <button key={part.name} type="button" data-ui style={{ "--i": i }} aria-current={i === step ? "step" : undefined} onClick={() => goToStep(i)}>
              <span>{part.name}</span>
            </button>
          ))}
        </div>
        <h2 aria-live="polite">{name}</h2>
        <p>{text.replace("#", () => triangles().toLocaleString("en-US"))}</p>
        <div className="bp-story-actions">
          <button type="button" className="bp-line" data-ui onClick={walk}>
            {outside ? "See it in the lab" : "See it on the car"}
          </button>
          <button type="button" className="bp-line" data-ui onClick={closeMaking}>
            Back to the house
          </button>
        </div>
      </section>
    </div>
  );
}
