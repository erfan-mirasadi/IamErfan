"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { PLACES } from "../things";
import { loadPictures, Miniature } from "./miniature";
import { clamp, inOut, inPicture, mix, mixPose, onLoading, onScreen, smooth, viewNow } from "./pose";
import { AREAS, FLOOR, MAP, NAMES } from "./views.mjs";
import { walkAt } from "./walk";

const RISING = { wait: 0, seconds: 1.15, swing: -0.34 }; // from its corner until the large map stands
const LANDING = { wait: 0, seconds: 0.8, swing: -0.2 }; // and back
const SHRINKING = { wait: 0.7, seconds: 1.5, swing: -0.3 }; // from the loading screen into the corner
const UNCOVER = 1.05; // seconds of that, then the house behind it begins
const DRAINING = 1.5; // seconds until all colour has run out of it
const FILLING = 0.75; // and until it is back, on the way to the other pages
const YARD = 1.3; // seconds the yard takes to turn real, after it has landed
const NAMES_AT = 0.62; // the names come when it has come this far
const LEAN = { yaw: 0.13, pitch: 0.07 }; // how far the pointer turns it
const MARGIN = 0.1; // around the small one: room to lift under the pointer
const END = 31; // meters: the visitor never stands farther away from the house than this, there the yard ends

/** Everything the map needs, while the house is still loading. */
export const loadMap = () => loadPictures(viewNow());

/** What lights up when the pointer is on a place: [x, z, meters]. */
const LIGHTS = AREAS.map((area, i) => {
  if (!area) return [NAMES.wide[i].at[0], NAMES.wide[i].at[2], 2.6];
  const [x1, z1, x2, z2] = area;
  return [(x1 + x2) / 2, (z1 + z2) / 2, Math.hypot(x2 - x1, z2 - z1) / 2 + 0.6];
});

/** Is the point inside this shape with four corners? */
function isIn(corners, x, y) {
  let side = 0;
  return corners.every(([ax, ay], i) => {
    const [bx, by] = corners[(i + 1) % corners.length];
    const turn = Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
    side ||= turn;
    return turn === side;
  });
}

/**
 * The miniature of the loading screen, for the rest of the visit. It shrinks into the corner and turns into a
 * wireframe on the way. There it is of glass, and every place one walks to goes on in it like neon. Under the
 * pointer it has its colours. Opened it is the map: every place has its name, lights up, and a click walks there.
 * It draws only while something changes, and in its corner the canvas is as small as the house.
 * stage: "wait" (the house loads), "shrink", "corner", "map" or "leave" (to the other pages: there it stands in
 * the same corner as a picture, all of it real).
 * look: where the visitor stands (blueprint/state.js). It is handed in and not imported, because that file needs
 * three.js: a part that loads later and shares three.js with the house would keep it from being packed as
 * tightly, and the first download would grow by 10 KB.
 * onUncover: the house behind it can begin. onFail: this browser cannot draw it.
 */
