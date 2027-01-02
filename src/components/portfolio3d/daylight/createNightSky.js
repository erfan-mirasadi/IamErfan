import * as THREE from "three";
import { wish } from "../touch";

// Night sky: a dome around the camera painted in one shader (deep blue gradient, the dark
// trees of the garden, and over the house a breath of the milky way, shooting stars and a
// satellite on its way) plus a field of twinkling stars. Two draw
// calls, only drawn at night. It follows the camera (the sky is "at infinity") and
// stays inside the camera's far plane (60).
const DOME_RADIUS = 50;
const STAR_RADIUS = 45;
const STAR_COUNT = 1400;

const domeVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const domeFragment = /* glsl */ `
  uniform float uTime;
  uniform vec4 uWish; // somebody touched the sky: where, and when (../touch.js)
  uniform float uOpacity;
  varying vec3 vDir;

  float hash1(float n) { return fract(sin(n) * 43758.5453123); }

  vec3 skyColor(vec3 d) {
    float h = max(d.y, 0.0);
    vec3 horizon = vec3(0.019, 0.023, 0.085);
    vec3 mid = vec3(0.004, 0.007, 0.029);
    vec3 zenith = vec3(0.0016, 0.0025, 0.007);
    vec3 c = mix(horizon, mid, smoothstep(0.0, 0.2, h));
    c = mix(c, zenith, smoothstep(0.2, 0.8, h));
    // faint teal / violet city glow far away on the horizon
    c += vec3(0.012, 0.03, 0.045) * exp(-h * 30.0);
    return c;
  }

  vec3 dirFrom(float azimuth, float elevation) {
    return vec3(sin(azimuth) * cos(elevation), sin(elevation), -cos(azimuth) * cos(elevation));
  }

  // a point with a tail that gets thinner, flying from a to b. k: 0..1, how far it is
  float streak(vec3 d, vec3 a, vec3 b, float k, float tail, float wide) {
    vec3 head = normalize(mix(a, b, k));
    vec3 back = normalize(a - b);
    vec3 e = d - head;
    float s = clamp(dot(e, back), 0.0, tail);
    float left = 1.0 - s / tail;
    float off = length(e - back * s) / (wide * (0.45 + 0.55 * left));
    return exp(-off * off) * left * left;
  }

  // Over the roof, where the visitor looks in the opening: every few seconds one falls
  vec3 shootingStar(vec3 d) {
    float period = 5.5;
    float cycle = floor(uTime / period);
    float age = uTime - cycle * period - 0.4;
    float life = mix(0.7, 1.15, hash1(cycle * 3.31));
    if (age < 0.0 || age > life || hash1(cycle * 7.13) < 0.22) return vec3(0.0);
    float way = hash1(cycle * 5.77) < 0.5 ? -1.0 : 1.0;
    float azimuth = mix(-0.62, 0.12, hash1(cycle * 1.37));
    float elevation = mix(0.265, 0.35, hash1(cycle * 2.71 + 4.0)); // a wide screen shows only this much sky
    vec3 a = dirFrom(azimuth * way, elevation);
    vec3 b = dirFrom((azimuth + mix(0.3, 0.46, hash1(cycle * 0.53 + 9.0))) * way, elevation - mix(0.015, 0.06, hash1(cycle * 4.19)));
    float k = age / life;
    float glow = streak(d, a, b, k, 0.17 * k + 0.02, 0.0009);
    return mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.86, 0.68), hash1(cycle * 6.07) * 0.8) * glow * sin(k * 3.14159) * 4.5;
  }

  // the one that was asked for: through the place that was touched
  vec3 wished(vec3 d) {
    float k = (uTime - uWish.w) / 1.1;
    if (k < 0.0 || k > 1.0) return vec3(0.0);
    vec3 side = normalize(vec3(-uWish.z, 0.0, uWish.x)) * (uWish.z < 0.0 ? 1.0 : -1.0);
    vec3 way = side * 0.30 - vec3(0.0, 0.10, 0.0);
    vec3 a = uWish.xyz - way * 0.25;
    return vec3(0.86, 0.92, 1.0) * streak(d, a, a + way, k, 0.17 * k + 0.02, 0.0011) * sin(k * 3.14159) * 6.0;
  }

  // a small steady light that needs most of a minute from one side to the other
  vec3 satellite(vec3 d) {
    float k = fract(uTime / 70.0 + 0.3) * 1.4;
    if (k > 1.0) return vec3(0.0);
    vec3 off = d - dirFrom(mix(0.75, -0.8, k), mix(0.24, 0.37, k));
    return vec3(1.0, 0.95, 0.88) * exp(-dot(off, off) / 0.0000011) * smoothstep(0.0, 0.1, k) * smoothstep(1.0, 0.8, k) * 0.9;
  }

  float bumps(vec2 p) {
    vec2 i = floor(p);
    vec2 f = p - i;
    f *= f * (3.0 - 2.0 * f);
    float n = i.x + i.y * 57.0;
    return mix(mix(hash1(n), hash1(n + 1.0), f.x), mix(hash1(n + 57.0), hash1(n + 58.0), f.x), f.y);
  }

  // the milky way rises behind the house
  vec3 milkyWay(vec3 d) {
    vec3 pole = vec3(0.62, 0.70, 0.355);
    float across = dot(d, pole) - 0.02;
    float band = exp(-across * across * 42.0);
    if (band < 0.03) return vec3(0.0);
    vec2 at = vec2(dot(d, vec3(0.75, -0.66, 0.0)), across) * vec2(7.0, 13.0) + 20.0;
    float cloud = bumps(at) * 0.6 + bumps(at * 2.3 + 7.0) * 0.4;
    float dust = smoothstep(0.35, 0.75, bumps(at * vec2(1.2, 2.2) + 3.0)) * exp(-across * across * 260.0);
    return mix(vec3(0.010, 0.013, 0.030), vec3(0.024, 0.018, 0.026), cloud) * band * smoothstep(0.2, 0.9, cloud) * (1.0 - 0.75 * dust);
  }

  // where the sky ends: trees, blacker than the night
  float treeLine(vec3 d) {
    float a = atan(d.x, -d.z);
    return 0.022 + 0.016 * sin(a * 5.0 + 1.0) * sin(a * 3.0) + 0.012 * abs(sin(a * 23.0 + 2.0 * sin(a * 7.0))) + 0.004 * abs(sin(a * 97.0));
  }

  void main() {
    vec3 d = normalize(vDir);
    vec3 color = skyColor(d);
    if (d.z < 0.0 && d.y > 0.12) color += milkyWay(d) + shootingStar(d) + satellite(d);
    color += wished(d);
    if (d.y < 0.07) color = mix(vec3(0.0011, 0.0016, 0.0028), color, smoothstep(-0.0012, 0.0012, d.y - treeLine(d)));
    gl_FragColor = vec4(color, uOpacity);
    #include <colorspace_fragment>
  }
`;

