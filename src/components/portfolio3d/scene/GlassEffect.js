import { Effect } from "postprocessing";
import { Uniform, Vector2, Vector4 } from "three";
import { look } from "../../blueprint/state";

// The two round buttons at the top are of glass. In the middle one looks straight through, towards the
// edge the glass is round and shows what lies further in, squeezed together. It bends the coordinates
// before anything else reads the picture, so the drawing, the haze and the grain bend with it. A filter of the page
// could do that only in Chrome, and it would be one more layer over the canvas.
const ROUND = 0.5; // how much of the radius is the round edge
const BEND = 0.62; // at the very edge one sees what is so far in, in radii
const ARRIVE = 0.14; // seconds

const fragmentShader = /* glsl */ `
  uniform vec4 uGlass[ 2 ]; // middle and radius in CSS pixels, and how much of it is there
  uniform vec2 uSize;

  void mainUv( inout vec2 uv ) {
    for ( int i = 0; i < 2; i ++ ) {
      vec4 glass = uGlass[ i ];
      vec2 away = uv * uSize - glass.xy;
      float far = length( away ) / glass.z;
      if ( far >= 1.0 || glass.w <= 0.0 ) continue;
      float rim = max( far - ${1 - ROUND}, 0.0 ) / ${ROUND};
      float bend = ${BEND} * ( 1.0 - sqrt( 1.0 - rim * rim ) ) * glass.w; // the slope of a quarter of a circle
      uv -= away * bend / max( far, 0.001 ) / uSize;
    }
  }
`;

const _size = new Vector2();

export class GlassEffect extends Effect {
  constructor() {
    super("GlassEffect", fragmentShader, {
      uniforms: new Map([
        ["uGlass", new Uniform(look.glass.map(() => new Vector4()))],
        ["uSize", new Uniform(new Vector2(1, 1))],
      ]),
    });
  }

  update(renderer, inputBuffer, delta) {
    renderer.getSize(_size);
    this.uniforms.get("uSize").value.copy(_size);
    look.glass.forEach(({ x, y, r, aim }, i) => {
      const glass = this.uniforms.get("uGlass").value[i];
      const there = glass.w + (aim - glass.w) * (1 - Math.exp(-delta / ARRIVE));
      glass.set(x, _size.y - y, r, there < 0.003 ? 0 : there);
    });
  }
}
