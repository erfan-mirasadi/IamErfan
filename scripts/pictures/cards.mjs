// The preview pictures of the pages, for a link in a chat or in a search: 1200 x 630.
// The page is a drawing, and a glass lens in it shows the real thing.
//
//   yarn build && yarn start                            (or yarn dev)
//   npm install --no-save playwright && npx playwright install chromium
//   node scripts/pictures/cards.mjs [http://localhost:3000] [only this card]
//
// Writes public/images/cards/<card>.jpg, the names are the ones src/app/seo.js asks for.
import fs from "node:fs";
import { createRequire } from "node:module";
import { ARTICLES } from "../../src/content/articles.js";
import { PROJECTS } from "../../src/content/projects.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const [, , base = "http://localhost:3000", only] = process.argv;
const OUT = "public/images/cards";

// move: how far the picture goes to the right, so that what matters stands in the lens
const LOOKS = {
  "voleryn-labs": { move: 390 },
  "webgpu-fire-smoke-simulation": { move: 390 },
  "ktx2-texture-compression-threejs": { move: 230 },
};
const CARDS = [
  { id: "work", name: "Work & writing", picture: "house-art" },
  { id: "writing", name: "Writing", picture: "house-wave" },
  { id: "about", name: "Erfan Mirasadi", picture: "house-lab" },
  ...PROJECTS,
  ...ARTICLES,
].filter(({ id }) => !only || id === only);

/** Runs in the page: the fonts and the colours of the site are already there. */
function lay({ name, picture, move = 270 }) {
  const longest = Math.max(...name.split(" ").map((word) => word.length));
  const size = Math.min(name.length > 24 ? 70 : 104, 900 / longest);
  const points = Array.from({ length: 90 }, (_, i) => {
    const turn = (i / 90) * 2 * Math.PI;
    const r = 268 * (1 + 0.012 * Math.sin(turn * 3 + 1) + 0.012 * Math.sin(turn * 5 - 2));
    return `${(880 + Math.cos(turn) * r).toFixed(1)} ${(300 + Math.sin(turn) * r).toFixed(1)}`;
  });
  const hole = `M${points.join("L")}Z`;
  document.body.innerHTML = `
    <style>
      html, body { overflow: hidden; background: var(--paper); }
      .card { position: fixed; inset: 0 auto auto 0; width: 1200px; height: 630px; overflow: hidden; background: var(--paper); }
      .card > * { position: absolute; }
      .card img { left: ${move}px; top: 0; width: 1200px; max-width: none; height: 630px; object-fit: cover; }
      .card .lines { opacity: 0.4; mask: linear-gradient(90deg, transparent 4%, #000 46%); }
      .card .real { inset: 0; clip-path: path("${hole}"); }
      .card .real img { position: absolute; }
      .card .rim { inset: 0; fill: none; stroke: url(#rim); stroke-width: 3px; width: 1200px; height: 630px; }
      .card h1 { left: 56px; bottom: 116px; width: 800px; margin: 0; font: 900 ${size}px/0.94 "Anybody"; font-stretch: 100%; letter-spacing: -0.02em; text-wrap: balance;
        -webkit-text-stroke: 16px var(--paper); paint-order: stroke fill; }
      .card p { left: 58px; bottom: 50px; margin: 0; font-size: 28px; font-weight: 600; line-height: 1; }
    </style>
    <div class="card">
      <img class="lines" src="/images/pages/${picture}-lines.webp" alt="">
      <div class="real"><img src="/images/pages/${picture}.webp" alt=""></div>
      <svg class="rim">
        <linearGradient id="rim" x1="0.16" y1="0.13" x2="0.84" y2="0.87"><stop stop-color="var(--ink)"/><stop offset="0.5" stop-color="var(--ink)" stop-opacity="0.42"/><stop offset="1" stop-color="var(--ink)" stop-opacity="0.87"/></linearGradient>
        <path d="${hole}"/>
      </svg>
      <h1>${name}</h1>
      <p>iamerfan.me</p>
    </div>`;
  return Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode())]).then(() => {});
}

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: "reduce" });
for (const { id, name, picture } of CARDS) {
  await page.goto(`${base}/writing/`);
  await page.evaluate(lay, { name, picture, ...LOOKS[id] });
  await page.screenshot({ path: `${OUT}/${id}.jpg`, type: "jpeg", quality: 84 });
  console.log(id, `${Math.round(fs.statSync(`${OUT}/${id}.jpg`).size / 1024)} KB`);
}
await browser.close();