const starVertex = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  void main() {
    float twinkle = 0.7 + 0.3 * sin(uTime * (0.8 + aPhase * 1.7) + aPhase * 40.0);
    vColor = aColor * twinkle;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * uPixelRatio;
  }
`;

const starFragment = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.0, r);
    gl_FragColor = vec4(vColor * a * a * uOpacity, 1.0);
    #include <colorspace_fragment>
  }
`;

function starField() {
  let seed = 42;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const positions = new Float32Array(STAR_COUNT * 3);
  const sizes = new Float32Array(STAR_COUNT);
  const phases = new Float32Array(STAR_COUNT);
  const tints = new Float32Array(STAR_COUNT * 3);
  const warm = new THREE.Color("#ffd9b0");
  const cold = new THREE.Color("#b9ccff");
  const tint = new THREE.Color();
  for (let i = 0; i < STAR_COUNT; i++) {
    // upper hemisphere, a bit denser toward the horizon like a real sky photo
    const azimuth = random() * Math.PI * 2;
    const elevation = Math.asin(0.03 + 0.97 * Math.pow(random(), 1.3));
    positions[i * 3] = Math.sin(azimuth) * Math.cos(elevation) * STAR_RADIUS;
    positions[i * 3 + 1] = Math.sin(elevation) * STAR_RADIUS;
    positions[i * 3 + 2] = -Math.cos(azimuth) * Math.cos(elevation) * STAR_RADIUS;
    const bright = Math.pow(random(), 5); // few bright ones, many faint
    sizes[i] = 1.6 + bright * 3.6;
    phases[i] = random();
    tint.copy(cold).lerp(warm, random() * 0.6).multiplyScalar(0.7 + bright * 3.2);
    tint.toArray(tints, i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(tints, 3));
  return geometry;
}

export const skyMaterial = () =>
  new THREE.ShaderMaterial({
    vertexShader: domeVertex,
    fragmentShader: domeFragment,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uWish: { value: wish },
    },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
  });

export const starsMaterial = () =>
  new THREE.ShaderMaterial({
    vertexShader: starVertex,
    fragmentShader: starFragment,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uPixelRatio: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

export function createNightSky() {
  const domeMaterial = skyMaterial();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_RADIUS, 48, 24), domeMaterial);
  dome.name = "NightSkyDome";
  // first of the transparent things (palm leaves, glass...), behind everything else
  dome.renderOrder = -10;
  dome.frustumCulled = false;

  const starMaterial = starsMaterial();
  const stars = new THREE.Points(starField(), starMaterial);
  stars.name = "NightSkyStars";
  stars.renderOrder = -9;
  stars.frustumCulled = false;

  const group = new THREE.Group();
  group.visible = false; // until somebody asks for the night
  group.name = "NightSky";
  group.add(dome, stars);

  return {
    object: group,
    update(camera, gl, time, night) {
      group.visible = night > 0.002;
      if (!group.visible) return;
      group.position.setFromMatrixPosition(camera.matrixWorld);
      domeMaterial.uniforms.uTime.value = time;
      domeMaterial.uniforms.uOpacity.value = night;
      starMaterial.uniforms.uTime.value = time;
      starMaterial.uniforms.uOpacity.value = night * night;
      starMaterial.uniforms.uPixelRatio.value = gl.getPixelRatio();
    },
    dispose() {
      dome.geometry.dispose();
      domeMaterial.dispose();
      stars.geometry.dispose();
      starMaterial.dispose();
    },
  };
}
