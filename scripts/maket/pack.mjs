// The two pictures of the miniature, its lamps off and on, small enough to be there at once, and where
// every lamp is: everything loading.css needs to know about them goes into maket.css. And the lit one cut
// out, for the corner of the pages (src/components/blueprint/SmallHouse.jsx).
//
// Usage: node scripts/maket/pack.mjs <folder with the renders of maket.py and the masks of lines.mjs>
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { MAKET, PIVOT } from "../../src/components/blueprint/map/views.mjs";
import { PAPER } from "../../src/components/blueprint/colors.js";

const renders = process.argv[2];
const WIDTH = { wide: 2000, tall: 1000 };
const CORNER = { wide: 560, tall: 300 };

// In the order in which they go on: [x, y, z] in the house, then half the width and half the height of
// the light around it in meters, first lying down, then upright
const LAMPS = [
  [[-9.3, -1, 26.5], [11.3, 7.2], [6.4, 7.2]], // the headlights
  [[-4.2, -0.5, 15], [8.2, 6.5], [8, 6]], // the sun of the round window
  [[2.8, -1, 20.8], [8.6, 5.7], [5.2, 7.4]], // the pool
  [[-9, 0, 8.5], [4.6, 4.8], [4.4, 4.4]], // workshop
  [[-3.4, -1, 5.6], [6.4, 4.8], [5.4, 5]], // art
  [[4.2, 0, 6], [8.1, 6.5], [6.2, 6.6]], // lab
  [[-9.7, 0, 2], [6.4, 4.8], [4.6, 5.6]], // gym
  [[-8.6, 0, -5.4], [6.5, 4.8], [5, 5.6]],
  [[4.3, -1, -2.6], [6.5, 5.5], [5.4, 5.6]],
  [[-6.2, 0, -10.8], [6.5, 4.8], [5.2, 5]],
  [[3.2, -1, -8.4], [4.8, 4.1], [4.4, 4.2]],
  [[-0.9, 0, -11.6], [4.8, 4.1], [4.2, 4.2]], // door
  [[0, 0.4, -10.8], [3.6, 3.3], [3.4, 3.4]], // garden
  [[-7.8, -1, 7.4], [4.5, 3.6], [4, 3.8]], // contact
];

/** Where a point of the house is in the picture, 0..1 across and down. */
function inPicture({ yaw, pitch, span, high, middle }, point) {
  const [x, y, z] = point.map((v, i) => v - PIVOT[i]);
  const right = x * Math.cos(yaw) - z * Math.sin(yaw);
  const up = y * Math.cos(pitch) - (x * Math.sin(yaw) + z * Math.cos(yaw)) * Math.sin(pitch);
  return [0.5 + (right - middle[0]) / span, 0.5 - (up - middle[1]) / span / high];
}

const percent = (v) => `${+(v * 100).toFixed(2)}%`;
/** A lamp is a window onto the picture with all lamps on. */
function lampRule(view, name, i) {
  const [at, lying, upright] = LAMPS[i];
  const [x, y] = inPicture(view, at);
  const [half, tall] = name === "wide" ? lying : upright;
  const [w, h] = [(2 * half) / view.span, (2 * tall) / view.span / view.high];
  const [left, top] = [x - w / 2, y - h / 2];
  const place = [left, top, w, h].map(percent).join(" ");
  const [l, t, width, height] = place.split(" ");
  return `.maket i:nth-child(${i + 1}) { left: ${l}; top: ${t}; width: ${width}; height: ${height}; background-position: ${percent(left / (1 - w))} ${percent(top / (1 - h))}; background-size: ${percent(1 / w)} ${percent(1 / h)}; }`;
}

