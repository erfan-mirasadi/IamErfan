"use client";

import { useEffect, useRef, useState } from "react";
import { LAST, startSteps } from "./stepLine";

/**
 * A place in the house that can be taken apart, like the live one (blueprint/takeApart.js): six pictures
 * on top of each other, and a line that wipes from one to the next. It goes by itself once, when it
 * comes into view, until somebody takes the line or presses a step.
 * The files are <name>-0.webp to <name>-5.webp, each also half as large.
 */
export default function Steps({ name, alt, steps, size: [width, height], sizes }) {
  const box = useRef(null);
  const line = useRef(null);
  const [step, setStep] = useState(LAST);
  useEffect(() => (line.current = startSteps(box.current, setStep)).stop, []);
  return (
    <div ref={box} className="steps" style={{ "--at": LAST }}>
      <div className="steps-picture" style={{ aspectRatio: `${width} / ${height}` }}>
        {steps.map((part, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={part.name}
            src={`/images/pages/${name}-${i}.webp`}
            srcSet={`/images/pages/${name}-${i}-s.webp ${width / 2}w, /images/pages/${name}-${i}.webp ${width}w`}
            sizes={sizes}
            width={width}
            height={height}
            alt={i === LAST ? alt : ""}
            loading="lazy"
            decoding="async"
            draggable={false}
            style={{ "--i": i }}
          />
        ))}
        <i aria-hidden="true" />
      </div>
      <div className="steps-names" role="group" aria-label="The steps of this picture">
        {steps.map((part, i) => (
          <button key={part.name} type="button" style={{ "--i": i }} aria-current={i === step ? "step" : undefined} onClick={() => line.current.goTo(i)}>
            <span>{part.name}</span>
          </button>
        ))}
      </div>
      <p aria-live="polite">
        <strong className="big">{steps[step].name}</strong>
        <span>{steps[step].text}</span>
      </p>
    </div>
  );
}
