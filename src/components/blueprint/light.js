// What the clock and the record are made of: glass, and light in it, warm by day and cool by night. Here
// is the light on its edge, the picture behind it bends in portfolio3d/scene/GlassEffect.js.
export const TAU = Math.PI * 2;
const DAY = [255, 233, 196];
const NIGHT = [216, 227, 255];
const FACE_DAY = [43, 42, 45];
const FACE_NIGHT = [15, 16, 23];

export const SIZE = 78; // of the canvas, with room for the glow
export const RADIUS = 34;
const SHADE = 0.14; // how dark the glass is
const HALO = 0.62;
const LAMP = 0.88; // the direction the light on the edge comes from

export const mix = (a, b, t) => a + (b - a) * t;
const blend = (a, b, t) => a.map((c, i) => mix(c, b[i], t));

/**
 * The soft edges take a few milliseconds, on a phone most of a frame. So whatever stands still is drawn
 * once, on a sheet of its own, and again only when one of its numbers changes: sheet(scale, ...numbers).
 */
export function createSheet(size, draw) {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  let drawn = "";
  return (scale, ...numbers) => {
    const wanted = [scale, ...numbers].map((n) => n.toFixed(4)).join();
    if (wanted !== drawn) {
      ctx.canvas.width = ctx.canvas.height = Math.round(size * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      draw(ctx, ...numbers);
      drawn = wanted;
    }
    return ctx.canvas;
  };
}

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

  const scale = ctx.getTransform().a;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.lineCap = ctx.lineJoin = "round";
  // takes light away again, so that one sees through there
  const cut = (draw) => {
    ctx.globalCompositeOperation = "destination-out";
    draw();
    ctx.globalCompositeOperation = "source-over";
  };
  // the edge of the glass: it catches the light where it comes in, and where it goes out again on the other side
  const gloss = ctx.createConicGradient((LAMP - 0.25) * TAU, 0, 0);
  for (let i = 0; i <= 48; i++) {
    const facing = Math.cos((i / 48) * TAU);
    gloss.addColorStop(i / 48, `rgb(255 255 255 / ${0.22 + (facing > 0 ? 0.78 : 0.5) * Math.abs(facing) ** 5})`);
  }
  // behind the light comes a soft dark edge, like the one around the words on the picture
  const halo = () => {
    ctx.globalCompositeOperation = "destination-over";
    ctx.shadowColor = face(HALO);
    ctx.shadowBlur = r * 0.14 * scale;
    ctx.shadowOffsetX = 2 * size * scale;
    for (let layer = 0; layer < 2; layer++) ctx.drawImage(ctx.canvas, -2.5 * size, -size / 2, size, size);
    ctx.shadowColor = "transparent";
  };
  // the glass itself is thick: the light goes a little way in. And it has a hint of a face
  const finish = () => {
    halo();
    for (let i = 0; i < 7; i++) {
      ctx.globalAlpha = 0.34 * (1 - i / 7) ** 2;
      ring(0.97 - i * 0.035, 0.036, gloss);
    }
    ctx.globalAlpha = 1;
    disc(0, 0, r, face(SHADE));
    ctx.restore();
  };
  return { ink, face, gloss, cut, halo, finish, lit: (t) => color(blend(dark, light, t), 1), disc, ring, beam, scale };
}
