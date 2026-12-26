// The face of the small clock: black and empty. Only the hands carry light, and whatever they
// pass wakes up for a moment: the rim, the minutes and the number of the hour.
const TAU = Math.PI * 2;
const DAY = [255, 226, 178]; // the light on the hands: warm by day, cool by night
const NIGHT = [214, 226, 255];

/** How far apart two directions are, in turns (0..0.5). */
const apart = (a, b) => Math.abs(((((a - b) % 1) + 1.5) % 1) - 0.5);
const glow = (distance, reach) => Math.max(0, 1 - distance / reach) ** 1.6;

/**
 * hour, minute, second = directions in turns, 0 is up. night = 0..1.
 * The canvas is already scaled, so `size` is in CSS pixels.
 */
export function drawDial(ctx, size, { hour, minute, second, night }) {
  const light = DAY.map((c, i) => Math.round(c + (NIGHT[i] - c) * night)).join(" ");
  const ink = (alpha) => `rgb(${light} / ${alpha})`;
  const r = size / 2 - 1;
  const spoke = (turn, from, to) => {
    const [x, y] = [Math.sin(turn * TAU), -Math.cos(turn * TAU)];
    ctx.beginPath();
    ctx.moveTo(x * from * r, y * from * r);
    ctx.lineTo(x * to * r, y * to * r);
    ctx.stroke();
  };

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.lineCap = "butt";

  ctx.fillStyle = "#121113";
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = ink(0.2);
  ctx.stroke();

  // the rim and the minutes, lit by the minute hand and by the passing second hand
  for (let i = 0; i < 60; i++) {
    const turn = i / 60;
    const lit = Math.max(glow(apart(turn, minute), 0.15), 0.75 * glow(apart(turn, second), 0.1));
    if (lit > 0.02) {
      ctx.strokeStyle = ink(lit);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, r, (turn - 0.25) * TAU - 0.055, (turn - 0.25) * TAU + 0.055);
      ctx.stroke();
    }
    const five = i % 5 === 0;
    ctx.lineWidth = five ? 1.1 : 0.6;
    ctx.strokeStyle = ink(five ? 0.14 + 0.86 * lit : 0.75 * lit);
    spoke(turn, five ? 0.8 : 0.85, 0.92);
  }

  // the number the hour hand points at
  ctx.font = `600 ${r * 0.36}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 1; i <= 12; i++) {
    const lit = glow(apart(i / 12, hour), 0.075);
    if (lit < 0.02) continue;
    ctx.fillStyle = ink(lit);
    ctx.fillText(i, Math.sin((i / 12) * TAU) * r * 0.63, -Math.cos((i / 12) * TAU) * r * 0.63 + 0.5);
  }

  // dark hands with a strip of light in them
  ctx.lineCap = "round";
  for (const [turn, length] of [[hour, 0.42], [minute, 0.76]]) {
    ctx.strokeStyle = "#4a484d";
    ctx.lineWidth = r * 0.12;
    spoke(turn, 0, length);
    ctx.strokeStyle = ink(1);
    ctx.lineWidth = r * 0.075;
    ctx.shadowColor = ink(0.9);
    ctx.shadowBlur = r * 0.2;
    spoke(turn, length * 0.42, length);
    ctx.shadowBlur = 0;
  }
  ctx.strokeStyle = ink(0.85);
  ctx.lineWidth = 0.7;
  spoke(second, -0.2, 0.88);
  ctx.fillStyle = ink(1);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.075, 0, TAU);
  ctx.fill();
  ctx.restore();
}
