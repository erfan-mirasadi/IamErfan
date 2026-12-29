"use client";

import { useEffect, useRef } from "react";

/** The chapters of an article along a ruler that fills up while one reads. */
export default function Ruler({ chapters }) {
  const list = useRef(null);
  useEffect(() => {
    const links = [...list.current.querySelectorAll("a")];
    const heads = chapters.map(({ id }) => document.getElementById(id));
    const text = heads[0]?.parentElement;
    if (!text) return;
    let frame = 0;
    const write = () => {
      frame = 0;
      const line = window.innerHeight * 0.4; // one reads about here
      const tops = heads.map((head) => head.getBoundingClientRect().top);
      const end = text.parentElement.getBoundingClientRect().bottom;
      let now = tops.findLastIndex((top) => top <= line);
      const [from, to] = [tops[now], tops[now + 1] ?? end];
      const part = now < 0 ? 0 : Math.min(Math.max((line - from) / (to - from), 0), 1);
      list.current.style.setProperty("--read", Math.max(0, (now + part) / heads.length).toFixed(4));
      links.forEach((link, i) => (i === now ? link.setAttribute("aria-current", "true") : link.removeAttribute("aria-current")));
    };
    const ask = () => (frame ||= requestAnimationFrame(write));
    write();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
    };
  }, [chapters]);
  return (
    <nav className="ruler" aria-label="In this article">
      <ol ref={list}>
        {chapters.map(({ id, name }) => (
          <li key={id}>
            <a href={`#${id}`}>{name}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
