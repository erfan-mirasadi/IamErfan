import { GOLD, LINE, PAPER } from "../colors";
import { askForProgram, inkOf, uniformsOf } from "../../pages/house/wire";
import { FLOOR, HIGHEST, MAKET, PIVOT, REAL } from "./views.mjs";

// The miniature on a canvas: a wireframe that turns into the real thing. No model and no Three.js, only pictures
// of one and the same view: how it really looks, its lines, and how high every spot of it is. With the heights it
// can turn a little, and every pixel knows where in the house it stands, so each place can turn real by itself.
// The pictures come from scripts/maket.

const PICTURES = ["on", "lines", "few", "mask", "high"]; // few: the lines one still reads when it is small
const LINES_WIDE = { wide: 2400, tall: 1400 }; // pixels of the picture with all lines
const MOST_PIXELS = { still: 4.2e6, moving: 2.4e6 };

const waiting = {};
/** The pictures of one view. The first is the one of the loading screen, so it is here already. */
export function loadPictures(view) {
  waiting[view] ??= Promise.all(
    PICTURES.map(async (name) => {
      const answer = await fetch(`/maket/${view}-${name}.avif`, { priority: "low" });
      if (!answer.ok) throw new Error(`${view}-${name}: ${answer.status}`);
      return createImageBitmap(await answer.blob(), { colorSpaceConversion: "none" });
    }),
  ).catch((error) => {
    delete waiting[view]; // the next try starts over
    throw error;
  });
  return waiting[view];
}

const vec = (numbers) => `vec${numbers.length}( ${numbers.map((v) => v.toFixed(4)).join(", ")} )`;

const vertexShader = /* glsl */ `#version 300 es
  void main() {
    gl_Position = vec4( vec2( gl_VertexID & 1, gl_VertexID >> 1 ) * 4.0 - 1.0, 0.0, 1.0 );
  }
`;

