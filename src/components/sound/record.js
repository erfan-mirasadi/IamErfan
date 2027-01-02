// The button of the music is a record. The light that lies on it is the light of the clock on the other
// side: two beams, they turn while the music plays. Its label is the sun, or the moon at night.
import { mix, startFace, TAU } from "../blueprint/light";

const GROOVES = [0.5, 0.64, 0.78, 0.9];
const STEPS = 96; // points on a groove that swings
const RIPPLE = 0.016; // how far a groove swings in silence, in radii
const SWING = 0.04; // and how much further when it is loud, so that two of them never cross

/** Circles. Under the pointer each one swings with its own part of the music, the bass inside and the cymbals outside. */
function shapeGrooves(r, { stir, time, bands }) {
  return GROOVES.map((groove, i) => {
    const path = new Path2D();
    const swing = stir && stir * (RIPPLE + SWING * Math.max(...bands.subarray(i * 3, i * 3 + 3)));
    const waves = 4 + 2 * i;
    const way = i % 2 ? -1 : 1;
    if (!swing) path.arc(0, 0, groove * r, 0, TAU);
    for (let step = 0; swing && step < STEPS; step++) {
      const at = (step / STEPS) * TAU;
      const far = r * (groove + swing * Math.sin(waves * at + way * time * (3 + i)));
      path.lineTo(Math.cos(at) * far, Math.sin(at) * far);
    }
    path.closePath();
    return path;
  });
}

/**
 * on: 0..1, how much the music plays. At 0 the light goes down and a line crosses the note. turn: how far the
 * record has turned. stir: 0..1, how much its grooves swing to the music.
 */
export function drawRecord(ctx, size, r, { on, turn, stir, time, bass, bands, night }) {
  const { ink, face, lit, gloss, cut, finish, disc, ring, beam, scale } = startFace(ctx, size, r, night);
  for (const side of [0, 0.5]) beam(turn + side, 0.17, 0.16 + on * (0.3 + 0.35 * bass), 0.3);
  const grooves = shapeGrooves(r, { stir, time, bands });
  const trace = (width, stroke) => {
    ctx.lineWidth = width * r;
    ctx.strokeStyle = stroke;
    for (const groove of grooves) ctx.stroke(groove);
  };
  cut(() => trace(0.03, face(0.8)));
  trace(mix(0.014, 0.022, stir), ink(mix(0.14, 0.75, stir)));
  ring(1, 0.032, gloss);

  ctx.shadowColor = ink(0.8);
  ctx.shadowBlur = r * 0.2 * on * scale;
  disc(0, 0, r * 0.33 * (1 + 0.07 * on * bass), ink(0.16 + 0.84 * on));
  ctx.shadowBlur = 0;

  // two notes under one beam: dark on the bright label, and light when it goes out
  const note = lit(1 - on);
  ctx.save();
  ctx.scale(r / 57, r / 57);
  ctx.fillStyle = note;
  ctx.translate(-1.4, 1);
  for (const [x, y] of [[-4.6, 6.2], [5, 4.3]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, 3.3, 2.5, -0.38, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath();
  for (const [x, y] of [[-2.75, 5.9], [-2.75, -7], [8.35, -9.2], [8.35, 4], [6.85, 4], [6.85, -5.4], [-1.25, -3.8], [-1.25, 5.9]]) ctx.lineTo(x, y);
  ctx.fill();
  ctx.translate(1.4, -1);

  if (on < 0.99) {
    // the line that crosses it out is drawn by the switch, first a gap and then the line
    const to = 11.5 - 23 * on;
    const line = (width) => {
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(-11.5, -11.5);
      ctx.lineTo(to, to);
      ctx.stroke();
    };
    ctx.strokeStyle = note;
    cut(() => line(4.6));
    line(1.6);
  }
  ctx.restore();
  finish();
}
