import { BlendFunction, Effect } from "postprocessing";
import { Uniform, Vector3 } from "three";
import { mix } from "../daylight/lighting";

// The last step of a real photo: the light that went through the lens lands on film, and somebody
// develops it. The curve is AgX: bright things lose their colour on the way to white like they do
// for an eye, instead of turning into flat yellow or orange. It takes the
// place of the tone mapping, the saturation, the noise and the vignette.
const fragmentShader = /* glsl */ `
  uniform vec3 uGain; // exposure and white balance
  uniform vec3 uShadows; // the colour of dark things, around 1
  uniform vec3 uLights; // and of bright ones
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uBlack; // how grey the deepest black is
  uniform float uFalloff; // how much less light a lens lets through to its corners
  uniform float uGrain;

  const mat3 IN = mat3(
    vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),
    vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),
    vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 ) );
  const mat3 OUT = mat3(
    vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ),
    vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ),
    vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 ) );
  const mat3 WIDE = mat3( vec3( 0.6274, 0.0691, 0.0164 ), vec3( 0.3293, 0.9195, 0.0880 ), vec3( 0.0433, 0.0113, 0.8956 ) );
  const mat3 SCREEN = mat3( vec3( 1.6605, - 0.1246, - 0.0182 ), vec3( - 0.5876, 1.1329, - 0.1006 ), vec3( - 0.0728, - 0.0083, 1.1187 ) );

  vec3 curve( vec3 x ) {
    vec3 x2 = x * x;
    vec3 x4 = x2 * x2;
    return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  }

  void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
    vec2 aside = ( uv - 0.5 ) * vec2( min( aspect, 1.6 ), 1.0 );
    float lens = 1.0 / ( 1.0 + uFalloff * dot( aside, aside ) );
    vec3 color = min( inputColor.rgb, vec3( 200.0 ) ) * uGain * lens * lens;

    color = IN * ( WIDE * color );
    color = clamp( ( log2( max( color, 1e-10 ) ) + 12.47393 ) / 16.5, 0.0, 1.0 );
    color = max( curve( color ), 0.0 );

    // developed here, where the steps between dark and bright are as even as for the eye
    color = pow( color, vec3( uContrast ) );
    float bright = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
    color = mix( vec3( bright ), color, uSaturation );
    color *= mix( uShadows, uLights, smoothstep( 0.05, 0.75, bright ) );
    color = uBlack + color * ( 1.0 - uBlack );
    // grain sits in the middle tones, black and white stay clean
    float noise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 61.0 * fract( time * 7.31 ), vec2( 0.06711056, 0.00583715 ) ) ) )
      + rand( uv + fract( time ) ) - 1.0;
    color += noise * uGrain * ( 0.25 + 3.0 * bright * max( 1.0 - bright, 0.0 ) );

    color = pow( max( OUT * color, 0.0 ), vec3( 2.2 ) );
    outputColor = vec4( clamp( SCREEN * color, 0.0, 1.0 ), inputColor.a );
  }
`;

const SAME = [1, 1, 1];
/**
 * Four ways to develop the same picture, ?look=1 to ?look=4 in the address.
 * gain, outside, bloom: [day, night]. outside: how much longer the yard is exposed than the rooms.
 * surface, depth: see setRooms() in daylight/bakedLight.js.
 */
const LOOKS = {
  // like a good camera without any filter: white is white
  1: {
    gain: [[1.32, 1.5, 1.56], [1.68, 1.78, 1.66]],
    outside: [1.7, 1.25],
    contrast: 1.5,
    saturation: 1.22,
    falloff: 0.5,
    grain: 0.016,
    black: 0,
    shadows: SAME,
    lights: SAME,
    bloom: [0.35, 0.4],
    surface: 0.4,
    depth: 0.45,
  },
  // an analog film: soft blacks, warm lights, a little grain
  2: {
    gain: [[1.45, 1.47, 1.38], [1.95, 1.95, 1.75]],
    outside: [1.7, 1.2],
    contrast: 1.55,
    saturation: 1.12,
    falloff: 0.9,
    grain: 0.036,
    black: 0.035,
    shadows: [0.95, 1.01, 1.05],
    lights: [1.04, 1, 0.92],
    bloom: [0.6, 0.6],
    surface: 0.4,
    depth: 0.5,
  },
  // the last hour of the sun
  3: {
    gain: [[1.6, 1.45, 1.18], [2.15, 2, 1.65]],
    outside: [1.8, 1.15],
    contrast: 1.68,
    saturation: 1.24,
    falloff: 0.7,
    grain: 0.016,
    black: 0,
    shadows: [0.95, 0.98, 1.08],
    lights: [1.04, 1, 0.94],
    bloom: [0.5, 0.5],
    surface: 0.4,
    depth: 0.7,
  },
  // bright and clean, like the photos of architects
  4: {
    gain: [[1.75, 2, 2.14], [2.25, 2.42, 2.3]],
    outside: [1.7, 1.2],
    contrast: 1.38,
    saturation: 1.26,
    falloff: 0.2,
    grain: 0.006,
    black: 0,
    shadows: SAME,
    lights: SAME,
    bloom: [0.25, 0.35],
    surface: 0.25,
    depth: 0.55,
  },
};
/** The one from the address, or null: then the picture is made like before. */
export function chosenLook() {
  const number = new URLSearchParams(window.location.search).get("look");
  return LOOKS[number] ? new LookEffect(LOOKS[number]) : null;
}

class LookEffect extends Effect {
  constructor(look) {
    const vector = (value) => new Uniform(new Vector3(...value));
    super("LookEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map([
        ["uGain", vector(look.gain[0])],
        ["uShadows", vector(look.shadows)],
        ["uLights", vector(look.lights)],
        ["uContrast", new Uniform(look.contrast)],
        ["uSaturation", new Uniform(look.saturation)],
        ["uBlack", new Uniform(look.black)],
        ["uFalloff", new Uniform(look.falloff)],
        ["uGrain", new Uniform(look.grain)],
      ]),
    });
    this.settings = look;
  }

  /** night, yard: 0..1 */
  expose(night, yard) {
    const { gain, outside } = this.settings;
    const open = mix(1, mix(...outside, night), yard);
    this.uniforms.get("uGain").value.fromArray(gain[0].map((value, i) => mix(value, gain[1][i], night) * open));
  }
}
