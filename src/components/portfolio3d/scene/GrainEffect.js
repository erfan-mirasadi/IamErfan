import { BlendFunction, Effect } from "postprocessing";
import { Uniform } from "three";

// The grain of the film: dark and bright specks over the finished picture, the drawing too. It is part of the
// picture and not a layer of the page above it. At 120 pictures a second there are 8 milliseconds for each, and
// the browser needs a bit of that for every layer it has to put over the canvas: one picture in twenty was late.
const PACE = 10; // new grain so many times a second
const STRENGTH = 0.062;
const STRETCHED = 0.112; // a canvas with fewer pixels than the screen is stretched, and that takes half of it away

const fragmentShader = /* glsl */ `
  uniform float uStrength;
  uniform float uPace;

  float speck( vec2 at ) {
    vec3 p = fract( at.xyx * 0.1031 );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.x + p.y ) * p.z ) - 0.5;
  }

  void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
    vec2 at = gl_FragCoord.xy + vec2( 113.0, 71.0 ) * mod( floor( time * uPace ), 64.0 );
    // without a part of its neighbours: fine grain, no clouds
    float grain = speck( at ) - 0.17 * ( speck( at + vec2( 1.0, 0.0 ) ) + speck( at - vec2( 1.0, 0.0 ) ) + speck( at + vec2( 0.0, 1.0 ) ) + speck( at - vec2( 0.0, 1.0 ) ) );
    // on the colours of the screen, where the steps between dark and bright are even
    vec4 color = sRGBTransferOETF( inputColor );
    vec3 speckled = mix( color.rgb, vec3( step( 0.0, grain ) ), abs( grain ) * uStrength );
    // stronger specks would also make black things greyer: that part goes again, 0.25 is a speck on average
    outputColor = vec4( speckled + ( color.rgb - 0.5 ) * ( uStrength - ${STRENGTH} ) * 0.25, 1.0 ); // and so they stay, see film.js
  }
`;

export class GrainEffect extends Effect {
  constructor() {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    super("GrainEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map([
        ["uStrength", new Uniform(STRENGTH)],
        ["uPace", new Uniform(calm ? 0 : PACE)],
      ]),
    });
  }

  setSize(width) {
    const isStretched = width < window.innerWidth * window.devicePixelRatio * 0.98;
    this.uniforms.get("uStrength").value = isStretched ? STRETCHED : STRENGTH;
  }
}
