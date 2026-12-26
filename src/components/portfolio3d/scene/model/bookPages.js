import { CanvasTexture, SRGBColorSpace } from "three";

// The open book: two pages set in type here, straight and sharp, instead of the small scans in
// the shared decal picture of the model. Drawn once in the browser, so there is nothing to download.
const PAGE = { width: 640, height: 720 }; // same proportions as the paper in the model
const EDGE = 32; // strip under the pages: the sides of the paper block
const MARGIN = { side: 54, spine: 72, top: 92, bottom: 74 };
const FACE = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif';
const TYPE = { size: 30, line: 38, indent: 34 };
// darker than real paper and ink: the pages lie in the sun, which washes them out
const PAPER = "#d3c8b2";
const INK = "#0c0a08";

// Henry David Thoreau, Walden (1854), public domain
const HEADS = ["WALDEN", "WHERE I LIVED"];
const TEXT = [
  "I went to the woods because I wished to live deliberately, to front only the essential facts of life, and see if I could not learn what it had to teach, and not, when I came to die, discover that I had not lived. I did not wish to live what was not life, living is so dear; nor did I wish to practise resignation, unless it was quite necessary. I wanted to live deep and suck out all the marrow of life, to live so sturdily and Spartan-like as to put to rout all that was not life, to cut a broad swath and shave close, to drive life into a corner, and reduce it to its lowest terms.",
  "Our life is frittered away by detail. An honest man has hardly need to count more than his ten fingers, or in extreme cases he may add his ten toes, and lump the rest. Simplicity, simplicity, simplicity! I say, let your affairs be as two or three, and not a hundred or a thousand; instead of a million count half a dozen, and keep your accounts on your thumb nail.",
  "We must learn to reawaken and keep ourselves awake, not by mechanical aids, but by an infinite expectation of the dawn, which does not forsake us in our soundest sleep. I know of no more encouraging fact than the unquestionable ability of man to elevate his life by a conscious endeavor. To affect the quality of the day, that is the highest of arts.",
  "Time is but the stream I go a-fishing in. I drink at it; but while I drink I see the sandy bottom and detect how shallow it is. Its thin current slides away, but eternity remains. I would drink deeper; fish in the sky, whose bottom is pebbly with stars.",
];

/** Words -> lines that fit the column. The last line of a paragraph is not stretched. */
function setLines(ctx, column) {
  const lines = [];
  const space = ctx.measureText(" ").width;
  TEXT.forEach((paragraph, p) => {
    let line = { words: [], width: 0, indent: p ? TYPE.indent : 0 };
    for (const word of paragraph.split(" ")) {
      const width = ctx.measureText(word).width;
      if (line.indent + line.width + space * line.words.length + width > column) {
        lines.push(line);
        line = { words: [], width: 0, indent: 0 };
      }
      line.words.push({ word, width });
      line.width += width;
    }
    lines.push({ ...line, last: true });
  });
  return { lines, space };
}

function drawPages() {
  const canvas = document.createElement("canvas");
  canvas.width = PAGE.width * 2;
  canvas.height = PAGE.height + EDGE;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const column = PAGE.width - MARGIN.side - MARGIN.spine;
  ctx.fillStyle = INK;
  ctx.font = `600 ${TYPE.size}px ${FACE}`;
  const { lines, space } = setLines(ctx, column);
  const perPage = Math.floor((PAGE.height - MARGIN.top - MARGIN.bottom) / TYPE.line);
  for (let page = 0; page < 2; page++) {
    const left = page ? PAGE.width + MARGIN.spine : MARGIN.side;
    ctx.font = `600 ${TYPE.size}px ${FACE}`;
    ctx.textAlign = "left";
    lines.slice(page * perPage, (page + 1) * perPage).forEach((line, i) => {
      const gap = line.last ? space : (column - line.indent - line.width) / (line.words.length - 1);
      let x = left + line.indent;
      for (const { word, width } of line.words) {
        ctx.fillText(word, x, MARGIN.top + (i + 0.75) * TYPE.line);
        x += width + gap;
      }
    });
    ctx.textAlign = "center";
    ctx.font = `600 19px ${FACE}`;
    ctx.fillText(HEADS[page].split("").join("\u200a"), left + column / 2, 58);
    ctx.fillText(String(98 + page), left + column / 2, PAGE.height - 32);
  }

  // the paper turns darker where it bends into the spine
  const spine = ctx.createLinearGradient(PAGE.width - 70, 0, PAGE.width + 70, 0);
  spine.addColorStop(0, "rgba(70, 52, 34, 0)");
  spine.addColorStop(0.5, "rgba(70, 52, 34, 0.42)");
  spine.addColorStop(1, "rgba(70, 52, 34, 0)");
  ctx.fillStyle = spine;
  ctx.fillRect(PAGE.width - 70, 0, 140, PAGE.height);

  // the paper block from the side: many thin sheets
  ctx.fillStyle = "rgba(70, 52, 34, 0.28)";
  for (let y = PAGE.height + 6; y < canvas.height; y += 5) ctx.fillRect(0, y, canvas.width, 1.6);
  return canvas;
}

/** Which vertices belong together, by the triangles that share them. */
function islandsOf(geometry) {
  const { index } = geometry;
  const parent = Array.from({ length: geometry.attributes.position.count }, (_, i) => i);
  const root = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let i = 0; i < index.count; i += 3) {
    const first = root(index.getX(i));
    parent[root(index.getX(i + 1))] = first;
    parent[root(index.getX(i + 2))] = first;
  }
  const islands = new Map();
  parent.forEach((_, i) => {
    const key = root(i);
    if (!islands.has(key)) islands.set(key, []);
    islands.get(key).push(i);
  });
  return [...islands.values()];
}

/** Gives the paper of the book its own picture. Before the baked light and the merging. */
export function printBook(scene) {
  let paper = null;
  scene.getObjectByName("Book")?.traverse((object) => {
    if (object.isMesh && object.material.name.includes("DecalGraphics")) paper = object;
  });
  if (!paper) return;

  const { uv } = paper.geometry.attributes;
  const at = uv.clone();
  const height = PAGE.height / (PAGE.height + EDGE);
  for (const island of islandsOf(paper.geometry)) {
    const u = island.map((i) => uv.getX(i));
    const v = island.map((i) => uv.getY(i));
    const [u0, v0] = [Math.min(...u), Math.min(...v)];
    const [wide, tall] = [Math.max(...u) - u0 || 1, Math.max(...v) - v0 || 1];
    const isPage = tall > 0.05;
    // in the old picture the right page came first
    const right = u0 < 0.65;
    island.forEach((i, k) => {
      const x = (u[k] - u0) / wide;
      const y = (v[k] - v0) / tall;
      if (isPage) at.setXY(i, (x + (right ? 1 : 0)) / 2, y * height);
      else at.setXY(i, x, height + (0.15 + 0.7 * y) * (1 - height));
    });
  }
  paper.geometry.setAttribute("uv", at);

  const map = new CanvasTexture(drawPages());
  map.colorSpace = SRGBColorSpace;
  map.flipY = false; // like every texture of the model
  map.anisotropy = 8; // it is looked at from a low angle
  const material = paper.material.clone();
  material.name = "BookPages";
  Object.assign(material, { map, normalMap: null, transparent: false, depthWrite: true, roughness: 0.8 });
  paper.material = material;
}
