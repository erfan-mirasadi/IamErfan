import { CanvasTexture, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from "three";

// The tree over the yard, seen from below: white sky between black leaves. Nobody ever looks at it, but the car
// mirrors it, and the sun falls through it onto the floor. It repeats without a seam.
const SIZE = 1024;
const BOUGHS = 17;

export function createCanopy() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  // by the processor: the graphics card would first have to make a shader for it, behind all those of the house
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = "#fff";
  context.fillRect(0, 0, SIZE, SIZE);
  context.fillStyle = context.strokeStyle = "#000";
  context.lineCap = "round";

  let seed = 11;
  const random = (from = 0, to = 1) => {
    seed = (seed * 16807) % 2147483647;
    return from + (seed / 2147483647) * (to - from);
  };
  // what sticks out on one side comes back in on the other
  const everywhere = (x, y, reach, draw) => {
    for (const dx of [-SIZE, 0, SIZE])
      for (const dy of [-SIZE, 0, SIZE]) {
        const [left, top] = [x + dx, y + dy];
        if (left > -reach && left < SIZE + reach && top > -reach && top < SIZE + reach) draw(left, top);
      }
  };
  const leaf = (x, y, angle, long) =>
    everywhere(x, y, long, (left, top) => {
      const [c, s] = [Math.cos(angle) * long, Math.sin(angle) * long];
      context.beginPath();
      context.moveTo(left, top);
      context.quadraticCurveTo(left + c * 0.45 - s * 0.36, top + s * 0.45 + c * 0.36, left + c, top + s);
      context.quadraticCurveTo(left + c * 0.45 + s * 0.36, top + s * 0.45 - c * 0.36, left, top);
      context.fill();
    });
  // a branch bends a little on its way, and on every step something grows out of it
  const branch = (x, y, angle, steps, step, wide, grow) => {
    for (let i = 0; i < steps; i++) {
      const [c, s] = [Math.cos(angle) * step, Math.sin(angle) * step];
      context.lineWidth = Math.max(wide * (1 - i / steps), 1);
      everywhere(x, y, step + wide, (left, top) => {
        context.beginPath();
        context.moveTo(left, top);
        context.lineTo(left + c, top + s);
        context.stroke();
      });
      [x, y, angle] = [x + c, y + s, angle + random(-0.22, 0.22)];
      grow(x, y, angle, i);
    }
  };
  for (let i = 0; i < BOUGHS; i++)
    branch(random(0, SIZE), random(0, SIZE), random(0, 7), 17, 23, 9, (x, y, angle, i) =>
      branch(x, y, angle + (i % 2 ? 1 : -1) * random(0.5, 1.2), 9, 11, 2.5, (x, y, angle, j) => {
        leaf(x, y, angle + random(0.4, 1.1), random(15, 27));
        leaf(x, y, angle - random(0.4, 1.1), random(15, 27));
        if (j === 8) leaf(x, y, angle, 24);
      }),
    );

  const texture = new CanvasTexture(canvas);
  texture.format = RedFormat;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  return texture;
}
