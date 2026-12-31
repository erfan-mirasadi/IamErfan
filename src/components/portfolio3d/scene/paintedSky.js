import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector2, Vector3 } from "three";
import { HOUSE_AT } from "../place";
import { FINAL, layerUniforms, withLayers } from "./layers";
import { LOOK } from "./look";

// The sky over the yard: the colour of the air, painted over the photographed one and over the stars. It
// belongs to the scene and not to the film, because a pixel on the edge of a leaf is half leaf and half sky,
// and only while the scene is drawn the graphics card knows both. Added later, every edge against it flickered.
export const OUTSIDE = HOUSE_AT[2] + 12.5; // from this z on the camera is in front of the house

/** The colours of the air, also for everything that stands in it. HazeEffect.js sets them. */
export const airUniforms = {
  uLow: { value: new Vector3() },
  uHigh: { value: new Vector3() },
  uBand: { value: new Vector2(...LOOK.air.band) }, // where the lower colour ends and the higher one begins
  uCover: { value: 0 }, // how much of the sky it hides high up
  uFade: { value: 0 }, // how high that is
  // the sky over the roof, in three colours from the roof up, and what the low sun does to its side
  uRoof: { value: new Vector3() },
  uMiddle: { value: new Vector3() },
  uTop: { value: new Vector3() },
  uGlow: { value: new Vector3() },
};

const vertexShader = /* glsl */ `
  varying vec3 vWay;
  void main() {
    vWay = transpose( mat3( viewMatrix ) ) * ( inverse( projectionMatrix ) * vec4( position.xy, 1.0, 1.0 ) ).xyz;
    gl_Position = vec4( position.xy, 1.0, 1.0 );
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uLow;
  uniform vec3 uHigh;
  uniform vec2 uBand;
  uniform float uCover;
  uniform float uFade;
  uniform vec3 uRoof;
  uniform vec3 uMiddle;
  uniform vec3 uTop;
  uniform vec3 uGlow;
  varying vec3 vWay;

  void main() {
    vec3 way = normalize( vWay );
    vec3 color = mix( uLow, uHigh, smoothstep( uBand.x, uBand.y, way.y ) );
    if ( way.z < 0.0 ) { // over the house
      color = mix( mix( uRoof, uMiddle, smoothstep( 0.195, 0.28, way.y ) ), uTop, smoothstep( 0.28, 0.66, way.y ) );
      color += uGlow * exp( - max( way.y - 0.20, 0.0 ) * 7.0 ) * smoothstep( 0.45, - 0.55, way.x );
    }
    gl_FragColor = vec4( color, mix( 1.0, uCover, smoothstep( 0.0, uFade, way.y ) ) );
  }
`;

export const paintedSkyMaterial = () =>
  new ShaderMaterial({
    vertexShader,
    fragmentShader: withLayers(fragmentShader, FINAL), // the air belongs to the camera
    uniforms: { ...layerUniforms, ...airUniforms },
    transparent: true,
    depthWrite: false,
  });

/** One triangle over the whole picture, as far away as anything can be: only the sky is behind it. */
export function createPaintedSky() {
  const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mesh = new Mesh(geometry, paintedSkyMaterial());
  mesh.name = "Painted sky";
  mesh.frustumCulled = false;
  mesh.renderOrder = 999; // over the glass in the windows too
  mesh.raycast = () => {};
  return mesh;
}
