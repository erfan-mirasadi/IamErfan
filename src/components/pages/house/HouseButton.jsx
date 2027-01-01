"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- the house and the pages around it are a document of their own each */

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/lib/track";
import { MAKET } from "../../blueprint/map/views.mjs";
import { drawnIn, loadWire, Wire } from "./wire";

const FLIGHT = 1.55; // seconds from the corner to the front of the house
const ARRIVAL = 1.7; // seconds the house takes from its corner to a stage
const PATIENCE = 900; // ms a click waits for the lines, for fingers that never rested on the button
const DRAWING = 2.4; // seconds the pen takes, for visitors who do not come from the house
const DEEP = 0.017; // how strong the perspective is while the house stands
const TILT = 0.52; // from how high one looks at it
const SPAN = { wide: 45, high: 33 }; // meters the turning house needs on a stage

const clamp = (v) => Math.min(Math.max(v, 0), 1);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const inOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const bend = (a, b, c, t) => mix(mix(a, b, t), mix(b, c, t), t); // from a to c, on the way past b
const wholeTurn = (yaw) => Math.round(yaw / (2 * Math.PI)) * 2 * Math.PI;
const mixPose = (a, b, t) => Object.fromEntries(Object.keys(b).map((key) => [key, mix(a[key], b[key], t)]));

/** The house standing as the miniature of the next page does (blueprint/loading). */
function asMaket() {
  const [w, h] = [window.innerWidth, window.innerHeight];
  const { yaw, pitch, span, high, middle } = window.matchMedia("(max-aspect-ratio: 4 / 5)").matches ? MAKET.tall : MAKET.wide;
  const scale = Math.min(w, h / high) / span;
  return { x: w / 2 - middle[0] * scale, y: h / 2 + middle[1] * scale, scale, yaw, pitch, deep: 0, wide: 1 };
}

let isFetched = false;
/** Someone is about to go in: the first files of the house can already be on their way. */
function fetchAhead(files) {
  if (isFetched || navigator.connection?.saveData) return;
  isFetched = true;
  for (const { href, as, crossOrigin } of files) {
    const link = Object.assign(document.createElement("link"), { rel: "prefetch", href });
    if (as) link.as = as;
    if (crossOrigin !== undefined) link.crossOrigin = crossOrigin || "anonymous";
    document.head.append(link);
  }
}

/**
 * The way back into the 3D house. It is the small drawing from the corner of the house, on the same
 * spot. Under the pointer it lifts and turns, and a click turns it once and sets it down as the
 * miniature the house starts with: the next page goes on with the same picture. A page can give the house
 * a stage (data-house-stage), there it stands large until one scrolls on.
 * Without scripts, or for visitors who like it calm, it is a link and nothing else.
 */
