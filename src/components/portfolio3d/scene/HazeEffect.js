import { BlendFunction, Effect, EffectAttribute } from "postprocessing";
import { Matrix4, Uniform, Vector2, Vector3 } from "three";
import { LOOK, at } from "./look";
import { OUTSIDE, airUniforms } from "./paintedSky";

// Air one can see: the further away something is, the more of the light in between lies over it.
const fragmentShader = /* glsl */ `
  uniform mat4 uWorld; // picture -> world
  uniform vec3 uEye;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  uniform vec2 uBand;
  uniform float uCover;
  uniform float uFade;
  uniform vec2 uAir; // how much in a metre, and from how many metres on

  float skyAt( float depth ) { return step( 0.99999, depth ); }

  // Seen from the rooms the sky stays as bright as it is until here, so that the sunset glows in the window.
  // A pixel on its edge is a bit of both, but it has only one depth. How much of it is sky is still in
  // its colour, somewhere between the things and the sky next to it. And that sky is the one that was there before
  // this one is painted, a lot brighter: whatever is left of it would shine like a row of white dots.
  void splitEdge( const in vec2 uv, const in vec4 around, inout vec3 thing, inout vec3 sky, inout float share ) {
    vec3 color = thing;
    vec3 right = texture2D( inputBuffer, uv + vec2( texelSize.x, 0.0 ) ).rgb;
    vec3 left = texture2D( inputBuffer, uv - vec2( texelSize.x, 0.0 ) ).rgb;
    vec3 above = texture2D( inputBuffer, uv + vec2( 0.0, texelSize.y ) ).rgb;
    vec3 below = texture2D( inputBuffer, uv - vec2( 0.0, texelSize.y ) ).rgb;
    vec4 solid = 1.0 - around;
    float skies = dot( around, vec4( 1.0 ) );
    if ( skies > 0.0 ) sky = ( right * around.x + left * around.y + above * around.z + below * around.w ) / skies;
    // a wire has nothing but sky around it: taken for black
    vec3 next = ( right * solid.x + left * solid.y + above * solid.z + below * solid.w ) / max( 4.0 - skies, 1.0 );
    vec3 apart = sky - next;
    float far = dot( apart, apart );
    // both alike, at night: the depth of the neighbours has to do
    share = far > 0.25 * dot( next, next ) + 1e-5 ? clamp( dot( color - next, apart ) / far, 0.0, 1.0 ) : ( share + skies ) / 5.0;
    thing = mix( color, next, smoothstep( 0.0, 0.08, share ) );
  }

  void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
    vec4 point = uWorld * vec4( vec3( uv, depth ) * 2.0 - 1.0, 1.0 );
    vec3 way = point.xyz / point.w - uEye;
    float far = length( way );
    way /= far;
    vec3 air = mix( uLow, uHigh, smoothstep( uBand.x, uBand.y, way.y ) );
    vec3 thing = inputColor.rgb;
    vec3 sky = thing;
    float share = 0.0;
    if ( uEye.z < ${OUTSIDE.toFixed(3)} ) { // out there it is painted already
      share = skyAt( depth );
      vec4 around = vec4(
        skyAt( readDepth( uv + vec2( texelSize.x, 0.0 ) ) ), skyAt( readDepth( uv - vec2( texelSize.x, 0.0 ) ) ),
        skyAt( readDepth( uv + vec2( 0.0, texelSize.y ) ) ), skyAt( readDepth( uv - vec2( 0.0, texelSize.y ) ) )
      );
      if ( around != vec4( share ) ) splitEdge( uv, around, thing, sky, share );
    }
    if ( share < 1.0 && depth < 0.99999 ) thing = mix( thing, air, 1.0 - exp( - max( far - uAir.y, 0.0 ) * uAir.x ) );
    outputColor = vec4( mix( thing, mix( sky, air, mix( 1.0, uCover, smoothstep( 0.0, uFade, way.y ) ) ), share ), 1.0 );
  }
`;

export class HazeEffect extends Effect {
  constructor() {
    super("HazeEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.DEPTH, // so it stays right behind the motion blur
      uniforms: new Map([
        ["uWorld", new Uniform(new Matrix4())],
        ["uEye", new Uniform(new Vector3())],
        ["uLow", airUniforms.uLow],
        ["uHigh", airUniforms.uHigh],
        ["uBand", airUniforms.uBand],
        ["uCover", airUniforms.uCover],
        ["uFade", airUniforms.uFade],
        ["uAir", new Uniform(new Vector2(0, 1.5))],
      ]),
    });
  }

  /** night, yard: 0..1 */
  settle(night, yard) {
    const { thick, cover, fade, ...colors } = LOOK.air;
    this.uniforms.get("uAir").value.x = at(thick, night, yard);
    airUniforms.uCover.value = at(cover, night, yard);
    airUniforms.uFade.value = at(fade, night, yard);
    for (const name of ["low", "high", "roof", "middle", "top", "glow"])
      airUniforms[`u${name[0].toUpperCase()}${name.slice(1)}`].value.fromArray(at(colors[name], night, yard));
  }

  look(camera) {
    this.uniforms.get("uWorld").value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.uniforms.get("uEye").value.setFromMatrixPosition(camera.matrixWorld);
  }
}
