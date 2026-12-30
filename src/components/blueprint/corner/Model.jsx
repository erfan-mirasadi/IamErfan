"use client";

import { useEffect, useRef } from "react";
import plan from "../plan.json";
import { INK, PAPER, SHADE } from "../colors";
import { PLACES } from "../things";
import { onScreen, PLAN } from "../../pages/house/wire";
import { walkAt } from "../map/walk";
import { cornerPose, END } from "./pose";
import { BIRD, CAR, FLOOR, HOOD, HOUSE, INNER, LIT, THINGS, WALL, WINDOW } from "./shapes";
import car from "./car.json";

const RISING = 0.95; // seconds the plan takes to stand up
const LYING = 0.5; // and to lie down again, on the way to the other pages
const HERE = "242, 180, 92"; // the lamp light of the large map
const GOLD = "#e0a94e"; // the bird on the car
const SETTLED = 4; // so many pictures in a row the plan has to stay where it is before it stands up
const PEEKS = 4; // so often it lifts by itself in a new room. Whoever opened the map knows
const PEEK = 1150; // ms: meanwhile a light walks through its rooms, that is where a click leads

const CAR_LINES = car.map((line) => Array.from({ length: line.length / 3 }, (_, i) => line.slice(i * 3, i * 3 + 3).map((v) => v / 100)));
const RING = Array.from({ length: 33 }, (_, i) => {
  const turn = (i / 16) * Math.PI;
  return [WINDOW.x + WINDOW.radius * Math.cos(turn), WINDOW.y + WINDOW.radius * Math.sin(turn), WINDOW.z];
});
let bird; // the drawing of the plan, as the browser wants it
const edges = (points) => points.map((point, i) => [point, points[(i + 1) % points.length]]);

const clamp = (v) => Math.min(Math.max(v, 0), 1);
const inOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

let isKnown = false; // the visitor has opened the map once
let peeks = 0;

