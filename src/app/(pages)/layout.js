import Link from "next/link";
import { preload } from "react-dom";
import Statistics from "@/components/statistics/Statistics";
import HouseButton from "@/components/pages/house/HouseButton";
import { PencilPlan, SmallPlan } from "@/components/pages/PlanDrawing";
import TopLinks from "@/components/pages/TopLinks";
import { INK, LINE, PAPER, SHADE } from "@/components/blueprint/colors";
import { CONTACT } from "@/components/blueprint/things";
import { SCENE_PRELOADS } from "@/components/portfolio3d/loading/sceneAssets";
import { BASICS, SITE } from "../seo";
import "./pages.css";

export const metadata = {
  ...BASICS,
  title: { default: "Work & writing | Erfan Mirasadi", template: "%s | Erfan Mirasadi" },
  alternates: { types: { "application/rss+xml": `${SITE}/feed.xml` } },
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: PAPER };

const COLORS = { "--paper": PAPER, "--shade": SHADE, "--line": LINE, "--ink": INK };
// what the house needs first, so it can be on its way before one is at the door
const FIRST = SCENE_PRELOADS.map(({ href, as, crossOrigin }) => ({ href, as, crossOrigin }));

/** Everything around the house: text, pictures, and the way back in. None of the 3D code is in here. */
export default function PagesLayout({ children }) {
  preload("/fonts/anybody-latin.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  preload("/fonts/hanken-latin.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <html lang="en" style={COLORS} suppressHydrationWarning>
      <head>
        {/* pictures start as their drawing only where a script can turn them real */}
        <script dangerouslySetInnerHTML={{ __html: 'document.documentElement.classList.add("js")' }} />
      </head>
      <body>
        <a className="skip" href="#content">
          Skip to the text
        </a>
        <header className="top">
          <Link href="/about/">Erfan Mirasadi</Link>
          <TopLinks />
        </header>
        {children}
        <section className="contact" id="contact" aria-label="Contact">
          <p>Say hello</p>
          {CONTACT.map(({ name, url }) => (
            <a key={name} href={url} {...(url.startsWith("https") && { target: "_blank", rel: "noopener noreferrer" })}>
              {name}
            </a>
          ))}
        </section>
        <footer className="below">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the house is a document of its own */}
          <a href="/" data-house>
            The 3D house
          </a>
          <Link href="/work/">Work</Link>
          <Link href="/writing/">Writing</Link>
          <Link href="/services/threejs-development/">Three.js development</Link>
          <a href="https://github.com/erfan-mirasadi/IamErfan" target="_blank" rel="noopener noreferrer">
            Source of this site
          </a>
          <a href="/feed.xml">RSS</a>
          <span>Music: “Roscoe” by Midlake</span>
        </footer>
        <HouseButton plan={<SmallPlan />} landing={<PencilPlan />} files={FIRST} />
        <Statistics />
      </body>
    </html>
  );
}
