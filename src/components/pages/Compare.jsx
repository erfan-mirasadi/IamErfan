"use client";

import { useRef } from "react";
import pictures from "@/content/pictures.json";

/** Two pictures of the same place with a line between them that one can pull. */
export default function Compare({ left, right, names, alt, start = 50, isPixels = false, sizes = "(max-width: 1240px) 100vw, 1100px" }) {
  const box = useRef(null);
  const [width, height] = pictures[left.replace(/-lines$/, "")]; // a drawing is as large as its picture
  const files = (name) => ({
    src: `/images/pages/${name}.webp`,
    ...(!isPixels && { srcSet: `/images/pages/${name}-s.webp ${Math.round(width / 2)}w, /images/pages/${name}.webp ${width}w`, sizes }),
    width,
    height,
    loading: "lazy",
    decoding: "async",
  });
  return (
    <div ref={box} className={isPixels ? "compare pixels" : "compare"} style={{ aspectRatio: `${width} / ${height}`, "--at": `${start}%` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...files(left)} alt={alt} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...files(right)} alt="" />
      <span>{names[0]}</span>
      <span>{names[1]}</span>
      <i aria-hidden="true" />
      <input
        type="range"
        min="0"
        max="100"
        step="0.1"
        defaultValue={start}
        aria-label={`${names[0]} on the left, ${names[1]} on the right`}
        onInput={(e) => box.current.style.setProperty("--at", `${e.target.value}%`)}
      />
    </div>
  );
}
