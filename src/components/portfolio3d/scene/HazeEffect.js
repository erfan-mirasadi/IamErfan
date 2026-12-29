import { BlendFunction, Effect, EffectAttribute } from "postprocessing";
import { Matrix4, Uniform, Vector2, Vector3 } from "three";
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

  void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
    vec3 color = inputColor.rgb;
    vec4 point = uWorld * vec4( vec3( uv, depth ) * 2.0 - 1.0, 1.0 );
    vec3 way = point.xyz / point.w - uEye;
    float far = length( way );
    float up = way.y / far;
    float air = depth > 0.99999
      ? mix( 1.0, uCover, smoothstep( 0.0, uFade, up ) )
      : 1.0 - exp( - max( far - uAir.y, 0.0 ) * uAir.x );
    outputColor = vec4( mix( color, mix( uLow, uHigh, smoothstep( uBand.x, uBand.y, up ) ), air ), inputColor.a );
  }
`;

export class HazeEffect extends Effect {
  constructor(air) {
    super("HazeEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.DEPTH, // so it stays right behind the motion blur
      uniforms: new Map([
        ["uWorld", new Uniform(new Matrix4())],
        ["uEye", new Uniform(new Vector3())],
        ["uLow", new Uniform(new Vector3())],
        ["uHigh", new Uniform(new Vector3())],
        ["uAir", new Uniform(new Vector2(0, 1.5))],
        ["uCover", new Uniform(0)],
        ["uFade", new Uniform(0.45)],
        ["uBand", new Uniform(new Vector2(...(air.band ?? [0, 0.55])))],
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
  }

  look(camera) {
    this.uniforms.get("uWorld").value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.uniforms.get("uEye").value.setFromMatrixPosition(camera.matrixWorld);
  }
}
