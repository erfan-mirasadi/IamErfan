// A clock without a face: there is no rim and no dial, only light. The hands carry it, and what
// they pass wakes up for a moment - a piece of the edge, a few minutes, the number of the hour.
// In the middle, where the light comes from, sits the sun. For the night a shadow slides over it
// and leaves the moon, with a few stars.
const TAU = Math.PI * 2;
const DAY = [255, 233, 196]; // warm by day, cool by night
const NIGHT = [216, 227, 255];

/** How far apart two directions are, in turns (0..0.5). */
const apart = (a, b) => Math.abs(((((a - b) % 1) + 1.5) % 1) - 0.5);
const glow = (distance, reach) => Math.max(0, 1 - distance / reach) ** 1.5;
const mix = (a, b, t) => a + (b - a) * t;
const STARS = [[0.09, 0.4, 0.8], [0.3, 0.52, 0.55], [0.47, 0.36, 0.6], [0.66, 0.5, 0.85], [0.9, 0.46, 0.6]]; // direction, distance, size

/**
 * hour, minute, second = directions in turns, 0 is up. night = 0..1, r = radius of the clock.
 * The canvas is already scaled, so all sizes are in CSS pixels.
 */
export function drawDial(ctx, size, r, { hour, minute, second, night }) {
  const light = DAY.map((c, i) => Math.round(mix(c, NIGHT[i], night))).join(" ");
  const ink = (alpha) => `rgb(${light} / ${alpha})`;
  const spoke = (turn, from, to) => {
    const [x, y] = [Math.sin(turn * TAU), -Math.cos(turn * TAU)];
    ctx.beginPath();
    ctx.moveTo(x * from * r, y * from * r);
    ctx.lineTo(x * to * r, y * to * r);
    ctx.stroke();
  };
  const shine = (blur) => {
    ctx.shadowColor = ink(0.9);
    ctx.shadowBlur = blur * (ctx.getTransform().a || 1);
  };

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);

  // the edge and the minutes exist only next to the minute hand and the passing second hand
  for (let i = 0; i < 180; i++) {
    const turn = i / 180;
    const lit = Math.max(glow(apart(turn, minute), 0.115), 0.8 * glow(apart(turn, second), 0.05));
    if (lit > 0.01) {
      ctx.strokeStyle = ink(lit);
      ctx.lineWidth = 0.4 + 1.1 * lit;
      ctx.beginPath();
      ctx.arc(0, 0, r, (turn - 0.25) * TAU - 0.0176, (turn - 0.25) * TAU + 0.0176);
      ctx.stroke();
    }
    if (i % 3) continue;
    const five = i % 15 === 0;
    ctx.lineWidth = five ? 1.2 : 0.6;
    ctx.strokeStyle = ink(five ? 0.06 + 0.94 * lit : 0.8 * lit);
    if (five || lit > 0.01) spoke(turn, five ? 0.82 : 0.87, 0.93);
  }

  // the number the hour hand points at, the others are almost not there
  ctx.font = `600 ${r * 0.36}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 1; i <= 12; i++) {
    const lit = Math.min(1, 1.5 * glow(apart(i / 12, hour), 0.075));
    ctx.fillStyle = ink(0.05 + 0.95 * lit);
    ctx.fillText(i, Math.sin((i / 12) * TAU) * r * 0.66, -Math.cos((i / 12) * TAU) * r * 0.66 + 0.5);
  }

  // dark hands with a strip of light in them
  ctx.lineCap = "round";
  const from = mix(0.36, 0.27, night);
  for (const [turn, length] of [[hour, 0.5], [minute, 0.8]]) {
    ctx.strokeStyle = "rgb(120 118 124 / 0.55)";
    ctx.lineWidth = r * 0.085;
    spoke(turn, from, length);
    ctx.save();
    shine(r * 0.16);
    ctx.strokeStyle = ink(1);
    ctx.lineWidth = r * 0.06;
    spoke(turn, mix(from, length, 0.4), length);
    ctx.restore();
  }
  ctx.strokeStyle = ink(0.8);
  ctx.lineWidth = 0.6;
  spoke(second, from, 0.9);

  // rays by day, stars by night
  ctx.strokeStyle = ink(1 - night);
  ctx.lineWidth = r * 0.045;
  if (night < 0.98) for (let i = 0; i < 8; i++) spoke(i / 8 + night / 8, 0.215, mix(0.29, 0.215, night));
  ctx.fillStyle = ink(0.8 * night ** 3);
  for (const [turn, far, dot] of STARS) {
    ctx.beginPath();
    ctx.arc(Math.sin(turn * TAU) * far * r, -Math.cos(turn * TAU) * far * r, dot, 0, TAU);
    ctx.fill();
  }

  // the sun; the shadow comes in from the upper right and stays there: the moon
  const body = r * mix(0.14, 0.2, night);
  ctx.save();
  shine(r * mix(0.35, 0.2, night));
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
  ctx.restore();
  ctx.restore();
}
