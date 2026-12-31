import { BlendFunction, Effect, EffectAttribute, ShaderPass } from "postprocessing";
import { HalfFloatType, MathUtils, ShaderMaterial, Uniform, Vector2, Vector3, WebGLRenderTarget } from "three";
import { facadeUniforms } from "../daylight/facade";
import { OPENING_END, opening } from "../opening";
import { HOUSE_AT } from "../place";
import { LAMPS, fromCar } from "./car/place";

// A real lens has to decide. At the start it looks at the nose of the car, and the house behind it
// is a little soft. While the visitor walks past the car the lens lets go of it and closes: the round
// window and the rooms behind it get sharp together, never one after the other. Once the car is left
// behind nothing is soft any more, and it costs nothing.
const OPEN = 0.0019; // of the height of the picture: how far a point very far away is spread
const NEAR = 0.7; // things in front of the focus never get softer than this part of it
const LET_GO = [0.1, 0.4]; // of the flight
const SAMPLES = 9; // every one of them reads four pixels

const place = (point) => new Vector3(...point).add(new Vector3(...HOUSE_AT));
const NOSE = place(fromCar(...LAMPS[0]));
const WINDOW = place([-3.77, 1.91, 12.1]);
const INSIDE = place([0.9, 1.5, -10.2]); // the door at the end of what is seen through the window

// how far a point is spread, in heights of the picture. uFocus: distance, opening
const circle = /* glsl */ `
  uniform vec2 uFocus;
  float circle( float away ) {
    float off = 1.0 - uFocus.x / away;
    return uFocus.y * ( off < 0.0 ? min( - off, ${NEAR.toFixed(1)} ) : off );
  }
`;