export default function HouseMap({ look, stage, isAway, step, onGo, onUncover, onFail }) {
  const canvas = useRef(null);
  const nav = useRef(null);
  const you = useRef(null);
  const map = useRef(null); // everything that moves
  const events = useRef({});
  useEffect(() => {
    events.current = { onGo, onUncover, onFail };
  });

  useLayoutEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const me = {
      miniature: null,
      view: null, // "wide" or "tall", when its pictures are here
      stage: "wait",
      flight: null, // { from: a pose, wait, seconds, swing, gone: seconds }
      drained: 1,
      yard: 0,
      at: 0, // where the visitor is on the walk
      far: 0, // and how far they came
      yaw: 0,
      over: -1, // the place under the pointer
      light: [0, 0, -1],
      lift: 0,
      quiet: 0,
      isNear: false, // the pointer is on the corner
      lean: { x: 0, y: 0 },
      pointer: { x: 0, y: 0 },
      pose: null,
      frame: 0,
      before: 0,
      isStale: true, // something other than time changed
    };
    map.current = me;

    const standing = () => {
      const { span, middle } = MAP[me.view];
      const { left, top, width, height } = me.box;
      const scale = Math.min(width / span.wide, height / span.high);
      const { yaw, pitch } = me.corner;
      return { x: left + width / 2 - middle[0] * scale, y: top + height / 2 + middle[1] * scale, scale, yaw, pitch };
    };
    /** Under the pointer it comes a little closer. */
    const inCorner = () => {
      const { left, top, width } = me.spot;
      return inPicture({ left: left - width * 0.05 * me.lift, top: top - width * 0.03 * me.lift, width: width * (1 + 0.06 * me.lift) }, me.view);
    };
    /** The corner, and the part of the window that is free for the large one. */
    const measure = () => {
      me.spot = document.querySelector(".corner").getBoundingClientRect();
      me.corner = inPicture(me.spot, me.view);
      me.box = nav.current.getBoundingClientRect();
    };
    /** The names, large, on their places around the house. They only move when the window changes. */
    const write = () => {
      measure();
      const { x, y, scale } = standing();
      const { left, top } = me.box;
      nav.current.style.setProperty("--meter", `${scale.toFixed(2)}px`);
      nav.current.dataset.view = me.view;
      me.ends = NAMES[me.view].map(({ at, end, side }, i) => {
        const item = nav.current.children[i];
        const spot = [x + end[0] * scale - left, y - end[1] * scale - top];
        item.dataset.side = side;
        item.firstElementChild.style.transform = `translate(${spot.map((v) => `${v.toFixed(1)}px`).join(", ")})`;
        return { spot, line: item.lastElementChild, at };
      });
    };
    /** Their lines, on top of the house. */
    const pin = (pose) => {
      for (const { spot, line, at } of me.ends) {
        const [x, y] = onScreen(pose, at).map((v, i) => v - [me.box.left, me.box.top][i]);
        const [dx, dy] = [spot[0] - x, spot[1] - y];
        line.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${Math.atan2(dy, dx).toFixed(4)}rad)`;
        line.style.setProperty("--far", Math.hypot(dx, dy).toFixed(1));
      }
    };
    /** The visitor: a pin on the floor, and the light of their eyes. few: as in miniature.js, they stay readable. */
    const stand = (pose, few) => {
      const { x, z: back } = walkAt(me.at);
      const z = Math.min(back, END);
      const size = mix(1, 1.9, few);
      const sight = mix(1, 1.25, few); // it ends before the bird on the car
      const [o, a, b, up] = [[x, FLOOR, z], [x + 1, FLOOR, z], [x, FLOOR, z + 1], [x, FLOOR + 2.3 * size, z]].map((point) => onScreen(pose, point));
      const floor = [a[0] - o[0], a[1] - o[1], b[0] - o[0], b[1] - o[1], 0, 0].map((v) => v.toFixed(3)).join(" ");
      const [eyes, stem, head] = you.current.children;
      you.current.style.transform = `translate3d(${o.map((v) => `${v.toFixed(1)}px`).join(", ")}, 0)`;
      eyes.setAttribute("transform", `matrix(${floor}) rotate(${((me.yaw * 180) / Math.PI).toFixed(1)}) scale(${sight.toFixed(2)})`);
      stem.setAttribute("d", `M0 0V${(up[1] - o[1]).toFixed(1)}`);
      head.setAttribute("cy", (up[1] - o[1]).toFixed(1));
      head.setAttribute("r", mix(8, 4.5, few).toFixed(1));
    };

    const draw = () => {
      const { flight, stage } = me;
      const isLarge = stage === "map" || Boolean(flight);
      const gone = flight ? clamp((flight.gone - flight.wait) / flight.seconds) : 1;
      const goal = stage === "map" ? standing() : inCorner();
      const pose = flight ? mixPose(flight.from, goal, inOut(gone)) : goal;
      const swing = flight ? flight.swing * Math.sin(Math.PI * clamp(flight.gone / (flight.wait + flight.seconds))) : 0;
      pose.yaw += swing + me.lean.x * LEAN.yaw;
      pose.pitch += swing * -0.25 + me.lean.y * LEAN.pitch;
      me.pose = pose;

      const { left, top, width, height } = me.spot;
      const more = width * MARGIN;
      const box = isLarge
        ? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
        : { left: left - more, top: top - more, width: width + 2 * more, height: height + 2 * more };
      if (me.isLarge !== isLarge || me.wide !== box.width) {
        [me.isLarge, me.wide] = [isLarge, box.width];
        Object.assign(canvas.current.style, Object.fromEntries(Object.entries(box).map(([key, v]) => [key, `${v}px`])));
      }
      const few = 1 - smooth(clamp((pose.scale * Math.min(window.devicePixelRatio, 2) - 13) / 13));
      me.miniature.draw({
        box,
        isMoving: Boolean(flight),
        pose,
        few,
        walked: me.far + 1.2 * smooth(clamp((me.far - 9.2) / 0.7)), // at the end all of it is real
        yard: me.yard,
        drained: me.drained,
        ground: flight?.isFirst ? 1 - smooth(clamp((flight.gone - 0.1) / 0.5)) : 0,
        quiet: me.quiet,
        lit: me.light,
      });
      stand(pose, few);
      you.current.dataset.on = me.yard > 0 && stage !== "leave";
      const isNamed = stage === "map" && gone > NAMES_AT;
      if (isNamed) pin(pose);
      nav.current.dataset.on = isNamed;
    };

    const tick = (now) => {
      me.frame = requestAnimationFrame(tick);
      const dt = Math.min((now - me.before) / 1000, 0.1);
      me.before = now;
      const change = (key, value) => {
        if (me[key] === value) return;
        me[key] = value;
        me.isStale = true;
      };
      const follow = (value, goal, seconds) => {
        if (value === goal) return value;
        me.isStale = true;
        return Math.abs(goal - value) < 0.002 ? goal : value + (goal - value) * (1 - Math.exp(-dt / seconds));
      };
      const isMap = me.stage === "map";
      if (me.flight) {
        me.isStale = true;
        const isCovered = me.flight.gone < UNCOVER;
        me.flight.gone += dt;
        if (me.flight.isFirst && isCovered && me.flight.gone >= UNCOVER) events.current.onUncover();
        if (me.flight.gone >= me.flight.wait + me.flight.seconds) me.flight = null;
      }
      change("drained", me.stage === "leave" ? Math.max(me.drained - dt / FILLING, 0) : Math.min(me.drained + dt / DRAINING, 1));
      if (!me.flight && me.stage !== "wait") change("yard", Math.min(me.yard + dt / YARD, 1));
      change("at", look.scroll.at);
      me.far = Math.max(me.far, me.at);
      if (Math.abs(look.camera.yaw - me.yaw) > 0.004) change("yaw", look.camera.yaw);
      me.lift = follow(me.lift, me.isNear && me.stage === "corner" ? 1 : 0, 0.09);
      me.quiet = follow(me.quiet, me.stage === "corner" && !me.isNear ? 1 : 0, me.isNear ? 0.12 : 0.3);
      me.lean.x = follow(me.lean.x, isMap ? me.pointer.x : 0, 0.2);
      me.lean.y = follow(me.lean.y, isMap ? me.pointer.y : 0, 0.2);
      if (me.over >= 0 && me.light[2] < 0) me.light = [...LIGHTS[me.over].slice(0, 2), -0.5];
      const lit = me.over >= 0 && me.light[0] === LIGHTS[me.over][0];
      me.light[2] = follow(me.light[2], lit ? LIGHTS[me.over][2] : -1, lit ? 0.16 : 0.07);
      if (!me.isStale) return;
      me.isStale = false;
      draw();
    };

    /** Sends it on its way: to its corner or to the middle of the window. */
    me.go = (next) => {
      const was = me.stage;
      me.stage = next;
      me.over = -1;
      me.isStale = true;
      document.documentElement.style.cursor = "";
      if (!me.view) {
        if (next === "shrink") events.current.onUncover();
        return;
      }
      const isMap = next === "map";
      if (next === "shrink") {
        measure();
        me.flight = { ...SHRINKING, from: onLoading(me.view), gone: 0, isFirst: true };
        me.drained = 0;
      } else if (isMap !== (was === "map")) {
        if (isMap) write();
        else measure();
        me.flight = calm.matches ? null : { ...(isMap ? RISING : LANDING), from: me.pose, gone: 0 };
      }
      draw();
    };

    /** The pictures for this shape of the window. */
    me.fit = async () => {
      const view = viewNow();
      if (me.miniature.view !== view) await me.miniature.show(view);
      if (view !== viewNow() || !canvas.current) return;
      me.view = view;
      write();
      draw(); // while the house loads nobody sees it, but then everything is warm
      if (!me.frame) me.frame = requestAnimationFrame(tick);
    };

    /** The place whose floor is under the pointer. */
    const pick = (x, y) =>
      AREAS.findIndex((area) => {
        if (!area) return false;
        const [x1, z1, x2, z2] = area;
        return isIn([[x1, z1], [x2, z1], [x2, z2], [x1, z2]].map(([px, pz]) => onScreen(me.pose, [px, FLOOR, pz])), x, y);
      });
    const isFree = (e) => me.stage === "map" && !me.flight && !(e.target instanceof Element && e.target.closest("[data-ui]"));
    const onMove = (e) => {
      if (e.pointerType !== "mouse") return;
      me.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      me.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
      me.isNear = e.target instanceof Element && Boolean(e.target.closest(".bp-corner-open"));
      if (!isFree(e)) return;
      me.over = pick(e.clientX, e.clientY);
      document.documentElement.style.cursor = me.over < 0 ? "" : "pointer";
    };
    const onClick = (e) => {
      const found = isFree(e) ? pick(e.clientX, e.clientY) : -1;
      if (found >= 0) events.current.onGo(PLACES[found]);
    };
    const refit = () => me.fit().catch(() => {}); // no pictures for the other shape: these stay
    const onRestored = () => {
      me.miniature.setUp();
      me.miniature.view = null;
      refit();
    };
    const { current } = canvas;
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("click", onClick);
    window.addEventListener("resize", refit);
    current.addEventListener("webglcontextrestored", onRestored);
    try {
      me.miniature = new Miniature(current);
      me.fit().catch(() => events.current.onFail());
    } catch {
      onFail();
    }
    return () => {
      cancelAnimationFrame(me.frame);
      document.documentElement.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("click", onClick);
      window.removeEventListener("resize", refit);
      current.removeEventListener("webglcontextrestored", onRestored);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // before the next paint: the loading screen goes in the same moment
  useLayoutEffect(() => map.current.go(stage), [stage]);

  const over = (i) => () => {
    map.current.over = i;
  };
  return (
    <div className="bp-map" data-away={isAway} inert={stage !== "map"}>
      <canvas ref={canvas} aria-hidden="true" />
      <svg ref={you} className="bp-map-you" aria-hidden="true">
        <g>
          <path d="M0 0L-1.5 -3.4A3.7 3.7 0 0 1 1.5 -3.4Z" />
          <circle r="0.75" />
        </g>
        <path />
        <circle />
      </svg>
      <nav ref={nav} aria-label="Rooms">
        {PLACES.map((place, i) => (
          <div key={place.id} className="bp-map-place" style={{ "--late": `${i * 0.045}s` }}>
            <button
              type="button"
              data-ui
              aria-current={place.id === step ? "step" : undefined}
              onPointerEnter={(e) => e.pointerType === "mouse" && over(i)()}
              onPointerLeave={over(-1)}
              onFocus={(e) => e.target.matches(":focus-visible") && over(i)()}
              onBlur={over(-1)}
              onClick={() => onGo(place)}
            >
              {place.name}
            </button>
            <i />
          </div>
        ))}
      </nav>
    </div>
  );
}
