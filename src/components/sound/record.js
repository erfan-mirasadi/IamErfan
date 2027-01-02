// The button of the music is a record. The light that lies on it is the light of the clock on the other
// side: two beams, they turn while the music plays. Its label is the sun, or the moon at night.
import { createSheet, mix, startFace, TAU } from "../blueprint/light";

const GROOVES = [0.5, 0.64, 0.78, 0.9];
const LABEL = 0.33;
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

/** Two notes under one beam. */
function drawNote(ctx, r, color) {
  ctx.save();
  ctx.scale(r / 57, r / 57);
  ctx.translate(-1.4, 1);
  ctx.fillStyle = color;
  for (const [x, y] of [[-4.6, 6.2], [5, 4.3]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, 3.3, 2.5, -0.38, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath();
  for (const [x, y] of [[-2.75, 5.9], [-2.75, -7], [8.35, -9.2], [8.35, 4], [6.85, 4], [6.85, -5.4], [-1.25, -3.8], [-1.25, 5.9]]) ctx.lineTo(x, y);
  ctx.fill();
  ctx.restore();
}

/** Returns draw(ctx, state). The record lies still, only the light on it turns and its label breathes. */
export function createRecord(size, r) {
  const still = createSheet(size, (ctx, on, night) => {
    const { ink, lit, gloss, cut, finish, disc, ring, scale } = startFace(ctx, size, r, night);
    ring(1, 0.032, gloss);
    ctx.shadowColor = ink(0.8);
    ctx.shadowBlur = r * 0.2 * on * scale;
    disc(0, 0, r * LABEL, ink(0.16 + 0.84 * on));
    ctx.shadowBlur = 0;
    const note = lit(1 - on); // dark on the bright label, and light when it goes out
    drawNote(ctx, r, note);
    if (on < 0.99) {
      // the line that crosses it out is drawn by the switch, first a gap and then the line
      const to = (11.5 - 23 * on) * (r / 57);
      const line = (width) => {
        ctx.lineWidth = width * (r / 57);
        ctx.beginPath();
        ctx.moveTo(-11.5 * (r / 57), -11.5 * (r / 57));
        ctx.lineTo(to, to);
        ctx.stroke();
      };
      ctx.strokeStyle = note;
      cut(() => line(4.6));
      line(1.6);
    }
    finish();
  });
  const beams = createSheet(size, (ctx, night) => {
    const { beam, halo } = startFace(ctx, size, r, night);
    for (const side of [0, 0.5]) beam(side, 0.17, 1, 0.3);
    halo();
    ctx.restore();
  });

  /**
   * on: 0..1, how much the music plays. At 0 the light goes down and a line crosses the note. turn: how far the
   * record has turned. stir: 0..1, how much its grooves swing to the music.
   */
  return function draw(ctx, { on, turn, stir, time, bass, bands, night }) {
    const { ink, face, lit, cut, disc, scale } = startFace(ctx, size, r, night);
    const lay = (sheet) => ctx.drawImage(sheet, -size / 2, -size / 2, size, size);
    ctx.save();
    ctx.rotate(turn * TAU);
    ctx.globalAlpha = 0.16 + on * (0.3 + 0.35 * bass);
    lay(beams(scale, night));
    ctx.restore();

    const grooves = shapeGrooves(r, { stir, time, bands });
    const trace = (width, stroke) => {
      ctx.lineWidth = width * r;
      ctx.strokeStyle = stroke;
      for (const groove of grooves) ctx.stroke(groove);
    };
    cut(() => trace(0.03, face(0.8)));
    trace(mix(0.014, 0.022, stir), ink(mix(0.14, 0.75, stir)));

    ctx.globalAlpha = on;
    disc(0, 0, r * LABEL * (1 + 0.07 * on * bass), ink(1));
    drawNote(ctx, r, lit(1 - on));
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "destination-over";
    lay(still(scale, on, night));
    ctx.restore();
  };
}
