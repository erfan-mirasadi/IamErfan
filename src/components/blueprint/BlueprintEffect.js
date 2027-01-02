import { BlendFunction, Effect, EffectAttribute } from "postprocessing";
import { Color, DepthTexture, DoubleSide, Matrix4, MeshBasicMaterial, RedFormat, Scene, Uniform, Vector2, Vector3, WebGLRenderTarget } from "three";
import { look, MAX_LENSES } from "./state";
import { CREST, FILM, INK, LINE, PAPER, SHADE } from "./colors";
import { FINAL, layerUniforms } from "../portfolio3d/scene/layers";

// Draws the house as its own blueprint, from nothing but the depth of the finished picture:
// no second render of the scene, no extra draw call. It shows through round lenses, or
// spreads through the rooms as a wave in real 3D space. Behind the lines the house is a black and white film.
const REACH = "46.0"; // meters: lines fade out before it

// The one thing that stays real is drawn once more, nothing but its depth. Where the picture is
// not nearer than that, one is looking at the thing itself.
const kept = new WebGLRenderTarget(1, 1, { format: RedFormat, samples: 4, depthTexture: new DepthTexture() });
const stage = new Scene();
stage.matrixWorldAutoUpdate = false; // they stand in the house, and that one is up to date
stage.overrideMaterial = new MeshBasicMaterial({ side: DoubleSide, colorWrite: false });