/** The lit house without its ground, and a shade around it: what map/miniature.js draws in the corner when all of it is real. */
async function cutOut(name, lit) {
  const width = CORNER[name];
  const size = [width, Math.round(width * MAKET[name].high)];
  const mask = path.join(renders, `${name}-mask.png`);
  const grey = (picture) => picture.extractChannel(0).raw().toBuffer();
  const house = await grey(sharp(mask).resize(...size, { fit: "fill" }));
  const around = await grey(sharp(await sharp(mask).resize({ width: Math.round(WIDTH[name] / 40) }).png().toBuffer()).resize(...size, { fit: "fill", kernel: "cubic" }));
  const colors = await sharp(lit).resize(...size, { fit: "fill" }).removeAlpha().raw().toBuffer();
  const paper = [1, 3, 5].map((i) => parseInt(PAPER.slice(i, i + 2), 16));
  const cut = Buffer.alloc(size[0] * size[1] * 4);
  house.forEach((value, i) => {
    const cover = Math.min(value / 127, 1);
    const near = Math.min(around[i] / 115, 1);
    const shade = near * near * (3 - 2 * near) * 0.5;
    for (let k = 0; k < 3; k++) cut[i * 4 + k] = paper[k] * 0.6 * (1 - cover) + colors[i * 3 + k] * cover;
    cut[i * 4 + 3] = 255 * (shade + (1 - shade) * cover);
  });
  const picture = sharp(cut, { raw: { width: size[0], height: size[1], channels: 4 } });
  await picture.clone().avif({ quality: 58, effort: 9 }).toFile(`public/maket/${name}-corner.avif`);
  await picture.clone().webp({ quality: 72, effort: 6 }).toFile(`public/maket/${name}-corner.webp`);
}

async function pictures(name) {
  const [w, h] = [WIDTH[name], Math.round(WIDTH[name] * MAKET[name].high)];
  // towards its edge the picture is nothing but paper: one never sees where it ends
  const soft = w * 0.025;
  const edge = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${soft / 2.5}"/></filter><rect x="${soft}" y="${soft}" width="${w - 2 * soft}" height="${h - 2 * soft}" fill="#fff" filter="url(#soft)"/></svg>`);
  const open = (file) => sharp(path.join(renders, `${name}-${file}.png`)).ensureAlpha().resize(w, h, { fit: "fill" }).composite([{ input: edge, blend: "dest-in" }]).png().toBuffer();
  const off = await sharp({ create: { width: w, height: h, channels: 3, background: PAPER } }).composite([{ input: await open("off") }]).png().toBuffer();
  const light = await sharp(await open("on")).flatten({ background: "#000" }).png().toBuffer();
  const on = await sharp(off).composite([{ input: light, blend: "screen" }]).png().toBuffer();
  for (const [state, picture, quality] of [["off", off, 50], ["on", on, 54]]) {
    await sharp(picture).avif({ quality, effort: 9 }).toFile(`public/maket/${name}-${state}.avif`);
    await sharp(picture).webp({ quality: quality + 4, effort: 6 }).toFile(`public/maket/${name}-${state}.webp`);
  }
  await cutOut(name, on);
  // travels inside the styles: the house is there before its pictures are
  const first = await sharp(off).resize({ width: name === "wide" ? 320 : 180 }).avif({ quality: 42, effort: 9 }).toBuffer();
  const file = (state) => `image-set(url("/maket/${name}-${state}.avif") type("image/avif"), url("/maket/${name}-${state}.webp") type("image/webp"))`;
  return `  --high: ${MAKET[name].high};
  --first: url("data:image/avif;base64,${first.toString("base64")}");
  --off: url("/maket/${name}-off.webp");
  --on: url("/maket/${name}-on.webp");
  @supports (background: image-set(url("x") type("image/avif"))) {
    --off: ${file("off")};
    --on: ${file("on")};
  }`;
}

const sheet = async (name) => `.maket {\n${await pictures(name)}\n}\n${LAMPS.map((_, i) => lampRule(MAKET[name], name, i)).join("\n")}`;
const indent = (text) => text.replace(/^(?=.)/gm, "  ");
const order = LAMPS.map((_, i) => `.maket i:nth-child(${i + 1}) { --at: ${Math.round(((i + 0.3) / LAMPS.length) * 96)}; }`).join("\n");
fs.writeFileSync(
  "src/components/blueprint/loading/maket.css",
  `/* Written by scripts/maket/pack.mjs: the pictures of the miniature, where its lamps are, and with which percent they go on */
${await sheet("wide")}
@media (max-aspect-ratio: 4 / 5) {
${indent(await sheet("tall"))}
}
${order}
`,
);
for (const file of fs.readdirSync("public/maket")) console.log(file, fs.statSync(`public/maket/${file}`).size);
console.log("maket.css", fs.statSync("src/components/blueprint/loading/maket.css").size);
