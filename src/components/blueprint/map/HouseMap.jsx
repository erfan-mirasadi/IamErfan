"use client";

import { useEffect, useRef } from "react";
import { PLACES } from "../things";
import { drawnIn, onScreen } from "../../pages/house/wire";
import { loadLines, MapDrawing, standingAt } from "./drawing";
import { onHood, walkAt } from "./walk";
import { AREAS, FLOOR, HOUSE, NAMES, VIEWS, WAY, WINDOW } from "./views.mjs";

const RISING = 1.15; // seconds it takes from its corner until the house stands
const LANDING = 0.8; // and back
const NAMES_AT = 0.62; // the names come when it has come this far
const LEAN = { yaw: 0.05, pitch: 0.035 }; // how far the pointer turns it

const BIRD = [27, 396]; // its middle on the floor plan (eagle.json)

const CONTACT = PLACES.findIndex(({ id }) => id === "contact");

const clamp = (v) => Math.min(Math.max(v, 0), 1);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const inOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mixPose = (a, b, t) => Object.fromEntries(Object.keys(b).map((key) => [key, mix(a[key], b[key], t)]));

const viewNow = () => (window.innerWidth >= window.innerHeight ? "wide" : "tall");
/** Everything the map needs. Called when somebody is about to open it. */
export const loadMap = () => loadLines(viewNow());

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
 * The map: the small drawing leaves its corner and is the house, opened from above. Every place has its
 * name, lights up under the pointer, and a click walks there. Closed, it goes back into its corner.
 * The bird on the hood is the one of the small drawing (#eagle in HouseDrawing.jsx), laid on these lines.
 * It draws only while something changes.
 * look: where the visitor stands (blueprint/state.js). It is handed in and not imported, because
 * that file needs three.js: a part that loads later and shares three.js with the house would keep
 * it from being packed as tightly, and the first download would grow by 10 KB.
 * onLand: it is back in its corner. onFail: this browser cannot draw it.
 */
export default function HouseMap({ look, open, step, onGo, onLand, onFail }) {
  const canvas = useRef(null);
  const nav = useRef(null);
  const you = useRef(null);
  const bird = useRef(null);
  const map = useRef(null); // everything that moves
  const land = useRef(onLand);
  const go = useRef(onGo);
  useEffect(() => {
    land.current = onLand;
    go.current = onGo;
  });

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const me = {
      drawing: null,
      view: null,
      open: false,
      up: 0, // 0 = small in its corner, 1 = the house
      over: -1, // the place under the pointer
      lit: new Float32Array(AREAS.length),
      inks: new Float32Array(WAY + 1).fill(1),
      lean: { x: 0, y: 0 },
      pointer: { x: 0, y: 0 },
      at: 0,
      pose: null,
      frame: 0,
      before: 0,
      isStale: true, // something other than time changed
    };
    map.current = me;

    const standing = () => {
      const { yaw, pitch, deep, span, middle } = VIEWS[me.view];
      const { left, top, width, height } = me.box;
      const scale = Math.min(width / span.wide, height / span.high);
      return {
        x: left + width / 2 - middle[0] * scale,
        y: top + height / 2 + middle[1] * scale,
        scale,
        yaw: yaw + me.lean.x * LEAN.yaw,
        pitch: pitch + me.lean.y * LEAN.pitch,
        deep,
        wide: Math.min(Math.max(scale / 21, 1), 1.7),
      };
    };

    /** Where the small drawing stands in its corner. */
    me.findCorner = () => {
      me.corner = drawnIn(document.querySelector(".bp-plan svg").getBoundingClientRect());
    };
    /** That, and the part of the window that is free for the house. */
    const measure = () => {
      me.findCorner();
      me.box = nav.current.getBoundingClientRect();
    };
    /** The names, large, on their places around the house. They only move when the window changes. */
    const write = () => {
      measure();
      const { x, y, scale } = standing();
      const { left, top } = me.box;
      const { style, dataset } = nav.current;
      style.setProperty("--meter", `${scale.toFixed(2)}px`);
      dataset.view = me.view;
      me.ends = NAMES[me.view].map(({ at, end, side }, i) => {
        const item = nav.current.children[i];
        const spot = [x + end[0] * scale - left, y - end[1] * scale - top];
        item.dataset.side = side;
        item.firstElementChild.style.transform = `translate(${spot.map((v) => `${v.toFixed(1)}px`).join(", ")})`;
        return { spot, line: item.lastElementChild, at };
      });
    };
    /** Their lines and the visitor, on top of the drawing. */
    const place = (pose) => {
      for (const { spot, line, at } of me.ends) {
        const [x, y] = onScreen(pose, at).map((v, i) => v - [me.box.left, me.box.top][i]);
        const [dx, dy] = [spot[0] - x, spot[1] - y];
        line.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${Math.atan2(dy, dx).toFixed(4)}rad)`;
        line.style.setProperty("--far", Math.hypot(dx, dy).toFixed(1));
      }
      const spot = standingAt(me.at, me.view);
      const [o, a, b] = [[0, 0], [0.1, 0], [0, 0.1]].map(([x, z]) => onScreen(pose, [spot.x + x, FLOOR, spot.z + z]));
      const turn = [a[0] - o[0], a[1] - o[1], b[0] - o[0], b[1] - o[1], o[0], o[1]].map((v) => v.toFixed(4)).join(",");
      you.current.style.transform = `matrix(${turn}) rotate(${look.camera.yaw.toFixed(3)}rad) scale(0.72)`;
    };

    const tick = (now) => {
      me.frame = requestAnimationFrame(tick);
      const dt = Math.min((now - me.before) / 1000, 0.1);
      me.before = now;
      const follow = (value, goal, seconds) => {
        if (Math.abs(goal - value) < 0.002) {
          if (value !== goal) me.isStale = true;
          return goal;
        }
        me.isStale = true;
        return value + (goal - value) * (1 - Math.exp(-dt / seconds));
      };
      const goal = me.open ? 1 : 0;
      if (me.up !== goal) {
        me.isStale = true;
        me.up = calm.matches ? goal : clamp(me.up + (me.open ? dt / RISING : -dt / LANDING));
        nav.current.dataset.on = you.current.dataset.on = me.open && me.up > NAMES_AT;
        if (!me.open && me.up < 0.3 && !me.hasLanded) {
          me.hasLanded = true;
          land.current();
        }
      }
      if (me.up === 0 && !me.open) {
        cancelAnimationFrame(me.frame);
        me.frame = 0;
        canvas.current.style.visibility = bird.current.style.visibility = "hidden";
        me.drawing.rest();
        return;
      }
      me.lean.x = follow(me.lean.x, me.pointer.x, 0.35);
      me.lean.y = follow(me.lean.y, me.pointer.y, 0.35);
      for (let i = 0; i < AREAS.length; i++) me.lit[i] = follow(me.lit[i], i === me.over ? 1 : 0, 0.09);
      if (look.scroll.at !== me.at) [me.at, me.isStale] = [look.scroll.at, true];
      if (!me.isStale) return;
      me.isStale = false;

      const some = Math.max(...me.lit); // one place is lit: everything else steps back
      me.inks.fill(1);
      me.lit.forEach((lit, i) => (me.inks[i] = mix(mix(0.95, 0.4, some), 1.45, lit)));
      me.inks[HOUSE] = mix(0.5, 0.28, some);
      me.inks[WINDOW] = mix(0.95, 0.4, some);
      me.inks[WAY] = mix(0.3, 1, me.lit[CONTACT]); // to the end of the walk
      const pose = me.up === 1 ? standing() : mixPose(me.corner, standing(), inOut(me.up));
      const alpha = smooth(clamp(me.up * 5));
      canvas.current.style.visibility = bird.current.style.visibility = "visible";
      me.drawing.draw({ ...pose, alpha, solid: alpha, lit: me.lit, inks: me.inks, walked: walkAt(me.at).part });
      const [o, a, b] = [[0, 0], [1, 0], [0, 1]].map(([x, y]) => onScreen(pose, onHood([BIRD[0] + x, BIRD[1] + y])));
      bird.current.style.transform = `matrix(${[a[0] - o[0], a[1] - o[1], b[0] - o[0], b[1] - o[1], ...o].map((v) => v.toFixed(4)).join(",")})`;
      bird.current.style.opacity = alpha;
      if (me.up > NAMES_AT) place(standing());
      me.pose = pose;
    };

    me.wake = () => {
      me.isStale = true;
      if (me.frame || !me.drawing) return;
      me.before = performance.now();
      me.frame = requestAnimationFrame(tick);
    };
    /** The lines for this shape of the window. */
    me.fit = async () => {
      if (!me.open) return;
      const view = viewNow();
      if (me.view === view) {
        write();
        return me.wake();
      }
      const lines = await loadLines(view);
      if (view !== viewNow() || !canvas.current) return;
      if (me.drawing) me.drawing.change(lines);
      else {
        me.drawing = new MapDrawing(canvas.current, lines);
        canvas.current.addEventListener("webglcontextrestored", me.wake);
      }
      me.view = view;
      write();
      me.wake();
    };

    /** The place whose floor is under the pointer. */
    const pick = (x, y) =>
      AREAS.findIndex((area) => {
        if (!area) return false;
        const [x1, z1, x2, z2] = area;
        return isIn([[x1, z1], [x2, z1], [x2, z2], [x1, z2]].map(([px, pz]) => onScreen(me.pose, [px, FLOOR, pz])), x, y);
      });
    const isFree = (e) => me.open && me.up === 1 && !(e.target instanceof Element && e.target.closest("[data-ui]"));
    const onMove = (e) => {
      if (e.pointerType !== "mouse") return;
      me.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      me.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
      if (!isFree(e)) return;
      me.over = pick(e.clientX, e.clientY);
      document.documentElement.style.cursor = me.over < 0 ? "" : "pointer";
    };
    const onClick = (e) => {
      const found = isFree(e) ? pick(e.clientX, e.clientY) : -1;
      if (found >= 0) go.current(PLACES[found]);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("click", onClick);
    const onResize = () => me.fit().catch(() => {}); // no lines for the other shape: these stay
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(me.frame);
      document.documentElement.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("click", onClick);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    const me = map.current;
    me.open = open;
    me.hasLanded = false;
    me.over = -1;
    document.documentElement.style.cursor = "";
    if (open) me.fit().catch(onFail);
    else {
      nav.current.dataset.on = you.current.dataset.on = false;
      if (me.frame) {
        me.findCorner();
        me.wake();
      } else onLand(); // it never took off
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const over = (i) => () => {
    map.current.over = i;
  };
  return (
    <div className="bp-map" inert={!open}>
      <canvas ref={canvas} aria-hidden="true" />
      <svg ref={bird} className="bp-map-bird" viewBox="-20 -16 40 32" aria-hidden="true">
        <use href="#eagle" x={-BIRD[0]} y={-BIRD[1]} />
      </svg>
      <svg ref={you} className="bp-map-you" viewBox="-40 -40 80 80" aria-hidden="true">
        <path d="M0 0L-19 -34A39 39 0 0 1 19 -34Z" />
        <circle r="6" />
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
