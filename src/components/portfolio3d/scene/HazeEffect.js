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

  void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
    vec3 color = inputColor.rgb;
    #ifdef FRINGE
      vec2 aside = uv - 0.5;
      float out2 = dot( aside, aside );
      if ( out2 > 0.09 ) { // nearer to the middle it is less than half a pixel
        vec2 apart = aside * out2 * FRINGE;
        vec4 here = texture2D( inputBuffer, uv );
        color.r += min( texture2D( inputBuffer, uv - apart ).r, 40.0 ) - min( here.r, 40.0 );
        color.b += min( texture2D( inputBuffer, uv + apart ).b, 40.0 ) - min( here.b, 40.0 );
        color = max( color, 0.0 );
      }
    #endif
    vec4 point = uWorld * vec4( vec3( uv, depth ) * 2.0 - 1.0, 1.0 );
    vec3 way = point.xyz / point.w - uEye;
    float far = length( way );
    float up = way.y / far;
    bool sky = depth > 0.99999;
    if ( sky ) far = 7.0 / ( max( up, 0.0 ) + 0.035 );
    float air = 1.0 - exp( - max( far - uAir.y, 0.0 ) * uAir.x );
    outputColor = vec4( mix( color, mix( uLow, uHigh, smoothstep( 0.0, 0.55, up ) ), air ), inputColor.a );
  }
`;

export class HazeEffect extends Effect {
  constructor({ air, fringe }) {
    super("HazeEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.DEPTH, // so it stays right behind the motion blur
      defines: new Map(fringe ? [["FRINGE", (0.02 * fringe).toFixed(4)]] : []),
      uniforms: new Map([
        ["uWorld", new Uniform(new Matrix4())],
        ["uEye", new Uniform(new Vector3())],
        ["uLow", new Uniform(new Vector3())],
        ["uHigh", new Uniform(new Vector3())],
        ["uAir", new Uniform(new Vector2(0, 1.5))],
      ]),
    });
    this.settings = air;
  }

  /** night, yard: 0..1 */
  settle(night, yard) {
    const { low, high, outside, inside } = this.settings;
    this.uniforms.get("uLow").value.fromArray(at(low, night));
    this.uniforms.get("uHigh").value.fromArray(at(high, night));
    this.uniforms.get("uAir").value.x = at([at(inside, night), at(outside, night)], yard);
  }

  look(camera) {
    this.uniforms.get("uWorld").value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.uniforms.get("uEye").value.setFromMatrixPosition(camera.matrixWorld);
  }
}
