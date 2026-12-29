import * as THREE from "three";
import { WALL_LEFT } from "../scene/outdoor/yard";
import { PLANTERS } from "../scene/outdoor/planters";
import { carGround } from "../scene/car/carGround";
import { carUniforms } from "../scene/car/carUniforms";
import { flare } from "../touch";
import { ONE_LIGHT, yardHead, yardUniforms } from "./yardLight";

// What the outside of the house is made of. The model's own pictures are too small for a wall
// that fills the screen, so out here every surface is written in the shader instead, in real
// size: sheets of black metal cut like the rays of a sun around the portal, pierced by rows of
// holes that get smaller toward the end of each ray, a portal of dark bronze turned on a lathe
// and a floor of wet wooden boards. At night the light behind the metal comes through: an
// eclipse. One program for all of it. The sun comes through the palms of the terrace and the
// ivy on the roof edge: their shadows move over the wall.

const PORTAL = [-3.77, 1.91]; // middle of the round window (house coordinates)
export const WALL_Z = 12.1; // front of the wall
// the piece of wall that uVineShade covers, see outdoor/createHangingVines.js
export const VINE_SHADE = { x: -4.2, y: 1.4, width: 13, height: 4.9, pixels: 1024 };

const POTS = PLANTERS.map(({ x, z, pot: [width] }) => `vec3( ${[x, z, width].map((n) => n.toFixed(2)).join(", ")} )`);

export const facadeUniforms = {
  uBoardMap: { value: null }, // red/green: slope, blue: tone. Eight boards on top of each other
  uDetailMap: { value: null }, // grain of all big surfaces, see bakedLight.js
  uLeafShade: { value: null }, // shadow of the terrace palms
  uVineShade: { value: null }, // shadow of the ivy
  uFacadeTime: { value: 0 },
  uFacadeNight: { value: 0 },
  uFlare: flare, // when somebody touched the light behind the wall
  uFacadeSketch: { value: 0 }, // 1 while the house is still a drawing, see Blueprint.jsx
  uMusic: { value: 0 }, // 1 while music plays: the light behind the wall follows it, see sound/Sound.jsx
  uBands: { value: new Float32Array(11) }, // how loud, from the bass to the cymbals
  // blackened steel and wet oak. Before there was one light they had to be brighter than that
  uWallColor: { value: new THREE.Color(ONE_LIGHT ? "#57524c" : "#3c3d41") },
  uFloorColor: { value: new THREE.Color(ONE_LIGHT ? "#5b5148" : "#6a5a4c") },
  uBronzeColor: { value: new THREE.Color("#4f4a46") },
  uHaloColor: { value: new THREE.Color("#ffb066") },
  uHaloDay: { value: 0.05 },
  uHaloNight: { value: 0.5 },
  uCarHere: carUniforms.uCarHere,
  uCarLights: carUniforms.uCarLights,
  uCarShade: carUniforms.uCarShade,
  ...yardUniforms,
};

