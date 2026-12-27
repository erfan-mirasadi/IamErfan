"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CONTACT, PLACES, THINGS } from "./things";
import { getUi, look, setUi, subscribeUi } from "./state";
import { scrollFor } from "../portfolio3d/journey";
import { paintProgress } from "../portfolio3d/loading/pictures";
import DayNight from "./DayNight";
import Plan from "./Plan";
import { INK, PAPER } from "./colors";
import "./blueprint.css";

const COLORS = { "--paper": PAPER, "--ink": INK };

const useUi = () => useSyncExternalStore(subscribeUi, getUi, getUi);

function goTo(place) {
  const { el } = look.scroll;
  if (!el) return;
  const goal = scrollFor(place.stop);
  look.scroll.goal = goal;
  el.scrollTop = goal * (el.scrollHeight - el.clientHeight);
  setUi({ map: false });
}

/** Only on a slow connection: what the drawing is waiting for. */
function Painting() {
  const ref = useRef(null);
  useEffect(() => {
    const write = () => (ref.current.textContent = `Colouring in, ${Math.round(paintProgress() * 100)}%`);
    write();
    const timer = setInterval(write, 200);
    return () => clearInterval(timer);
  }, []);
  return <p ref={ref} className="bp-painting" />;
}

function Things({ step, last }) {
  // coming back from a thing: the keyboard carries on where it was
  useEffect(() => {
    const index = (THINGS[step] ?? []).indexOf(last.current);
    last.current = null;
    if (index >= 0 && document.activeElement === document.body)
      document.getElementById(`thing-${index}`)?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (THINGS[step] ?? []).map((thing, i) => (
    <button
      key={thing.node}
      id={`thing-${i}`}
      type="button"
      className="bp-thing"
      data-ui
      onPointerEnter={() => setUi({ near: i })}
      onPointerLeave={() => setUi({ near: null })}
      onFocus={(e) => e.target.matches(":focus-visible") && setUi({ near: i })}
      onBlur={() => setUi({ near: null })}
      onClick={() => setUi({ open: thing, near: null })}
    >
      <span>{thing.label}</span>
    </button>
  ));
}

function Story({ thing }) {
  const back = useRef(null);
  const close = () => setUi({ open: null });
  useEffect(() => {
    back.current?.focus({ preventScroll: true });
    const onKey = (e) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const longest = Math.max(...thing.title.split(" ").map((word) => word.length));
  return (
    <section className="bp-story" data-ui role="dialog" aria-modal="true" aria-label={thing.title} onClick={close} onWheel={close}>
      <div onClick={(e) => e.stopPropagation()}>
        <h2 style={{ "--letters": Math.max(longest, 4), "--wide": longest > 6 ? "112%" : "150%", "--em": longest > 6 ? 0.74 : 1.04 }}>
          {thing.title}
        </h2>
        {thing.text.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <div className="bp-story-actions">
          {thing.link && (
            <a className="bp-solid" href={thing.link.url} target="_blank" rel="noopener noreferrer">
              {thing.link.name}
            </a>
          )}
          <button ref={back} type="button" className="bp-line" onClick={close}>
            Back to the house
          </button>
        </div>
      </div>
    </section>
  );
}

export default function Interface({ activeStep, ready, failed, sizes }) {
  const ui = useUi();
  const [arrived, setArrived] = useState(false);
  const last = useRef(null);
  useEffect(() => {
    if (ui.open) last.current = ui.open;
  }, [ui.open]);

  useEffect(() => setUi({ step: activeStep }), [activeStep]);

  // loading (solid colour) -> lines (the house draws itself) -> real, see Blueprint.jsx
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setUi({ phase: "lines" }), 250);
    return () => clearTimeout(timer);
  }, [ready]);

  // a place picked on the plan: contact and the small plan wait until the camera is there
  useEffect(() => {
    const timer = setInterval(() => setArrived(look.scroll.goal === null), 120);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!ui.map) return;
    const onKey = (e) => e.key === "Escape" && setUi({ map: false });
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ui.map]);

  const { phase, step, open, map } = ui;
  const loading = phase === "loading";
  const contact = phase === "real" && step === "contact" && arrived && !map && !open;
  return (
    <div className="bp" data-phase={phase} style={COLORS}>
      <div className="bp-cover" aria-hidden="true" />
      {!loading && (
        <div className="bp-head" data-away={Boolean(open || map)}>
          <DayNight outside={activeStep === "intro"} />
        </div>
      )}
      {(ui.stuck || failed) && (
        <button type="button" className="bp-line bp-close" data-ui onClick={() => window.location.reload()}>
          Load the house again
        </button>
      )}
      {phase === "real" && !open && !map && <Things step={step} last={last} />}
      {phase === "lines" && <Painting />}
      {phase === "real" && step === "intro" && !map && <p className="bp-scroll">Scroll to walk in</p>}
      {contact && (
        <section className="bp-contact" aria-label="Contact">
          <p>Erfan Mirasadi</p>
          {CONTACT.map(({ name, url }) => (
            <a key={name} data-ui href={url} target="_blank" rel="noopener noreferrer">
              {name}
            </a>
          ))}
        </section>
      )}
      {open && <Story key={open.node} thing={open} />}
      {map && <button type="button" className="bp-line bp-close" data-ui onClick={() => setUi({ map: false })}>Close</button>}
      <Plan view={loading ? "loading" : map ? "large" : open ? "away" : "small"} step={step} sizes={sizes} onGo={goTo} />
    </div>
  );
}
