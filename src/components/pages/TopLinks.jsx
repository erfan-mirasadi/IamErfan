"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["Work", "/work/"],
  ["Writing", "/writing/"],
  ["About", "/about/"],
  ["Hire me", "/services/threejs-development/"],
];

export default function TopLinks() {
  const path = usePathname();
  return (
    <nav aria-label="Pages">
      {LINKS.map(([name, href]) => (
        <Link key={href} href={href} aria-current={path.startsWith(href.slice(0, -1)) ? "page" : undefined}>
          {name}
        </Link>
      ))}
    </nav>
  );
}