export const facadeHead = /* glsl */ `
  uniform sampler2D uBoardMap;
  uniform sampler2D uLeafShade;
  uniform sampler2D uVineShade;
  uniform float uFacadeTime;
  uniform float uFacadeNight;
  uniform float uFlare;
  uniform float uFacadeSketch;
  uniform float uMusic;
  uniform float uBands[ 11 ];
  uniform vec3 uWallColor;
  uniform vec3 uFloorColor;
  uniform vec3 uBronzeColor;
  uniform vec3 uHaloColor;
  uniform float uHaloDay;
  uniform float uHaloNight;
  #define HALO ( uHaloColor * mix( uHaloDay, uHaloNight, uFacadeNight ) )

  const vec2 PORTAL = vec2( ${PORTAL.map((n) => n.toFixed(3)).join(", ")} );
  const float RIM = 1.767; // radius of the bronze
  const float WALL_Z = ${WALL_Z.toFixed(2)};
  const float RIM_Z = 12.2;
  ${yardHead}

  ${carGround}

  // x, z, width of the planters (outdoor/createPierPlants.js)
  const vec3 POTS[ ${POTS.length} ] = vec3[ ${POTS.length} ]( ${POTS.join(", ")} );

  bool onPortal( vec3 p, float r ) { return p.z > 11.3 && ( r < RIM || ( r < RIM + 0.03 && p.z > WALL_Z + 0.012 ) ); }

  // the shared grain at \`scale\` repeats per meter, \`pixel\` = how wide a pixel is on the surface.
  // (the size of the blur is given, a branch of the shader can't measure it)
  vec3 grainAt( vec2 at, float scale, float pixel ) {
    return textureLod( uDetailMap, at, log2( max( pixel * scale * 512.0, 1.0 ) ) ).xyz * 2.0 - 1.0;
  }

  float hash1( vec2 p ) {
    vec3 q = fract( vec3( p.xyx ) * 0.1031 );
    q += dot( q, q.yzx + 33.33 );
    return fract( ( q.x + q.y ) * q.z );
  }

  // boards in real size: at.x along them, at.y across, both in meters
  // returns slope along, slope across, tone, joint (1 = in the gap between two boards)
  const float BOARD = 0.152;
  const float LONG = 2.7;
  vec4 boards( vec2 at, vec2 dx, vec2 dy ) {
    float row = floor( at.y / BOARD );
    float up = at.y / BOARD - row;
    float along = at.x / LONG + hash1( vec2( row, 3.7 ) ) * 7.0;
    float piece = floor( along );
    float which = floor( hash1( vec2( row, piece ) ) * 8.0 );
    vec2 scale = vec2( 1.0 / LONG, 1.0 / ( BOARD * 8.0 ) );
    vec4 board = textureGrad( uBoardMap, vec2( along, ( which + clamp( up, 0.02, 0.98 ) ) / 8.0 ), dx * scale, dy * scale );
    vec2 slope = board.xy * 2.0 - 1.0;
    float tone = ( board.z - 0.5 ) * 2.0 + ( hash1( vec2( piece, row + 9.0 ) ) - 0.5 ) * 0.3;
    // the gaps, never thinner than a pixel but fainter instead
    float pixel = max( length( vec2( dx.y, dy.y ) ), 1e-5 );
    float edge = min( up, 1.0 - up ) * BOARD;
    float wide = max( 0.0035, pixel );
    float gap = ( 1.0 - smoothstep( 0.0, wide, edge ) ) * min( 1.0, 0.0045 / wide );
    float end = fract( along ); end = min( end, 1.0 - end ) * LONG;
    float pixelX = max( length( vec2( dx.x, dy.x ) ), 1e-5 );
    float wideX = max( 0.0025, pixelX );
    gap = max( gap, ( 1.0 - smoothstep( 0.0, wideX, end ) ) * min( 1.0, 0.003 / wideX ) );
    slope.y += ( up < 0.5 ? 1.0 : -1.0 ) * gap * 0.8;
    return vec4( slope, tone, gap );
  }

  // ---- the wall: twenty short sheets of metal around the portal, twenty long ones around those
  const float SHEET = 6.2831853 / 20.0; // angle of one
  const float INNER = RIM + 0.86; // the short ones end here
  const float PITCH = 0.062; // from hole to hole
  const float ROW = PITCH * 0.866;

  // size of the holes, 0..1. reach: length of the ray, wide: 0 in the middle of the sheet, 1 at its edge
  float rayAt( float reach, float wide, float r ) {
    return r < INNER
      ? mix( 1.0, 0.68, ( r - RIM ) / ( INNER - RIM ) ) * ( 1.0 - 0.22 * wide * wide )
      : 0.74 * ( 1.0 - ( r - INNER ) / ( reach * ( 1.0 - 0.72 * wide * sqrt( wide ) ) ) );
  }

  struct Sheet {
    float number; // which sheet
    float angle; // around the portal, in sheets
    float joint; // distance to its edge
    vec2 hole; // from the middle of the nearest hole, along the row and across it
    float size; // radius of that hole
    float ray; // how open the metal is around here
  };
  Sheet sheetAt( vec2 q ) {
    vec2 d = q - PORTAL;
    float r = length( d );
    Sheet s;
    s.angle = atan( d.y, d.x ) / SHEET;
    float a = s.angle + ( r < INNER ? 0.0 : 0.5 );
    s.number = mod( floor( a ), 20.0 ) + ( r < INNER ? 0.0 : 40.0 );
    float turn = ( fract( a ) - 0.5 ) * SHEET;
    s.joint = min( ( 0.5 * SHEET - abs( turn ) ) * r, abs( r - INNER ) );
    // every long sheet carries one ray of the corona, long and short in turn
    float reach = mix( 1.0, 2.3, hash1( vec2( s.number, 3.0 ) ) ) * ( mod( s.number, 2.0 ) < 0.5 ? 1.55 : 0.75 );
    s.ray = max( rayAt( reach, abs( turn ) / ( 0.5 * SHEET ), r ), 0.0 );
    // rows of holes around the portal, every second one moved by half a step
    float row = floor( ( r - RIM - 0.09 ) / ROW );
    float rowR = RIM + 0.09 + ( row + 0.5 ) * ROW;
    float odd = 0.5 * mod( row, 2.0 );
    float along = turn * rowR;
    float middle = ( floor( along / PITCH + odd ) + 0.5 - odd ) * PITCH;
    float room = 0.5 * SHEET * rowR - 0.042;
    float size = rayAt( reach, abs( middle ) / ( 0.5 * SHEET * rowR ), rowR );
    bool none = size < 0.17 || row < 0.0 || abs( middle ) > room || abs( rowR - INNER ) < 0.046;
    s.hole = vec2( along - middle, r - rowR );
    s.size = none ? 0.0 : size * PITCH * 0.42;
    return s;
  }

  // the light behind the metal: hot next to the portal, embers at the end of the rays
  vec3 lightBehind( float r, float sheet ) {
    float far = r - RIM;
    float breath = 0.86 + 0.14 * sin( r * 2.1 - uFacadeTime * 0.55 + sheet * 1.7 ); // slow waves run outward
    vec3 color = mix( uHaloColor, vec3( 1.0, 0.24, 0.05 ), smoothstep( 0.2, 3.0, far ) );
    float dark = max( uFacadeNight, uFacadeSketch * 0.7 );
    float light = 0.24 + 1.5 * exp( - far * 0.8 );
    if ( uMusic > 0.0 ) {
      // music: every ray is one voice, the bass at the bottom, the cymbals on top, the same on
      // both sides. The louder it is, the further its light runs out from the portal
      float from = mod( sheet + 5.0, 20.0 ); // 0 = straight down
      float loud = uBands[ int( min( from, ( sheet < 20.0 ? 19.0 : 20.0 ) - from ) ) ];
      float reach = 0.12 + 3.3 * loud;
      float lit = 0.10 + ( 0.5 + 1.1 * loud ) * smoothstep( reach + 0.5, reach - 0.35, far );
      light = mix( light, light * lit * 1.5, uMusic );
      dark = max( dark, 0.4 * uMusic ); // strong enough to be seen in the sun
    }
    float age = uFacadeTime - uFlare;
    if ( age < 4.2 ) {
      // touched, like the end of an eclipse: the rays go out, and then the light breaks out behind
      // the portal again and runs along them, no two alike
      float front = age * 1.7 - 0.5 - far - 0.5 * hash1( vec2( sheet, 5.0 ) );
      float back = smoothstep( - 0.14, 0.08, front );
      float burst = back * exp( - max( front, 0.0 ) * 1.5 );
      light = light * mix( 1.0, back, smoothstep( 0.0, 0.25, age ) ) + 2.0 * burst;
      dark = max( dark, 0.75 * burst );
      color = mix( color, uHaloColor, 0.6 * burst );
    }
    #ifdef ONE_LIGHT
      // a few lamps hang behind the metal, so no two spots of it are lit alike
      return color * breath * mix( 0.016, 1.45, dark ) * light;
    #else
      return color * breath * mix( 0.045, 1.45, dark ) * light;
    #endif
  }

  // where the sun's ray through this point meets the plane of the wall
  vec2 alongSun( vec3 p, float z ) { return p.xy + OUTSIDE_SUN.xy / OUTSIDE_SUN.z * ( z - p.z ); }

  float facadeSun = 0.0; // how much sun gets here past the leaves and the portal
  // the low sun glances over the wall, a little weaker towards the sea
  #ifdef ONE_LIGHT
  float wallSun( vec2 at ) { return yardSun( vec3( at, WALL_Z ) ); }
  // the corner where the wall meets the floor sees less of the sky, and the last hand's breadth nearly none
  float skyOnFloor( vec3 p ) {
    float d = max( p.z - ( p.x > 1.25 ? 10.84 : WALL_Z ), 0.0 );
    return ( 0.5 + 0.5 * d / length( vec2( d, 6.3 ) ) ) * ( 0.35 + 0.65 * smoothstep( 0.0, 0.45, d ) );
  }
  // the palms keep a part of the sun: a round crown and the pot under it
  float palmSun( vec3 p ) {
    float light = 1.0;
    if ( p.x < - 1.5 || p.z > 18.0 || uFacadeNight > 0.99 ) return light; // the moon is too weak for that
    for ( int i = 0; i < ${POTS.length}; i ++ ) {
      float size = POTS[ i ].z;
      vec3 to = vec3( POTS[ i ].x, YARD_FLOOR + 1.95 * size, POTS[ i ].y ) - p;
      float along = dot( to, OUTSIDE_SUN );
      if ( along < 0.0 ) continue;
      float off = length( to - OUTSIDE_SUN * along );
      float leaves = 0.62 * smoothstep( 1.25 * size, 0.35 * size, off );
      vec3 low = vec3( to.x, to.y - 1.45 * size, to.z );
      along = dot( low, OUTSIDE_SUN );
      float pot = 0.95 * smoothstep( 0.52 * size, 0.40 * size, length( low - OUTSIDE_SUN * along ) );
      light *= ( 1.0 - leaves ) * ( 1.0 - pot );
    }
    return mix( light, 1.0, uFacadeNight );
  }
  #else
  float wallSun( vec2 at ) { return 0.56 + 0.2 * smoothstep( 4.0, - 16.0, at.x ); }
  #endif
  // palm leaves between the sun and the terrace, moving in the wind. The wall stays clear of them
  float leafLight( vec3 p ) {
    vec2 at = alongSun( p, WALL_Z );
    #ifdef ONE_LIGHT
    float light = yardSun( p );
    if ( light < 0.01 ) return 0.0;
    light *= palmSun( p );
    if ( p.z < WALL_Z + 0.11 ) light *= smoothstep( 5.1, 5.0, p.y ); // the shadow of the roof edge
    #else
    float light = wallSun( at );
    if ( p.z > 12.7 || p.y < - 0.98 ) {
      vec2 sway = vec2( sin( uFacadeTime * 0.7 + at.y * 0.6 ) + 0.4 * sin( uFacadeTime * 1.9 + at.x * 1.3 ), 0.5 * sin( uFacadeTime * 0.9 + at.x * 0.8 ) ) * 0.012;
      vec2 uv = at * 0.165 + vec2( 0.13, 0.30 );
      float near = textureLod( uLeafShade, uv + sway, 0.7 ).r;
      float far = textureLod( uLeafShade, uv * 0.62 + vec2( 0.37, 0.11 ) - sway * 0.6, 2.7 ).r;
      light = ( 1.0 - near * 0.94 ) * ( 1.0 - far * 0.75 );
      if ( light < 0.05 ) return light;
    }
    #endif
    vec2 ivy = ( at - vec2( ${VINE_SHADE.x.toFixed(2)}, ${VINE_SHADE.y.toFixed(2)} ) ) / vec2( ${VINE_SHADE.width.toFixed(2)}, ${VINE_SHADE.height.toFixed(2)} );
    if ( ivy.x > 0.0 && ivy.y > 0.0 && ivy.x < 1.0 && ivy.y < 1.0 ) {
      ivy.x += sin( uFacadeTime * 1.25 + at.x * 2.0 + at.y ) * 0.0016 * ( 1.0 - ivy.y );
      light *= 1.0 - 0.9 * textureLod( uVineShade, ivy, 0.8 ).r;
    }
    return light;
  }

  #ifdef ONE_LIGHT
    #define SUN_ON_FLOOR( p ) yardSun( p )
    #define SUN_ON_CAR yardSun( vPlace )
  #else
    #define SUN_ON_FLOOR( p ) 0.55
    #define SUN_ON_CAR mix( leafLight( vPlace ), 1.0, 0.35 )
  #endif

  float portalLight( vec3 p ) {
    float reach = length( alongSun( p, RIM_Z ) - PORTAL );
    float r = length( p.xy - PORTAL );
    if ( onPortal( p, r ) ) return p.z > RIM_Z - 0.015 ? 1.0 : 1.0 - smoothstep( RIM - 0.24, RIM - 0.14, reach ); // the rim shades its own steps
    return smoothstep( RIM - 0.03, RIM + 0.03, reach ); // and the wall next to it
  }
`;

