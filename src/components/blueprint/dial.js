// A dark clock without hands. In the middle, where the light comes from, sits the sun, and it throws
// two beams: in the wide one stands the number of the hour, the narrow one reaches the edge at the minute.
// For the night a shadow slides over the sun and leaves the moon, with a few stars.
import { createSheet, mix, startFace, TAU } from "./light";

/** How far apart two directions are, in turns (0..0.5). */
const apart = (a, b) => Math.abs(((((a - b) % 1) + 1.5) % 1) - 0.5);
const glow = (distance, reach) => Math.max(0, 1 - distance / reach) ** 1.5;
const STARS = [[0.09, 0.4, 0.8], [0.3, 0.52, 0.55], [0.47, 0.36, 0.6], [0.66, 0.5, 0.85], [0.9, 0.46, 0.6]]; // direction, distance, size

const numberLight = (point, hour) => Math.min(1, 1.5 * glow(apart(point, hour), 0.075)); // the wide beam falls on it

function spread(ctx, reach, stops) {
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, reach);
  for (const [stop, color] of stops) gradient.addColorStop(stop, color);
  return gradient;
}

/** The edge lights up where a beam arrives. */
function lightEdge(ctx, { ring, ink }, strength) {
  const edge = ctx.createConicGradient(-TAU / 4, 0, 0);
  for (let i = 0; i <= 180; i++) edge.addColorStop(i / 180, ink(strength(i / 180)));
  ring(1, 0.06, edge);
}

/** Light comes off the moon, not out of its shadow. */
const clearMoon = (ctx, { cut, disc, face }, r, night) =>
  cut(() => disc(0, 0, r * 0.3, spread(ctx, 0.3 * r, [[0, face(night)], [0.62, face(night)], [1, face(0)]])));

/** Everything but the second. */
function drawStill(ctx, size, r, hour, minute, night) {
  const tools = startFace(ctx, size, r, night);
  const { ink, face, gloss, cut, finish, disc, ring, beam, scale } = tools;

  beam(hour, 0.17, 0.75, 0.26);
  cut(() => disc(0, 0, r + 0.5, spread(ctx, r, [[0.1, face(0)], [0.6, face(0.36)], [1, face(0.78)]]))); // the wide beam fades on its way
  beam(minute, 0.034, 1);
  clearMoon(ctx, tools, r, night);
  disc(0, 0, r, spread(ctx, 0.8 * r, [[0, ink(0.1)], [0.5, ink(0.02)], [1, ink(0)]]));

  ring(1, 0.032, gloss);
  lightEdge(ctx, tools, (at) => glow(apart(at, minute), 0.08));

  // twelve points. Where the wide beam falls, the number of the hour stands instead
  ctx.font = `900 semi-condensed ${r * 0.38}px "Anybody", "Arial Black", sans-serif`;
  ctx.textAlign = "center";
  for (let i = 1; i <= 12; i++) {
    const turn = i / 12;
    const lit = numberLight(turn, hour);
    const passing = glow(apart(turn, minute), 0.06);
    disc(turn, 0.86, r * 0.024, ink((0.5 + 0.5 * passing) * Math.max(0, 1 - 3 * lit)));
    if (!lit) continue;
    const box = ctx.measureText(i);
    const x = Math.sin(turn * TAU) * r * 0.69;
    const y = -Math.cos(turn * TAU) * r * 0.69 + box.actualBoundingBoxAscent / 2;
    // the light keeps a little distance from it. The text itself is off the canvas, only its shadow lands
    ctx.fillStyle = "#000";
    ctx.shadowColor = face(lit ** 2);
    ctx.shadowBlur = r * 0.1 * scale;
    ctx.shadowOffsetX = 2 * size * scale;
    cut(() => {
      for (let layer = 0; layer < 3; layer++) ctx.fillText(i, x - 2 * size, y);
    });
    ctx.shadowColor = "transparent";
    ctx.fillStyle = ink(lit);
    ctx.fillText(i, x, y);
  }
  ctx.shadowBlur = ctx.shadowOffsetX = 0;

  // rays by day, stars by night
  ctx.strokeStyle = ink(1 - night);
  ctx.lineWidth = r * 0.045;
  for (let i = 0; i < 8 && night < 0.98; i++) {
    const turn = (i / 8 + night / 8) * TAU;
    ctx.beginPath();
    ctx.moveTo(Math.sin(turn) * r * 0.215, -Math.cos(turn) * r * 0.215);
    ctx.lineTo(Math.sin(turn) * r * mix(0.29, 0.215, night), -Math.cos(turn) * r * mix(0.29, 0.215, night));
    ctx.stroke();
  }
  for (const [turn, far, dot] of STARS) disc(turn, far, dot, ink(0.8 * night ** 3));

  // the sun; the shadow comes in from the upper right and stays there: the moon
  const body = r * mix(0.14, 0.2, night);
  ctx.shadowColor = ink(0.9);
  ctx.shadowBlur = r * mix(0.45, 0.25, night) * scale;
  ctx.fillStyle = ink(1);
  ctx.beginPath();
  if (night < 0.02) ctx.arc(0, 0, body, 0, TAU);
  else {
    // outline of a disc minus the disc of the shadow
    const away = mix(2.02, 0.62, night) * body;
    const size2 = body * mix(1, 0.86, night);
    const along = (body * body - size2 * size2 + away * away) / (2 * away);
    const open = Math.acos(Math.min(1, Math.max(-1, along / body)));
    const inner = Math.atan2(Math.sin(open) * body, along - away);
    const tilt = -TAU / 8;
    ctx.arc(0, 0, body, tilt + open, tilt - open + TAU);
    ctx.arc(Math.cos(tilt) * away, Math.sin(tilt) * away, size2, tilt - inner, tilt + inner - TAU, true);
  }
  ctx.fill();
  ctx.shadowBlur = 0;
  finish();
}

/** Returns draw(ctx, { hour, minute, second, night }): directions in turns, 0 is up, night = 0..1. r = radius of the clock. */
export function createDial(size, r) {
  const still = createSheet(size, (ctx, ...numbers) => drawStill(ctx, size, r, ...numbers));
  const sweep = createSheet(size, (ctx, night) => {
    const tools = startFace(ctx, size, r, night);
    tools.beam(0, 0.014, 0.4);
    clearMoon(ctx, tools, r, night);
    lightEdge(ctx, tools, (at) => 0.7 * glow(apart(at, 0), 0.035));
    ctx.restore();
  });
  return (ctx, { hour, minute, second, night }) => {
    const { ink, disc, scale } = startFace(ctx, size, r, night);
    const lay = (sheet) => ctx.drawImage(sheet, -size / 2, -size / 2, size, size);
    lay(still(scale, hour, minute, night));
    const point = Math.round(second * 12) / 12; // it lights up when the second passes
    disc(point, 0.86, r * 0.024, ink(0.8 * glow(apart(point, second), 0.03) * Math.max(0, 1 - 3 * numberLight(point, hour))));
    ctx.rotate(second * TAU);
    lay(sweep(scale, night));
    ctx.restore();
  };
}