const fragmentShader = /* glsl */ `#version 300 es
  precision highp float;
  uniform sampler2D tOn, tLines, tFew, tMask, tHigh;
  uniform float uTall; // pixels of the canvas
  uniform vec3 uAt; // where PIVOT is on it, and pixels per meter
  uniform vec4 uPicture; // the middle of the pictures and how many meters they are wide and high
  uniform vec4 uFrom; // how the pictures see it: cos and sin of yaw, cos and sin of pitch
  uniform vec4 uTo; // and how it stands now
  uniform float uTurned;
  uniform float uWalked, uYard, uDrained, uGround, uQuiet, uFew, uGain;
  uniform vec3 uLit; // x and z of a place under the pointer, and how far its light reaches
  uniform vec4 uReal[ ${REAL.length} ];
  out vec4 color;

  const vec3 PAPER = ${vec(inkOf(PAPER))};
  const vec3 LINE = ${vec(inkOf(LINE))};
  const vec3 GOLD = ${vec(inkOf(GOLD))};
  const vec3 WALL = vec3( 0.240, 0.235, 0.229 );
  const vec3 POOL = vec3( 0.439, 0.784, 0.871 );
  const vec3 SUN = vec3( 1.0, 0.604, 0.235 );
  const vec3 NEON = vec3( 1.0, 0.913, 0.769 );
  const float TOP = ${HIGHEST.toFixed(1)};
  const float DOWN = ${(FLOOR - PIVOT[1]).toFixed(4)};

  // the spot of the house, high meters over its floor, that one sees here
  vec2 spotAt( vec2 seen, float high ) {
    float back = ( ( DOWN + high ) * uTo.z - seen.y ) / uTo.w;
    return vec2( seen.x * uTo.x + back * uTo.y, back * uTo.x - seen.x * uTo.y );
  }
  // and where that spot is in the pictures
  vec2 inPicture( vec2 seen, float high ) {
    vec2 spot = spotAt( seen, high );
    vec2 at = vec2( spot.x * uFrom.x - spot.y * uFrom.y, ( DOWN + high ) * uFrom.z - ( spot.x * uFrom.y + spot.y * uFrom.x ) * uFrom.w );
    return vec2( 0.5, 0.5 ) + ( at - uPicture.xy ) / uPicture.zw * vec2( 1.0, - 1.0 );
  }
  float highAt( vec2 uv ) { return textureLod( tHigh, uv, 0.0 ).r * TOP; }

  vec4 tint( vec3 color, float strength ) { return vec4( color, 1.0 ) * strength; }
  vec4 over( vec4 above, vec4 below ) { return above + below * ( 1.0 - above.a ); }

  // How it looks in the corner: thin lines on clear glass. They are switched on (0..1) where one has been
  vec4 quiet( vec2 uv, float line, float bird, float cover, float shade, float standing, float on ) {
    float fromLeft = uv.x * 1.3 + uv.y;
    float gleam = 0.2 * ( 1.0 - smoothstep( 0.0, 0.16, abs( fromLeft - 0.86 ) ) ) + 0.13 * ( 1.0 - smoothstep( 0.0, 0.05, abs( fromLeft - 1.12 ) ) );
    float rim = ( 1.0 - smoothstep( 0.5, 0.95, textureLod( tMask, uv, 2.0 ).r * 2.0 ) ) * mix( 1.0, 0.35, smoothstep( 0.6, 1.25, fromLeft ) );
    float around = textureLod( tFew, uv, 3.0 ).r;
    vec4 house = over( tint( LINE, 0.1 + 0.09 * standing + gleam + 0.5 * rim ), tint( PAPER * 0.5, 0.5 * smoothstep( 0.03, 0.3, around ) ) );
    house = over( tint( LINE, line * mix( 0.4, 1.0, on ) ), house );
    float glow = 1.0 - exp( - 1.35 * textureLod( tFew, uv, 1.6 ).r - 1.65 * around - 1.95 * textureLod( tFew, uv, 4.4 ).r );
    vec4 neon = tint( NEON, 0.31 * on * glow );
    house = over( tint( vec3( 1.0, 0.985, 0.95 ), 0.5 * min( on * smoothstep( 0.12, 0.6, line ), 1.0 ) ), over( neon, house ) );
    house = over( tint( GOLD, min( bird * 1.8, 1.0 ) ), house );
    return mix( over( neon, tint( PAPER * 0.6, shade * 0.55 ) ), house, cover );
  }

  // the first thing the eye meets, from the top down
  float meet( vec2 seen ) {
    if ( uTurned < 0.0005 ) return highAt( inPicture( seen, 0.0 ) );
    float above = TOP;
    for ( int i = 1; i <= 30; i ++ ) {
      float high = TOP * ( 1.0 - float( i ) / 30.0 );
      if ( highAt( inPicture( seen, high ) ) >= high ) {
        for ( int k = 0; k < 4; k ++ ) {
          float middle = ( high + above ) * 0.5;
          if ( highAt( inPicture( seen, middle ) ) >= middle ) high = middle;
          else above = middle;
        }
        return high;
      }
      above = high;
    }
    return 0.0;
  }

  void main() {
    vec2 seen = vec2( gl_FragCoord.x - uAt.x, uAt.y - ( uTall - gl_FragCoord.y ) ) / uAt.z;
    // nothing of the house is near: most of the window while it is on its way
    vec2 low = inPicture( seen, 0.0 );
    vec2 top = inPicture( seen, TOP );
    if ( any( lessThan( max( low, top ), vec2( 0.0 ) ) ) || any( greaterThan( min( low, top ), vec2( 1.0 ) ) ) ) discard;
    float high = meet( seen );
    vec2 uv = inPicture( seen, high );
    vec2 dx = dFdx( seen ) / uPicture.zw;
    vec2 dy = dFdy( seen ) / uPicture.zw;
    if ( any( lessThan( uv, vec2( 0.0 ) ) ) || any( greaterThan( uv, vec2( 1.0 ) ) ) ) {
      color = vec4( 0.0 );
      return;
    }
    vec2 spot = spotAt( seen, high ) + ${vec([PIVOT[0], PIVOT[2]])};

    float line = min( mix( textureGrad( tLines, uv, dx, dy ).r * uGain, textureGrad( tFew, uv, dx, dy ).r * 1.15, uFew ), 1.0 );
    float mask = textureGrad( tMask, uv, dx, dy ).r * 2.0;
    float cover = min( mask, 1.0 );
    float bird = clamp( mask - 1.0, 0.0, 1.0 );

    // how far it is real here: below 0 it is lines, and a golden edge runs ahead
    bool isYard = spot.y > ( spot.x > 1.5 ? 11.3 : 12.3 ) || ( spot.x < - 11.6 && spot.y > 9.0 );
    float done = uYard * 2.1 - 0.2 - length( spot - vec2( - 8.0, 22.0 ) ) * 0.055 - high * 0.13;
    if ( ! isYard ) {
      float when = 9.6;
      for ( int i = 0; i < ${REAL.length}; i ++ ) {
        float away = length( spot - uReal[ i ].xy );
        when = min( when, uReal[ i ].z + 0.11 * min( away, uReal[ i ].w ) + 2.2 * max( away - uReal[ i ].w, 0.0 ) );
      }
      done = uWalked - when - high * 0.12;
    }
    float lit = ( uLit.z - length( spot - uLit.xy ) - high * 0.55 ) * 0.11;
    float whole = ( ( spot.y + 14.6 ) / 47.0 + high * 0.03 + 0.08 - uDrained * 1.3 ) * 3.2;
    float far = max( done, max( lit, whole ) );
    float edge = exp( - pow( ( far - 0.03 ) / 0.06, 2.0 ) );

    float step_ = highAt( uv - vec2( 0.0, 0.0035 ) ) - highAt( uv + vec2( 0.0, 0.0035 ) );
    float standing = smoothstep( 0.25, 0.8, step_ / ( 0.007 * uPicture.w ) );
    vec3 ink = LINE;
    if ( spot.x > - 0.3 && spot.x < 5.9 && spot.y > 14.7 && spot.y < 26.9 ) ink = POOL;
    else if ( abs( spot.y - 12.04 ) < 0.3 && abs( length( vec2( spot.x + 3.765, high - 2.95 ) ) - 2.25 ) < 0.6 ) ink = SUN;
    vec3 wire = mix( mix( mix( PAPER, WALL, standing * cover ), ink, line ), GOLD, bird );
    vec3 real = textureGrad( tOn, uv, dx, dy ).rgb * ( 1.0 + 0.45 * smoothstep( 0.0, 0.12, lit ) );
    vec3 there = mix( wire, real, smoothstep( 0.0, 0.1, far ) ) + GOLD * edge * cover * ( 0.16 + line * 0.9 );

    // around it lies a shade. cutOut in scripts/maket/pack.mjs does the same
    float shade = smoothstep( 0.0, 0.9, textureLod( tMask, uv, 5.0 ).r * 2.0 ) * 0.5;
    vec2 rim = smoothstep( 0.0, 0.08, min( uv, 1.0 - uv ) );
    float ground = uGround * rim.x * rim.y;
    there = min( there, 1.0 );
    float alpha = mix( shade, 1.0, cover );
    color = mix( vec4( mix( PAPER * 0.6, there, cover ) * alpha, alpha ), vec4( there, 1.0 ), ground );
    // the light runs ahead for a moment where it goes on
    if ( uQuiet > 0.0 ) color = mix( color, quiet( uv, line, bird, cover, shade, standing, smoothstep( 0.0, 0.1, far ) + edge * 0.8 ), uQuiet );
  }
`;

