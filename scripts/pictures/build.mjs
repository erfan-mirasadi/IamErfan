// The pictures of the pages, each with its own drawing (src/components/pages/Drawn.jsx).
//
//   cd scripts/lighting && npm install && cd ../..      (its packages are used here too)
//   node scripts/pictures/build.mjs <folder>
//
// <folder> holds <name>.png or .jpg. When there is a <name>-lines.png beside it, that is the drawing
// (the house can take one of itself), otherwise the drawing is made out of the picture. Names that
// start with "plain-" get no drawing, names that start with "pixels-" keep every pixel as it is.
// "soft-" is for smoke and fire: they have no edges, so they are drawn like hills on a map.
//
// Writes public/images/pages/<name>.webp, <name>-lines.webp, half as large ones (-s), and the sizes
// into src/content/pictures.json.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const ROOT = process.cwd();
const sharp = createRequire(path.join(ROOT, "scripts/lighting/package.json"))("sharp");
const OUT = path.join(ROOT, "public/images/pages");
const LIST = path.join(ROOT, "src/content/pictures.json");
const WIDEST = 1800;
// as in the house (blueprint/colors.js): the lines lie on a black and white film of the picture
const PAPER = [0x2a, 0x29, 0x28];
const LINE = [0xd5, 0xcf, 0xc6];
const FILM = [1, 0.99, 0.972];
const linear = Float32Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const filmOf = (r, g, b) => {
  const grey = linear[r] * 0.2126 + linear[g] * 0.7152 + linear[b] * 0.0722;
  return 255 * (0.06 + 0.37 * (grey <= 0.0031308 ? grey * 12.92 : 1.055 * grey ** (1 / 2.4) - 0.055) ** 1.15);
};

const smoothstep = (a, b, v) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Outlines of a flat picture: where the brightness changes fast. */
async function draw(picture, width, height, isSoft) {
  const soft = async (sigma) => (await sharp(picture).resize(width, height).removeAlpha().greyscale().blur(sigma).raw().toBuffer());
  const [fine, wide] = [await soft(0.8), await soft(2.2)];
  const colors = await sharp(picture).resize(width, height).removeAlpha().toColorspace("srgb").raw().toBuffer();
  const out = Buffer.alloc(width * height * 3);
  const light = Float32Array.from(fine, (v) => Math.log2(0.035 + v / 255));
  const hills = isSoft && Float32Array.from(await soft(5), (v) => Math.log2(0.06 + v / 255) * 5);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const [l, r] = [y * width + Math.max(x - 1, 0), y * width + Math.min(x + 1, width - 1)];
      const [u, d] = [Math.max(y - 1, 0) * width + x, Math.min(y + 1, height - 1) * width + x];
      const slopeOf = (map) => Math.hypot(map[l] - map[r], map[u] - map[d]);
      const ridge = Math.abs(fine[i] - wide[i]) / 255; // thins the line down to its middle
      // on the dark side the eye counts in steps of doubling, on the light side in steps of grey
      let ink = Math.max(smoothstep(0.34, 1.5, slopeOf(light)), smoothstep(0.09, 0.36, slopeOf(fine) / 255), smoothstep(0.05, 0.2, ridge) * 0.6);
      if (hills) {
        const steep = slopeOf(hills) / 2;
        const off = Math.abs(((((hills[i] - 0.5) % 1) + 1) % 1) - 0.5) / Math.max(steep, 1e-6); // pixels to the next height line
        ink = Math.max(ink, (1 - smoothstep(0.5, 1.5, off)) * smoothstep(0.011, 0.03, steep) * (1 - smoothstep(0.1, 0.2, steep)) * 0.85);
      }
      const film = filmOf(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
      for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.min(film * FILM[c] + (LINE[c] - PAPER[c]) * ink, 255);
    }
  }
  return sharp(out, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

const folder = process.argv[2];
if (!folder) throw new Error("Which folder? See the top of this file.");
fs.mkdirSync(OUT, { recursive: true });
const sizes = fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST)) : {};
const files = fs.readdirSync(folder).filter((file) => /\.(png|jpe?g|webp)$/.test(file) && !/-lines\.\w+$/.test(file));
for (const file of files) {
  const [, kind, name] = file.match(/^(plain-|pixels-|soft-)?(.+)\.\w+$/);
  const source = path.join(folder, file);
  const meta = await sharp(source).metadata();
  const width = kind === "pixels-" ? meta.width : Math.floor(Math.min(meta.width, WIDEST) / 2) * 2;
  const height = Math.round((meta.height * width) / meta.width);
  const save = async (picture, to, options) => {
    await sharp(picture).resize(width, height).webp(options).toFile(path.join(OUT, `${to}.webp`));
    if (kind !== "pixels-") await sharp(picture).resize(width / 2, Math.round(height / 2)).webp(options).toFile(path.join(OUT, `${to}-s.webp`));
  };
  await save(source, name, kind === "pixels-" ? { lossless: true } : { quality: 80, effort: 6, smartSubsample: true });
  if (!kind || kind === "soft-") {
    const drawing = path.join(folder, `${name}-lines.png`);
    await save(fs.existsSync(drawing) ? drawing : await draw(source, width, height, kind === "soft-"), `${name}-lines`, { quality: 62, effort: 6 });
  }
  sizes[name] = [width, height];
  const kb = (to) => (fs.existsSync(path.join(OUT, `${to}.webp`)) ? Math.round(fs.statSync(path.join(OUT, `${to}.webp`)).size / 1000) : 0);
  console.log(name, `${width}x${height}`, `${kb(name)} KB`, `lines ${kb(`${name}-lines`)} KB`, `half ${kb(`${name}-s`)} KB`);
}
fs.writeFileSync(LIST, `${JSON.stringify(Object.fromEntries(Object.entries(sizes).sort()), null, 2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g, "[$1, $2]")}\n`);
