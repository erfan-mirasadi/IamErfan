import { LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RedFormat, Scene, ShaderMaterial, WebGLRenderTarget } from "three";
import { OUTSIDE_SUN } from "../../daylight/yardLight";
import { carShape, SHADE_AREA } from "./carGround";
import { carUniforms } from "./carUniforms";

// The shadow of the car on the floor. The car stands still and so does the sun, so its way is
// followed ray by ray only once, into a small picture. Before, the floor and the paint that mirrors
// the floor did that in every pixel of every frame.
const SIZE = 768; // about a centimeter per pixel

const vertexShader = /* glsl */ `
  varying vec2 vAt;
  void main() {
    vAt = uv;
    gl_Position = vec4( position.xy, 0.0, 1.0 );
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 vAt;
  ${carShape}
  void main() {
    vec2 at = mix( ${SHADE_AREA[0]}, ${SHADE_AREA[1]}, vAt );
    vec3 q = vec3( at.x, 0.0, at.y );
    vec3 way = vec3( ${[OUTSIDE_SUN.z, OUTSIDE_SUN.y, -OUTSIDE_SUN.x].map((n) => n.toFixed(4)).join(", ")} );
    // sharp at the tires and soft at its end
    float light = 1.0;
    float t = 0.02;
    for ( int i = 0; i < 40; i ++ ) {
      float d = carShape( q + way * t );
      light = min( light, 0.5 + 0.5 * d / ( 0.045 * t + 0.006 ) );
      if ( light < 0.0 ) break;
      t += clamp( d, 0.03, 0.4 );
      if ( way.y * t > 1.4 ) break;
    }
    light = clamp( light, 0.0, 1.0 );
    gl_FragColor = vec4( light * light * ( 3.0 - 2.0 * light ) );
  }
`;

export function createCarShade() {
  const target = new WebGLRenderTarget(SIZE, SIZE, { format: RedFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  carUniforms.uCarShade.value = target.texture;
  let canvas = null;
  let drawn = false;
  const again = () => (drawn = false);

  return {
    /** Once, and again when the browser took the graphics card away for a moment. */
    draw(gl) {
      if (drawn) return;
      drawn = true;
      if (!canvas) (canvas = gl.domElement).addEventListener("webglcontextrestored", again);
      const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ vertexShader, fragmentShader, depthTest: false, depthWrite: false }));
      quad.frustumCulled = false;
      const before = gl.getRenderTarget();
      gl.setRenderTarget(target);
      gl.render(new Scene().add(quad), new OrthographicCamera());
      gl.setRenderTarget(before);
      quad.geometry.dispose();
      quad.material.dispose();
    },
    dispose() {
      canvas?.removeEventListener("webglcontextrestored", again);
      target.dispose();
      carUniforms.uCarShade.value = null;
    },
  };
}
