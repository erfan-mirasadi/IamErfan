import * as THREE from "three";
import { SUN } from "./lighting";
import { layerUniforms, withLayers } from "../scene/layers";

// Sunlight hanging in the air between the round window and the floor: one open tube along
// the real sun direction, brighter where the eye looks through more of it, gone at the
// edges and right in front of the camera. No textures and no extra passes.
const WINDOW = { center: new THREE.Vector3(-3.75, 1.95, 11.6), radius: 1.62 };
const FLOOR = -0.95;
const SEGMENTS = 48;

const vertexShader = /* glsl */ `
  attribute float along;
  varying float vAlong;
  varying vec3 vNormalView;
  varying vec3 vView;
  void main() {
    vAlong = along;
    vNormalView = normalMatrix * normal;
    vec4 view = modelViewMatrix * vec4( position, 1.0 );
    vView = view.xyz;
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  varying float vAlong;
  varying vec3 vNormalView;
  varying vec3 vView;
  void main() {
    float through = abs( dot( normalize( vNormalView ), normalize( vView ) ) );
    float fade = smoothstep( 0.0, 0.08, vAlong ) * pow( max( 1.0 - vAlong, 0.0 ), 1.4 );
    // max: an edge pixel can read a little past the end, and pow of a negative is not a number
    float near = smoothstep( 0.5, 4.5, length( vView ) );
    gl_FragColor = vec4( color * opacity * through * through * fade * near, 1.0 );
  }
`;

export function createSunBeam() {
  const down = new THREE.Vector3(...SUN.from).normalize().negate();
  const position = [];
  const normal = [];
  const along = [];
  const index = [];
  const spoke = new THREE.Vector3();
  const point = new THREE.Vector3();
  for (let i = 0; i <= SEGMENTS; i++) {
    const angle = (i / SEGMENTS) * Math.PI * 2;
    spoke.set(Math.cos(angle), Math.sin(angle), 0);
    point.copy(WINDOW.center).addScaledVector(spoke, WINDOW.radius);
    // straight out of the tube: the spoke without its part along the beam
    const out = spoke.clone().addScaledVector(down, -spoke.dot(down)).normalize();
    const reach = (FLOOR - point.y) / down.y;
    for (const end of [0, 1]) {
      const at = point.clone().addScaledVector(down, reach * end);
      position.push(...at);
      normal.push(...out);
      along.push(end);
    }
    if (i < SEGMENTS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("along", new THREE.Float32BufferAttribute(along, 1));
  geometry.setIndex(index);

  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: withLayers(fragmentShader, 5), // the air belongs to the camera
    uniforms: { ...layerUniforms, color: { value: new THREE.Color() }, opacity: { value: 0 } },
    // added on top, but the alpha of the picture stays as it is (see keepReal in blueprint/)
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "sun beam";
  mesh.raycast = () => {};
  return mesh;
}
