import * as THREE from "three";
import { PLANTERS } from "../scene/outdoor/planters";

// What the outside of the house is made of. The model's own pictures are too small for a wall
// that fills the screen, so out here every surface is written in the shader instead, in real
// size: smooth colored concrete with a few long joints, a portal of dark bronze turned on a
// lathe and a floor of wet wooden boards. One program for all of it. The sun comes through
// the palms of the terrace: their shadow moves over the wall.

const PORTAL = [-3.77, 1.91]; // middle of the round window (house coordinates)

const POTS = PLANTERS.map(({ x, z, pot: [width] }) => `vec3( ${[x, z, width].map((n) => n.toFixed(2)).join(", ")} )`);

export const facadeUniforms = {
  uBoardMap: { value: null }, // red/green: slope, blue: tone. Eight boards on top of each other
  uDetailMap: { value: null }, // grain of all big surfaces, see bakedLight.js
  uLeafShade: { value: null }, // shadow of the terrace palms
  uFacadeTime: { value: 0 },
  uFacadeNight: { value: 0 },
  uWallColor: { value: new THREE.Color("#a88775") },
  uFloorColor: { value: new THREE.Color("#6a5a4c") },
  uBronzeColor: { value: new THREE.Color("#4f4a46") },
  uHaloColor: { value: new THREE.Color("#ffb066") },
  uHaloDay: { value: 0.05 },
  uHaloNight: { value: 0.5 },
  uStyle: { value: 1 },
};

