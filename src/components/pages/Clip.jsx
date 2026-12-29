"use client";

import { useEffect, useRef } from "react";

/** A short silent film. It is downloaded and plays only while it can be seen. */
export default function Clip({ file, width, height, label }) {
  const film = useRef(null);
  useEffect(() => {
    const node = film.current;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.controls = true;
      return;
    }
    const seen = new IntersectionObserver(([entry]) => (entry.isIntersecting ? node.play().catch(() => (node.controls = true)) : node.pause()), {
      threshold: 0.25,
    });
    seen.observe(node);
    return () => seen.disconnect();
  }, []);
  return (
    <video
      ref={film}
      className="clip"
      src={`/videos/${file}.mp4`}
      poster={`/videos/${file}.webp`}
      width={width}
      height={height}
      aria-label={label}
      preload="none"
      muted
      loop
      playsInline
      style={{ aspectRatio: `${width} / ${height}` }}
    />
  );
}
