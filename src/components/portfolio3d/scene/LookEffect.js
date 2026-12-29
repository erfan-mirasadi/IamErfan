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
  uniform vec3 uBlack; // what is left where there is no light
  uniform float uFalloff; // how much less light a lens lets through to its corners
  uniform float uGrain;
  uniform float uMute; // how much is left of the weak colours, the strong ones stay
  uniform float uReach; // up to which brightness
  uniform float uTeal; // how far blue goes to green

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
    #ifdef GRADED
      float top = max( max( color.r, color.g ), max( color.b, 1e-4 ) );
      float strong = 1.0 - min( min( color.r, color.g ), color.b ) / top;
      float weak = ( 1.0 - smoothstep( 0.3, 0.75, strong ) ) * ( 1.0 - smoothstep( 0.5 * uReach, uReach, bright ) );
      color = mix( vec3( bright ), color, 1.0 - weak * ( 1.0 - uMute ) );
      color += vec3( - 0.1, 0.2, - 0.3 ) * max( color.b - color.r, 0.0 ) * uTeal;
    #endif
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

export class LookEffect extends Effect {
  constructor(look) {
    super("LookEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      defines: new Map(look.mute ? [["GRADED", "1"]] : []),
      uniforms: new Map([
        ...["uGain", "uShadows", "uLights", "uBlack"].map((name) => [name, new Uniform(new Vector3(1, 1, 1))]),
        ...["uContrast", "uSaturation", "uGold", "uFalloff", "uGrain", "uMute", "uReach", "uTeal"].map((name) => [name, new Uniform(1)]),
      ]),
    });
    this.settings = look;
    this.expose(0, 1);
  }

  /** night, yard: 0..1 */
  expose(night, yard) {
    const { outside } = this.settings;
    for (const [name, uniform] of this.uniforms) {
      const values = this.settings[name[1].toLowerCase() + name.slice(2)];
      if (values === undefined) continue;
      const now = at(values, night, yard);
      if (!uniform.value.isVector3) uniform.value = now;
      else if (Array.isArray(now)) uniform.value.fromArray(now);
      else uniform.value.setScalar(now);
    }
    this.uniforms.get("uGain").value.multiplyScalar(mix(1, at(outside, night), yard));
  }
}
