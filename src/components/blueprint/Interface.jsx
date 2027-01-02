"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- the house and the pages around it are a document of their own each */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CONTACT, PLACES, THINGS } from "./things";
import { getUi, look, setUi, subscribeUi, UNDRAWING } from "./state";
import { isWaiting, scrollFor } from "../portfolio3d/journey";
import { loadingProgress } from "../portfolio3d/loading/sceneLoader";
import { paintProgress } from "../portfolio3d/loading/pictures";
import DayNight from "./DayNight";
import MusicSwitch from "../sound/MusicSwitch";
import Loading from "./loading/Loading";
import Corner from "./Corner";
import SmallHouse from "./SmallHouse";
import Making from "./Making";
import { openMaking } from "./takeApart";
import { track } from "@/lib/track";
import { GOLD, INK, LAMP, PAPER } from "./colors";
import "./blueprint.css";

// The map draws the miniature of the loading screen from there on. It is not part of the first scripts, and comes
// while the house is loading.
const bringMap = () =>
  import("./map/HouseMap").then(async (map) => {
    await map.loadMap();
    return map.default;
  });

const COLORS = { "--paper": PAPER, "--ink": INK, "--lamp": LAMP, "--gold": GOLD };

const useUi = () => useSyncExternalStore(subscribeUi, getUi, getUi);

function goTo(place) {
  const { el } = look.scroll;
  if (!el) return;
  const goal = scrollFor(place.stop);
  look.scroll.goal = goal;
  el.scrollTop = goal * (el.scrollHeight - el.clientHeight);
  setUi({ map: false });
}