// Half as many pixels each way are enough for something soft. What is sharp never runs into it, and
// the sky is only counted: it is painted later (HazeEffect.js). alpha: how much of it is not sky
const blur = () =>
  new ShaderMaterial({
    uniforms: {
      inputBuffer: new Uniform(null),
      uDepth: new Uniform(null),
      uFocus: new Uniform(new Vector2(1, 0)),
      uNearFar: new Uniform(new Vector2(0.1, 1000)),
      uShape: new Uniform(new Vector2(1, 1)), // width / height, height in pixels
    },
    vertexShader: "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 1.0, 1.0 ); }",
    fragmentShader: /* glsl */ `
      uniform sampler2D inputBuffer;
      uniform highp sampler2D uDepth;
      uniform vec2 uNearFar;
      uniform vec2 uShape;
      varying vec2 vUv;
      ${circle}
      float awayAt( float depth ) {
        return uNearFar.x * uNearFar.y / ( uNearFar.y - ( uNearFar.y - uNearFar.x ) * depth );
      }
      void main() {
        // nothing but sky around here, or everything is sharp: most of the picture is done with that
        vec2 reach = vec2( 1.0 / uShape.x, 1.0 ) * ( uFocus.y + 1.5 / uShape.y );
        vec4 around = vec4(
          texture2D( uDepth, vUv + reach * vec2( 0.7, 0.7 ) ).r, texture2D( uDepth, vUv + reach * vec2( - 0.7, 0.7 ) ).r,
          texture2D( uDepth, vUv + reach * vec2( 0.7, - 0.7 ) ).r, texture2D( uDepth, vUv - reach * vec2( 0.7, 0.7 ) ).r
        );
        float middle = texture2D( uDepth, vUv ).r;
        float nearest = min( middle, min( min( around.x, around.y ), min( around.z, around.w ) ) );
        float farthest = max( middle, max( max( around.x, around.y ), max( around.z, around.w ) ) );
        if ( nearest > 0.99999 ) {
          gl_FragColor = vec4( 0.0 );
          return;
        }
        if ( max( circle( awayAt( nearest ) ), circle( awayAt( farthest ) ) ) * uShape.y < 0.4 ) {
          gl_FragColor = vec4( texture2D( inputBuffer, vUv ).rgb, 1.0 );
          return;
        }
        vec2 pixels = vec2( uShape.x * uShape.y, uShape.y );
        vec4 sum = vec4( 0.0 );
        float all = 0.0;
        for ( int i = 0; i < ${SAMPLES}; i ++ ) {
          float far = sqrt( ( float( i ) + 0.5 ) / ${SAMPLES}.0 );
          float turn = float( i ) * 2.399963;
          vec2 at = vUv + vec2( cos( turn ) / uShape.x, sin( turn ) ) * far * uFocus.y;
          at = floor( at * pixels + 0.5 ) / pixels; // where four pixels meet: one look reads all of them
          float depth = texture2D( uDepth, at ).r;
          float away = awayAt( depth );
          // a point only reaches this one if it is spread that far itself
          float reaches = clamp( ( circle( away ) - far * uFocus.y ) * uShape.y + 1.0, 0.0, 1.0 );
          all += reaches;
          if ( depth < 0.99999 ) sum += vec4( min( texture2D( inputBuffer, at ).rgb, vec3( 40.0 ) ), 1.0 ) * reaches;
        }
        gl_FragColor = all > 0.01 ? sum / all : vec4( texture2D( inputBuffer, vUv ).rgb, 1.0 );
      }
    `,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

// alpha goes on to HazeEffect.js: how much of this pixel is sky
const fragmentShader = /* glsl */ `
  uniform sampler2D uSoft;
  uniform float uTall;
  ${circle}
  float softAt( float depth ) {
    return smoothstep( 0.4, 1.6, ( depth > 0.99999 ? uFocus.y : circle( - getViewZ( depth ) ) ) * uTall );
  }
  void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
    float sky = step( 0.99999, depth );
    outputColor = vec4( inputColor.rgb, sky );
    if ( uFocus.y <= 0.0 ) return;
    // an edge between sharp and soft has no steps: both sides of the pixel count too
    vec2 next = texelSize * vec2( 0.7, 0.45 );
    float much = 0.4 * softAt( depth ) + 0.3 * ( softAt( readDepth( uv + next ) ) + softAt( readDepth( uv - next ) ) );
    if ( much <= 0.0 ) return;
    vec4 soft = texture2D( uSoft, uv );
    vec3 color = soft.a > 0.004 ? soft.rgb / soft.a : inputColor.rgb;
    outputColor = vec4( mix( inputColor.rgb, color, sky > 0.5 ? 1.0 : much ), mix( sky, 1.0 - soft.a, much ) );
  }
`;

const _way = new Vector3();
const _to = new Vector3();

export class FocusEffect extends Effect {
  constructor() {
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    super("FocusEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.DEPTH, // so it stays between the motion blur and the air
      uniforms: new Map([
        ["uSoft", new Uniform(target.texture)],
        ["uFocus", new Uniform(new Vector2(1, 0))],
        ["uTall", new Uniform(1)],
      ]),
    });
    this.target = target;
    this.material = blur(); // compiled early (loading/earlyStart.js)
    this.pass = new ShaderPass(this.material);
  }

  setDepthTexture(texture) {
    this.material.uniforms.uDepth.value = texture;
  }

  setSize(width, height) {
    this.target.setSize(Math.max(1, Math.round(width / 2)), Math.max(1, Math.round(height / 2)));
    this.material.uniforms.uShape.value.set(width / height, height);
    this.uniforms.get("uTall").value = height;
  }

  update(renderer, inputBuffer) {
    const { camera } = this;
    const focus = this.uniforms.get("uFocus").value;
    const t = opening.place / OPENING_END;
    const gone = MathUtils.smootherstep(t, ...LET_GO);
    focus.y = camera ? OPEN * (1 - gone) : 0;
    if (focus.y < 0.0004) return void (focus.y = facadeUniforms.uLens.value.y = 0);
    camera.getWorldDirection(_way);
    // the eye counts in parts of one: halfway between window and door both are equally soft
    const [nose, window, inside] = [NOSE, WINDOW, INSIDE].map((point) => 1 / Math.max(_to.copy(point).sub(camera.position).dot(_way), 1));
    focus.x = 1 / MathUtils.lerp(nose, (window + inside) / 2, gone);
    // the same for the wall: how wide a point is spread there, for every unit it lies behind the focus
    facadeUniforms.uLens.value.set(focus.x, focus.y * 2 * Math.tan(MathUtils.degToRad(camera.fov / 2)));
    this.material.uniforms.uFocus.value.copy(focus);
    this.material.uniforms.uNearFar.value.set(camera.near, camera.far);
    this.pass.render(renderer, inputBuffer, this.target);
  }
}
