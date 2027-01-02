// A dark clock without hands. In the middle, where the light comes from, sits the sun, and it throws
// two beams: in the wide one stands the number of the hour, the narrow one reaches the edge at the minute.
// For the night a shadow slides over the sun and leaves the moon, with a few stars.
const TAU = Math.PI * 2;
const DAY = [255, 233, 196]; // warm by day, cool by night
const NIGHT = [216, 227, 255];
const FACE_DAY = [43, 42, 45];
const FACE_NIGHT = [15, 16, 23];

/** How far apart two directions are, in turns (0..0.5). */
const apart = (a, b) => Math.abs(((((a - b) % 1) + 1.5) % 1) - 0.5);
const glow = (distance, reach) => Math.max(0, 1 - distance / reach) ** 1.5;
const mix = (a, b, t) => a + (b - a) * t;
const blend = (a, b, t) => a.map((c, i) => Math.round(mix(c, b[i], t))).join(" ");
const STARS = [[0.09, 0.4, 0.8], [0.3, 0.52, 0.55], [0.47, 0.36, 0.6], [0.66, 0.5, 0.85], [0.9, 0.46, 0.6]]; // direction, distance, size

/**
 * hour, minute, second = directions in turns, 0 is up. night = 0..1, r = radius of the clock.
 * The canvas is already scaled, so all sizes are in CSS pixels.
 */
export function drawDial(ctx, size, r, { hour, minute, second, night }) {
  const light = blend(DAY, NIGHT, night);
  const dark = blend(FACE_DAY, FACE_NIGHT, night);
  const ink = (alpha) => `rgb(${light} / ${alpha})`;
  const face = (alpha) => `rgb(${dark} / ${alpha})`;
  const scale = ctx.getTransform().a;
  const disc = (turn, far, radius, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(Math.sin(turn * TAU) * far * r, -Math.cos(turn * TAU) * far * r, radius, 0, TAU);
    ctx.fill();
  };
  const spread = (reach, stops) => {
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, reach * r);
    for (const [stop, color] of stops) gradient.addColorStop(stop, color);
    return gradient;
  };
  // brightest in the middle. rays: how much the finer rays inside it stand out
  const beam = (turn, width, strength, rays = 0) => {
    const gradient = ctx.createConicGradient((turn - width / 2 - 0.25) * TAU, 0, 0);
    for (let i = 0; i <= 32; i++) {
      const across = i / 32;
      const ray = 1 - rays * (0.5 - 0.5 * Math.cos(across * 5 * TAU));
      gradient.addColorStop(across * width, ink(strength * ray * Math.sin(across * Math.PI) ** 2));
    }
    disc(0, 0, r, gradient);
  };

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);

  disc(0, 0, r, face(0.95));
  beam(hour, 0.17, 0.75, 0.26);
  disc(0, 0, r + 0.5, spread(1, [[0.1, face(0)], [0.6, face(0.36)], [1, face(0.78)]])); // the wide beam fades on its way
  beam(minute, 0.034, 1);
  beam(second, 0.014, 0.4);
  disc(0, 0, r * 0.3, spread(0.3, [[0, face(night)], [0.62, face(night)], [1, face(0)]])); // light comes off the moon, not out of its shadow
  disc(0, 0, r, spread(0.8, [[0, ink(0.16)], [0.5, ink(0.05)], [1, ink(0)]]));

  // a thin line around it, brighter where the minute and the second arrive
  ctx.strokeStyle = ink(0.24);
  ctx.lineWidth = r * 0.028;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();
  const edge = ctx.createConicGradient(-TAU / 4, 0, 0);
  for (let i = 0; i <= 180; i++) edge.addColorStop(i / 180, ink(Math.max(glow(apart(i / 180, minute), 0.08), 0.7 * glow(apart(i / 180, second), 0.035))));
  ctx.strokeStyle = edge;
  ctx.lineWidth = r * 0.06;
  ctx.stroke();

  // twelve points. Where the wide beam falls, the number of the hour stands instead
  ctx.font = `900 semi-condensed ${r * 0.38}px "Anybody", "Arial Black", sans-serif`;
  ctx.textAlign = "center";
  for (let i = 1; i <= 12; i++) {
    const turn = i / 12;
    const lit = Math.min(1, 1.5 * glow(apart(turn, hour), 0.075));
    const passing = Math.max(glow(apart(turn, minute), 0.06), 0.8 * glow(apart(turn, second), 0.03));
    disc(turn, 0.86, r * 0.024, ink((0.32 + 0.68 * passing) * Math.max(0, 1 - 3 * lit)));
    if (!lit) continue;
    const box = ctx.measureText(i);
    const x = Math.sin(turn * TAU) * r * 0.69;
    const y = -Math.cos(turn * TAU) * r * 0.69 + box.actualBoundingBoxAscent / 2;
    // a soft dark edge keeps it readable in the light. The text itself is off the canvas, only its shadow lands
    ctx.fillStyle = "#000";
    ctx.shadowColor = face(lit ** 2);
    ctx.shadowBlur = r * 0.1 * scale;
    ctx.shadowOffsetX = 2 * size * scale;
    for (let layer = 0; layer < 3; layer++) ctx.fillText(i, x - 2 * size, y);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = ink(lit);
    ctx.fillText(i, x, y);
  }
  ctx.shadowBlur = ctx.shadowOffsetX = 0;

  // rays by day, stars by night
  ctx.lineCap = "round";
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
  ctx.restore();
}