// replaces the pictures of the model: color, slope, roughness, metal
export const facadeSurface = /* glsl */ `
  #include <normal_fragment_maps>
  vec3 facadeGlow = vec3( 0.0 );
  vec3 facadeHalo = vec3( 0.0 );
  vec3 facadeGroove = vec3( 0.0 ); // direction of the turning marks on the bronze
  float facadeShade = 1.0;
  float facadeMetal = 0.0;
  float facadeSheet = 0.0;
  bool facadeFloor = false;
  vec3 facadeBeams = vec3( 0.0 ); // the headlights on the floor
  {
    vec3 p = vHousePlace;
    vec3 flat3 = inverseTransformDirection( nonPerturbedNormal, viewMatrix );
    vec3 facing = abs( flat3 );
    vec2 fromPortal = p.xy - PORTAL;
    float r = length( fromPortal );
    vec2 outward = fromPortal / max( r, 1e-4 );
    vec3 slope = vec3( 0.0 );
    vec3 dpx = dFdx( p ), dpy = dFdy( p );
    float pixel = max( length( dpx ), length( dpy ) );
    if ( facing.y > 0.7 && p.y < -0.9 ) {
      // ---- floor: wet dark boards running to the sea
      facadeFloor = true;
      vec4 board = boards( p.zx, dpx.zx, dpy.zx );
      #ifdef ONE_LIGHT
        // it rained an hour ago: the water stays longest where many feet have walked, and every
        // board dries at its own pace, so the wet ends at the joints and not in blots
        float dries = hash1( vec2( floor( p.x / BOARD ), floor( p.z / LONG + hash1( vec2( floor( p.x / BOARD ), 3.7 ) ) * 7.0 ) ) );
        float damp = 0.9 * grainAt( p.xz * 0.021 + 0.3, 0.021, max( pixel, 0.9 ) ).z + 0.6 * grainAt( p.xz * 0.075, 0.075, max( pixel, 0.3 ) ).z;
        float wet = smoothstep( - 0.45, 0.55, damp + ( dries - 0.5 ) * 0.4 + board.z * 0.15 );
        diffuseColor.rgb = uFloorColor * ( 1.0 + board.z * 0.6 + ( dries - 0.5 ) * 0.22 ) * mix( 1.0, 0.6, wet );
        diffuseColor.rgb *= 1.0 - board.w * 0.9;
        roughnessFactor = mix( 0.60 - board.z * 0.14, 0.27, wet );
      #else
        float wet = smoothstep( 0.42, 0.62, grainAt( p.xz * 0.045, 0.045, pixel ).z * 0.5 + 0.5 + board.z * 0.05 );
        diffuseColor.rgb = uFloorColor * ( 1.0 + board.z * 0.55 ) * mix( 1.0, 0.62, wet );
        diffuseColor.rgb *= 1.0 - board.w * 0.85;
        roughnessFactor = mix( 0.56 - board.z * 0.12, 0.2, wet );
      #endif
      float under = 1.0;
      for ( int i = 0; i < ${POTS.length}; i ++ ) under *= smoothstep( 0.32, 1.15, length( p.xz - POTS[ i ].xy ) / POTS[ i ].z );
      facadeShade = mix( 0.22, 1.0, under ) * carSky( p );
      #ifdef ONE_LIGHT
        facadeShade *= skyOnFloor( p );
      #endif
      metalnessFactor = 0.0;
      // far away the grain is smaller than a pixel: it would only sparkle
      slope = vec3( board.y, 0.0, board.x * 0.4 ) * mix( 0.28, 0.05, wet ) * ( 1.0 - smoothstep( 0.003, 0.010, pixel ) );
    } else if ( onPortal( p, r ) ) {
      // ---- portal: bronze turned on a lathe
      metalnessFactor = 1.0;
      float step1 = r + ( RIM_Z - p.z ) * 0.8;
      float lathe = ( sin( step1 * 900.0 ) + 0.6 * sin( step1 * 2310.0 + 1.0 ) ) * ( 1.0 - smoothstep( 0.0010, 0.0035, pixel ) );
      vec3 grain = grainAt( vec2( atan( fromPortal.y, fromPortal.x ) * 1.2, step1 * 2.0 ), 2.0, pixel );
      float patina = grainAt( p.xy * 0.31 + p.z, 0.31, pixel ).z * 0.5 + 0.5;
      diffuseColor.rgb = uBronzeColor * ( 0.85 + 0.4 * patina + grain.z * 0.08 );
      roughnessFactor = clamp( 0.30 + ( patina - 0.5 ) * 0.35 + grain.z * 0.06, 0.16, 0.6 );
      vec3 radial = normalize( vec3( outward, 0.0 ) - flat3 * dot( vec3( outward, 0.0 ), flat3 ) + 1e-4 );
      slope = radial * ( lathe * 0.035 + grain.x * 0.03 );
      facadeGroove = vec3( - outward.y, outward.x, 0.0 );
      facadeMetal = 1.0;
    } else {
      // ---- wall: black metal
      bool side = facing.x > facing.z;
      bool top = facing.y > 0.7;
      vec3 q = top ? p.xzy : ( side ? p.zyx : p );
      bool front = ! side && ! top && p.z > 11.8;
      float dirt = smoothstep( 0.2, - 1.05, p.y ) * 0.2;
      diffuseColor.rgb = uWallColor * ( 1.0 - dirt );
      metalnessFactor = 0.6;
      roughnessFactor = 0.42;
      vec2 bump = vec2( 0.0 );
      facadeSheet = 1.0;
      #ifdef ONE_LIGHT
        // steel that was burnt black and then stood in the weather for some years: clouds of
        // brown and blue grey, rain that ran down from the roof, dust where the floor splashes
        metalnessFactor = 0.18;
        vec3 clouds = grainAt( q.xy * 0.045 + 0.17, 0.045, pixel );
        vec3 rough1 = grainAt( q.xy * 0.9, 0.9, pixel );
        vec3 spots = vec3( rough1.xy * 0.5, clouds.x * 0.7 + rough1.y * 0.3 );
        float ran = grainAt( vec2( q.x * 0.8, q.y * 0.034 ), 0.8, pixel ).z * 0.75;
        float from = smoothstep( - 1.5, 5.2, q.y );
        float rain = smoothstep( 0.05, 0.75, ran + 0.25 * from ) * ( 0.25 + 0.75 * from );
        float tone1 = clouds.z * 0.34 + spots.z * 0.24 + rough1.z * 0.16;
        diffuseColor.rgb = uWallColor * max( 1.0 + tone1, 0.25 ) * mix( vec3( 1.0 ), vec3( 0.60, 0.62, 0.66 ), rain );
        diffuseColor.rgb = mix( diffuseColor.rgb, uWallColor * vec3( 1.35, 1.24, 1.08 ), 0.45 * smoothstep( - 0.35, - 1.02, p.y + spots.z * 0.3 ) );
        if ( side && p.x < - 6.0 ) diffuseColor.rgb *= 0.12; // the cut end of a panel, a hair wide: a joint, not a line of light
        roughnessFactor = clamp( 0.58 - 0.16 * clouds.z - 0.14 * rain + 0.12 * rough1.z, 0.28, 0.9 );
        bump = rough1.xy * 0.10 + spots.xy * 0.07 + clouds.xy * 0.05;
        facadeShade = ( 0.30 + 0.70 * smoothstep( 0.0, 0.55, p.y - YARD_FLOOR ) ) * ( flat3.z > 0.7 && p.z < 12.21 ? 0.55 + 0.45 * smoothstep( 5.12, 4.85, p.y ) : 1.0 );
      #endif
      if ( max( facing.z, max( facing.x, facing.y ) ) < 0.95 ) { // the rounded rail along the roof is powder coated
        metalnessFactor = 0.2;
        roughnessFactor = 0.75;
        diffuseColor.rgb *= 0.6;
      }
      if ( flat3.y < - 0.7 ) { // nothing shines on an underside
        metalnessFactor = 0.0;
        roughnessFactor = 0.9;
        facadeShade = 0.15;
      }
      if ( ! side && ! top && flat3.z > 0.7 ) {
        Sheet s = sheetAt( p.xy );
        float tilt = hash1( vec2( s.number, 4.0 ) );
        // brushed from the portal outward, no sheet hangs quite like the next one
        float tone = tilt - 0.5;
        #ifdef ONE_LIGHT
          diffuseColor.rgb *= 0.86 + 0.28 * tilt;
          roughnessFactor += tone * 0.10;
          bump += vec2( tone, fract( tilt * 7.31 ) - 0.5 ) * 0.07;
          // no sheet is cut and hung to the hair: along a joint one stands out and the next one lies in its shade
          float lip = smoothstep( 0.05, 0.0, s.joint ) * step( RIM + 0.04, r );
          diffuseColor.rgb *= 1.0 - 0.30 * lip;
        #else
          vec3 brush = grainAt( vec2( s.angle * SHEET * 6.0, r * 0.05 ), 1.2, pixel );
          diffuseColor.rgb *= 0.82 + 0.36 * tilt + brush.z * 0.12;
          roughnessFactor += tone * 0.12 + brush.z * 0.06;
          bump = vec2( tone, fract( tilt * 7.31 ) - 0.5 ) * 0.09;
        #endif

        // the joints, never thinner than a pixel but fainter instead
        float wide = max( 0.0055, pixel * 0.7 );
        float joint = ( 1.0 - smoothstep( wide * 0.7, wide * 1.3, s.joint ) ) * 0.0055 / wide * step( RIM + 0.04, r );

        // the holes: the metal is as thick as a finger, seen from the side its cut shows
        vec3 eye = inverseTransformDirection( normalize( vViewPosition ), viewMatrix );
        vec2 slide = - eye.xy / max( eye.z, 0.2 ) * 0.011;
        vec2 around = vec2( - outward.y, outward.x );
        float away = length( s.hole );
        vec2 toEdge = ( around * s.hole.x + outward * s.hole.y ) / max( away, 1e-4 );
        float soft = 0.7 * length( vec2( dot( toEdge, dpx.xy ), dot( toEdge, dpy.xy ) ) ) + 1e-5;
        float open = s.size > 0.0 ? smoothstep( soft, - soft, away - s.size ) : 0.0;
        float through = s.size > 0.0 ? smoothstep( soft, - soft, length( s.hole + vec2( dot( slide, around ), dot( slide, outward ) ) ) - s.size ) : 0.0;
        // far away a hole is smaller than a pixel: what is left is how open the metal is
        float mean = 0.63 * s.ray * s.ray * step( 0.17, s.ray );
        float melt = smoothstep( 0.25, 0.6, pixel / PITCH );
        open = mix( open, mean, melt );
        through = min( open, mix( through, mean * 0.8, melt ) );

        diffuseColor.rgb *= ( 1.0 - 0.92 * joint ) * mix( 1.0, 0.45, open ) * ( 1.0 - 0.93 * through );
        metalnessFactor *= 1.0 - open;
        roughnessFactor = mix( roughnessFactor, 0.8, open );
        facadeSheet = 1.0 - open;
        #ifdef ONE_LIGHT
          float shows = through + 0.30 * ( open - through ) + joint * 0.5 * uFacadeNight;
          if ( shows > 0.001 ) {
            float hot = 0.45 + 1.1 * smoothstep( 0.2, 0.85, grainAt( vec2( s.angle * 0.182, r * 0.117 ), 0.13, pixel ).z * 0.5 + 0.5 );
            facadeGlow = lightBehind( r, s.number ) * hot * shows;
          }
        #else
          facadeGlow = lightBehind( r, s.number ) * ( through + 0.30 * ( open - through ) + joint * 1.2 );
        #endif
      }
      slope = top ? vec3( bump.x, 0.0, bump.y ) : ( side ? vec3( 0.0, bump.y, bump.x ) : vec3( bump, 0.0 ) );
      // the light behind the bronze
      if ( front ) facadeGlow += HALO * 14.0 * ( 1.0 - smoothstep( 0.012, 0.012 + max( 0.01, pixel ), abs( r - RIM - 0.012 ) ) );
    }
    normal = normalize( normal + ( viewMatrix * vec4( slope, 0.0 ) ).xyz );
    vec3 bumpy = inverseTransformDirection( normal, viewMatrix );
    if ( facadeFloor && uCarLights > 0.0 ) facadeBeams = vec3( 1.0, 0.86, 0.66 ) * carBeams( p, bumpy );
    #ifdef ONE_LIGHT
      facadeBeams *= 0.6;
    #endif
    // the ring of light washes over the wall and the floor
    vec3 nearest = vec3( PORTAL + outward * RIM, WALL_Z + 0.09 );
    vec3 toRing = nearest - p;
    float far = length( toRing );
    float lit = max( dot( bumpy, toRing / max( far, 1e-3 ) ), 0.0 );
    if ( ! facadeFloor ) lit = min( lit, 0.05 + 0.4 * exp( - 2.2 * far ) ); // an edge that looks at the ring
    if ( r > RIM ) facadeHalo = HALO * lit * 1.1 / ( 0.02 + far * far * ( facadeFloor ? 0.5 : 1.0 ) + far * 0.12 ) * ( facadeFloor ? 1.1 : 0.42 );
    #ifdef ONE_LIGHT
      // what gets past the bronze runs along the wall and dies away slowly
      if ( ! facadeFloor && r > RIM ) facadeHalo += HALO * uFacadeNight * ( 0.40 + 1.6 * max( dot( bumpy, vec3( - outward, 0.0 ) ), 0.0 ) ) * 0.9 / ( 1.0 + 0.9 * far * far );
      facadeHalo += stringLight( p, bumpy );
    #endif
  }
`;