const fragmentShader = /* glsl */ `
  uniform mat4 uUnproject;
  uniform mat4 uCameraWorld;
  uniform vec2 uSize;
  uniform vec2 uPixel;
  uniform float uPixelTan;
  uniform float uLinear;
  uniform float uTime;
  uniform vec3 uLens[ ${MAX_LENSES} ];
  uniform vec3 uSound; // bass, middle, treble: the rims of the circles are strings
  uniform vec3 uWaveFrom;
  uniform float uWave;
  uniform float uCalm;
  uniform float uTall;
  uniform float uQuiet;
  uniform float uKeep;
  uniform highp sampler2D uKept;
  uniform float uDrawn; // meters: how far the pen has come
  uniform float uFilm; // 0 = lines on flat paper, before there is a picture. 1 = on the film
  uniform vec3 uPaper;
  uniform vec3 uShade;
  uniform vec3 uInk;
  uniform vec3 uCrest;
  uniform vec3 uLayers; // how far the house is built, see portfolio3d/scene/layers.js
  uniform float uExposure;
  uniform vec3 uWipe;

  // what comes out of the scene, before a camera and the grading: only bright enough to look at
  vec3 unfinished( const in float layer, const in vec2 uv, const in bool sky ) {
    vec3 raw = max( texture2D( inputBuffer, uv ).rgb, 0.0 );
    if ( layer < 2.5 ) {
      // nothing is that bright here: the edge of something, and half of that pixel is the sun behind it
      if ( ! sky && max( max( raw.r, raw.g ), raw.b ) < ( layer < 0.5 ? 0.95 : layer < 1.5 ? 0.72 : 1.02 ) ) return raw;
      return layer < 0.5 ? uPaper : layer < 1.5 ? mix( vec3( 0.13, 0.125, 0.12 ), vec3( 0.30, 0.29, 0.28 ), uv.y ) : vec3( 0.86 );
    }
    raw = min( raw * uExposure * ( layer < 3.5 ? 0.45 : 1.0 ), vec3( 60.0 ) ); // white walls need less
    float top = max( max( raw.r, raw.g ), max( raw.b, 1e-4 ) );
    return mix( raw * ( 1.0 - exp( - top ) ) / top, 1.0 - exp( - raw ), 0.6 );
  }

  ${FILM}
  vec3 seen( const in vec3 color ) { return sRGBTransferOETF( vec4( color, 1.0 ) ).rgb; }
  // a line is as much brighter than what is behind it as it would be on the flat paper
  vec3 drawOn( const in vec3 behind, const in vec3 paper, const in float line ) {
    vec3 drawn = seen( mix( paper, uInk, line ) );
    vec3 lifted = max( seen( behind ) + drawn - seen( paper ), mix( seen( behind ), drawn, smoothstep( 0.0, 0.35, line ) ) );
    return sRGBTransferEOTF( vec4( min( lifted, vec3( 1.0 ) ), 1.0 ) ).rgb;
  }

  vec3 viewAt( const in vec2 uv, const in float depth ) {
    vec4 p = uUnproject * vec4( vec3( uv, depth ) * 2.0 - 1.0, 1.0 );
    return p.xyz / p.w;
  }
  float brightness( const in vec2 uv ) {
    return log2( 0.03 + min( dot( texture2D( inputBuffer, uv ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), 40.0 ) );
  }
  // a line that is always about one pixel wide, every \`every\` meters
  float ruler( const in float at, const in float every, const in float pixel ) {
    float off = abs( fract( at / every - 0.5 ) - 0.5 ) * every;
    return ( 1.0 - smoothstep( 0.4 * pixel, 1.6 * pixel, off ) ) * ( 1.0 - smoothstep( 0.05, 0.3, pixel / every ) );
  }

  void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
    // 1. the lenses: circles that melt into each other when they come close
    vec2 at = uv * uSize;
    float field = 0.0;
    float size = 0.0;
    vec2 outwards = vec2( 0.0 );
    for ( int i = 0; i < ${MAX_LENSES}; i ++ ) {
      vec3 lens = uLens[ i ];
      if ( lens.z < 0.5 ) continue;
      vec2 off = at - lens.xy;
      if ( dot( off, off ) > ( 2.0 * lens.z + 140.0 ) * ( 2.0 * lens.z + 140.0 ) ) continue; // out here it can't be felt
      float turn = atan( off.y, off.x );
      float r = lens.z * ( 1.0 + 0.022 * sin( turn * 3.0 + uTime * 1.7 + float( i ) ) + 0.02 * sin( turn * 5.0 - uTime * 2.3 ) );
      r += min( lens.z / 90.0, 1.0 ) * ( uSound.x * sin( turn * 3.0 + uTime * 2.6 ) * sin( turn * 2.0 - uTime * 1.9 ) + uSound.y * sin( turn * 5.0 - uTime * 4.3 ) * sin( turn * 4.0 + uTime * 3.1 ) + uSound.z * sin( turn * 11.0 + uTime * 7.0 ) * sin( turn * 3.0 - uTime * 2.2 ) );
      float pull = exp( ( r - length( off ) ) / 16.0 );
      field += pull;
      size += pull * lens.z;
      outwards += pull * off / max( length( off ), 0.01 );
    }
    float edge = field > 0.0 ? - 16.0 * log( field ) : 1e4;
    float lensMask = 1.0 - smoothstep( - 0.6, 0.6, edge );

    vec3 color = inputColor.rgb;
    if ( uLayers.x < ${FINAL}.0 ) {
      float layer = floor( uLayers.x + 1.0 - uv.x );
      if ( layer < ${FINAL}.0 ) color = unfinished( layer, uv, depth > 0.99999 );
      float line = fract( uLayers.x );
      if ( line > 0.002 && line < 0.998 ) {
        float off = abs( uv.x - line ) * uSize.x;
        color *= 1.0 - 0.45 * exp( - off / 5.0 );
        color = mix( color, uWipe, 1.0 - smoothstep( 0.6, 1.5, off ) );
      }
    }

    // 2. the wave: everything closer to its start than uWave
    float crest = 0.0;
    float waveMask = 0.0;
    vec3 view, place;
    float far;
    if ( uWave > 0.0 || lensMask > 0.001 ) {
      view = viewAt( uv, depth );
      far = - view.z;
      if ( far > ${ REACH } + 2.0 ) view *= ( ${ REACH } + 2.0 ) / far;
      place = ( uCameraWorld * vec4( view, 1.0 ) ).xyz;
      float fromStart = distance( place, uWaveFrom );
      fromStart += 0.05 * min( fromStart, 3.0 ) * ( sin( place.x * 2.1 + uTime ) + sin( place.y * 2.7 - uTime ) + sin( place.z * 1.9 ) );
      float front = uWave - fromStart;
      waveMask = smoothstep( 0.0, max( 0.02, 0.012 * uWave ), front );
      if ( uWave > 0.001 && uWave < 60.0 ) crest = exp( - abs( front ) / ( 0.03 + 0.02 * uWave ) );
    }
    if ( max( lensMask, waveMask ) > 0.001 ) {
      vec3 eye = uCameraWorld[ 3 ].xyz;

      // 1 / distance is linear across a flat surface, so whatever is left after taking the
      // neighbours away is a fold or an outline. The depth buffer already stores 1 / distance.
      vec2 px = vec2( uPixel.x, 0.0 );
      vec2 py = vec2( 0.0, uPixel.y );
      float l = readDepth( uv - px ), r = readDepth( uv + px ), b = readDepth( uv - py ), t = readDepth( uv + py );
      float scale = uLinear * min( far, ${ REACH } + 2.0 ) / uPixelTan;
      float fold = max( abs( l + r - 2.0 * depth ), abs( b + t - 2.0 * depth ) ) * scale;
      float fade = 1.0 - smoothstep( ${ REACH } - 20.0, ${ REACH }, far );
      // while the pictures load the house draws itself, from the visitor into the distance
      float pen = distance( place, eye ) - uDrawn;
      fade *= 1.0 - smoothstep( - 0.12 * uDrawn, 0.0, pen );
      float ink = smoothstep( 0.35, 1.1, fold ) * fade;

      // which way the surface looks, from the calmer neighbour on each side
      vec3 dx = abs( l - depth ) < abs( r - depth ) ? view - viewAt( uv - px, l ) : viewAt( uv + px, r ) - view;
      vec3 dy = abs( b - depth ) < abs( t - depth ) ? view - viewAt( uv - py, b ) : viewAt( uv + py, t ) - view;
      vec3 across = cross( dx, dy );
      vec3 normal = far > ${ REACH } ? vec3( 0.0, 1.0, 0.0 ) : mat3( uCameraWorld ) * across / max( length( across ), 1e-9 );
      // 3. the one thing that stays real. Its edge is soft over a pixel, like all edges in the picture
      float kept = 0.0;
      if ( uKeep > 0.0 && far < ${ REACH } ) {
        float slope = min( abs( l - depth ), abs( r - depth ) ) + min( abs( b - depth ), abs( t - depth ) ) + 1e-6;
        vec4 around = vec4( texture2D( uKept, uv - px ).r, texture2D( uKept, uv + px ).r, texture2D( uKept, uv - py ).r, texture2D( uKept, uv + py ).r );
        kept = uKeep * ( step( texture2D( uKept, uv ).r, depth + slope ) + dot( step( around, vec4( l, r, b, t ) + slope ), vec4( 0.25 ) ) ) * 0.5;
      }
      float mask = waveMask * ( 1.0 - kept );
      // the lens shows the drawing under the house
      mask = mix( mask, 1.0, lensMask );

      // what is only painted on (screens, posters, pages): drawn thinner
      float paint = abs( brightness( uv - px ) - brightness( uv + px ) ) + abs( brightness( uv - py ) - brightness( uv + py ) );
      ink = max( ink, 0.42 * smoothstep( 0.9, 2.2, paint ) * fade );

      // measuring lines on the surfaces
      float pixel = far * uPixelTan;
      vec3 away = abs( normal );
      float grid = away.y > 0.8
        ? max( ruler( place.x, 0.5, pixel ), ruler( place.z, 0.5, pixel ) )
        : ruler( place.y, 0.25, pixel );
      ink = max( ink, 0.2 * grid * fade );

      float shade = far > ${ REACH } || pen > 0.0 ? 0.0 : 0.5 - 0.5 * dot( normal, normalize( vec3( 0.35, 0.8, 0.5 ) ) );
      vec3 paper = mix( uPaper, uShade, shade * 0.75 );
      // faint lines behind the text: left on a wide screen, below on a tall one
      float beside = uTall > 0.5 ? smoothstep( 0.42, 0.56, uv.y ) : smoothstep( 0.4, 0.6, uv.x );
      float strength = mix( 1.0, mix( 0.1, 0.5, beside * ( 1.0 - uQuiet ) ), uCalm * ( 1.0 - lensMask ) );
      vec3 behind = mix( paper, filmOf( color ) * mix( 1.0, mix( 0.55, 1.0, beside ), uCalm * ( 1.0 - lensMask ) ), uFilm );
      color = mix( color, drawOn( behind, paper, ink * strength ), mask );
    }
    if ( edge < 40.0 ) {
      // the rim is the edge of the clock and the record (light.js): the light comes in at the top left and goes out on the other side
      float facing = dot( normalize( outwards + 1e-5 ), vec2( - 0.684, 0.729 ) );
      float gloss = 0.42 + ( facing > 0.0 ? 0.58 : 0.45 ) * pow( abs( facing ), 3.0 );
      float deep = clamp( 1.0 + edge * field / ( 0.16 * size ), 0.0, 1.0 );
      float shine = gloss * max( 1.0 - smoothstep( 0.6, 1.7, abs( edge + 1.0 ) ), 0.3 * deep * deep * lensMask );
      color *= 1.0 - 0.3 * exp( - max( edge, 0.0 ) / 5.0 ) * ( 1.0 - lensMask );
      color = sRGBTransferEOTF( vec4( mix( seen( color ), seen( uCrest ), shine ), 1.0 ) ).rgb;
    }
    color = mix( color, uCrest, crest * 0.9 );
    outputColor = vec4( color, 1.0 );
  }
`;