export class Miniature {
  constructor(canvas) {
    this.canvas = canvas;
    this.setUp();
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  }

  setUp() {
    const gl = this.canvas.getContext("webgl2", {
      antialias: false,
      depth: false,
      powerPreference: "low-power",
      failIfMajorPerformanceCaveat: process.env.NODE_ENV === "production", // as in Viewer.jsx
    });
    if (!gl) throw new Error("no WebGL 2, or only a slow one");
    this.gl = gl;
    // the shaders of the house are made at the same time, and the page must not stand still behind them.
    // Without this first, even the question whether a program is made would wait for it
    this.parallel = gl.getExtension("KHR_parallel_shader_compile");
    this.program = askForProgram(gl, vertexShader, fragmentShader);
    this.textures = PICTURES.map(() => gl.createTexture());
  }

  async made() {
    const { gl, program, parallel } = this;
    while (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) await new Promise((resolve) => setTimeout(resolve, 20));
  }

  /** Hands the pictures of a view to the graphics card. */
  async show(view) {
    const [pictures] = await Promise.all([loadPictures(view), this.made()]);
    delete waiting[view];
    const { gl, program } = this;
    const at = (this.at = uniformsOf(gl, program));
    gl.useProgram(program);
    gl.uniform4fv(at.uReal, REAL.flat());
    ["tOn", "tLines", "tFew", "tMask", "tHigh"].forEach((name, i) => gl.uniform1i(at[name], i));
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    pictures.forEach((picture, i) => {
      const isHigh = PICTURES[i] === "high"; // between two heights there is none
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[i]);
      if (i) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, picture);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      if (!isHigh) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, isHigh ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      picture.close();
    });
    const { yaw, pitch, span, high, middle } = MAKET[view];
    gl.uniform4f(at.uPicture, ...middle, span, span * high);
    gl.uniform4f(at.uFrom, Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch));
    this.view = view;
  }

  /**
   * box: the part of the window the canvas covers. isMoving: then it is a little less sharp. pose: see pose.js. few: 0..1, how much of it is the few lines
   * for a small house. walked: how far the visitor came, 0..10. yard: 0..1, how much of the yard is real. drained:
   * 0 = all of it is real, 1 = only what was walked. ground: 1 = with the ground the loading screen shows around
   * it. quiet: 1 = of glass and neon, as it stands in the corner. lit: [x, z, meters], a place with the light on.
   */
  draw({ box, isMoving, pose, few, walked, yard, drained, ground, quiet, lit }) {
    const { gl, at, canvas } = this;
    if (!this.view || gl.isContextLost()) return;
    const sharp = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt((isMoving ? MOST_PIXELS.moving : MOST_PIXELS.still) / (box.width * box.height)));
    const [w, h] = [Math.round(box.width * sharp), Math.round(box.height * sharp)];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const scale = pose.scale * sharp;
    const own = MAKET[this.view];
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(at.uTall, h);
    gl.uniform3f(at.uAt, (pose.x - box.left) * sharp, (pose.y - box.top) * sharp, scale);
    gl.uniform4f(at.uTo, Math.cos(pose.yaw), Math.sin(pose.yaw), Math.cos(pose.pitch), Math.sin(pose.pitch));
    gl.uniform1f(at.uTurned, Math.abs(pose.yaw - own.yaw) + Math.abs(pose.pitch - own.pitch));
    gl.uniform1f(at.uWalked, walked);
    gl.uniform1f(at.uYard, yard);
    gl.uniform1f(at.uDrained, drained);
    gl.uniform1f(at.uGround, ground);
    gl.uniform1f(at.uQuiet, quiet);
    gl.uniform1f(at.uFew, few);
    gl.uniform1f(at.uGain, Math.min(Math.max((LINES_WIDE[this.view] / own.span / scale) * 0.9, 1), 2.1)); // thin lines fade when they get smaller
    gl.uniform3f(at.uLit, ...lit);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