/** The pointer rests on a button: the wheel still belongs to the walk. */
function scrollOn({ deltaY, deltaMode }) {
  if (look.scroll.el) look.scroll.el.scrollTop += deltaY * (deltaMode === 1 ? 16 : 1);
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

/** In the yard: how to go on, and on a slow connection what keeps them there. */
function ClimbIn() {
  const ref = useRef(null);
  useEffect(() => {
    const write = () => {
      const text = isWaiting() && loadingProgress.rooms < 1 ? `Opening up, ${Math.round(loadingProgress.rooms * 100)}%` : "Scroll to enter";
      if (ref.current.textContent !== text) ref.current.textContent = text;
    };
    const timer = setInterval(write, 200);
    return () => clearInterval(timer);
  }, []);
  return (
    <p ref={ref} className="bp-scroll">
      Scroll to enter
    </p>
  );
}

const CONTACT_PLACE = PLACES.find(({ id }) => id === "contact");
const LAST_ROOM = PLACES[PLACES.indexOf(CONTACT_PLACE) - 1];
const PROJECTS = 9.5; // from here on the camera stands in front of the projects

/** In the last room: there is one more page, and how far away it is. The words fill up with
    every bit of scroll, when they are full the page is there. A click goes straight to it. */
function Onward() {
  const ref = useRef(null);
  useEffect(() => {
    const [from, to] = [scrollFor(PROJECTS), scrollFor(CONTACT_PLACE.time)];
    let shown = -1;
    let frame;
    const write = () => {
      if (!ref.current) return;
      frame = requestAnimationFrame(write);
      const done = Math.min(Math.max((scrollFor(look.scroll.at) - from) / (to - from), 0), 1);
      if (Math.abs(done - shown) < 0.002) return;
      shown = done;
      ref.current.style.setProperty("--done", done.toFixed(3));
      ref.current.dataset.away = done === 0;
    };
    write();
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <button ref={ref} type="button" className="bp-scroll bp-onward" data-ui data-away="true" onClick={() => goTo(CONTACT_PLACE)}>
      <span>Scroll to contact me</span>
      <span aria-hidden="true">Scroll to contact me</span>
    </button>
  );
}

/** The way to the pages around the house: the pen takes the house back, line by line, and only the small
    one stays in its corner, all of it real. The next page has it on the same spot (components/pages/house).
    From the map it is the same: it goes back into its corner first. */
function PagesLink({ className = "bp-line" }) {
  const leave = (e) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault();
    const { href } = e.currentTarget;
    setUi({ leaving: true });
    setTimeout(() => window.location.assign(href), UNDRAWING * 1000 + 60);
  };
  return (
    <a className={`${className} bp-pages`} data-ui href="/work/" onClick={leave}>
      Work &amp; writing
    </a>
  );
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
  const born = useRef(Infinity);
  const close = () => setUi({ open: null });
  // beside the thing. A hand that plays is not on its way out, not even when it slips off the strings
  const leave = (e) => {
    const { pressedAt, pressedX, pressedY } = look.pointer;
    if (pressedAt < born.current) return; // the tap that opened it: on a phone its click lands here
    if (look.onStrings(e.clientX, e.clientY) || (thing.invite && Math.hypot(e.clientX - pressedX, e.clientY - pressedY) > 8)) return;
    close();
  };
  useEffect(() => {
    born.current = performance.now();
    back.current?.focus({ preventScroll: true });
    const onKey = (e) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const rows = thing.rows ?? thing.title.split(" ");
  const longest = Math.max(...rows.map((row) => row.length + (row.includes("m") ? 0.4 : 0))); // an m is a wide one
  return (
    <section className="bp-story" data-ui data-node={thing.node} role="dialog" aria-modal="true" aria-label={thing.title} onClick={leave} onWheel={close}>
      <div onClick={(e) => e.stopPropagation()}>
        <h2 style={{ "--letters": Math.max(longest, 4), "--wide": longest > 6 ? "112%" : "150%", "--em": longest > 6 ? 0.74 : 1.04 }}>
          {thing.title}
        </h2>
        {thing.text.map((line) => (
          <p key={line}>{line}</p>
        ))}
        {thing.invite && <p className="bp-invite">{thing.invite}</p>}
        <div className="bp-story-actions">
          {thing.link && (
            <a className="bp-solid" href={thing.link.url} target="_blank" rel="noopener noreferrer">
              {thing.link.name}
            </a>
          )}
          {thing.making && (
            <button type="button" className="bp-solid" onClick={openMaking}>
              See how I built this house
            </button>
          )}
          <button ref={back} type="button" className="bp-line" onClick={close}>
            Back to the house
          </button>
        </div>
      </div>
    </section>
  );
}

/** A round button at the top. It is of glass, so the picture of the house has to know where it is. */
function RoundGlass({ side, isAway, className = "", children }) {
  const head = useRef(null);
  useEffect(() => {
    const glass = look.glass[side];
    const measure = () => {
      const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = head.current;
      glass.x = offsetLeft + offsetWidth / 2;
      glass.y = offsetTop + offsetHeight / 2;
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [side]);
  useEffect(() => {
    look.glass[side].aim = isAway ? 0 : 1;
    return () => void (look.glass[side].aim = 0);
  }, [side, isAway]);
  return (
    <div ref={head} className={`bp-head ${className}`} data-away={isAway}>
      {children}
    </div>
  );
}

export default function Interface({ activeStep, failed, sizes }) {
  const ui = useUi();
  const [arrived, setArrived] = useState(false);
  const last = useRef(null);
  useEffect(() => {
    if (ui.open) last.current = ui.open;
  }, [ui.open]);

  useEffect(() => setUi({ step: activeStep }), [activeStep]);

  // loading (the miniature) -> shrinking (it goes into its corner) -> lines (the house draws itself) -> real,
  // see Blueprint.jsx
  const [HouseMap, setHouseMap] = useState(null);
  useEffect(() => {
    bringMap().then(
      (it) => setHouseMap(() => it),
      () => {}, // then the corner is a picture, and the map a list
    );
  }, []);
  const withoutMap = useCallback(() => setHouseMap(null), []);
  const shrink = useCallback(() => setUi({ phase: "shrinking" }), []);
  const openHouse = useCallback(() => setUi({ phase: "lines" }), []);
  useEffect(() => {
    if (ui.phase !== "shrinking") return;
    if (!HouseMap || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return openHouse();
    look.isCovered = true;
    return () => {
      look.isCovered = false;
    };
  }, [ui.phase, HouseMap, openHouse]);

  // a place picked on the map: contact waits until the camera is there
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

  // back with the back button: the browser may show the house exactly as it was left
  useEffect(() => {
    const onShow = (e) => e.persisted && setUi({ leaving: false, map: false });
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const { phase, step, open, map, making, leaving } = ui;
  const free = phase === "real" && !open && !map && !making;
  const loading = phase === "loading" || phase === "shrinking";
  const contact = phase === "real" && step === "contact" && arrived && !map && !open;

  const covered = map && Boolean(HouseMap);
  const stage = leaving ? "leave" : map ? "map" : { loading: "wait", shrinking: "shrink" }[phase] ?? "corner";
  // behind it nobody sees the house: its pictures can wait
  useEffect(() => {
    if (!covered) return;
    const timer = setTimeout(() => (look.isCovered = true), 340);
    return () => {
      clearTimeout(timer);
      look.isCovered = false;
    };
  }, [covered]);

  // for the statistics
  const inside = phase === "real" && step !== "intro";
  useEffect(() => {
    if (inside) track("house_enter");
  }, [inside]);
  useEffect(() => {
    if (contact) track("contact_view");
  }, [contact]);
  useEffect(() => {
    if (open?.link) track("project_open", { project: open.title });
  }, [open]);
  useEffect(() => {
    if (making) track("making_open");
  }, [making]);

  return (
    <div className="bp" data-phase={phase} data-leaving={leaving} style={COLORS} onWheel={open || map ? undefined : scrollOn}>
      {phase !== "real" && <Loading sizes={sizes} isTaken={Boolean(HouseMap)} onDone={shrink} />}
      {!loading && (
        <>
          <RoundGlass side={0} isAway={Boolean(open || map || leaving)}>
            <DayNight />
          </RoundGlass>
          <RoundGlass side={1} className="bp-music" isAway={leaving}>
            <MusicSwitch />
          </RoundGlass>
        </>
      )}
      {(ui.stuck || failed) && (
        <div className="bp-close bp-stuck" data-ui>
          <button type="button" className="bp-line" onClick={() => window.location.reload()}>
            Load the house again
          </button>
          <a className="bp-line" href="/work/">
            Work &amp; writing
          </a>
        </div>
      )}
      {free && <Things step={step} last={last} />}
      {(free || (phase === "real" && open?.stand)) && (
        <div id="answers" className="bp-answers" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <span>play</span>
        </div>
      )}
      {phase === "lines" && <Painting />}
      {phase === "real" && step === "intro" && !map && !making && <ClimbIn />}
      {free && step === LAST_ROOM.id && arrived && <Onward />}
      {contact && (
        <section className="bp-contact" aria-label="Contact">
          <div>
            <p>Erfan Mirasadi</p>
            <PagesLink />
          </div>
          {CONTACT.map(({ name, url }) => (
            <a key={name} data-ui href={url} target="_blank" rel="noopener noreferrer">
              {name}
            </a>
          ))}
        </section>
      )}
      {open && <Story key={open.node} thing={open} />}
      {making && !map && <Making step={ui.made ?? 0} outside={step === "intro"} onGo={goTo} />}
      <div className="bp-map-paper" data-on={covered} aria-hidden="true" />
      {HouseMap && (
        <HouseMap look={look} stage={stage} isAway={Boolean(open || making)} step={step} onGo={goTo} onUncover={openHouse} onFail={withoutMap} />
      )}
      {map && (
        <div className="bp-close">
          <PagesLink className="bp-solid" />
          <button type="button" className="bp-line" data-ui onClick={() => setUi({ map: false })}>
            Close
          </button>
        </div>
      )}
      <Corner view={map && !HouseMap ? "large" : loading || open || making || map ? "away" : "small"} step={step} onGo={goTo}>
        {!loading && !HouseMap && <SmallHouse />}
      </Corner>
    </div>
  );
}
