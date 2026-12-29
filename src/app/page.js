import { statSync } from "node:fs";
import path from "node:path";
import { preload } from "react-dom";
import { PLACES, THINGS } from "@/components/blueprint/things";
import PortfolioViewer from "@/components/portfolio3d/Viewer";
import {
  SCENE_PRELOADS,
  TRACKED_ASSETS,
} from "@/components/portfolio3d/loading/sceneAssets";
import { DESCRIPTION } from "./seo";

// Real file sizes, read at build time, so the loading bar can follow the actual
// download even when the server sends no Content-Length (or a compressed one).
function getAssetBytes() {
  const sizes = {};
  for (const [key, url] of Object.entries(TRACKED_ASSETS)) {
    try {
      sizes[key] = statSync(path.join(process.cwd(), "public", url.split("?")[0])).size;
    } catch {
      sizes[key] = 0;
    }
  }
  return sizes;
}

/** The house in words, for screen readers and search engines: the same stories the rooms tell. */
function TextVersion() {
  return (
    <div className="sr-only">
      <h1>An immersive 3D portfolio in Three.js and WebGL, by Erfan Mirasadi, creative front-end developer</h1>
      <p>{DESCRIPTION}</p>
      {PLACES.filter(({ id }) => THINGS[id]).map(({ id, name }) => (
        <section key={id}>
          <h2>{name}</h2>
          {THINGS[id]
            // two screens can tell the same story
            .filter(({ title }, i, all) => all.findIndex((thing) => thing.title === title) === i)
            .map(({ title, text }) => (
              <article key={title}>
                <h3>{title}</h3>
                {text.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </article>
            ))}
        </section>
      ))}
    </div>
  );
}

export default function Home() {
  // <link rel="preload"> the 3D files so they download together with the HTML/JS
  for (const { href, ...options } of SCENE_PRELOADS) preload(href, options);

  return (
    <main>
      <TextVersion />
      <PortfolioViewer assetBytes={getAssetBytes()} />
    </main>
  );
}