export class BlueprintEffect extends Effect {
  constructor() {
    super("BlueprintEffect", fragmentShader, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map(
        Object.entries({
          uUnproject: new Matrix4(),
          uCameraWorld: new Matrix4(),
          uSize: new Vector2(1, 1),
          uPixel: new Vector2(1, 1),
          uPixelTan: 0.002,
          uLinear: 1,
          uTime: 0,
          uLens: Array.from({ length: MAX_LENSES }, () => new Vector3()),
          uSound: new Vector3(),
          uWaveFrom: new Vector3(),
          uWave: 100,
          uCalm: 0,
          uTall: 0,
          uQuiet: 0,
          uKeep: 0,
          uKept: kept.depthTexture,
          uDrawn: 1e4,
          uFilm: 0,
          uPaper: new Color(PAPER),
          uShade: new Color(SHADE),
          uInk: new Color(LINE),
          uCrest: new Color(CREST),
          uLayers: layerUniforms.uLayers.value, // the same one as in all the materials
          uExposure: 1,
          uWipe: new Color(INK),
        }).map(([name, value]) => [name, new Uniform(value)]),
      ),
    });
  }

  update(renderer, inputBuffer) {
    const u = (name) => this.uniforms.get(name);
    const { camera } = this;
    if (!camera) return;
    if (look.keep.t > 0) {
      kept.setSize(inputBuffer.width, inputBuffer.height);
      stage.children = look.keep.nodes;
      renderer.setRenderTarget(kept);
      renderer.clear();
      renderer.render(stage, camera);
    }
    u("uUnproject").value.copy(camera.projectionMatrixInverse);
    u("uCameraWorld").value.copy(camera.matrixWorld);
    u("uLinear").value = (camera.far - camera.near) / (camera.far * camera.near);
    u("uPixel").value.set(1 / inputBuffer.width, 1 / inputBuffer.height);
    u("uPixelTan").value = ((2 * Math.tan((camera.fov * Math.PI) / 360)) / inputBuffer.height) * (0.65 / camera.zoom); // 0.65: the zoom of the whole path
  }

  // Asked for here and not in the options: effects that announce DEPTH are moved to the front
  // of the pass, and this one has to come last so tone mapping leaves its colour alone.
  getAttributes() {
    return EffectAttribute.DEPTH;
  }
}
