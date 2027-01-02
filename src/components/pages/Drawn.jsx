"use client";

import { useEffect, useRef, useState } from "react";
import pictures from "@/content/pictures.json";

const WAVE = 1.5; // seconds until the drawing has turned real
const IDLE = 2600; // ms without moving, then the lens closes
const POINTS = 44;

/** The rim of a hole as in the house: a circle whose edge is never quite still, of glass (BlueprintEffect.js). */
function rim(x, y, r, time) {
  const points = Array.from({ length: POINTS }, (_, i) => {
    const turn = (i / POINTS) * 2 * Math.PI;
    const wide = r * (1 + 0.022 * Math.sin(turn * 3 + time * 1.7) + 0.02 * Math.sin(turn * 5 - time * 2.3));
    return [x + Math.cos(turn) * wide, y + Math.sin(turn) * wide];
  });
  const between = ([ax, ay], [bx, by]) => `${((ax + bx) / 2).toFixed(1)} ${((ay + by) / 2).toFixed(1)}`;
  let line = `M${between(points.at(-1), points[0])}`;
  points.forEach((point, i) => {
    line += `Q${point[0].toFixed(1)} ${point[1].toFixed(1)} ${between(point, points[(i + 1) % POINTS])}`;
  });
  return `${line}Z`;
}

/**
 * A picture with its own drawing under it. When it comes into view it turns from the drawing into
 * the real thing, and the pointer is a hole through which one sees the lines again.
 * The files are made by scripts/pictures: <name>.webp and <name>-lines.webp, each also half as large.
 */
export default function Drawn({ name, alt, sizes = "100vw", isFirst = false, from = [0.5, 1], ratio }) {
  const box = useRef(null);
  const lines = useRef(null);
  const edge = useRef(null);
  const [isWanted, setWanted] = useState(isFirst); // the lines are downloaded when the picture comes near
  const [width, height] = pictures[name];

  useEffect(() => {
    const node = box.current;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lens = { x: 0, y: 0, toX: 0, toY: 0, r: 0, aim: 0, movedAt: 0 };
    let state = "wait"; // -> wave -> real <-> lens
    let frame = 0;
    let before = 0;
    let startedAt = 0;
    const set = (next) => (node.dataset.state = state = next);

    const tick = (now) => {
      frame = 0;
      const dt = Math.min((now - before) / 1000, 0.05);
      before = now;
      const [w, h] = [node.clientWidth, node.clientHeight];
      if (state === "wave") {
        const t = Math.min(Math.max(now - startedAt, 0) / 1000 / WAVE, 1); // a frame can carry a time from before
        const [x, y] = [from[0] * w, from[1] * h];
        const reach = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) * 1.06;
        const hole = rim(x, y, Math.max(reach * t ** 1.8, 0.1), now / 1000);
        lines.current.style.clipPath = `path(evenodd, "M0 0H${w}V${h}H0Z${hole}")`;
        edge.current.setAttribute("d", hole);
        if (t === 1) set("real");
        else frame = requestAnimationFrame(tick);
        return;
      }
      if (now - lens.movedAt > IDLE) lens.aim = 0;
      const follow = lens.r < 1 ? 1 : 1 - Math.exp(-dt / 0.055);
      lens.x += (lens.toX - lens.x) * follow;
      lens.y += (lens.toY - lens.y) * follow;
      lens.r += (lens.aim - lens.r) * (1 - Math.exp(-dt / (lens.aim ? 0.14 : 0.2)));
      if (!lens.aim && lens.r < 1) {
        lens.r = 0;
        return set("real");
      }
      const hole = rim(lens.x, lens.y, lens.r, calm ? 0 : now / 1000);
      lines.current.style.clipPath = `path("${hole}")`;
      edge.current.setAttribute("d", hole);
      frame = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (frame) return;
      before = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        setWanted(true);
      },
      { rootMargin: "600px" },
    );
    near.observe(node);
    const seen = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return;
        seen.disconnect();
        if (calm) return set("real");
        // the real one first: a wave into an empty picture shows nothing
        await Promise.race([
          Promise.all([...node.querySelectorAll("img")].map((image) => image.decode().catch(() => {}))),
          new Promise((resolve) => setTimeout(resolve, 2500)),
        ]);
        set("wave");
        startedAt = performance.now();
        wake();
      },
      { threshold: 0.35 },
    );
    seen.observe(node);

    const move = (e) => {
      if (state === "wait" || state === "wave") return;
      const place = node.getBoundingClientRect();
      lens.toX = e.clientX - place.left;
      lens.toY = e.clientY - place.top;
      lens.aim = Math.min(place.width * 0.15, 150);
      lens.movedAt = performance.now();
      if (state === "real") {
        [lens.x, lens.y] = [lens.toX, lens.toY];
        set("lens");
      }
      wake();
    };
    const leave = (e) => {
      if (e.pointerType === "mouse") lens.aim = 0; // a finger is gone at once, its hole stays a moment
    };
    node.addEventListener("pointermove", move, { passive: true });
    node.addEventListener("pointerdown", move, { passive: true });
    node.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      near.disconnect();
      seen.disconnect();
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerdown", move);
      node.removeEventListener("pointerleave", leave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const files = (file) => ({
    src: `/images/pages/${file}.webp`,
    srcSet: `/images/pages/${file}-s.webp ${Math.round(width / 2)}w, /images/pages/${file}.webp ${width}w`,
    sizes,
    width,
    height,
    decoding: "async",
  });
  return (
    <div ref={box} className="drawn" data-state="wait" style={{ aspectRatio: ratio ?? `${width} / ${height}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...files(name)} alt={alt} loading={isFirst ? "eager" : "lazy"} fetchPriority={isFirst ? "high" : undefined} />
      <div ref={lines} className="drawn-lines" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {isWanted && <img {...files(`${name}-lines`)} alt="" />}
      </div>
      <svg className="drawn-rim" aria-hidden="true">
        <linearGradient id={`rim-${name}`} x1="0.16" y1="0.13" x2="0.84" y2="0.87">
          <stop offset="0" stopColor="var(--ink)" />
          <stop offset="0.5" stopColor="var(--ink)" stopOpacity="0.42" />
          <stop offset="1" stopColor="var(--ink)" stopOpacity="0.87" />
        </linearGradient>
        <path ref={edge} stroke={`url(#rim-${name})`} />
      </svg>
    </div>
  );
}
