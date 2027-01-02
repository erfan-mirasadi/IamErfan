import { Color, MathUtils, Vector3 } from "three";
import { leafMatrix, random } from "./leaf";

// The tall tree that keeps the sun off the car stands next to the yard, out of sight. Only the ends of its boughs
// reach over the wall. They are drawn together with the ivy (createHangingVines.js), so they cost no draw call.

// from where to where, in house coordinates, and how thick it is there
const BOUGHS = [
  { from: [-20, 7.3, 13.6], to: [-9.9, 6.0, 14.2], thick: 0.1 },
  { from: [-19.5, 7.9, 15.2], to: [-7.5, 5.75, 14.7], thick: 0.1 },
  { from: [-21, 6.6, 12.9], to: [-14.1, 5.7, 13.3], thick: 0.08 },
  { from: [-21, 7.0, 14.3], to: [-13.1, 6.0, 14.0], thick: 0.08 },
  { from: [-21, 6.1, 13.7], to: [-15.2, 5.5, 13.7], thick: 0.07 },
];
const STEP = 0.27;
const LEAF = 0.18;

const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

export function growBoughs() {
  const rand = random(7177);
  const parts = [];
  const olive = new Color(0.05, 0.068, 0.016);
  const golden = new Color(0.13, 0.105, 0.03);
  const bark = new Color(0.05, 0.036, 0.024);

  const addLeaf = (node, tip, hang) => {
    const long = LEAF * rand(0.7, 1.15);
    const face = v(rand(-0.6, 0.6), rand(0.2, 1), rand(-0.3, 0.9));
    const color = olive.clone().lerp(golden, rand() ** 2.2).multiplyScalar(rand(0.75, 1.25));
    const at = node.clone().addScaledVector(tip.normalize(), long * 0.5);
    parts.push({ matrix: leafMatrix(at, tip, face, long, long * rand(0.55, 0.8)), color, ...hang });
  };
  // a leaf half as wide as long is a leaf: narrow enough, it is a piece of wood
  const addWood = (from, to, thick, hang) => {
    const along = to.clone().sub(from);
    parts.push({ matrix: leafMatrix(from, along, v(0.2, 0.3, 1), along.length() * 1.25, thick * 1.6), color: bark, ...hang });
  };

  const twig = (start, direction, length, hang) => {
    const steps = Math.max(Math.round(length / 0.17), 2);
    const going = direction.clone();
    let node = start;
    for (let i = 0; i < steps; i++) {
      going.add(v(rand(-0.25, 0.25), -0.2, rand(-0.25, 0.25))).normalize();
      const next = node.clone().addScaledVector(going, 0.17);
      addWood(node, next, MathUtils.lerp(0.022, 0.009, i / steps), hang);
      const side = v(-going.y, going.x, rand(-0.6, 0.6)).multiplyScalar(i % 2 ? 1 : -1);
      if (i) addLeaf(next, going.clone().add(side).add(v(0, -0.35, 0)), hang);
      if (i && rand() < 0.6) addLeaf(next, going.clone().addScaledVector(side, -0.8).add(v(0, -0.45, 0)), hang);
      node = next;
    }
    // the leaves crowd at the end, like those of an oak
    for (let i = 0; i < 5; i++) addLeaf(node, going.clone().add(v(rand(-0.9, 0.9), rand(-0.9, 0.3), rand(-0.9, 0.9))), hang);
  };

  for (const { from, to, thick } of BOUGHS) {
    const [start, end] = [v(...from), v(...to)];
    const steps = Math.round(start.distanceTo(end) / STEP);
    const hang = { edge: start.y, phase: rand(0, Math.PI * 2) };
    const drift = v();
    let node = start;
    for (let i = 1; i <= steps; i++) {
      const on = i / steps;
      drift.multiplyScalar(0.8).add(v(0, rand(-0.07, 0.07), rand(-0.09, 0.09)));
      const next = start.clone().lerp(end, on).add(drift);
      next.y += Math.sin(on * Math.PI) * 0.35; // it rises first and then gives in to its weight
      addWood(node, next, MathUtils.lerp(thick, 0.03, on), hang);
      const way = next.clone().sub(node).normalize();
      for (const side of i % 2 ? [1, -1] : [rand() < 0.5 ? 1 : -1]) twig(next, v(way.x * 0.7, side * rand(0.2, 0.7) - 0.15, rand(-0.8, 0.8)).normalize(), rand(0.5, 1.5) * (1.15 - 0.35 * on), hang);
      node = next;
    }
  }
  return parts;
}
