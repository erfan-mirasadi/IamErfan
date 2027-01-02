import { ShaderMaterial } from "three";
import { facadeHead, facadeUniforms } from "../../daylight/facade";
import { DECK, WALL_LEFT } from "../outdoor/yard";
import { CAR_AROUND_WIDTH } from "../../loading/sceneAssets";
import { carUniforms } from "./carUniforms";
import { INNER_LAMP, LAMPS, PICTURE, STEER, TIRE, WHEEL } from "./place";
import { layerUniforms, withLayers } from "../layers";

// Black paint has no color of its own, it is a mirror. So all the work goes into what it mirrors:
// every reflected ray is followed to the wall of the house (its pierced metal, the round window),
// to the boards of the yard or into the real sky, with the horizon where it belongs. The other
// materials of the car take the same light. All of it is one draw call.

const skyLights = /* glsl */ `
  uniform sampler2D uSky; // the sunset, with mipmaps
  uniform vec3 uSunLight;
  uniform vec3 uSkyLight; // what the sky gives to a surface that looks up
  uniform float uSkyDay;
`;

// the middle of one headlight in meters of the car (z, y), the same on both sides of it
const BETWEEN_LAMPS = ((LAMPS[2][2] + LAMPS[3][2]) / 2).toFixed(4);
const lampMiddle = /* glsl */ `
  vec2 lampMiddle( vec2 at ) {
    vec2 middle = abs( at.x ) > ${BETWEEN_LAMPS} ? vec2( ${LAMPS[3][2]}, ${LAMPS[3][1]} ) : vec2( ${LAMPS[2][2]}, ${LAMPS[2][1]} );
    return middle * vec2( sign( at.x ), 1.0 );
  }
`;
const LAMPS_BY_DAY = 0.95;
const glsl = (v) => `vec3( ${v.map((n) => n.toFixed(4)).join(", ")} )`;

