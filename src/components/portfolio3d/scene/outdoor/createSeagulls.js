import * as THREE from "three";
import { birds as asked } from "../../touch";

// The birds of the morning, in the sky over the house (world space): a few gulls soar in wide,
// slow circles above the roof, and now and then a flock crosses behind it in a loose V.
// One instanced mesh = one draw call; wings flap in the shader.
const CIRCLES = { center: [-6, 9.4, -1], radius: [10, 15], count: 3, speed: 0.11, size: 0.62 };
const FLOCK = {
  count: 9,
  from: [-42, 11.2, -13],
  to: [36, 13.2, -11],
  crossing: 34, // seconds
  every: 46,
  start: 0.22, // how far they are when the page opens
  size: 0.4,
};

function gullGeometry() {
  // body along +Z (forward), wings along X; aWeight: 0 body, 0.5 wrist, 1 wing tip
  const v = [
    // body
    [0, 0, 0.42, 0], [-0.07, 0.02, 0.05, 0], [0, 0, -0.38, 0],
    [0, 0, 0.42, 0], [0, 0, -0.38, 0], [0.07, 0.02, 0.05, 0],
  ];
  for (const side of [-1, 1]) {
    const bodyFront = [side * 0.07, 0.02, 0.14, 0];
    const bodyBack = [side * 0.07, 0.02, -0.1, 0];
    const wristFront = [side * 0.5, 0.06, 0.06, 0.5];
    const wristBack = [side * 0.5, 0.05, -0.12, 0.5];
    const tip = [side * 1.0, -0.04, -0.26, 1];
    v.push(bodyFront, wristFront, bodyBack);
    v.push(bodyBack, wristFront, wristBack);
    v.push(wristFront, tip, wristBack);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(v.flatMap(([x, y, z]) => [x, y, z]), 3));
  geometry.setAttribute("aWeight", new THREE.Float32BufferAttribute(v.map((p) => p[3]), 1));
  return geometry;
}

const vertexShader = /* glsl */ `
  attribute float aWeight;
  attribute float aPhase;
  attribute float aFlap;
  uniform float uTime;
  uniform float uScare; // 1 = nobody glides
  varying float vShade;
  void main() {
    vec3 p = position;
    // gulls flap for a while, then glide with the wings slightly raised
    float glide = smoothstep(-0.2, 0.6, sin(uTime * 0.37 + aPhase * 2.3)) * (1.0 - uScare);
    float flap = sin(uTime * aFlap + aPhase) * mix(0.7, 0.07, glide) + mix(0.0, 0.14, glide);
    float side = sign(p.x);
    float angle = side * flap * mix(0.8, 1.45, aWeight) * step(0.01, aWeight);
    float c = cos(angle);
    float s = sin(angle);
    p.xy = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    vShade = aWeight;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  varying float vShade;
  void main() {
    // dark silhouette against the sky, wing tips a touch darker
    gl_FragColor = vec4(uColor * (1.0 - vShade * 0.35), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const gullMaterial = () =>
  new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uScare: { value: 0 }, uColor: { value: new THREE.Color("#241f1f") } },
  });

export function createSeagulls() {
  const birds = [];
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < CIRCLES.count; i++) {
    birds.push({
      size: CIRCLES.size,
      center: new THREE.Vector3(...CIRCLES.center),
      radius: CIRCLES.radius[0] + random() * (CIRCLES.radius[1] - CIRCLES.radius[0]),
      speed: CIRCLES.speed * (0.85 + random() * 0.3),
      angle: random() * Math.PI * 2,
      lift: 0.6 + random() * 1.4,
      liftSpeed: 0.2 + random() * 0.3,
    });
  }
  for (let i = 0; i < FLOCK.count; i++) {
    // the first one leads, the others follow left and right behind it
    const row = Math.ceil(i / 2);
    birds.push({
      size: FLOCK.size * (0.9 + random() * 0.2),
      behind: row * 1.5 + random() * 0.7,
      beside: (i % 2 ? 1 : -1) * (row * 1.15 + random() * 0.5),
      phase: random() * 10,
    });
  }

  const geometry = gullGeometry();
  geometry.setAttribute(
    "aPhase",
    new THREE.InstancedBufferAttribute(new Float32Array(birds.map(() => random() * 10)), 1),
  );
  geometry.setAttribute(
    "aFlap",
    new THREE.InstancedBufferAttribute(new Float32Array(birds.map((bird) => (bird.center ? 7 : 9) + random() * 3)), 1),
  );

  const material = gullMaterial();

  const mesh = new THREE.InstancedMesh(geometry, material, birds.length);
  mesh.name = "Seagulls";
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; // whoever is out in the yard has them in view

  const position = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  const bank = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const from = new THREE.Vector3(...FLOCK.from);
  const to = new THREE.Vector3(...FLOCK.to);
  const forward = to.clone().sub(from).normalize();
  const sideways = new THREE.Vector3().crossVectors(forward, up).normalize();
  // all birds circle the same way, so they always bank toward the inside of the turn
  const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.32);

  const pathPoint = (bird, angle, time, out) =>
    out.set(
      bird.center.x + Math.cos(angle) * bird.radius,
      bird.center.y + Math.sin(time * bird.liftSpeed + bird.angle) * bird.lift + 2.4 * scare,
      bird.center.z + Math.sin(angle) * bird.radius,
    );

  // startled (../../touch.js): the flock bursts open, everybody climbs, and slowly they find together again
  let scare = 0;
  const scared = (age) => (age > 7 ? 0 : THREE.MathUtils.smoothstep(age, 0, 0.7) * (1 - THREE.MathUtils.smoothstep(age, 1.4, 7)));

  // the place of one bird of the flock, a little restless in its row
  const inFlock = (bird, way, time, out) =>
    out
      .lerpVectors(from, to, way)
      .addScaledVector(forward, -bird.behind * (1 - 0.5 * scare) + Math.sin(time * 0.31 + bird.phase) * (0.4 + 2.2 * scare))
      .addScaledVector(sideways, bird.beside * (1 + 0.9 * scare) + Math.sin(time * 0.23 + bird.phase * 2) * 0.35)
      .addScaledVector(up, Math.sin(time * 0.4 + bird.phase) * 0.35 + Math.sin(way * 7) * 0.8 + (0.6 + (bird.phase % 3)) * scare);

  // night: 0..1, the birds sleep at night. outside: whether the visitor still is
  function update(time, night = 0, outside = true) {
    mesh.visible = asked.there = outside && night < 0.5;
    if (!mesh.visible) return;
    material.uniforms.uTime.value = time;
    material.uniforms.uScare.value = scare = scared(time - asked.startled);
    const way = ((time / FLOCK.every + (FLOCK.start * FLOCK.crossing) / FLOCK.every) % 1) * (FLOCK.every / FLOCK.crossing);
    birds.forEach((bird, i) => {
      if (bird.center) {
        const angle = bird.angle + time * bird.speed;
        pathPoint(bird, angle, time, position);
        pathPoint(bird, angle + 0.05, time + 0.05 / bird.speed, ahead);
      } else {
        inFlock(bird, way, time, position);
        inFlock(bird, way + 0.02, time + 0.02 * FLOCK.crossing, ahead);
      }
      // face the flight direction and bank into the circle
      matrix.lookAt(ahead, position, up);
      bank.setFromRotationMatrix(matrix);
      if (bird.center) bank.multiply(roll);
      matrix.compose(position, bank, scale.setScalar(bird.center || way < 1 ? bird.size : 0));
      mesh.setMatrixAt(i, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (way >= 1) asked.there = false;
  }

  update(0);

  return {
    object: mesh,
    update,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