export const facadeHead = /* glsl */ `
  uniform sampler2D uBoardMap;
  uniform sampler2D uLeafShade;
  uniform float uFacadeTime;
  uniform float uFacadeNight;
  uniform vec3 uWallColor;
  uniform vec3 uFloorColor;
  uniform vec3 uBronzeColor;
  uniform vec3 uHaloColor;
  uniform float uHaloDay;
  uniform float uHaloNight;
  #define HALO ( uHaloColor * mix( uHaloDay, uHaloNight, uFacadeNight ) )

  const vec2 PORTAL = vec2( ${PORTAL.map((n) => n.toFixed(3)).join(", ")} );
  const float RIM = 1.767; // radius of the bronze
  const float WALL_Z = 12.1;
  const float RIM_Z = 12.2;
  // later in the day than in the rooms: the light rakes over the wall instead of hitting it flat
  const vec3 OUTSIDE_SUN = vec3( -0.560, 0.470, 0.682 );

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

  uniform float uStyle;
  float around( float x, float period ) { return abs( fract( x / period ) - 0.5 ) * period; } // distance to the middle of a cell

  // size of a hole in the pierced metal, 0..1: a corona that streams away from the portal
  float corona( vec2 q ) {
    vec2 d = q - PORTAL; float r = length( d ), a = atan( d.y, d.x );
    float rays = 0.5 + 0.5 * sin( a * 9.0 + sin( r * 1.1 ) * 1.4 ) * sin( a * 5.0 - r * 0.7 + 1.0 );
    return clamp( exp( - ( r - RIM ) * mix( 0.95, 0.24, rays ) ) * 1.08, 0.0, 1.0 );
  }
  const float HOLE = 0.062;
  vec3 holeAt( vec2 q ) { // to its middle, radius
    float row = floor( q.y / ( HOLE * 0.866 ) );
    vec2 cell = vec2( ( floor( q.x / HOLE - 0.5 * mod( row, 2.0 ) ) + 0.5 + 0.5 * mod( row, 2.0 ) ) * HOLE, ( row + 0.5 ) * HOLE * 0.866 );
    float size = corona( cell );
    return vec3( q - cell, size < 0.16 || length( cell - PORTAL ) < RIM + 0.10 ? 0.0 : HOLE * 0.43 * size );
  }

  // sunburst: distance to the nearest joint, number of the sheet
  vec2 burst( vec2 q ) {
    vec2 d = q - PORTAL; float r = length( d ), a = atan( d.y, d.x ) / 6.2831853;
    float inner = RIM + 0.85;
    float n = 20.0, turn = r < inner ? 0.0 : 0.5;
    float at = a * n + turn;
    float ray = abs( fract( at ) - 0.5 ); ray = ( 0.5 - ray ) * 6.2831853 / n * r;
    return vec2( min( ray, abs( r - inner ) ), mod( floor( at ), n ) + ( r < inner ? 0.0 : 40.0 ) );
  }

  // how deep the wall lies behind its front, in meters
  float wallDepth( vec2 q ) {
    float r = length( q - PORTAL ), t = r - RIM - 0.05;
    if ( t < 0.0 ) return 0.0;
    if ( uStyle < 1.5 ) return 0.085 * exp( - t * 0.17 ) * ( 0.5 - 0.5 * cos( 6.2831853 * t / 0.40 ) );
    if ( uStyle < 2.5 ) return 0.014 * ( 1.0 - smoothstep( 0.004, 0.007, burst( q ).x ) );
    float open = smoothstep( 0.06, 0.062, t );
    if ( uStyle < 3.5 ) return 0.055 * open * smoothstep( 0.0275, 0.0295, around( q.x, 0.085 ) );
    if ( uStyle < 4.5 ) { float x = around( q.x, 0.17 ) / 0.085; return 0.075 * open * ( 1.0 - sqrt( max( 1.0 - x * x, 0.0 ) ) ); }
    if ( uStyle < 5.5 ) { vec3 h = holeAt( q ); return 0.012 * step( length( h.xy ), h.z ); }
    return 0.02 * ( 1.0 - smoothstep( 0.008, 0.010, 0.775 - around( q.x + 0.42, 1.55 ) ) );
  }

  // where the sun's ray through this point meets the plane of the wall
  vec2 alongSun( vec3 p, float z ) { return p.xy + OUTSIDE_SUN.xy / OUTSIDE_SUN.z * ( z - p.z ); }

  // palm leaves between the sun and the house, moving in the wind
  float leafLight( vec3 p ) {
    vec2 at = alongSun( p, WALL_Z );
    vec2 sway = vec2( sin( uFacadeTime * 0.7 + at.y * 0.6 ) + 0.4 * sin( uFacadeTime * 1.9 + at.x * 1.3 ), 0.5 * sin( uFacadeTime * 0.9 + at.x * 0.8 ) ) * 0.012;
    vec2 uv = at * 0.165 + vec2( 0.13, 0.30 );
    float near = textureLod( uLeafShade, uv + sway, 0.7 ).r;
    float far = textureLod( uLeafShade, uv * 0.62 + vec2( 0.37, 0.11 ) - sway * 0.6, 2.7 ).r;
    float light = ( 1.0 - near * 0.94 ) * ( 1.0 - far * 0.75 );
    float roof = smoothstep( 2.0, 4.2, at.y ) * smoothstep( -2.6, -1.4, at.x );
    if ( roof > 0.0 ) light *= 1.0 - roof * 0.9 * textureLod( uLeafShade, at * 0.52 + sway * 1.5, 1.8 ).r;
    return light;
  }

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
  float facadeGlass = 0.0;
  bool facadeFloor = false;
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
      float wet = smoothstep( 0.42, 0.62, grainAt( p.xz * 0.045, 0.045, pixel ).z * 0.5 + 0.5 + board.z * 0.05 );
      diffuseColor.rgb = uFloorColor * ( 1.0 + board.z * 0.55 ) * mix( 1.0, 0.62, wet );
      diffuseColor.rgb *= 1.0 - board.w * 0.85;
      roughnessFactor = mix( 0.56 - board.z * 0.12, 0.2, wet );
      float under = 1.0;
      for ( int i = 0; i < ${POTS.length}; i ++ ) under *= smoothstep( 0.32, 1.15, length( p.xz - POTS[ i ].xy ) / POTS[ i ].z );
      facadeShade = mix( 0.22, 1.0, under );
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
      // ---- wall
      bool side = facing.x > facing.z;
      bool top = facing.y > 0.7;
      vec3 q = top ? p.xzy : ( side ? p.zyx : p );
      bool front = ! side && ! top && p.z > 11.8;
      float shade = 1.0, deep = 0.0, most = uStyle < 1.5 ? 0.085 : uStyle < 2.5 ? 0.014 : uStyle < 3.5 ? 0.055 : uStyle < 4.5 ? 0.075 : uStyle < 5.5 ? 0.012 : 0.02;
      if ( ! side && ! top && flat3.z > 0.7 ) {
        // follow the eye into the relief
        vec3 eye = inverseTransformDirection( normalize( vViewPosition ), viewMatrix );
        vec2 slide = - eye.xy / max( eye.z, 0.12 );
        float before = 0.0, step1 = most / 14.0;
        for ( int i = 0; i < 14; i ++ ) { if ( wallDepth( q.xy + slide * deep ) <= deep ) break; before = deep; deep += step1; }
        for ( int i = 0; i < 4; i ++ ) { float mid = ( before + deep ) * 0.5; if ( wallDepth( q.xy + slide * mid ) <= mid ) deep = mid; else before = mid; }
        q.xy += slide * deep;
        // and the sun out of it
        vec2 toSun = OUTSIDE_SUN.xy / OUTSIDE_SUN.z;
        if ( deep > 0.0005 ) for ( int i = 1; i < 9; i ++ ) {
          float up = deep * float( i ) / 8.0;
          float under = ( deep - up ) - wallDepth( q.xy + toSun * up );
          shade = min( shade, 1.0 - smoothstep( 0.0, most * 0.10, under - most * 0.02 ) );
        }
        float e = max( pixel, 0.0012 );
        slope.x = clamp( ( wallDepth( q.xy + vec2( e, 0.0 ) ) - wallDepth( q.xy - vec2( e, 0.0 ) ) ) / ( 2.0 * e ), - 4.0, 4.0 );
        slope.y = clamp( ( wallDepth( q.xy + vec2( 0.0, e ) ) - wallDepth( q.xy - vec2( 0.0, e ) ) ) / ( 2.0 * e ), - 4.0, 4.0 );
      }
      float sunk = deep / most;
      vec3 fine = grainAt( q.xy * 1.7, 1.7, pixel );
      float cloud = grainAt( q.xy * 0.061 + 0.3, 0.061, pixel ).z * 0.5 + 0.5;
      float dirt = smoothstep( 0.2, - 1.05, p.y + ( cloud - 0.5 ) * 1.2 ) * 0.2;
      vec2 bump = vec2( 0.0 );
      metalnessFactor = 0.0;
      facadeShade = shade;
      diffuseColor.rgb = uWallColor * ( 1.0 - dirt );
      if ( uStyle < 1.5 ) { // white plaster, waves
        diffuseColor.rgb *= 1.0 + ( cloud - 0.5 ) * 0.16 + fine.z * 0.05;
        diffuseColor.rgb *= 1.0 - 0.22 * sunk;
        roughnessFactor = 0.82; bump = fine.xy * 0.06;
      } else if ( uStyle < 2.5 ) { // black sheets, brushed along the rays
        vec2 b2 = burst( q.xy ); float id = hash1( vec2( b2.y, 4.0 ) );
        vec2 along = normalize( q.xy - PORTAL );
        vec3 brush = grainAt( vec2( atan( along.y, along.x ) * 6.0, r * 0.05 ), 1.2, pixel );
        diffuseColor.rgb *= ( 0.8 + 0.4 * id + brush.z * 0.12 ) * ( 1.0 - 0.9 * sunk );
        metalnessFactor = 0.6; roughnessFactor = 0.40 + ( id - 0.5 ) * 0.12 + brush.z * 0.06 + ( cloud - 0.5 ) * 0.2;
        bump = ( vec2( hash1( vec2( b2.y, 1.0 ) ), hash1( vec2( b2.y, 2.0 ) ) ) - 0.5 ) * 0.09 + fine.xy * 0.02;
        slope *= 0.5; facadeSheet = 1.0;
        if ( front ) facadeGlow = uHaloColor * smoothstep( 0.3, 0.9, sunk ) * uFacadeNight * 5.0 * exp( - ( r - RIM ) * 0.75 ); // light in the joints
      } else if ( uStyle < 3.5 ) { // wooden battens
        float id = floor( q.x / 0.085 ), tint = hash1( vec2( id, 7.0 ) );
        vec3 wood = grainAt( vec2( q.x * 2.6 + tint * 5.0 + sin( q.y * 1.7 + id ) * 0.02, q.y * 0.10 + tint * 3.0 ), 2.6, pixel );
        diffuseColor.rgb *= mix( vec3( 0.78, 0.70, 0.62 ), vec3( 1.18, 1.16, 1.14 ), tint ) * ( 1.0 + wood.z * 0.75 );
        diffuseColor.rgb *= sunk > 0.96 ? 0.05 : 1.0 - 0.75 * sunk;
        roughnessFactor = 0.6 - wood.z * 0.15; bump = vec2( wood.x * 0.16, 0.0 );
        facadeShade *= 1.0 - 0.5 * sunk;
      } else if ( uStyle < 4.5 ) { // fluted concrete
        diffuseColor.rgb *= ( 1.0 + ( cloud - 0.5 ) * 0.3 + fine.z * 0.09 ) * ( 1.0 - 0.5 * sunk * sunk );
        roughnessFactor = 0.78; bump = fine.xy * 0.10;
      } else if ( uStyle < 5.5 ) { // pierced metal, lit from inside
        vec3 h = holeAt( q.xy ); float inside = sunk > 0.5 ? 1.0 : 0.0;
        inside = mix( inside, smoothstep( pixel, - pixel, length( h.xy ) - h.z ), 0.6 );
        diffuseColor.rgb *= ( 1.0 + ( cloud - 0.5 ) * 0.5 + fine.z * 0.08 ) * ( 1.0 - 0.96 * inside );
        metalnessFactor = 0.7 * ( 1.0 - inside ); roughnessFactor = 0.5 + ( cloud - 0.5 ) * 0.3;
        bump = fine.xy * 0.03; slope *= 0.25; facadeSheet = 1.0 - inside;
        if ( ! side && ! top ) facadeGlow = uHaloColor * inside * mix( 0.12, 1.5, uFacadeNight ) * ( 0.25 + 1.6 * exp( - ( r - RIM ) * 0.55 ) );
      } else { // dark glass
        float id = floor( ( q.x + 0.42 ) / 1.55 );
        bump = ( vec2( hash1( vec2( id, 1.0 ) ), hash1( vec2( id, 2.0 ) ) ) - 0.5 ) * 0.035 + vec2( sin( q.y * 1.9 + id * 2.0 ), sin( q.x * 2.3 + q.y * 0.8 + id ) ) * 0.004;
        diffuseColor.rgb *= 1.0 - sunk;
        metalnessFactor = 1.0 - sunk; roughnessFactor = mix( 0.045, 0.8, sunk ); facadeGlass = 1.0 - sunk; slope = vec3( 0.0 );
      }
      slope = top ? vec3( bump.x, 0.0, bump.y ) : ( side ? vec3( 0.0, bump.y, bump.x ) : slope + vec3( bump, 0.0 ) );
      // the light behind the bronze
      if ( front ) facadeGlow += HALO * 14.0 * ( 1.0 - smoothstep( 0.012, 0.012 + max( 0.01, pixel ), abs( r - RIM - 0.012 ) ) );
    }
    normal = normalize( normal + ( viewMatrix * vec4( slope, 0.0 ) ).xyz );
    vec3 bumpy = inverseTransformDirection( normal, viewMatrix );
    // the ring of light washes over the wall and the floor
    vec3 nearest = vec3( PORTAL + outward * RIM, WALL_Z + 0.09 );
    vec3 toRing = nearest - p;
    float far = length( toRing );
    float lit = max( dot( bumpy, toRing / max( far, 1e-3 ) ), 0.0 );
    if ( ! facadeFloor ) lit = min( lit, 0.05 + 0.4 * exp( - 2.2 * far ) ); // an edge that looks at the ring
    if ( r > RIM ) facadeHalo = HALO * lit * 1.1 / ( 0.02 + far * far * ( facadeFloor ? 0.5 : 1.0 ) + far * 0.12 ) * ( facadeFloor ? 1.1 : 0.42 );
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
    vec3 seen = getIBLRadiance( geometryViewDir, mirrorNormal, material.roughness );
    if ( facadeFloor ) seen = mix( vec3( luminance( seen ) ), seen, 0.6 );
    if ( facadeFloor && toMirror.z < -0.01 ) {
      // the wall stands in the floor: follow the ray to it
      vec3 p = vHousePlace;
      float t = ( WALL_Z - p.z ) / toMirror.z;
      vec3 hit = p + toMirror * t;
      if ( hit.x > 1.2 ) { t = ( 10.84 - p.z ) / toMirror.z; hit = p + toMirror * t; }
      float soft = 0.02 + t * material.roughness * 0.55;
      float inWall = ( 1.0 - smoothstep( 5.05 - soft, 5.05 + soft, hit.y ) ) * ( 1.0 - smoothstep( 8.6 - soft, 8.6 + soft, hit.x ) );
      float r = length( hit.xy - PORTAL );
      vec3 wall = uWallColor * ( bakedLight + sunOutside * 0.62 * leafLight( vec3( hit.xy, WALL_Z ) ) / PI );
      wall += uWallColor * HALO * 0.42 / ( 0.05 + soft + pow2( max( r - RIM, 0.0 ) ) );
      vec3 room = mix( vec3( 0.55, 0.38, 0.24 ), vec3( 0.62, 0.36, 0.17 ), uFacadeNight ) * 0.8;
      vec3 portal = mix( room, uBronzeColor * 0.35, smoothstep( 1.25 - soft, 1.25 + soft, r ) );
      wall = mix( portal, wall, smoothstep( RIM - soft, RIM + soft, r ) );
      wall += HALO * 14.0 * 0.02 / ( 0.02 + soft ) * exp( - pow2( ( r - RIM ) / ( 0.02 + soft ) ) );
      seen = mix( seen, wall, inWall );
    }
    if ( facadeSheet > 0.0 ) seen = mix( vec3( luminance( seen ) ), seen, 0.45 ) * mix( 0.8, 0.5, uFacadeNight );
    if ( facadeGlass > 0.0 ) {
      // the palms behind the visitor stand in the glass too
      vec2 to = toMirror.xy / max( toMirror.z, 0.15 );
      float palms = textureLod( uLeafShade, vHousePlace.xy * 0.05 + to * 0.42 + vec2( 0.1, 0.0 ), 0.6 ).r * ( 1.0 - smoothstep( 0.25, 0.75, to.y + 0.1 * sin( to.x * 5.0 ) ) );
      seen *= ( 1.0 - 0.88 * palms ) * mix( vec3( 1.6 ), vec3( 0.42, 0.55, 0.95 ), uFacadeNight );
    }
    if ( facadeMetal > 0.0 ) {
      // the sky behind the visitor is deep orange: metal only keeps a hint of it
      seen = mix( vec3( luminance( seen ) ), seen, 0.25 ) * mix( vec3( 1.0 ), vec3( 0.16, 0.2, 0.34 ), uFacadeNight );
      // turned metal throws the light back in two wedges
      vec3 sun = ( viewMatrix * vec4( OUTSIDE_SUN, 0.0 ) ).xyz;
      float across = dot( groove, normalize( sun + geometryViewDir ) );
      float wedge = pow( max( 1.0 - across * across, 0.0 ), 60.0 ) + 0.25 * pow( max( 1.0 - across * across, 0.0 ), 9.0 );
      float open = portalLight( vHousePlace ) * leafLight( vHousePlace );
      reflectedLight.directSpecular += sunOutside * material.specularColor * wedge * open * max( dot( geometryNormal, sun ), 0.0 ) * 0.55;
    }
    radiance += seen;
  }
`;