/** The line around all of these points. */
function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (all) => {
    const kept = [];
    for (const p of all) {
      while (kept.length > 1) {
        const [a, b] = kept.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        kept.pop();
      }
      kept.push(p);
    }
    return kept.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Everything that does not move by itself, painted from the back to the front. */
function drawHouse(ink, pose, lights) {
  const thin = Math.min(Math.max(pose.scale / 5, 0.8), 1.25); // the same lines on every screen, a little finer on a phone
  const far = ([x, z]) => x * Math.sin(pose.yaw) + z * Math.cos(pose.yaw);
  const seen = (points) => points.map((point) => onScreen(pose, point));
  const path = (points, isClosed = true) => {
    ink.beginPath();
    for (const [x, y] of points) ink.lineTo(x, y);
    if (isClosed) ink.closePath();
  };
  const at = (points, high) => seen(points.map(([x, z]) => [x, FLOOR + high, z]));
  const line = (width, alpha = 1) => {
    ink.globalAlpha = alpha;
    ink.lineWidth = width * thin;
    ink.strokeStyle = INK;
    ink.stroke();
    ink.globalAlpha = 1;
  };
  const fill = (color, alpha = 1) => {
    ink.globalAlpha = alpha;
    ink.fillStyle = color;
    ink.fill();
    ink.globalAlpha = 1;
  };
  const side = ([a, b], high) => {
    path([...at([a, b], 0), ...at([b, a], high)]);
    fill(SHADE, 0.96);
    line(0.55, 0.55);
  };
  ink.lineJoin = ink.lineCap = "round";

  // the ground under both, with a soft edge that keeps the lines readable on every wall behind them
  ink.shadowColor = "rgba(30, 29, 32, 0.75)";
  ink.shadowBlur = 11 * thin * (window.devicePixelRatio || 1);
  path(at(CAR, 0));
  fill(PAPER, 0.9);
  path(at(HOUSE, 0));
  fill(PAPER, 0.9);
  ink.shadowBlur = 0;

  lights.forEach((light, i) => {
    if (light < 0.01 || !LIT[i]) return;
    path(at(LIT[i], 0.02));
    fill(`rgb(${HERE})`, 0.5 * light);
  });

  const solids = [
    ...edges(HOUSE).map((wall) => ({ wall })),
    ...INNER.map((wall) => ({ wall, isInner: true })),
    ...THINGS.map((thing) => ({ thing })),
  ].map((it) => {
    const base = it.wall ?? it.thing.base;
    return { ...it, far: base.reduce((sum, point) => sum + far(point), 0) / base.length };
  });
  for (const { wall, isInner, thing } of solids.sort((a, b) => a.far - b.far)) {
    if (wall) {
      side(wall, WALL);
      if (!isInner) continue;
      path(at(wall, WALL), false);
      line(1.1);
      continue;
    }
    for (const edge of edges(thing.base).sort(([a, b], [c, d]) => far(a) + far(b) - far(c) - far(d))) side(edge, thing.high);
    path(at(thing.base, thing.high));
    fill(PAPER);
    line(0.75, 0.9);
  }
  path(at(HOUSE, WALL));
  line(1.5);
  path(seen(RING));
  fill(PAPER);
  line(1.5);

  // the car, one dark body with its lines on it
  const lines = CAR_LINES.map(seen);
  path(hull(lines.flat()));
  fill(PAPER);
  for (const points of lines) {
    path(points, false);
    line(0.85, 0.95);
  }
  // the bird on its hood, laid on the sheet metal
  const spot = (x, y) => {
    const z = (BIRD.middle + (y - BIRD.middle) * BIRD.long) / PLAN.perMeter - PLAN.z;
    return onScreen(pose, [x / PLAN.perMeter - PLAN.x, HOOD.high - (z - HOOD.at) * HOOD.falls, z]);
  };
  const [o, a, b] = [spot(0, 0), spot(1, 0), spot(0, 1)];
  ink.save();
  ink.transform(a[0] - o[0], a[1] - o[1], b[0] - o[0], b[1] - o[1], o[0], o[1]);
  ink.fillStyle = GOLD;
  ink.fill(bird, "evenodd");
  ink.restore();
}

/** The way so far, and the visitor. */
function drawVisitor(ink, pose, time, yaw) {
  const thin = Math.min(Math.max(pose.scale / 5, 0.8), 1.25);
  const { x, z } = walkAt(time);
  const near = Math.min(z, END);
  const [o, a, b] = [[0, 0], [0.1, 0], [0, 0.1]].map(([dx, dz]) => onScreen(pose, [x + dx, FLOOR, near + dz]));
  ink.save();
  ink.transform(a[0] - o[0], a[1] - o[1], b[0] - o[0], b[1] - o[1], o[0], o[1]); // one unit of the plan
  ink.rotate(yaw);
  ink.fillStyle = `rgba(${HERE}, 0.55)`;
  ink.beginPath();
  ink.moveTo(0, 0);
  ink.arc(0, 0, 36, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
  ink.fill();
  ink.restore();
  ink.beginPath();
  ink.arc(o[0], o[1], 3.1 * thin, 0, 2 * Math.PI);
  ink.fillStyle = `rgb(${HERE})`;
  ink.strokeStyle = PAPER;
  ink.lineWidth = 2.4 * thin;
  ink.stroke();
  ink.fill();
}

/**
 * The floor plan in the corner stands up and is a small model of the house: the same movement, only
 * smaller, that opens the large map (map/HouseMap.jsx). It lifts under the pointer, and a few times by
 * itself with a light walking through its rooms: without a word one sees that it can be picked up.
 * It draws only while something changes. look: where the visitor stands (blueprint/state.js), handed in
 * because that file needs three.js, see map/HouseMap.jsx.
 * isUp: it may stand. step: the place the visitor is at.
 */
export default function Model({ look, isUp, step }) {
  const canvas = useRef(null);
  const model = useRef(null); // everything that moves

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const root = canvas.current.parentElement; // .bp-plan
    const ink = canvas.current.getContext("2d");
    const still = document.createElement("canvas"); // the house without the visitor
    const stillInk = still.getContext("2d");
    if (!ink || !stillInk) return; // the plan stays flat
    bird ??= new Path2D(plan.birdSmall);
    const me = {
      isUp: false,
      up: 0, // 0 = the flat plan, 1 = it stands
      near: 0,
      isNear: false, // under the pointer, or under the keyboard
      peekUntil: 0,
      here: 0,
      lights: LIT.map(() => 0),
      box: null,
      place: "", // where the plan was in the last picture
      settled: 0,
      isStale: true, // the house has to be drawn again
      time: -1,
      yaw: 0,
    };
    model.current = me;

    const measure = () => {
      const { offsetLeft, offsetTop, clientWidth, clientHeight } = canvas.current;
      const sharp = Math.min(window.devicePixelRatio || 1, 3);
      for (const sheet of [canvas.current, still]) {
        sheet.width = Math.round(clientWidth * sharp);
        sheet.height = Math.round(clientHeight * sharp);
      }
      me.sharp = sharp;
      me.box = { left: -offsetLeft, top: -offsetTop, width: root.clientWidth, height: root.clientHeight };
      me.isStale = true;
    };

    let frame = 0;
    let before = performance.now();
    const tick = (now) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min((now - before) / 1000, 0.1);
      before = now;
      if (!me.isUp && me.up === 0) return;
      if (me.up === 0) {
        // the plan is still flying to its corner
        const { left, top, width } = root.getBoundingClientRect();
        const place = `${left} ${top} ${width}`;
        me.settled = place === me.place ? me.settled + 1 : 0;
        me.place = place;
        if (me.settled < SETTLED) return;
        measure();
      }

      const goal = me.isUp ? 1 : 0;
      if (me.up !== goal) {
        me.up = calm.matches ? goal : clamp(me.up + (goal ? dt / RISING : -dt / LYING));
        me.isStale = true;
        root.dataset.stands = me.up > 0;
        if (me.up === 0) {
          me.settled = 0;
          return;
        }
        if (me.up === 1) me.peek(650);
      }
      const near = me.isNear || now < me.peekUntil ? 1 : 0;
      if (me.near !== near) {
        me.near += (near - me.near) * (calm.matches ? 1 : 1 - Math.exp(-dt / 0.11));
        if (Math.abs(near - me.near) < 0.004) me.near = near;
        me.isStale = true;
      }
      const walks = (1 - (me.peekUntil - now) / PEEK) * (LIT.length + 1); // the room the light is in
      me.lights.forEach((light, i) => {
        const aim = i === me.here || (now < me.peekUntil && Math.abs(walks - i - 0.5) < 0.75) ? 1 : 0;
        if (light === aim) return;
        const next = light + (aim - light) * (1 - Math.exp(-dt / 0.2));
        me.lights[i] = Math.abs(aim - next) < 0.01 ? aim : next;
        me.isStale = true;
      });
      const { at } = look.scroll;
      const { yaw } = look.camera;
      if (!me.isStale && Math.abs(at - me.time) < 0.004 && Math.abs(yaw - me.yaw) < 0.02) return;

      const pose = cornerPose(me.box, inOut(me.up), me.near);
      if (me.isStale) {
        me.isStale = false;
        stillInk.setTransform(me.sharp, 0, 0, me.sharp, 0, 0);
        stillInk.clearRect(0, 0, still.width, still.height);
        drawHouse(stillInk, pose, me.lights);
      }
      me.time = at;
      me.yaw = yaw;
      ink.setTransform(1, 0, 0, 1, 0, 0);
      ink.clearRect(0, 0, still.width, still.height);
      ink.drawImage(still, 0, 0);
      ink.setTransform(me.sharp, 0, 0, me.sharp, 0, 0);
      drawVisitor(ink, pose, at, yaw);
    };
    /** It lifts for a moment by itself. */
    me.peek = (wait = 0) => {
      if (isKnown || calm.matches || peeks >= PEEKS) return;
      peeks++;
      clearTimeout(me.timer);
      me.timer = setTimeout(() => {
        if (!me.isUp) return;
        me.peekUntil = performance.now() + PEEK;
      }, wait);
    };
    frame = requestAnimationFrame(tick);

    const comes = (e) => (me.isNear = e.type !== "focusin" || e.target.matches(":focus-visible"));
    const goes = () => (me.isNear = false);
    const opens = () => (isKnown = true);
    const listeners = [
      ["pointerenter", comes],
      ["pointerdown", comes],
      ["focusin", comes],
      ["pointerleave", goes],
      ["focusout", goes],
      ["click", opens],
    ];
    for (const [name, answer] of listeners) root.addEventListener(name, answer, { passive: true });
    const size = new ResizeObserver(() => me.up > 0 && measure());
    size.observe(root);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(me.timer);
      size.disconnect();
      for (const [name, answer] of listeners) root.removeEventListener(name, answer);
      delete root.dataset.stands;
    };
  }, [look]);

  useEffect(() => {
    if (!model.current) return;
    model.current.isUp = isUp;
    if (!isUp) model.current.isNear = false;
  }, [isUp]);
  useEffect(() => {
    const me = model.current;
    if (!me) return;
    const here = PLACES.findIndex(({ id }) => id === step);
    if (me.here === here) return;
    me.here = here;
    if (me.up === 1) me.peek(350);
  }, [step]);

  return <canvas ref={canvas} className="bp-plan-model" aria-hidden="true" />;
}
