import { BlendFunction, Effect, EffectAttribute } from "postprocessing";
import { Matrix4, Uniform, Vector2, Vector3 } from "three";
import { HOUSE_AT } from "../place";
import { at } from "./looks";

// Air one can see: the further away something is, the more of the light in between lies over it.
// It thins out with the height, so the sky keeps a gradient.
const fragmentShader = /* glsl */ `
  uniform mat4 uWorld; // picture -> world
  uniform vec3 uEye;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  uniform vec2 uAir; // how much in a metre, and from how many metres on
  uniform float uCover; // how much of the sky it hides high up
  uniform float uFade; // how high that is
  uniform vec2 uBand; // where the lower colour ends and the higher one begins

  #ifdef EVENING
  // the sky over the roof, in three colours from the roof up, and what the low sun does to its side
  uniform vec3 uRoof;
  uniform vec3 uMiddle;
  uniform vec3 uTop;
  uniform vec3 uGlow;
  uniform float uHouse;

  vec3 evening( vec3 way ) {
    vec3 color = mix( uRoof, uMiddle, smoothstep( 0.195, 0.28, way.y ) );
    color = mix( color, uTop, smoothstep( 0.28, 0.66, way.y ) );
    return color + uGlow * exp( - max( way.y - 0.20, 0.0 ) * 7.0 ) * smoothstep( 0.45, - 0.55, way.x );
  }
  #endif

  void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
    vec3 color = inputColor.rgb;
    vec4 point = uWorld * vec4( vec3( uv, depth ) * 2.0 - 1.0, 1.0 );
    vec3 way = point.xyz / point.w - uEye;
    float far = length( way );
    float up = way.y / far;
    float air = depth > 0.99999
      ? mix( 1.0, uCover, smoothstep( 0.0, uFade, up ) )
      : 1.0 - exp( - max( far - uAir.y, 0.0 ) * uAir.x );
    vec3 between = mix( uLow, uHigh, smoothstep( uBand.x, uBand.y, up ) );
    #ifdef EVENING
      if ( depth > 0.99999 && way.z < 0.0 && uEye.z > uHouse + 12.5 ) between = evening( way / far );
    #endif
    color = mix( color, between, air );
    outputColor = vec4( color, inputColor.a );
  }
`;

export class HazeEffect extends Effect {
  constructor(air) {
    super("HazeEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.DEPTH, // so it stays right behind the motion blur
      defines: new Map(air.sky ? [["EVENING", "1"]] : []),
      uniforms: new Map([
        ["uWorld", new Uniform(new Matrix4())],
        ["uEye", new Uniform(new Vector3())],
        ["uLow", new Uniform(new Vector3())],
        ["uHigh", new Uniform(new Vector3())],
        ["uAir", new Uniform(new Vector2(0, 1.5))],
        ["uCover", new Uniform(0)],
        ["uFade", new Uniform(0.45)],
        ["uBand", new Uniform(new Vector2(...(air.band ?? [0, 0.55])))],
        ["uRoof", new Uniform(new Vector3())],
        ["uMiddle", new Uniform(new Vector3())],
        ["uTop", new Uniform(new Vector3())],
        ["uGlow", new Uniform(new Vector3())],
        ["uHouse", new Uniform(HOUSE_AT[2])],
      ]),
    });
    this.settings = air;
  }

  /** night, yard: 0..1 */
  settle(night, yard) {
    const { low, high, outside, inside, cover, fade = 0.45 } = this.settings;
    this.uniforms.get("uLow").value.fromArray(at(low, night, yard));
    this.uniforms.get("uHigh").value.fromArray(at(high, night, yard));
    this.uniforms.get("uAir").value.x = at({ rooms: inside, yard: outside }, night, yard);
    this.uniforms.get("uCover").value = at(cover, night, yard);
    this.uniforms.get("uFade").value = at(fade, night, yard);
    const { sky } = this.settings;
    if (!sky) return;
    this.uniforms.get("uRoof").value.fromArray(at(sky.roof, night));
    this.uniforms.get("uMiddle").value.fromArray(at(sky.middle, night));
    this.uniforms.get("uTop").value.fromArray(at(sky.top, night));
    this.uniforms.get("uGlow").value.fromArray(at(sky.glow, night));
  }

  look(camera) {
    this.uniforms.get("uWorld").value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.uniforms.get("uEye").value.setFromMatrixPosition(camera.matrixWorld);
  }
}
