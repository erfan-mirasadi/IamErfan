// The button of the music is a record. The light that lies on it is the light of the clock on the other
// side: two beams, they turn while the music plays. Its label is the sun, or the moon at night.
import { startFace, TAU } from "../blueprint/light";

const GROOVES = [0.5, 0.64, 0.78, 0.9];

/** on: 0..1, how much the music plays. At 0 the light goes down and a line crosses the note. turn: how far the record has turned */
export function drawRecord(ctx, size, r, { on, turn, bass, night }) {
  const { ink, face, lit, disc, ring, beam, scale } = startFace(ctx, size, r, night);
  for (const side of [0, 0.5]) beam(turn + side, 0.17, 0.16 + on * (0.3 + 0.35 * bass), 0.3);
  for (const groove of GROOVES) ring(groove, 0.022, face(0.75));
  ring(1, 0.028, ink(0.26));

  const label = lit(0.4 + 0.6 * on);
  ctx.shadowColor = ink(0.8);
  ctx.shadowBlur = r * 0.2 * on * scale;
  disc(0, 0, r * 0.33 * (1 + 0.07 * on * bass), label);
  ctx.shadowBlur = 0;

  // two notes under one beam
  ctx.scale(r / 57, r / 57);
  ctx.fillStyle = face(1);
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
    for (const [width, stroke] of [[4.6, label], [1.6, face(1)]]) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(-11.5, -11.5);
      ctx.lineTo(to, to);
      ctx.stroke();
    }
  }
  ctx.restore();
}
