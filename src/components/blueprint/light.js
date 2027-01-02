// What the clock and the record are made of: a dark face, a thin line around it and the light that lies
// on it, warm by day and cool by night.
export const TAU = Math.PI * 2;
const DAY = [255, 233, 196];
const NIGHT = [216, 227, 255];
const FACE_DAY = [43, 42, 45];
const FACE_NIGHT = [15, 16, 23];

export const mix = (a, b, t) => a + (b - a) * t;
const blend = (a, b, t) => a.map((c, i) => mix(c, b[i], t));

/**
 * night = 0..1, r = radius. Empties the canvas and puts its origin in the middle, the caller restores it.
 * The canvas is already scaled, so all sizes are in CSS pixels. Directions are in turns, 0 is up.
 */
export function startFace(ctx, size, r, night) {
  const light = blend(DAY, NIGHT, night);
  const dark = blend(FACE_DAY, FACE_NIGHT, night);
  const color = (rgb, alpha) => `rgb(${rgb.map(Math.round).join(" ")} / ${alpha})`;
  const ink = (alpha) => color(light, alpha);
  const face = (alpha) => color(dark, alpha);
  const disc = (turn, far, radius, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(Math.sin(turn * TAU) * far * r, -Math.cos(turn * TAU) * far * r, radius, 0, TAU);
    ctx.fill();
  };
  const ring = (far, width, stroke) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width * r;
    ctx.beginPath();
    ctx.arc(0, 0, far * r, 0, TAU);
    ctx.closePath(); // or its two ends show as a dot
    ctx.stroke();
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
  ctx.lineCap = ctx.lineJoin = "round";
  disc(0, 0, r, face(0.95));
  return { ink, face, lit: (t) => color(blend(dark, light, t), 1), disc, ring, beam, scale: ctx.getTransform().a };
}
