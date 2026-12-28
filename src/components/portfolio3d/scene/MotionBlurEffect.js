import { BlendFunction, Effect, EffectAttribute } from "postprocessing";
import { Matrix4, Uniform, Vector2 } from "three";
import { look } from "../../blueprint/state";

// What a shutter does: while the visitor scrolls, every point leaves a short trace along its own
// way across the picture. The way comes from the depth and from where the camera stood one frame
// ago, so the edges of a wide lens rush past while the middle stays calm. Only scrolling counts,
// looking around with the cursor stays sharp. When nobody scrolls it costs nothing.
const SHUTTER = 0.0135; // seconds
const LONGEST = 0.019; // of the height of the picture
const FULL = 0.45; // places per second on the path: from here on the trace has its full length
const SAMPLES = 9;

const fragmentShader = /* glsl */ `
  uniform mat4 uBefore; // this picture -> where the same point was one frame ago
  uniform float uTrace; // 0 = off
  uniform vec2 uShape;

  void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
    outputColor = inputColor;
    if ( uTrace <= 0.0 ) return;
    vec4 before = uBefore * vec4( vec3( uv, depth ) * 2.0 - 1.0, 1.0 );
    vec2 way = ( uv - ( before.xy / before.w * 0.5 + 0.5 ) ) * uTrace;
    float far = length( way * uShape );
    if ( far * 1080.0 < 0.6 ) return;
    way *= min( 1.0, ${LONGEST} / far );
    // every pixel starts somewhere else on its trace: fine grain instead of steps
    float start = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
    vec3 color = vec3( 0.0 );
    for ( int i = 0; i < ${SAMPLES}; i ++ ) {
      vec2 at = uv + way * ( ( float( i ) + 0.5 + start ) / ${SAMPLES}.0 - 0.5 );
      color += min( texture2D( inputBuffer, clamp( at, 0.0, 1.0 ) ).rgb, vec3( 40.0 ) );
    }
    outputColor.rgb = color / ${SAMPLES}.0;
  }
`;

const _now = new Matrix4();

export class MotionBlurEffect extends Effect {
  constructor() {
    super("MotionBlurEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.DEPTH, // and so it comes first in its pass, before the film look
      uniforms: new Map([
        ["uBefore", new Uniform(new Matrix4())],
        ["uTrace", new Uniform(0)],
        ["uShape", new Uniform(new Vector2(1, 1))],
      ]),
    });
    this.last = new Matrix4(); // world -> picture, one frame ago
    this.place = null;
    this.strength = 0;
    this.calm = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)");
  }

  update(renderer, inputBuffer, delta) {
    const { camera } = this;
    if (!camera) return;
    const dt = Math.max(delta, 1e-3);
    const speed = this.place === null ? 0 : Math.abs(look.scroll.at - this.place) / dt;
    this.place = look.scroll.at;
    const aim = this.calm.matches || dt > 0.1 ? 0 : Math.min(speed / FULL, 1);
    this.strength += (aim - this.strength) * (1 - Math.exp(-dt / 0.08));
    if (this.strength < 0.01) this.strength = 0;

    _now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.uniforms.get("uBefore").value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse).premultiply(this.last);
    // the same trace at 60 and at 120 pictures a second
    this.uniforms.get("uTrace").value = this.strength * Math.min(SHUTTER / dt, 1);
    this.uniforms.get("uShape").value.set(inputBuffer.width / inputBuffer.height, 1);
    this.last.copy(_now);
  }
}
