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

  #ifdef GARDEN
  uniform vec3 uCloud; // lit by the low sun
  uniform vec3 uCloudShade;
  uniform vec3 uLeaf;
  uniform vec3 uLeafSun;
  uniform float uClouds;
  uniform vec3 uHouse;

  float dice( vec2 p ) {
    vec3 q = fract( vec3( p.xyx ) * 0.1031 );
    q += dot( q, q.yzx + 33.33 );
    return fract( ( q.x + q.y ) * q.z );
  }
  float soft( vec2 p ) {
    vec2 i = floor( p );
    vec2 f = p - i;
    f *= f * ( 3.0 - 2.0 * f );
    return mix( mix( dice( i ), dice( i + vec2( 1.0, 0.0 ) ), f.x ), mix( dice( i + vec2( 0.0, 1.0 ) ), dice( i + 1.0 ), f.x ), f.y );
  }
  const mat2 TURN = mat2( 1.6, 1.2, - 1.2, 1.6 );
  float drift( vec2 p, int steps ) {
    float sum = 0.0;
    float part = 0.5;
    for ( int i = 0; i < steps; i ++ ) {
      sum += part * soft( p );
      p = TURN * p + 3.7;
      part *= 0.5;
    }
    return sum;
  }

  // What one sees over the roof: thin evening clouds that the low sun catches from the left, and
  // the tops of the trees behind the house, too far away for this lens to be sharp
  vec3 overTheRoof( vec3 color, vec3 way ) {
    vec2 high = way.xz / ( way.y + 0.12 );
    vec2 at = vec2( high.x * 0.55 + high.y * 0.18, high.y * 1.35 ) + vec2( time * 0.0035, 0.0 );
    at += 0.55 * vec2( soft( at * 0.9 ), soft( at * 0.9 + 9.0 ) );
    float cloud = drift( at * 1.5 + 2.6, 5 );
    float toSun = drift( ( at + vec2( - 0.16, 0.10 ) ) * 1.5 + 2.6, 3 );
    float thick = smoothstep( 0.45, 0.80, cloud );
    color = mix( color, mix( uCloudShade, uCloud, smoothstep( - 0.10, 0.16, cloud - toSun + 0.05 ) ), thick * uClouds );

    // a row of old trees 17 meters behind the wall
    vec3 eye = uEye - uHouse;
    float t = ( - 31.0 - eye.z ) / way.z;
    vec2 p = ( eye + way * t ).xy;
    float crown = 17.9 + 9.0 * ( soft( vec2( p.x * 0.062, 3.5 ) ) - 0.45 ) + 2.2 * ( soft( vec2( p.x * 0.23, 7.5 ) ) - 0.5 );
    float inside = crown - p.y + 2.4 * ( drift( p * 0.42, 4 ) - 0.47 );
    float leaves = smoothstep( - 0.45, 0.75, inside );
    float gaps = smoothstep( 0.22, 0.50, drift( p * 0.62 + 5.0, 4 ) + 0.16 * inside );
    // the sun is still on their left side
    float sunny = smoothstep( - 0.16, 0.40, drift( p * 0.85, 4 ) - drift( p * 0.85 + vec2( - 0.45, 0.25 ), 3 ) + 0.05 );
    vec3 tree = mix( uLeaf, uLeafSun, sunny * smoothstep( 4.0, 0.0, inside ) );
    return mix( color, tree, leaves * gaps );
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
    color = mix( color, mix( uLow, uHigh, smoothstep( uBand.x, uBand.y, up ) ), air );
    #ifdef GARDEN
      if ( depth > 0.99999 && way.z < 0.0 && uEye.z - uHouse.z > 12.5 ) color = overTheRoof( color, way / far );
    #endif
    outputColor = vec4( color, inputColor.a );
  }
`;

export class HazeEffect extends Effect {
  constructor(air) {
    super("HazeEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.DEPTH, // so it stays right behind the motion blur
      defines: new Map(air.garden ? [["GARDEN", "1"]] : []),
      uniforms: new Map([
        ["uWorld", new Uniform(new Matrix4())],
        ["uEye", new Uniform(new Vector3())],
        ["uLow", new Uniform(new Vector3())],
        ["uHigh", new Uniform(new Vector3())],
        ["uAir", new Uniform(new Vector2(0, 1.5))],
        ["uCover", new Uniform(0)],
        ["uFade", new Uniform(0.45)],
        ["uBand", new Uniform(new Vector2(...(air.band ?? [0, 0.55])))],
        ["uCloud", new Uniform(new Vector3())],
        ["uCloudShade", new Uniform(new Vector3())],
        ["uLeaf", new Uniform(new Vector3())],
        ["uLeafSun", new Uniform(new Vector3())],
        ["uClouds", new Uniform(0)],
        ["uHouse", new Uniform(new Vector3(...HOUSE_AT))],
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
    const { garden } = this.settings;
    if (!garden) return;
    this.uniforms.get("uCloud").value.fromArray(at(garden.cloud, night));
    this.uniforms.get("uCloudShade").value.fromArray(at(garden.shade, night));
    this.uniforms.get("uLeaf").value.fromArray(at(garden.leaf, night));
    this.uniforms.get("uLeafSun").value.fromArray(at(garden.sunny, night));
    this.uniforms.get("uClouds").value = at(garden.clouds, night);
  }

  look(camera) {
    this.uniforms.get("uWorld").value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.uniforms.get("uEye").value.setFromMatrixPosition(camera.matrixWorld);
  }
}