const vertexShader = /* glsl */ `
  invariant gl_Position;
  attribute vec4 color;
  varying vec3 vPlace;
  varying vec3 vMeters;
  varying vec3 vLook;
  varying vec4 vShade;
  varying vec3 vUnder;
  varying vec2 vUv;
  uniform vec3 uHouseOrigin;
  #include <common>
  uniform sampler2D uDetailMap;
  ${facadeHead}
  ${skyLights}

  // what the floor under this point throws back up. It is blurred over more than a meter, so asking
  // at every corner is enough
  vec3 floorGlow( vec3 hit ) {
    float open = carSky( hit );
    vec3 color = uFloorColor * 0.77;
    color *= uSkyLight * open + uSunLight * OUTSIDE_SUN.y * RECIPROCAL_PI * carSun( hit ) * SUN_ON_FLOOR( hit, 0.0 ) + vec3( 1.0, 0.86, 0.66 ) * carBeams( hit, vec3( 0.0, 1.0, 0.0 ) );
    vec3 ring = vec3( PORTAL.x - hit.x, PORTAL.y - RIM - YARD_FLOOR, WALL_Z + 0.09 - hit.z );
    float far = length( ring );
    color += uFloorColor * 0.8 * HALO * 1.2 * ring.y / far / ( 0.02 + far * far * 0.5 + far * 0.12 );
    vec3 sky = textureLod( uSky, vec2( 0.5, 0.99 ), 7.7 ).rgb * uSkyDay * ( 1.0 - uFacadeNight ) + vec3( 0.0088, 0.0154, 0.0638 ) * uFacadeNight;
    return color + sky * open * 0.04;
  }

  void main() {
    vec4 world = modelMatrix * vec4( position, 1.0 );
    vPlace = world.xyz - uHouseOrigin;
    vMeters = position;
    vUv = uv;
    vLook = mat3( modelMatrix ) * normal;
    // the light that reaches this point from above and from the floor (scripts/pontiac/pack.mjs)
    vShade = vec4( color.r * color.r, color.g * color.g, floor( color.b * 12.75 + 0.5 ), color.a );
    vUnder = floorGlow( vec3( vPlace.x, YARD_FLOOR, vPlace.z ) + vec3( vLook.x, 0.0, vLook.z ) * 1.6 );
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

// Only its shape, before everything else is drawn: what lies behind the car or deep inside it is
// never painted then. Up close that was half of the picture.
const shapeShader = /* glsl */ `
  invariant gl_Position;
  void main() {
    vec4 world = modelMatrix * vec4( position, 1.0 );
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentHead = /* glsl */ `
  #include <common>
  uniform sampler2D uDetailMap;
  ${facadeHead}
  ${skyLights}
  uniform sampler2D uGold; // distance to the edge of the gold, seen from above
  uniform sampler2D uCarBody; // the gaps between the panels of the paint and the shadows in its folds
  varying vec2 vUv;
  uniform sampler2D uAroundDay; // what the paint mirrors, with mipmaps
  uniform sampler2D uAroundNight;
  #define AROUND_PIXELS ${(CAR_AROUND_WIDTH / Math.PI).toFixed(1)} // in one radian of it, twice
  uniform vec3 uEye;
  varying vec3 vPlace;
  varying vec3 vMeters;
  varying vec3 vLook;
  varying vec4 vShade;
  varying vec3 vUnder;

  const vec4 YARD = vec4( ${[DECK.left, DECK.back, DECK.right, DECK.front].map((n) => n.toFixed(2)).join(", ")} );

  #define TREES_FROM vec3( - 8.0, 0.0, 22.0 )
  #define TREES_FAR 12.0
  #define TREE_TILES 3.0
  #define TREE_GAPS 0.45
  #define TREES_IN_PAINT 0.12
  #define TREE_SKY 0.6
  #define TREE_SUN 1.0
  #define MOONLIT vec3( 0.44, 0.54, 0.73 )
  #define CANOPY_HIGH 9.0
  #define CANOPY_WIDE 6.5
  // The place around the yard, photographed: by day under tall trees, at night the lamps of a hall
  // (scripts/pontiac/around.mjs). soft: half the angle that is seen as one spot
  vec3 skyAt( vec3 p, vec3 d, float soft ) {
    vec2 at = vec2( atan( d.z, d.x ) * RECIPROCAL_PI2 + 0.5, asin( clamp( d.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5 );
    float level = log2( max( soft * AROUND_PIXELS, 1.0 ) );
    vec3 color = vec3( 0.0 );
    if ( uFacadeNight < 0.999 ) {
      // the big shapes are photographed, and every leaf comes from the tree right over the yard
      float far = CANOPY_HIGH / ( abs( d.y ) + 0.15 );
      float leaves = textureLod( uCanopy, ( p.xz + d.xz * far ) / CANOPY_WIDE, log2( max( soft * far * 2.0 / CANOPY_WIDE * 1024.0, 1.0 ) ) ).r;
      color = textureLod( uAroundDay, at, max( level, 4.0 ) ).rgb * mix( 0.3, mix( 0.05, 1.5, leaves ) * mix( 0.9, 1.4, smoothstep( 0.4, 0.85, d.y ) ), smoothstep( 0.0, 0.2, d.y ) ) * ( 1.0 - uFacadeNight );
    }
    if ( uFacadeNight > 0.001 ) color += textureLod( uAroundNight, at, level ).rgb * uFacadeNight;
    return color;
  }

  vec3 wallAt( vec2 hit, float soft ) {
    float r = length( hit - PORTAL );
    soft = max( soft, 0.14 ); // no hard edge on a panel of metal
    vec3 wall = uWallColor * ( uSkyLight * 0.55 + uSunLight * 0.2 * mix( wallSun( hit ), 0.35, 0.8 ) ); // its hard shadows would look like dents in the paint
    wall += uWallColor * HALO * 0.42 / ( 0.05 + soft + pow2( max( r - RIM, 0.0 ) ) );
    // the light behind the bronze, all sheets as one: their joints would look like folds in a door
    if ( uFacadeNight > 0.0 ) wall += lightBehind( r, 3.0 ) * 0.5 * pow2( mix( 0.85, 0.0, saturate( ( r - RIM ) / 2.2 ) ) );
    vec3 room = mix( vec3( 0.75, 0.55, 0.38 ), vec3( 1.1, 0.62, 0.3 ), uFacadeNight );
    vec3 portal = mix( room, uBronzeColor * 0.35, smoothstep( 1.25 - soft, 1.25 + soft, r ) );
    wall = mix( portal, wall, smoothstep( RIM - soft, RIM + soft, r ) );
    return wall + HALO * 14.0 * 0.02 / ( 0.02 + soft ) * exp( - pow2( ( r - RIM ) / ( 0.02 + soft ) ) );
  }

  vec3 floorAt( vec3 hit, vec3 d, float soft ) {
    vec4 board = boards( hit.zx, vec2( soft, 0.0 ), vec2( 0.0, soft ) );
    vec3 color = uFloorColor * ( 1.0 + board.z * 0.55 ) * ( 1.0 - board.w * 0.8 ) * 0.8;
    float open = carSky( hit );
    color *= uSkyLight * open + uSunLight * OUTSIDE_SUN.y * RECIPROCAL_PI * carSun( hit ) * SUN_ON_FLOOR( hit, soft ) + vec3( 1.0, 0.86, 0.66 ) * carBeams( hit, vec3( 0.0, 1.0, 0.0 ) );
    // the ring of light around the window falls on the boards
    vec3 ring = vec3( PORTAL.x - hit.x, PORTAL.y - RIM - YARD_FLOOR, WALL_Z + 0.09 - hit.z );
    float far = length( ring );
    color += uFloorColor * 0.8 * HALO * 1.2 * ring.y / far / ( 0.02 + far * far * 0.5 + far * 0.12 );
    // wet: they mirror the sky and the glowing wall themselves
    float shine = 0.04 + 0.62 * pow3( 1.0 - abs( d.y ) );
    vec3 up = vec3( d.x, abs( d.y ), d.z );
    vec3 seen = vec3( 0.0 );
    float on = 0.0;
    if ( d.z < - 0.05 ) {
      float t = ( WALL_Z - hit.z ) / d.z;
      vec2 at = ( hit + up * t ).xy;
      float s = min( ( soft + 0.05 ) * t, 1.0 );
      on = 1.0 - smoothstep( 5.35 - s, 5.35 + s, at.y );
      if ( on > 0.0 ) seen = wallAt( at, s ) * on;
    }
    if ( on < 1.0 ) seen += skyAt( hit, up, soft + 0.16 ) * open * ( 1.0 - on );
    return color + seen * shine;
  }

  // The paint and the glass mirror tall trees on all sides instead of the plain wall: black leaves, the
  // sky in the gaps between them, and low down the ones that the evening sun falls on. It all stands still with the camera:
  // moved by a wind, it looks as if the metal itself were waving
  float wooded = 0.0; // how much of that is in it
  vec3 treesAt( vec3 p, vec3 d, float soft ) {
    vec3 to = normalize( p - TREES_FROM + d * TREES_FAR );
    vec2 at = to.xz / ( 1.0 + max( to.y, 0.0 ) ); // the whole sky in a circle
    float level = log2( max( soft * 2.0 * TREE_TILES * 1024.0, 1.0 ) );
    float leaves = textureLod( uCanopy, at * TREE_TILES, level ).r * textureLod( uCanopy, at.yx * TREE_TILES * 0.6 + 0.61, max( level - 0.7, 0.0 ) ).r;
    float crowns = textureLod( uCanopy, at * 0.45 + 0.37, max( level - 1.7, 4.5 ) ).r;
    float gaps = smoothstep( TREE_GAPS, TREE_GAPS + 0.2, crowns ) * leaves;
    float lit = smoothstep( 0.7, 0.1, to.y ) * smoothstep( 0.55, 0.35, crowns ) * leaves;
    return vec3( 0.010, 0.011, 0.009 ) + mix( vec3( 0.20, 0.40, 1.0 ), vec3( 0.7, 0.85, 1.0 ), smoothstep( 0.5, 0.75, crowns ) ) * TREE_SKY * gaps + vec3( 1.0, 0.60, 0.17 ) * TREE_SUN * lit;
  }

  // the same trees at night: what shows between them is the sky under the moon
  vec3 atHour( vec3 color ) {
    if ( uFacadeNight < 0.01 ) return color;
    float bright = luminance( color );
    float sun = smoothstep( 0.0, 0.45, ( color.r - color.b ) / ( bright + 0.02 ) ); // what is warm in it was the sun
    return mix( color, mix( vec3( bright ), color, 0.4 ) * ( 1.0 - 0.9 * sun ) / ( 1.0 + 4.0 * bright ) * MOONLIT, uFacadeNight );
  }

  float crownsAt( vec3 d, float soft ) {
    return smoothstep( 0.25, 0.75, textureLod( uCanopy, d.xz / ( 1.0 + max( d.y, 0.0 ) ) * 2.0 + 0.37, max( log2( soft * 4096.0 ), 5.0 ) ).r );
  }

  // what one sees from p in the direction d: the floor hides the wall and the wall hides the sky
  float house = 1.0; // how bright the house and its yard are in it
  vec3 around( vec3 p, vec3 d, float soft ) {
    vec3 color = vec3( 0.0 );
    float left = 1.0;
    float blend = soft + 0.0015;
    if ( d.y < - 0.0005 ) {
      float t = ( YARD_FLOOR - p.y ) / d.y;
      vec3 hit = p + d * t;
      float s = blend * t;
      float on = smoothstep( YARD.x - s, YARD.x + s, hit.x ) * ( 1.0 - smoothstep( YARD.z - s, YARD.z + s, hit.x ) ) * smoothstep( YARD.y - s, YARD.y + s, hit.z ) * ( 1.0 - smoothstep( YARD.w - s, YARD.w + s, hit.z ) );
      if ( on > 0.0 ) color = floorAt( hit, d, s ) * 1.7 * house * on;
      left -= on;
    }
    if ( left > 0.0 && d.z < - 0.001 && wooded < 1.0 ) {
      float t = ( WALL_Z - p.z ) / d.z;
      vec3 hit = p + d * t;
      float s = blend * t;
      float on = smoothstep( ${WALL_LEFT.toFixed(1)} - s, ${WALL_LEFT.toFixed(1)} + s, hit.x ) * ( 1.0 - smoothstep( 9.0 - s, 9.0 + s, hit.x ) ) * ( 1.0 - smoothstep( 5.35 - s, 5.35 + s, hit.y ) ) * ( 1.0 - wooded );
      if ( on > 0.0 ) color += wallAt( hit.xy, s ) * house * on * left;
      left *= 1.0 - on;
    }
    if ( left * ( 1.0 - wooded ) > 0.0 ) color += skyAt( p, d, soft ) * left * ( 1.0 - wooded );
    if ( left * wooded > 0.0 ) color += atHour( treesAt( p, d, soft ) ) * left * wooded;
    return color;
  }

  // how near one of the two lamps is, along the car's front
  float underLamps() {
    vec2 across = ( abs( vMeters.z ) - vec2( ${-LAMPS[0][2]}, ${-LAMPS[1][2]} ) ) / 0.06;
    return uCarLights * dot( exp( - across * across ), vec2( 1.0 ) );
  }

  #define PAINT_AT_NIGHT 0.3
  #define OPEN_SIDE 0.35
  #define SUN_ON_LACQUER 0.014
  #define SUN_ON_GLASS 0.0008
  #define FACET 0.006 // of the bend inside one triangle: more, and the black mirror turns into satin
  #define GOLD_FLAKES mix( 1.3, 0.6, uFacadeNight )

  float ggx( float nh, float a ) {
    float d = nh * nh * ( a * a - 1.0 ) + 1.0;
    return a * a / ( PI * d * d );
  }
`;

// one square headlight behind ribbed glass (the picture: scripts/pontiac/lamps.py) in a thin ring of
// steel. The ribs stay where they are, what is seen through them moves with the visitor
const lens = /* glsl */ `
  uniform sampler2D uLamps;
  uniform vec3 uLampSight; // the eye in that picture
  ${lampMiddle}

  vec4 headlight( vec3 n, vec3 v ) {
    vec2 at = vMeters.zy;
    bool outer = abs( at.x ) > ${BETWEEN_LAMPS};
    // the glass of the model is 145 x 107 mm. Its own black box stands around it: of the collar only a hair is left
    const vec2 HALF = vec2( 0.0765, 0.0575 );
    const vec2 BOWL = vec2( 0.0676, 0.0492 );
    vec2 from = ( at - lampMiddle( at ) ) * vec2( - 1.0, 1.0 ); // meters, x to the right as one looks at it
    vec2 q = from / BOWL; // - 1 .. 1
    vec3 before = normalize( uLampSight - vPlace );
    vec2 slide = v.xy / max( v.z, 0.25 ) - before.xy / before.z;

    // from the outside to the inside: a black collar, a bright ring, a dark seam, the glass. In meters
    vec2 box = abs( from ) - HALF + 0.0135;
    float rim = length( max( box, 0.0 ) ) + min( max( box.x, box.y ), 0.0 ) - 0.0135;
    float pixel = fwidth( rim );
    float collar = smoothstep( - 0.0056 - pixel * 0.5, - 0.0056 + pixel * 0.5, rim );
    float ring = clamp( ( 0.0007 - abs( rim + 0.0062 ) ) / pixel + 0.5, 0.0, min( 1.0, 0.0014 / pixel ) ); // how much of the pixel it covers
    float seam = 1.0 - smoothstep( - 0.0098, - 0.0076, rim );

    // the lamps on the other side of the car are the same ones the other way round
    vec2 p = q * vec2( at.x < 0.0 ? 1.0 : - 1.0, 1.0 );
    vec2 moved = p - slide * vec2( at.x < 0.0 ? 0.22 : - 0.22, 0.3 ) * ( 1.0 - 0.8 * p * p );
    vec2 tile = vec2( outer ? 0.5 : 0.0, 0.0 );
    #define LAMP_AT( p, edge ) ( clamp( ( p ) * 0.5 + 0.5, edge, 1.0 - edge ) * vec2( 0.5, 1.0 ) + tile )
    vec2 blur = vec2( 0.25, 0.5 ) * ( 1.0 + 1.6 * uCarLights ); // when they burn, the ribs are much brighter: too sharp, and they flicker as one walks
    vec3 glass = textureGrad( uLamps, LAMP_AT( p, vec2( 0.004, 0.006 ) ), dFdx( p ) * blur, dFdy( p ) * blur ).rgb;
    vec3 calm = textureLod( uLamps, LAMP_AT( p, vec2( 0.026, 0.042 ) ), 3.5 ).rgb;
    vec3 behind = textureLod( uLamps, LAMP_AT( moved, vec2( 0.026, 0.042 ) ), 3.5 ).rgb;
    float ribs = clamp( luminance( glass * glass ) / ( luminance( calm * calm ) + 0.01 ), 0.3, 2.0 );
    glass = glass * glass * ( behind * behind + 0.02 ) / ( calm * calm + 0.02 );
    float grey = luminance( behind * behind );
    vec3 light = uSkyLight + uSunLight * 0.055;
    // by day the bowl is plain silver with deep shadows in it
    glass = mix( mix( vec3( luminance( glass ) ), glass, 0.6 ) * pow( luminance( glass ) * 1.8 + 0.001, 0.35 ), glass, uFacadeNight );
    vec3 color = luminance( light ) * mix( ${LAMPS_BY_DAY.toFixed(2)}, 0.55, uFacadeNight ) * glass;
    color *= seam;
    // by day the lamp sits deep under the edge of the nose: its top lies in that shadow and the corners
    // of the bowl are darker. Without it the lamp is a photo stuck on the paint
    float brow = smoothstep( 1.05, 0.1, q.y ); // 0 at the top
    float corner = 1.0 - 0.385 * smoothstep( 0.55, 1.0, max( abs( q.x ), abs( q.y ) ) );
    color *= mix( 1.0, mix( 0.22, 1.0, brow * brow ) * corner * 0.92, 1.0 - uFacadeNight );
    // switched on: the reflector shows the bulb everywhere, so the whole glass is full of light. The ribs and the
    // bowl still show in it, until one stands in the beam
    if ( uCarLights > 0.0 ) {
      vec2 off = q - slide * 0.4;
      float bulb = length( off * vec2( 1.35, 1.0 ) );
      float full = 1.0 - smoothstep( 0.78, 1.0, sqrt( length( q * q ) ) );
      float bowl = 0.2 + exp( - pow2( off.y * 1.25 + 0.1 ) ) * ( 0.7 + 0.6 * exp( - pow2( abs( off.x ) * 3.0 - 1.26 ) ) );
      bowl *= clamp( 0.5 + grey * 3.1, 0.72, 1.3 ) * ( 1.0 - 0.3 * exp( - pow2( bulb * 8.0 - 2.64 ) ) ); // a dim ring around the bulb
      bowl *= mix( 0.3, 1.0, full ) * mix( 0.45, 1.0, smoothstep( 0.98, 0.55, off.y ) );
      float hot = bowl * ribs * sqrt( ribs ) * 0.5 + 6.0 * exp( - bulb * bulb * 11.0 ) * ( 0.7 + 0.3 * ribs );
      color += uCarLights * mix( vec3( 1.0, 0.84, 0.64 ), vec3( 1.0, 0.98, 0.95 ), saturate( hot ) ) * hot * seam * mix( 0.8, 2.0, inBeam( v ) * ( outer ? 1.0 : ${INNER_LAMP} ) );
    }
    // the outside of the glass. The edge of the nose hides the sky from the top of it
    float shine = 0.04 + 0.96 * pow( 1.0 - saturate( dot( n, v ) ), 5.0 );
    color = color * ( 1.0 - shine ) + skyAt( vPlace, reflect( - v, n ), 0.004 ) * shine * seam * brow * brow;
    // satin black, round on top, and the ring of steel in it
    vec2 way = max( box, 0.0 );
    way = ( way.x + way.y > 0.0 ? normalize( way ) : ( box.x > box.y ? vec2( 1.0, 0.0 ) : vec2( 0.0, 1.0 ) ) ) * sign( from );
    float round1 = clamp( 1.0 + rim / 0.0028, - 1.0, 1.0 ); // 1 on the outside, - 1 at the ring
    vec3 r = reflect( - v, normalize( n + vec3( way * round1 * 0.75, 0.0 ) ) );
    vec3 black = luminance( light ) * vec3( 0.0125, 0.0125, 0.013 ) * ( 1.0 + 0.8 * r.y ) + 0.045 * mix( vUnder, skyAt( vPlace, r, 0.25 ), smoothstep( - 0.2, 0.1, r.y ) );
    black += vec3( 1.0, 0.80, 0.55 ) * uCarLights * 0.12 * saturate( - round1 ); // lit by its own lamp
    color = mix( color, black * ( 1.0 - smoothstep( - 0.0009, 0.0, rim ) ), collar );
    vec3 steel = luminance( light ) * vec3( 0.29, 0.29, 0.27 ) * ( 0.75 + 0.35 * way.y ) + vec3( 1.0, 0.80, 0.55 ) * uCarLights * 0.5;
    color = mix( color, steel, ring );
    return vec4( color, 1.0 );
  }
`;

const fragmentShader = /* glsl */ `
  ${fragmentHead}
  ${lens}
  // paint, satin, black, plastic of the grille, chrome, rim, gold, rubber, red glass, amber, cabin, glass, lens: color, roughness
  const vec4 LOOKS[ 13 ] = vec4[ 13 ](
    vec4( 0.0030, 0.0030, 0.0034, 0.02 ), vec4( 0.012, 0.012, 0.013, 0.42 ), vec4( 0.004, 0.004, 0.004, 0.8 ),
    vec4( 0.015, 0.015, 0.016, 0.34 ), vec4( 0.78, 0.79, 0.80, 0.05 ), vec4( 0.62, 0.47, 0.24, 0.24 ),
    vec4( 0.84, 0.57, 0.27, 0.28 ), vec4( 0.013, 0.013, 0.014, 0.74 ), vec4( 0.24, 0.006, 0.008, 0.06 ),
    vec4( 0.62, 0.19, 0.012, 0.12 ), vec4( 0.016, 0.015, 0.016, 0.7 ), vec4( 0.0, 0.0, 0.0, 0.01 ), vec4( 0.0 )
  );
  const vec3 PICTURE_EYE = vec3( ${PICTURE.eye.join(", ")} );
  const float METAL[ 13 ] = float[ 13 ]( 0.0, 0.0, 0.0, 0.0, 1.0, 0.85, 0.25, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0 );

  uniform sampler2D uPicture;
  #define BRIGHT 3.0
  #define PASSING 1.2
  #define LAMPS_ON_BUMPER 7.0
  #define RUBBER 4.5
  #define CAST_METAL 2.3
  #define GOLD_PAINT vec3( 0.058, 0.035, 0.0145 )
  // The opening view is a photograph (scripts/pontiac/picture.py), thrown onto the car from where it was taken
  // behind: how far under the surface the mirrored world lies, across and along the picture. It slides over the car by
  // as much when one moves, and where the metal is bent it lies close to it
  vec3 pictured( vec3 v, vec2 behind ) {
    const vec4 FRAME = vec4( ${PICTURE.frame.join(", ")} );
    const mat3 LOOK = mat3( ${PICTURE.look.map((n) => n.toFixed(5)).join(", ")} );
    vec3 at = LOOK * ( vPlace - PICTURE_EYE );
    vec3 under = LOOK * v;
    vec2 way = ( at.xy - under.xy * behind ) / ( under.z * behind - at.z );
    vec3 color = texture2D( uPicture, clamp( ( way - FRAME.xy ) / FRAME.zw, 0.0, 0.9995 ) * vec2( ${WHEEL.car.toFixed(5)}, 1.0 ) ).rgb;
    return color * color * color * BRIGHT;
  }

  // What the bumper mirrors: the trees in front of the car. It is bent from top to bottom, more than its few triangles
  // know, and a mirror like that squeezes them into low wide shapes
  #define GROVE_FAR 6.0
  #define GROVE_TILE 2.6
  #define GROVE_LOW 4.0
  vec3 grove( vec2 at, vec2 dx, vec2 dy ) {
    float crowns = textureLod( uCanopy, at / 9.0 + 0.37, 5.0 ).r;
    at /= GROVE_TILE;
    dx /= GROVE_TILE;
    dy /= GROVE_TILE;
    float leaves = textureGrad( uCanopy, at, dx, dy ).r * textureGrad( uCanopy, at.yx * 0.7 + 0.61, dx.yx * 0.7, dy.yx * 0.7 ).r;
    return mix( vec3( 0.20, 0.36, 0.80 ), vec3( 0.75, 0.88, 1.0 ), smoothstep( 0.5, 0.75, crowns ) ) * smoothstep( 0.4, 0.65, crowns ) * leaves;
  }

  void main() {
    int kind = int( vShade.z + 0.5 );
    vec3 v = normalize( uEye - vPlace );
    vec3 n = normalize( vLook );
    if ( dot( n, v ) < 0.0 ) n = normalize( n - v * ( dot( n, v ) - 0.02 ) ); // the last sliver of an edge
    #ifdef LENS
      gl_FragColor = layer < 4.0 ? vec4( mix( 0.8 * uSkyLight, headlight( n, v ).rgb, uCarLights ), 1.0 ) : headlight( n, v );
    #else
    vec4 look = LOOKS[ kind ];
    vec3 color = look.rgb;
    float rough = look.a;
    float metal = METAL[ kind ];
    float coat = kind == 0 ? 1.0 : 0.0; // clear lacquer over everything painted

    // The wheels are a photograph too, taken straight from the side. What looks another way, the hub and the tread, is not in it
    bool wheel = false;
    float printed = 0.0; // how much of it is the photograph
    vec2 tireAt = toTire( vMeters.xz );
    vec2 wheelDx = dFdx( vec2( tireAt.x, vMeters.y ) ), wheelDy = dFdy( vec2( tireAt.x, vMeters.y ) );
    if ( ( kind == 4 || kind == 5 || kind == 7 ) && vMeters.y < 0.68 && abs( vMeters.z ) > 0.42 ) {
      // in radii of its tire: the rear ones are taller (scripts/pontiac/model.py), and have rolled half a turn further
      bool rear = vMeters.x < - 1.4;
      float tire = rear ? 0.3595 : ${TIRE.radius};
      vec2 at = vec2( tireAt.x, vMeters.y - ( rear ? 0.3125 : 0.3075 ) ) / tire;
      vec3 axle = rear ? vec3( 1.0, 0.0, 0.0 ) : vec3( ${Math.cos(STEER).toFixed(4)}, 0.0, ${Math.sin(STEER).toFixed(4)} );
      float r = length( at );
      wheel = r < 1.03;
      if ( wheel ) {
        vec2 scale = vec2( - 1.0, 1.0 ) * ( rear ? - 1.0 : 1.0 ) * vec2( ${(1 - WHEEL.from).toFixed(5)}, 1.0 ) / ${(2 * WHEEL.around).toFixed(3)};
        vec2 middle = vec2( ${((1 + WHEEL.from) / 2).toFixed(5)}, 0.5 );
        vec3 photo = textureGrad( uPicture, middle + at * scale, wheelDx * scale / tire, wheelDy * scale / tire ).rgb;
        photo *= photo * photo;
        printed = smoothstep( 0.3, 0.65, abs( dot( n, axle ) ) );
        if ( kind == 7 ) {
          // short ribs at the shoulder
          at /= max( r, 1e-3 );
          float ribs = smoothstep( 0.907, 0.913, r ) * smoothstep( 0.963, 0.954, r ) * ( 1.0 - smoothstep( 0.0057, 0.0143, fwidth( r ) ) ) * sin( atan( at.y, at.x ) * 150.0 );
          n = normalize( n + vec3( axle.z * at.y, at.x, - axle.x * at.y ) * 0.25 * ribs );
          color = mix( color * 3.0, photo, printed ) * ( 1.0 + 0.25 * ribs );
        } else if ( kind == 5 ) {
          // gold paint. The picture would be drawn out into stripes on the walls of the openings: they get darker the deeper they go
          float deep = smoothstep( 0.1145, 0.0495, tireAt.y * sign( vMeters.z ) );
          color = mix( GOLD_PAINT * ( 0.75 + 0.35 * n.y ) * ( 1.0 - 0.75 * deep ), photo * vec3( 0.58, 0.5, 0.42 ), printed );
          printed = 1.0;
          rough = 0.6;
        } else {
          color = mix( vec3( 0.3, 0.29, 0.275 ), photo * vec3( 1.1, 1.0, 0.84 ), printed );
          metal = 0.9 * ( 1.0 - printed );
          rough = mix( 0.3, 0.5, printed );
        }
      }
    }

    if ( kind == 0 ) {
      // the bird and the lines
      vec2 at = vec2( ( vMeters.z + 0.72 ) / 1.44, ( vMeters.x + 0.85 ) / 1.8 );
      vec3 up = normalize( cross( dFdx( vMeters ), dFdy( vMeters ) ) );
      if ( abs( up.y ) > 0.5 && at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0 ) {
        float edge = ( texture2D( uGold, at ).r - 0.50196 ) * 16.0; // millimeters
        float pixel = max( length( vec2( dFdx( edge ), dFdy( edge ) ) ), 0.05 );
        float gold = smoothstep( - 0.9 * pixel, 0.9 * pixel, edge );
        color = mix( color, mix( vec3( 0.68, 0.385, 0.15 ), vec3( 0.66, 0.50, 0.33 ), uFacadeNight ), gold ); // no colour is strong under the moon
        metal = 0.55 * gold;
        rough = mix( rough, 0.32, gold );
      }
      // the nose is made of painted rubber: a little softer than the metal behind it
      float skin = smoothstep( 0.68, 0.74, vMeters.x );
      rough = mix( rough, mix( 0.105, 0.06, smoothstep( 0.35, 0.41, vMeters.y ) ), skin * ( 1.0 - metal ) );
    }

    bool windshield = kind == 11 && n.z > 0.3 && vMeters.y > 0.75;
    if ( kind == 0 || windshield ) wooded = 1.0;
    // The photograph saw the side of the fender at a flat angle and would smear there as one walks by. Below the edge of its top
    // it mirrors the trees like the door behind it, and as flat as the door: in its real bends they would only be a muddle
    float fender = 0.0;
    float bent = 0.0;
    float fold = smoothstep( 0.12, 0.5, length( fwidth( n ) ) ); // a seam or a rim thinner than a few pixels
    if ( kind == 0 && wooded > 0.0 && vMeters.x > - 0.35 ) {
      float top = mix( 0.7, 0.88, smoothstep( 0.5, 0.25, vMeters.x ) );
      fender = max( smoothstep( 0.35, 0.6, abs( n.x ) ) * smoothstep( 0.55, 0.68, abs( vMeters.z ) ), smoothstep( 0.72, 0.77, abs( vMeters.z ) ) );
      fender *= 1.0 - smoothstep( top - 0.15, top + 0.05, n.y ) * smoothstep( 0.64, 0.7, vMeters.y );
      fender *= wooded * smoothstep( 1.0, 0.92, vMeters.y ) * smoothstep( - 0.35, - 0.1, vMeters.x );
      vec3 outward = normalize( vec3( sign( n.x ), mix( 0.1, 0.45, smoothstep( 0.35, 0.7, vMeters.y ) ), 0.0 ) );
      bent = fender * smoothstep( 0.12, 0.4, 1.0 - dot( n, outward ) );
      n = normalize( mix( n, outward, 0.93 * fender ) );
    }

    // what it mirrors
    float facing = saturate( dot( n, v ) );
    vec3 mirror = reflect( - v, n );
    float spread = max( length( dFdx( mirror ) ), length( dFdy( mirror ) ) );
    float soft = 0.5 * spread + rough * rough * 0.9;
    // the body has few triangles. Where it bends inside one of them, what it mirrors is blurred by as much:
    // otherwise every triangle shows in the paint as a facet of its own
    if ( kind == 0 ) soft += min( FACET * length( fwidth( n ) ) / max( length( fwidth( vMeters ) ), 1e-5 ), 0.5 );
    soft = max( soft, 0.002 * fender + 0.05 * bent ); // around the wheel the leaves would be pressed into stripes that jump
    float folds = kind == 0 ? texture2D( uCarBody, vUv ).r : 1.0;

    // By day the photograph lies on everything the camera saw well. The doors and what is behind them it only saw from the
    // side, so they mirror the same trees live. Which of the two it is belongs to the place on the car: if it changed while
    // one moves, the car would turn into another one
    float onTop = max( smoothstep( 0.84, 0.9, vMeters.y ), smoothstep( 0.7, 0.9, n.y ) * step( - 1.0, vMeters.x ) );
    float photo = wooded * max( smoothstep( - 0.35, 0.25, vMeters.x ), onTop ) * ( 1.0 - fender );
    float flat1 = smoothstep( 0.9, 0.98, n.y ); // the hood
    vec2 behind = windshield ? vec2( 1.2 ) : mix( vec2( 0.15, 0.05 ), vec2( 3.2 ), flat1 );
    vec3 shown = pictured( v, behind );
    // light and dark between the crowns of the trees pass over the car as one moves, and only then
    vec3 first = reflect( normalize( vPlace - PICTURE_EYE ), n );
    float crowns = crownsAt( mirror, soft );
    shown *= max( 1.0 + PASSING * ( crowns - crownsAt( first, soft ) ), 0.25 );
    vec2 trees = vPlace.xy * vec2( 1.0, GROVE_LOW ) - v.xy / max( v.z, 0.25 ) * GROVE_FAR;
    vec2 dx = dFdx( trees ), dy = dFdy( trees );
    if ( kind == 0 && wooded > 0.0 && vMeters.x > - 1.0 ) {
      float bumper = smoothstep( 0.515, 0.495, vMeters.y ) * smoothstep( 0.452, 0.462, vMeters.y ) * smoothstep( 0.6, 0.72, vMeters.x );
      if ( bumper > 0.0 ) shown = shown * ( 1.0 - 0.3 * bumper ) + grove( trees, dx, dy ) * 0.16 * bumper;
      shown = mix( shown, vec3( 0.0042 ), smoothstep( 0.8, 0.74, vMeters.x ) * smoothstep( 0.5, 0.45, vMeters.y ) ); // what shows behind the bumper
    }
    shown = atHour( shown );
    // the lamps are right above the bumper: what it mirrors is brighter there
    if ( kind == 0 && uCarLights > 0.0 && vMeters.x > 0.6 ) {
      float lit = underLamps() * smoothstep( 0.56, 0.52, vMeters.y ) * smoothstep( 0.36, 0.5, vMeters.y );
      shown += vec3( 1.0, 0.93, 0.82 ) * lit * ( LAMPS_ON_BUMPER * luminance( shown ) + 0.006 * smoothstep( 0.2, 0.9, n.y ) );
    }
    float print = metal / 0.55; // the gold
    if ( photo * ( 1.0 - print ) >= 1.0 && layer >= 4.0 ) {
      gl_FragColor = vec4( shown, 1.0 ); // nothing else shows here, so the rest is not worked out
      return;
    }

    // light from everywhere
    float sky = vShade.x * folds;
    float ground = vShade.y * folds;
    #ifdef GLASS
      if ( layer < 4.0 ) { sky = 0.8; ground = 0.15; } // what is behind the glass does not matter yet
    #endif
    float faces = dot( n, OUTSIDE_SUN );
    float sun = 0.0;
    if ( faces > 0.0 && uFacadeNight < 0.98 && kind != 10 ) {
      sun = SUN_ON_CAR * smoothstep( 0.12, 0.5, sky + ground ) * smoothstep( 0.54, 0.66, vMeters.y ); // on the bumper the spots look like dirt
      if ( kind == 0 ) sun *= smoothstep( 0.8, 0.72, vMeters.x ) * ( 1.0 - fender ); // and on the nose. On the fender it would only find the seam
      sun *= smoothstep( 1.15, 1.05, vMeters.y ) * smoothstep( 0.0, 0.1, faces ); // the roof stays in the shade
    }
    vec3 light = uSkyLight * sky * ( 0.75 + 0.35 * n.z ) + vUnder * ground;
    light += uSunLight * sun * max( faces, 0.0 ) * RECIPROCAL_PI;
    // the glow of the wall on whatever looks at it
    light += HALO * max( - n.z, 0.0 ) * 0.10;
    // and what the headlights spill on everything right next to them
    bool lampFrame = kind == 4 && vMeters.x > 0.5 && vMeters.y > 0.45; // a quiet frame, the lamps are what one looks at
    float frame = 1.0;
    float beside = 0.0;
    if ( uCarLights > 0.0 && vMeters.x > 0.55 ) {
      vec3 lamp = vec3( abs( vMeters.x - ${LAMPS[2][0]} ), vMeters.y - ${LAMPS[2][1]}, max( abs( abs( vMeters.z ) - ${BETWEEN_LAMPS} ) - 0.155, 0.0 ) );
      float near = dot( lamp, lamp );
      beside = uCarLights * exp( - near * 220.0 );
      float spill = uCarLights * 0.55 * exp( - near * 11.0 ) * ( 0.5 + 0.5 * saturate( n.z ) );
      if ( kind == 6 ) { beside *= 2.2 * underLamps(); spill *= 0.25; }
      if ( lampFrame ) {
        // the glass sits behind its frame: the walls around it get the light, the front of the frame never does
        float middle = abs( vMeters.z ) < ${BETWEEN_LAMPS} ? ${-LAMPS[0][2]} : ${-LAMPS[1][2]};
        vec2 toGlass = vec2( sign( vMeters.z ) * ( abs( vMeters.z ) - middle ), ${LAMPS[2][1]} - vMeters.y );
        beside *= smoothstep( 0.25, 0.9, dot( n.xy, normalize( toGlass ) ) );
        spill = 0.0;
        float away = max( abs( toGlass.x ) - 0.0725, abs( toGlass.y ) - 0.0535 );
        frame = mix( 0.14, 0.5, smoothstep( 0.011, 0.015, away ) ); // the big one around the grille shines a little
      }
      light += vec3( 1.0, 0.88, 0.72 ) * ( 3.0 * beside + spill );
    }
    // small things deep in the nose: the mesh, the parking lights, the gold bezel of the lamps
    bool bezel = kind == 6 && vMeters.x > 0.6 && vMeters.y > 0.5;
    bool parking = kind == 9 && vMeters.x > 0.7;
    float wire = 0.0;
    vec2 pane = vec2( abs( vMeters.z ) - 0.3785, vMeters.y - 0.4 ); // from its middle, in meters
    if ( parking ) {
      // four panes of clear glass in a frame of steel, ribbed on the inside, over a reflector and an amber bulb
      light += uSkyLight * 0.45;
      float pixel = max( fwidth( pane.x ), fwidth( pane.y ) );
      vec2 inside = vec2( 0.0515, 0.027 ) - abs( pane );
      float wide = max( 0.0011, pixel * 0.5 );
      wire = ( 1.0 - smoothstep( wide, wide * 2.0, min( abs( pane.x ), abs( pane.y ) ) ) ) * min( 1.0, 0.0016 / wide );
      wire = max( wire, 1.0 - smoothstep( 0.0024, 0.0024 + pixel, min( inside.x, inside.y ) ) );
      float sharp = 1.0 - smoothstep( 0.0007, 0.0018, pixel );
      float ribs = cos( pane.x * 1850.0 ) * sharp;
      float streak = mix( 0.5, speck( vec2( pane.x * 520.0, 2.0 + step( pane.y, 0.0 ) * 5.0 ) ), sharp );
      float bulb = exp( - dot( pane - vec2( 0.025, 0.0 ), ( pane - vec2( 0.025, 0.0 ) ) * vec2( 900.0, 2600.0 ) ) );
      // every pane is brightest at its top, where the reflector looks at the sky
      float top = fract( pane.y / 0.027 + 1.0 );
      color = mix( vec3( 0.66, 0.65, 0.62 ) * ( 0.14 + 0.9 * top * sqrt( top ) ), vec3( 0.55, 0.22, 0.035 ), 0.6 * bulb ) * ( 0.55 + 0.9 * streak ) * ( 1.0 + 0.35 * ribs );
      color = mix( color, vec3( 0.52, 0.52, 0.51 ) * ( 0.55 + 0.7 * smoothstep( - 0.03, 0.03, pane.y ) ), wire );
      color *= smoothstep( 0.5, 0.8, n.z ); // its sides sit deep in the bumper
    }
    if ( kind == 5 || kind == 6 ) color = mix( color, vec3( luminance( color ) ), 0.35 * uFacadeNight );
    vec3 result = color * ( 1.0 - metal ) * light;
    // the photograph has its shadows already, all it needs is the light of the hour
    if ( wheel ) result = mix( result, color * ( kind == 7 ? RUBBER : CAST_METAL ) * mix( uSkyLight, vec3( luminance( uSkyLight ) ), 0.7 ), printed );
    if ( kind == 10 ) result *= mix( vec3( 11.0, 9.5, 8.0 ), vec3( 1.0 ), uFacadeNight ); // by day the seats show behind the glass
    // red glass stays red in the shade, and the tail lights burn with the headlights
    if ( kind == 8 ) result += color * ( luminance( uSkyLight ) * 0.8 + uCarLights * 1.2 );
    // gold print is full of tiny flakes: some of them always look at the light. The bezel is painted with
    // the same gold, but it lies in a hole: there they find less of it, and behind the grille none
    if ( kind == 6 ) result += color * GOLD_FLAKES * luminance( uSkyLight ) * ( 1.0 - 0.7 * uFacadeNight ) * ( bezel ? 0.34 + 0.6 * smoothstep( 0.1, 0.7, sky + ground ) : 1.0 );
    if ( bezel && abs( vMeters.z ) < 0.386 ) result *= smoothstep( 0.8, 0.822, vMeters.x );
    if ( kind == 3 ) result += vec3( 0.12 ) * luminance( uSkyLight ) * smoothstep( 0.6, 0.95, n.z ) * ( 1.0 - 0.6 * uFacadeNight ); // the worn edge of the mesh

    // the edge of the roof is a thin line: leaves in it would only break it into dashes
    if ( kind != 11 ) soft = max( soft, 0.4 * smoothstep( 1.1, 1.18, vMeters.y ) );
    // a dent only sees what is in front of it
    float open = sky + ground;
    float seen = saturate( pow( open + facing * 0.15, 1.0 + 1.5 * ( 1.0 - rough ) * ( 1.0 - open ) ) * 1.08 );
    if ( kind == 0 ) seen = mix( 1.0, seen, smoothstep( 0.75, 0.3, open ) );
    vec3 half1 = normalize( v + OUTSIDE_SUN );
    float nh = saturate( dot( n, half1 ) );
    float fresnel = pow( 1.0 - facing, 5.0 );
    vec3 f0 = mix( vec3( 0.04 ), color, metal );
    vec3 shine = ( f0 + ( 1.0 - f0 ) * fresnel * ( 1.0 - rough ) );
    // black paint stays black, however bright the wall beside it is. By day the sides need more of
    // it, what they mirror is all that shows their shape. But not where one looks along them
    if ( metal < 0.2 ) house = mix( 0.2, 0.62, smoothstep( 0.7, 0.25, n.z ) * smoothstep( 0.12, 0.42, facing ) * ( 1.0 - uFacadeNight ) );
    #ifdef GLASS
      soft = max( soft, 0.002 );
    #endif
    if ( kind == 4 && ! wheel ) soft = max( soft, 0.4 ); // thin frames: an edge of the floor in them would jump from pixel to pixel
    house = mix( house, 0.6, wooded );
    if ( kind == 9 ) result *= mix( parking ? vec3( 2.8, 2.1, 1.3 ) : vec3( 3.0 ), vec3( 1.0 ), uFacadeNight );
    // the fender only mirrors the trees: where the floor begins in it, a straight edge would run across the metal
    vec3 around1 = fender < 1.0 ? around( vPlace + n * 0.01, mirror, soft ) : vec3( 0.0 );
    if ( fender > 0.0 ) around1 = mix( around1, atHour( treesAt( vPlace, mirror, soft ) ), fender );
    // the open sky over the water next to the yard, and once more in the wet boards: long soft lines
    // along every edge of the side
    float line1 = exp( - pow2( ( mirror.y - 0.20 ) / ( 0.15 + soft ) ) ) + 0.6 * exp( - pow2( ( mirror.y + 0.30 ) / ( 0.20 + soft ) ) );
    around1 += uSkyLight * OPEN_SIDE * line1 * smoothstep( 0.1, 0.75, mirror.x ) * smoothstep( 0.6, 0.2, n.z ) * ( 1.0 - uFacadeNight ) * ( 1.0 - wooded );
    // a camera sees black paint black: the blue of the sky is weaker in it. Gold stays gold
    around1 = mix( vec3( luminance( around1 ) ), around1, metal > 0.0 ? 0.3 : max( mix( 0.55, 0.7, uFacadeNight ), wooded * ( 0.9 - 0.2 * fender ) ) );
    around1 *= mix( 1.0, mix( 0.08, 1.9, smoothstep( 0.4, 0.78, vMeters.y ) ), fender ) * ( 1.0 - 0.6 * bent ) * ( 1.0 - 0.85 * fold * fender ); // black toward the road
    if ( kind == 4 && ! wheel ) {
      float bright = luminance( around1 );
      around1 = mix( vec3( bright ), around1, 0.4 ) * smoothstep( 0.02, mix( 0.5, 0.12, uFacadeNight ), bright ) * 1.15;
      around1 /= 1.0 + 0.9 * luminance( around1 );
      if ( lampFrame ) around1 *= mix( 0.6, frame, uFacadeNight );
      else around1 *= 1.0 - 0.5 * uFacadeNight;
      around1 += vec3( 1.0, 0.90, 0.76 ) * 0.25 * beside * beside;
    }
    float a = max( rough * rough, 0.0006 );
    // as wide as a pixel at least, or the sun would jump from one to the next
    vec3 glint = uSunLight * sun * ggx( nh, sqrt( a * a + 0.00002 + 0.06 * spread * spread ) ) * 0.25 * max( faces, 0.0 );
    if ( lampFrame ) glint *= 0.03;
    // lacquer is never perfectly clean: where the sun falls on it, its dust glows a little, most of it lies on top
    if ( kind == 0 ) result += uSunLight * sun * max( faces, 0.0 ) * ( 0.7 + 0.6 * max( n.y, 0.0 ) ) * SUN_ON_LACQUER;
    if ( coat > 0.0 ) {
      float lacquer = mix( mix( 0.045, TREES_IN_PAINT, wooded ), mix( 1.0, 0.45, wooded ), fresnel ) * ( wheel ? 1.0 : 1.0 - 0.6 * metal );
      if ( metal > 0.0 ) {
        // gold film under the lacquer. The wheels are not that smooth: they also catch light from all sides
        float film = luminance( around( vPlace, mirror, kind == 4 ? 0.10 : 0.35 ) );
        film = wheel ? film * 1.5 * seen + luminance( light ) * ( kind == 4 ? 0.3 : 0.6 ) : film * 1.1;
        result += color * metal * ( film + uSunLight * sun * ggx( nh, 0.16 ) * 0.25 + ( wheel ? 0.0 : GOLD_FLAKES * mix( 1.5, 0.35, uFacadeNight ) * luminance( uSkyLight ) ) );
      }
      // at night the photographer opens the lens for the paint: without it the sides sink into the dark
      result = result * ( 1.0 - lacquer ) + ( around1 * seen * ( 1.0 + PAINT_AT_NIGHT * uFacadeNight ) + min( glint, 60.0 ) ) * lacquer;
    } else result += ( around1 * seen + min( glint, 40.0 ) ) * shine;
    // the evening light and the house around it would turn everything black on the car into brown. Not where the sun is
    if ( kind == 0 || kind == 1 || kind == 2 || kind == 3 || kind == 7 ) result = mix( result, luminance( result ) * ( kind == 7 ? vec3( 1.03, 1.0, 0.95 ) : vec3( 0.98, 1.0, 1.04 ) ), ( kind == 7 ? 0.9 : 0.5 - 0.4 * wooded ) * ( 1.0 - sun ) * ( 1.0 - uFacadeNight ) * ( 1.0 - min( metal * 1.9, 1.0 ) ) );
    if ( kind <= 2 ) result *= 1.0 - 0.9 * smoothstep( 0.35, 1.1, spread ); // a fold thinner than a pixel would be a dotted line
    // deep in the wheel arch there is nothing to mirror, and rubber never shines
    if ( kind > 0 && kind <= 3 && abs( vMeters.x ) < 0.6 && vMeters.y < 0.6 && abs( vMeters.z ) > 0.4 ) result *= mix( 0.12, 1.0, smoothstep( 0.76, 0.81, abs( vMeters.z ) ) * smoothstep( 0.45, 0.1, n.z ) );
    if ( kind == 1 && vMeters.x > 0.7 ) result *= 0.4; // the box of the headlights
    if ( kind == 7 ) result /= 1.0 + 4.0 * luminance( result );

    if ( kind == 9 && uCarLights > 0.0 ) {
      // the marker lights: a small bulb behind ribbed amber glass, on the side or in the front
      bool side = abs( vMeters.z ) > 0.7;
      vec2 at = side ? vec2( vMeters.x - 0.5975, vMeters.y - 0.508 ) : pane * vec2( 0.8, 1.3 );
      float rib = 0.5 + 0.5 * cos( at.x * 1400.0 ) * ( 1.0 - smoothstep( 0.002, 0.006, fwidth( at.x ) ) );
      float bulb = exp( - dot( at, at ) * ( side ? 420.0 : 700.0 ) );
      result += mix( vec3( 0.42, 0.17, 0.06 ), vec3( 1.0, 0.60, 0.30 ), bulb ) * uCarLights * ( 0.05 + 0.5 * bulb * bulb ) * ( 0.7 + 0.5 * rib ) * ( 1.0 - 0.8 * wire );
    }
    result *= 1.0 + 0.5 * print * wooded;
    if ( photo > 0.0 ) result = mix( result, mix( shown, result, print ), photo );
    #ifdef GLASS
      float glassy = 0.05 + 0.95 * fresnel + 0.1 * wooded;
      float alpha = 1.0 - mix( 0.62, 0.42, uFacadeNight ) * ( 1.0 - glassy );
      vec3 dust = uSunLight * sun * max( faces, 0.0 ) * SUN_ON_GLASS;
      gl_FragColor = vec4( ( around1 * mix( vec3( 1.08, 1.21, 1.32 ), vec3( 0.45 ), uFacadeNight ) * glassy + dust ) / alpha, alpha );
      if ( photo > 0.0 ) gl_FragColor = mix( gl_FragColor, vec4( shown, 1.0 ), photo );
    #else
      gl_FragColor = vec4( result, 1.0 );
    #endif
    if ( layer < 4.0 ) gl_FragColor = vec4( 0.8 * light, 1.0 ); // see ../layers.js
    #endif
  }
`;

// before it is paint and glass it is only a shape. How much sky and ground it sees is in its corners
const inLayers = withLayers(
  fragmentShader,
  3,
  /* glsl */ `
      float seen = saturate( vShade.x + vShade.y );
      #if defined( GLASS ) || defined( LENS )
        seen = 0.94;
      #endif
      gl_FragColor = vec4( bareLayer( layer, ( viewMatrix * vec4( normalize( vLook ), 0.0 ) ).xyz, seen ), 1.0 );
  `,
);

const materialOf = (name, defines, more) => {
  const material = new ShaderMaterial({ name, vertexShader, fragmentShader: inLayers, defines, ...more });
  // shared with the wall and the floor of the house, so not a copy
  material.uniforms = { ...facadeUniforms, ...carUniforms, ...layerUniforms };
  return material;
};

export const createCarMaterials = () => ({
  shape: new ShaderMaterial({
    name: "CarShape",
    vertexShader: shapeShader,
    fragmentShader: "void main() { gl_FragColor = vec4( 0.0 ); }",
    colorWrite: false,
    // a hair behind the real one, see loading/createDepthFirst.js
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 64,
  }),
  body: materialOf("CarBody", {}),
  glass: materialOf("CarGlass", { GLASS: "" }, { transparent: true, depthWrite: false }),
  lens: materialOf("CarLens", { LENS: "" }),
});
