import { BlendFunction, Effect } from "postprocessing";
import { Uniform, Vector3 } from "three";
import { mix } from "../daylight/lighting";
import { at } from "./looks";

// The last step of a real photo: the light that went through the lens lands on film, and somebody
// develops it. The curve is AgX: bright things lose their colour on the way to white like they do
// for an eye, instead of turning into flat yellow or orange.
const fragmentShader = /* glsl */ `
  uniform vec3 uGain; // exposure and white balance
  uniform vec3 uShadows; // the colour of dark things, around 1
  uniform vec3 uLights; // and of bright ones
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uGold; // how far bright orange goes to yellow, 0 = not at all
  uniform float uBlack; // how grey the deepest black is
  uniform float uFalloff; // how much less light a lens lets through to its corners
  uniform float uGrain;
  uniform float uSingle; // how much of it has only one colour
  uniform vec3 uHue;
  uniform float uKeep; // how much of the warm lights is left out of that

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
    // film turns orange light into yellow, not into pink; red things (as much green as blue) stay red
    float warm = max( color.r - color.b, 1e-4 );
    color.g += uGold * smoothstep( 0.1, 0.5, bright ) * max( color.r - color.g, 0.0 ) * clamp( ( color.g - color.b ) / warm, 0.0, 1.0 );
    color *= mix( uShadows, uLights, smoothstep( 0.05, 0.75, bright ) );
    #ifdef SINGLE
      vec3 one = pow( vec3( clamp( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.0, 1.0 ) ), uHue );
      float lamp = smoothstep( 0.06, 0.35, color.r - color.b ); // a lamp in the fog
      color = mix( color, one, uSingle * ( 1.0 - uKeep * lamp ) );
    #endif
    color = uBlack + color * ( 1.0 - uBlack );
    // grain sits in the middle tones, black and white stay clean
    float noise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 61.0 * fract( time * 7.31 ), vec2( 0.06711056, 0.00583715 ) ) ) )
      + rand( uv + fract( time ) ) - 1.0;
    color += noise * uGrain * ( 0.25 + 3.0 * bright * max( 1.0 - bright, 0.0 ) );

    color = pow( max( OUT * color, 0.0 ), vec3( 2.2 ) );
    outputColor = vec4( clamp( SCREEN * color, 0.0, 1.0 ), inputColor.a );
  }
`;

export class LookEffect extends Effect {
  constructor(look) {
    const vector = (value) => new Uniform(new Vector3(...value));
    super("LookEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      defines: new Map(look.single ? [["SINGLE", "1"]] : []),
      uniforms: new Map([
        ["uGain", vector(look.gain[0])],
        ["uShadows", vector(look.shadows[0])],
        ["uLights", vector(look.lights[0])],
        ["uContrast", new Uniform(look.contrast[0])],
        ["uSaturation", new Uniform(look.saturation)],
        ["uBlack", new Uniform(look.black[0])],
        ["uGold", new Uniform(look.gold)],
        ["uFalloff", new Uniform(look.falloff)],
        ["uGrain", new Uniform(look.grain)],
        ["uSingle", new Uniform(0)],
        ["uHue", vector([1, 1, 1])],
        ["uKeep", new Uniform(0)],
      ]),
    });
    this.settings = look;
  }

  /** night, yard: 0..1 */
  expose(night, yard) {
    const { gain, outside, contrast, black, shadows, lights, single, hue, keep } = this.settings;
    const set = (name, values) => {
      const uniform = this.uniforms.get(name);
      const now = at(values, night);
      if (uniform.value.isVector3) uniform.value.fromArray(now);
      else uniform.value = now;
    };
    set("uGain", gain);
    this.uniforms.get("uGain").value.multiplyScalar(mix(1, at(outside, night), yard));
    set("uContrast", contrast);
    set("uBlack", black);
    set("uShadows", shadows);
    set("uLights", lights);
    if (!single) return;
    set("uSingle", single);
    set("uHue", hue);
    set("uKeep", keep);
  }
}