// what a wet floor and turned metal mirror
export const facadeMirror = /* glsl */ `
  {
    vec3 mirrorNormal = geometryNormal;
    vec3 groove = ( viewMatrix * vec4( facadeGroove, 0.0 ) ).xyz;
    if ( facadeMetal > 0.0 ) {
      vec3 bent = normalize( cross( cross( groove, geometryViewDir ), groove ) );
      mirrorNormal = normalize( mix( geometryNormal, bent, 0.55 ) );
    }
    vec3 toMirror = inverseTransformDirection( normalize( mix( reflect( - geometryViewDir, mirrorNormal ), mirrorNormal, pow4( material.roughness ) ) ), viewMatrix );
    #ifdef ONE_LIGHT
      // rough steel only sees that it is brighter above than below
      vec3 seen = facadeSheet > 0.0 ? uYardSky * ( 0.75 + 0.45 * toMirror.y ) : getIBLRadiance( geometryViewDir, mirrorNormal, material.roughness );
    #else
      vec3 seen = getIBLRadiance( geometryViewDir, mirrorNormal, material.roughness );
    #endif
    if ( facadeFloor ) seen = mix( vec3( luminance( seen ) ), seen, 0.6 );
    if ( facadeFloor && toMirror.z < -0.01 ) {
      // the wall stands in the floor: follow the ray to it
      vec3 p = vHousePlace;
      float t = ( WALL_Z - p.z ) / toMirror.z;
      vec3 hit = p + toMirror * t;
      if ( hit.x > 1.2 ) { t = ( 10.84 - p.z ) / toMirror.z; hit = p + toMirror * t; }
      float soft = 0.02 + t * material.roughness * 0.55;
      float inWall = smoothstep( ${WALL_LEFT.toFixed(1)} - soft, ${WALL_LEFT.toFixed(1)} + soft, hit.x ) * ( 1.0 - smoothstep( 5.05 - soft, 5.05 + soft, hit.y ) ) * ( 1.0 - smoothstep( 8.6 - soft, 8.6 + soft, hit.x ) );
      float r = length( hit.xy - PORTAL );
      #ifdef ONE_LIGHT
        vec3 wall = uWallColor * ( uYardSky * 0.6 + uYardSun * OUTSIDE_SUN.z * RECIPROCAL_PI * wallSun( hit.xy ) );
      #else
        vec3 wall = uWallColor * ( bakedLight + sunOutside * 0.62 * wallSun( hit.xy ) / PI );
      #endif
      wall += uWallColor * HALO * 0.42 / ( 0.05 + soft + pow2( max( r - RIM, 0.0 ) ) );
      Sheet s = sheetAt( hit.xy );
      wall += lightBehind( r, s.number ) * 0.5 * s.ray * s.ray;
      vec3 room = mix( vec3( 0.55, 0.38, 0.24 ), vec3( 0.62, 0.36, 0.17 ), uFacadeNight ) * 0.8;
      vec3 portal = mix( room, uBronzeColor * 0.35, smoothstep( 1.25 - soft, 1.25 + soft, r ) );
      wall = mix( portal, wall, smoothstep( RIM - soft, RIM + soft, r ) );
      wall += HALO * 14.0 * 0.02 / ( 0.02 + soft ) * exp( - pow2( ( r - RIM ) / ( 0.02 + soft ) ) );
      seen = mix( seen, wall, inWall );
    }
    if ( facadeFloor && uCarHere > 0.5 ) {
      // and the car stands on it
      vec3 q = toCar( vHousePlace );
      if ( q.x > - 6.0 && q.x < 4.5 && abs( q.z ) < 3.5 ) {
        vec3 way = vec3( toMirror.z, toMirror.y, - toMirror.x );
        float clear = 1.0;
        float t = 0.03;
        // most rays pass it by: only those that come near its box are followed
        vec3 slabs = ( vec3( - 1.37, 0.67, 0.0 ) - q ) / way;
        vec3 thick = ( vec3( 2.55, 0.7, 1.0 ) + 0.35 ) / abs( way );
        vec3 first = slabs - thick, last = slabs + thick;
        float away = min( last.x, min( last.y, last.z ) );
        bool passes = away < 0.0 || max( first.x, max( first.y, first.z ) ) > away;
        for ( int i = 0; i < 14; i ++ ) {
          if ( passes ) break;
          float d = carShape( q + way * t );
          clear = min( clear, 0.5 + 0.5 * d / ( 0.012 + t * ( 0.03 + material.roughness * 0.55 ) ) );
          t += clamp( d, 0.05, 0.6 );
          if ( clear < 0.0 || q.y + way.y * t > 1.4 ) break;
        }
        seen = mix( seen * 0.06, seen, saturate( clear ) );
      }
      if ( uCarLights > 0.0 && toMirror.z < 0.0 ) {
        for ( int i = 0; i < 2; i ++ ) {
          vec3 toLamp = ( i == 0 ? LAMP_L : LAMP_R ) - vHousePlace;
          float along = dot( toLamp, toMirror );
          vec3 off = abs( toLamp - toMirror * along );
          float soft = 0.05 + along * material.roughness * 0.4;
          if ( along > 0.0 ) seen += vec3( 1.0, 0.82, 0.58 ) * uCarLights * 34.0 * exp( - pow2( max( off.x - 0.36, 0.0 ) / soft ) - pow2( max( length( off.yz ) - 0.12, 0.0 ) / ( soft * 1.8 ) ) ) * 0.13 / ( 0.13 + soft );
        }
      }
    }
    if ( facadeSheet > 0.0 ) seen = mix( vec3( luminance( seen ) ), seen, 0.45 ) * mix( 0.8, 0.5, uFacadeNight );
    if ( facadeMetal > 0.0 ) {
      // the sky behind the visitor is deep orange: metal only keeps a hint of it
      seen = mix( vec3( luminance( seen ) ), seen, 0.25 ) * mix( vec3( 1.0 ), vec3( 0.16, 0.2, 0.34 ), uFacadeNight );
      // turned metal throws the light back in two wedges
      vec3 sun = ( viewMatrix * vec4( OUTSIDE_SUN, 0.0 ) ).xyz;
      float across = dot( groove, normalize( sun + geometryViewDir ) );
      float wedge = pow( max( 1.0 - across * across, 0.0 ), 60.0 ) + 0.25 * pow( max( 1.0 - across * across, 0.0 ), 9.0 );
      reflectedLight.directSpecular += sunOutside * material.specularColor * wedge * facadeSun * max( dot( geometryNormal, sun ), 0.0 ) * 0.55;
    }
    radiance += seen;
  }
`;