export default function HouseButton({ plan, files }) {
  const link = useRef(null);
  const canvas = useRef(null);
  const landed = useRef(null);
  const cover = useRef(null);
  const house = useRef(null); // everything that moves, shared by the effects below
  const path = usePathname();

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const me = {
      wire: null, // the lines, when they are here
      stage: null,
      hover: 0,
      isNear: false,
      since: 0, // when the house began to stand up on this stage
      cameFrom: "", // "house": the drawing was already in its corner, so it takes off from there
      turn: 0.62,
      lean: { x: 0, y: 0 }, // the pointer turns it a little
      pointer: { x: 0, y: 0 },
      isGoing: false, // the button was pressed
      leaving: 0, // when the flight started
      from: null, // the pose it started in
      pose: null,
      frame: 0,
      before: 0,
      calm,
    };
    house.current = me;

    const show = (pose, alpha, inFront) => {
      const { style } = canvas.current;
      if (alpha <= 0.002) {
        style.visibility = "hidden";
        return;
      }
      style.visibility = "visible";
      style.zIndex = inFront ? 61 : 0;
      me.pose = pose;
      me.wire.draw({ ...pose, alpha });
    };

    const tick = (now) => {
      me.frame = 0;
      if (!me.wire || document.hidden) return;
      const dt = Math.min((now - me.before) / 1000, 0.05);
      me.before = now;
      const corner = drawnIn(link.current.firstElementChild.getBoundingClientRect());
      // the same corner, but with the turns the house has made by now
      const cornerAt = (yaw) => ({ ...corner, yaw: corner.yaw + wholeTurn(yaw - corner.yaw) });

      if (me.leaving) {
        const t = clamp((now - me.leaving) / 1000 / FLIGHT);
        const [a, z] = [me.from, asMaket()];
        const e = inOut(t);
        const tall = Math.min(window.innerWidth / SPAN.wide, window.innerHeight / SPAN.high) * 1.12;
        show(
          {
            x: mix(a.x, z.x, smooth(clamp(t * 1.5))),
            y: mix(a.y, z.y, smooth(clamp(t * 1.5))),
            scale: bend(a.scale, tall * 1.6, z.scale, e),
            yaw: mix(a.yaw, z.yaw + wholeTurn(a.yaw - z.yaw) + 2 * Math.PI, e),
            pitch: bend(a.pitch, 0.1, z.pitch, e),
            deep: bend(a.deep, 0.042, 0, e),
            wide: bend(a.wide, 1.5, 1, e),
          },
          1 - smooth(clamp((t - 0.82) / 0.18)),
          true,
        );
        landed.current.style.opacity = smooth(clamp((t - 0.72) / 0.28));
        if (t === 1) return window.location.assign(to);
        me.frame = requestAnimationFrame(tick);
        return;
      }

      me.hover += ((me.isNear ? 1 : 0) - me.hover) * (1 - Math.exp(-dt / 0.14));
      if (!me.isNear && me.hover < 0.004) me.hover = 0;
      me.lean.x += (me.pointer.x - me.lean.x) * (1 - Math.exp(-dt / 0.5));
      me.lean.y += (me.pointer.y - me.lean.y) * (1 - Math.exp(-dt / 0.5));
      if (!me.calm.matches) me.turn += dt * (me.hover > 0 ? 0.5 : 0.11);

      let away = 1; // 0 = on the stage, 1 = in the corner
      let pose = corner;
      let drawn = 1;
      let isArriving = false; // still taking off from the corner
      if (me.stage) {
        const box = me.stage.getBoundingClientRect();
        me.since ||= now;
        const old = (now - me.since) / 1000;
        away = clamp((-box.top - box.height * 0.06) / (box.height * 0.62));
        const standing = {
          x: box.left + box.width / 2,
          y: box.top + box.height * 0.52,
          scale: Math.min(box.width / SPAN.wide, box.height / SPAN.high),
          yaw: me.turn + me.lean.x * 0.35,
          pitch: TILT + me.lean.y * 0.12,
          deep: DEEP,
          wide: 1,
        };
        if (me.calm.matches) drawn = 1; // it just stands there
        else if (me.cameFrom === "house") {
          isArriving = old < ARRIVAL;
          away = Math.max(away, 1 - inOut(clamp(old / ARRIVAL)));
        } else drawn = clamp(old / DRAWING);
        pose = me.calm.matches ? standing : mixPose(standing, cornerAt(standing.yaw), smooth(away));
      }
      let there = smooth(clamp((1 - away) * 5)); // how much of it is the turning house and not the drawing
      if (me.hover && away === 1) {
        const up = smooth(me.hover);
        const { width } = link.current.getBoundingClientRect();
        pose = mixPose(cornerAt(me.turn), { x: corner.x - width * 0.1, y: corner.y - width * 0.1, scale: corner.scale * 1.12, yaw: me.turn, pitch: TILT, deep: DEEP, wide: 1 }, up);
        there = smooth(clamp(up * 4));
      }
      link.current.style.setProperty("--plan", (1 - there).toFixed(3));
      link.current.style.setProperty("--here", smooth(clamp(away * 2 - 1)).toFixed(3));
      show({ ...pose, drawn }, me.calm.matches ? 1 - away : there, away === 1);
      if (me.hover || isArriving || (me.stage && away < 1 && !me.calm.matches)) me.frame = requestAnimationFrame(tick);
    };

    me.wake = () => {
      if (me.frame || !me.wire) return;
      me.before = performance.now();
      me.frame = requestAnimationFrame(tick);
    };
    me.load = () =>
      (me.loading ??= loadWire()
        .then((lines) => {
          me.wire = new Wire(canvas.current, lines);
          me.wake();
        })
        .catch(() => {})); // no lines: the drawing stays, and it is still a link

    let to = "/"; // or a certain way into the house, like /#steps
    const enter = async () => {
      if (me.isGoing) return;
      me.isGoing = true;
      cover.current.dataset.on = "true";
      if (!me.wire && !me.calm.matches) await Promise.race([me.load(), new Promise((resolve) => setTimeout(resolve, PATIENCE))]);
      fetchAhead(files);
      if (!me.wire || me.calm.matches) {
        landed.current.style.opacity = 1;
        me.leaving = 1;
        setTimeout(() => window.location.assign(to), me.calm.matches ? 60 : 420);
        return;
      }
      me.from = canvas.current.style.visibility === "visible" ? me.pose : drawnIn(link.current.firstElementChild.getBoundingClientRect());
      me.leaving = performance.now();
      link.current.style.setProperty("--plan", 0);
      me.wake();
    };
    const onClick = (e) => {
      const door = e.target.closest?.("a[data-house]");
      if (!door || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      track("house_open", { from: window.location.pathname });
      to = door.getAttribute("href");
      enter();
    };

    // back with the back button: the browser may show this page exactly as it was left
    const onShow = (e) => {
      if (!e.persisted) return;
      me.isGoing = false;
      me.leaving = 0;
      cover.current.dataset.on = "false";
      landed.current.style.opacity = 0;
      link.current.style.setProperty("--plan", 1);
      canvas.current.style.visibility = "hidden";
      me.wake();
    };
    const onMove = (e) => {
      if (e.pointerType !== "mouse") return;
      me.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      me.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    // on a narrow screen it would stand on the text: it steps aside while one reads on
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) > 8) {
        link.current.dataset.aside = y > last && y > 240;
        last = y;
      }
      if (me.stage) me.wake();
    };
    document.addEventListener("click", onClick);
    window.addEventListener("pageshow", onShow);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", me.wake);
    document.addEventListener("visibilitychange", me.wake);
    return () => {
      cancelAnimationFrame(me.frame);
      document.removeEventListener("click", onClick);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", me.wake);
      document.removeEventListener("visibilitychange", me.wake);
    };
  }, [files]);

  // a new page: does it have a stage?
  useEffect(() => {
    const me = house.current;
    me.stage = document.querySelector("[data-house-stage]");
    me.since = 0;
    let isFromHouse = false;
    try {
      const { origin, pathname } = new URL(document.referrer);
      isFromHouse = origin === window.location.origin && pathname === "/";
    } catch {}
    // inside these pages the plan is in the corner too
    me.cameFrom = isFromHouse || me.wire ? "house" : "";
    if (me.stage) me.load();
    me.wake();
  }, [path]);

  const near = (isNear) => () => {
    const me = house.current;
    me.isNear = isNear && !me.calm.matches;
    if (isNear) {
      me.load();
      fetchAhead(files);
    }
    me.wake();
  };
  return (
    <>
      <div ref={cover} className="house-cover" aria-hidden="true" />
      <canvas ref={canvas} className="house-wire" aria-hidden="true" />
      <div ref={landed} className="house-landing" aria-hidden="true">
        <div className="maket" />
      </div>
      <a
        ref={link}
        className="house"
        href="/"
        data-house
        onPointerEnter={near(true)}
        onPointerLeave={near(false)}
        onTouchStart={() => house.current.load()}
        onFocus={near(true)}
        onBlur={near(false)}
      >
        {plan}
        <span className="house-name">3D house</span>
        <span className="sr-only">, back to the walk through the house</span>
      </a>
    </>
  );
}
