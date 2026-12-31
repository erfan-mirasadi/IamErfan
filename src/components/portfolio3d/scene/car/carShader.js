import { ShaderMaterial } from "three";
import { facadeHead, facadeUniforms } from "../../daylight/facade";
import { DECK, WALL_LEFT } from "../outdoor/yard";
import { CAR_AROUND_WIDTH } from "../../loading/sceneAssets";
import { carUniforms } from "./carUniforms";
import { GLINT, INNER_LAMP, LAMPS, TIRE } from "./place";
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

  // the string lights along the edge of the yard
  float strings( vec3 p, vec3 d, float soft ) {
    if ( uFacadeNight < 0.01 || d.x < 0.02 ) return 0.0;
    float t = ( YARD.z - 0.14 - p.x ) / d.x;
    vec3 hit = p + d * t;
    if ( hit.z < 15.6 || hit.z > YARD.w ) return 0.0;
    float span = fract( ( hit.z - 15.576 ) / 1.45 );
    float y = YARD_FLOOR + 1.85 - 0.8 * span * ( 1.0 - span );
    float wide = 0.05 + soft * t;
    float beads = mix( exp( - pow2( ( fract( hit.z / 0.32 ) - 0.5 ) * 0.32 / wide ) ), min( 1.0, wide * 5.5 ), smoothstep( 0.05, 0.14, wide ) );
    return beads * exp( - pow2( ( hit.y - y ) / wide ) ) * 0.05 / wide * uFacadeNight;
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
    if ( left > 0.0 && d.z < - 0.001 ) {
      float t = ( WALL_Z - p.z ) / d.z;
      vec3 hit = p + d * t;
      float s = blend * t;
      float on = smoothstep( ${WALL_LEFT.toFixed(1)} - s, ${WALL_LEFT.toFixed(1)} + s, hit.x ) * ( 1.0 - smoothstep( 9.0 - s, 9.0 + s, hit.x ) ) * ( 1.0 - smoothstep( 5.35 - s, 5.35 + s, hit.y ) );
      if ( on > 0.0 ) color += wallAt( hit.xy, s ) * house * on * left;
      left *= 1.0 - on;
    }
    if ( left > 0.0 ) color += skyAt( p, d, soft ) * left;
    return color + vec3( 1.0, 0.56, 0.2 ) * 5.0 * strings( p, d, soft );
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
    vec3 glass = textureGrad( uLamps, LAMP_AT( p, vec2( 0.004, 0.006 ) ), dFdx( p ) * vec2( 0.25, 0.5 ), dFdy( p ) * vec2( 0.25, 0.5 ) ).rgb;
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
      float hot = bowl * ( 0.45 + 0.55 * ribs ) + 2.2 * exp( - bulb * bulb * 14.0 );
      color += uCarLights * mix( vec3( 1.0, 0.72, 0.40 ), vec3( 0.94, 0.97, 1.0 ), saturate( hot ) ) * hot * seam * mix( 2.8, 8.0, inBeam( v ) * ( outer ? 1.0 : ${INNER_LAMP} ) );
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
  const float METAL[ 13 ] = float[ 13 ]( 0.0, 0.0, 0.0, 0.0, 1.0, 0.85, 0.25, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0 );

  #define HEART 1.9
  #define POOL 0.44
  #define FLAKES 0.1
  #define CANOPY 0.04
  // The low sun in the hood, through the leaves of a tree: they break it into flat streaks, and around it glow
  // the flakes in the paint that happen to look at it. Next to it only the sky comes through the leaves
  vec3 sunInHood( vec3 v ) {
    vec2 at = vMeters.zx;
    vec2 seen = at + v.xy * 0.35 + 0.004 * sin( uFacadeTime * 0.8 ); // slides over the paint with the visitor
    float gaps = textureLod( uCanopy, seen * vec2( 1.3, 5.5 ) + vec2( 0.72, 0.28 ), 1.0 ).r;
    vec3 color = uSkyLight * CANOPY * gaps * gaps * smoothstep( 0.2, 0.62, at.y );
    at -= vec2( ${GLINT.at[2]}, ${GLINT.at[0]} );
    vec2 far = at * at;
    float heart = exp( - dot( far, vec2( 1700.0, 5200.0 ) ) );
    float pool = exp( - dot( far, vec2( 170.0, 900.0 ) ) );
    vec2 cell = vMeters.zx * vec2( 420.0, 105.0 );
    float flake = pow( hash1( floor( cell + v.xy * 9.0 ) + 71.0 ), 9.0 );
    flake = mix( flake, 0.1, smoothstep( 0.6, 1.4, fwidth( cell.x ) ) );
    // behind the ridge in the middle the hood looks the other way
    float facing = smoothstep( 0.01, - 0.025, vMeters.z ) * smoothstep( 0.985, 0.998, dot( normalize( v + OUTSIDE_SUN ), ${glsl(GLINT.way)} ) );
    return color + uSunLight * facing * ( vec3( 1.0, 0.74, 0.44 ) * HEART * heart * ( 0.2 + 0.8 * gaps ) + vec3( 1.0, 0.58, 0.26 ) * pool * ( POOL * ( 0.15 + gaps ) + FLAKES * flake ) );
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

    // the wheels: how far from their axle, and which way that is
    bool wheel = false;
    if ( ( kind == 4 || kind == 5 || kind == 7 ) && vMeters.y < 0.68 && abs( vMeters.z ) > 0.42 ) {
      // in radii of its tire: the rear ones are taller (scripts/pontiac/model.py)
      vec2 at = vMeters.x < - 1.4 ? vec2( vMeters.x + ${TIRE.rear}, vMeters.y - 0.3125 ) / 0.3595 : vec2( vMeters.x, vMeters.y - 0.3075 ) / ${TIRE.radius};
      float r = length( at );
      wheel = r < 1.03;
      if ( wheel ) {
        at /= max( r, 1e-3 );
        vec3 away = vec3( 0.0, at.y, at.x );
        float pixel = fwidth( r );
        if ( kind == 7 ) {
          // the side of a tire is never smooth: a few raised rings, and short ribs at the shoulder
          vec4 off = ( r - vec4( 0.676, 0.693, 0.893, 0.904 ) ) / 0.0037;
          n += away * dot( off * exp( - off * off ), vec4( 1.7 ) ) * ( 1.0 - smoothstep( 0.0023, 0.0086, pixel ) );
          float ribs = smoothstep( 0.907, 0.913, r ) * smoothstep( 0.963, 0.954, r ) * ( 1.0 - smoothstep( 0.0057, 0.0143, pixel ) );
          n += vec3( 0.0, at.x, - at.y ) * sin( atan( at.y, at.x ) * 150.0 ) * 0.25 * ribs;
          n = normalize( n );
          color *= 3.0 + 2.0 * smoothstep( 0.78, 0.67, r ); // rubbed grey next to the rim
        } else {
          // bare aluminium from the lathe with its fine grooves, or gold paint. Both under clear lacquer
          coat = 1.0;
          if ( kind == 4 ) {
            color = vec3( 0.80, 0.775, 0.74 );
            n = normalize( n + away * ( speck( vec2( r * 315.0, 3.0 ) ) - 0.5 ) * 0.35 * ( 1.0 - smoothstep( 0.0017, 0.0057, pixel ) ) );
          } else color = vec3( 0.74, 0.435, 0.135 );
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
        float gold = smoothstep( - 0.6 * pixel, 0.6 * pixel, edge );
        color = mix( color, vec3( 0.68, 0.385, 0.15 ), gold );
        metal = 0.55 * gold;
        rough = mix( rough, 0.32, gold );
      }
      // the nose is made of painted rubber: a little softer than the metal behind it
      float skin = smoothstep( 0.68, 0.74, vMeters.x );
      rough = mix( rough, mix( 0.105, 0.06, smoothstep( 0.35, 0.41, vMeters.y ) ), skin * ( 1.0 - metal ) );
    }

    // light from everywhere
    float sky = vShade.x;
    float ground = vShade.y;
    if ( kind == 0 ) {
      float folds = texture2D( uCarBody, vUv ).r;
      sky *= folds;
      ground *= folds;
    }
    #ifdef GLASS
      if ( layer < 4.0 ) { sky = 0.8; ground = 0.15; } // what is behind the glass does not matter yet
    #endif
    float faces = dot( n, OUTSIDE_SUN );
    float sun = 0.0;
    if ( faces > 0.0 && uFacadeNight < 0.98 && kind != 10 ) {
      sun = SUN_ON_CAR * smoothstep( 0.12, 0.5, sky + ground ) * smoothstep( 0.54, 0.66, vMeters.y ); // on the bumper the spots look like dirt
      if ( kind == 0 ) sun *= smoothstep( 0.8, 0.72, vMeters.x ); // and on the nose
      sun *= smoothstep( 1.15, 1.05, vMeters.y ) * smoothstep( 0.0, 0.1, faces ); // the roof stays in the shade
    }
    vec3 light = uSkyLight * sky * ( 0.75 + 0.35 * n.z ) + vUnder * ground;
    light += uSunLight * sun * max( faces, 0.0 ) * RECIPROCAL_PI;
    // the glow of the wall on whatever looks at it
    light += HALO * max( - n.z, 0.0 ) * 0.10;
    // and what the headlights spill on everything right next to them
    float beside = 0.0;
    if ( uCarLights > 0.0 && vMeters.x > 0.55 ) {
      vec3 lamp = vec3( abs( vMeters.x - ${LAMPS[2][0]} ), vMeters.y - ${LAMPS[2][1]}, max( abs( abs( vMeters.z ) - ${BETWEEN_LAMPS} ) - 0.155, 0.0 ) );
      float near = dot( lamp, lamp );
      beside = uCarLights * exp( - near * 110.0 );
      light += vec3( 1.0, 0.78, 0.5 ) * ( 5.0 * beside + uCarLights * 0.55 * exp( - near * 11.0 ) * ( 0.5 + 0.5 * saturate( n.z ) ) );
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
      float ribs = cos( pane.x * 1850.0 ) * ( 1.0 - smoothstep( 0.0009, 0.0021, pixel ) );
      float streak = speck( vec2( pane.x * 520.0, 2.0 + step( pane.y, 0.0 ) * 5.0 ) );
      float bulb = exp( - dot( pane - vec2( 0.025, 0.0 ), ( pane - vec2( 0.025, 0.0 ) ) * vec2( 900.0, 2600.0 ) ) );
      // every pane is brightest at its top, where the reflector looks at the sky
      float top = fract( pane.y / 0.027 + 1.0 );
      color = mix( vec3( 0.66, 0.65, 0.62 ) * ( 0.14 + 0.9 * top * sqrt( top ) ), vec3( 0.55, 0.22, 0.035 ), 0.6 * bulb ) * ( 0.55 + 0.9 * streak ) * ( 1.0 + 0.35 * ribs );
      color = mix( color, vec3( 0.52, 0.52, 0.51 ) * ( 0.55 + 0.7 * smoothstep( - 0.03, 0.03, pane.y ) ), wire );
      color *= smoothstep( 0.5, 0.8, n.z ); // its sides sit deep in the bumper
    }
    vec3 result = color * ( 1.0 - metal ) * light;
    if ( kind == 10 ) result *= mix( vec3( 11.0, 9.5, 8.0 ), vec3( 1.0 ), uFacadeNight ); // by day the seats show behind the glass
    // red glass stays red in the shade, and the tail lights burn with the headlights
    if ( kind == 8 ) result += color * ( luminance( uSkyLight ) * 0.8 + uCarLights * 1.2 );
    // gold print is full of tiny flakes: some of them always look at the light. The bezel is painted with
    // the same gold, but it lies in a hole: there they find less of it, and behind the grille none
    if ( kind == 6 ) result += color * GOLD_FLAKES * luminance( uSkyLight ) * ( bezel ? 0.34 + 0.6 * smoothstep( 0.1, 0.7, sky + ground ) : 1.0 );
    if ( bezel && abs( vMeters.z ) < 0.386 ) result *= smoothstep( 0.8, 0.822, vMeters.x );
    if ( kind == 3 ) result += vec3( 0.12 ) * luminance( uSkyLight ) * smoothstep( 0.6, 0.95, n.z ) * ( 1.0 - 0.6 * uFacadeNight ); // the worn edge of the mesh

    // what it mirrors
    float facing = saturate( dot( n, v ) );
    vec3 mirror = reflect( - v, n );
    float spread = max( length( dFdx( mirror ) ), length( dFdy( mirror ) ) );
    float soft = 0.5 * spread + rough * rough * 0.9;
    // the body has few triangles. Where it bends inside one of them, what it mirrors is blurred by as much:
    // otherwise every triangle shows in the paint as a facet of its own
    if ( kind == 0 ) soft += min( FACET * length( fwidth( n ) ) / max( length( fwidth( vMeters ) ), 1e-5 ), 0.5 );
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
    vec3 around1 = around( vPlace + n * 0.01, mirror, soft );
    // the open sky over the water next to the yard, and once more in the wet boards: long soft lines
    // along every edge of the side
    float line1 = exp( - pow2( ( mirror.y - 0.20 ) / ( 0.15 + soft ) ) ) + 0.6 * exp( - pow2( ( mirror.y + 0.30 ) / ( 0.20 + soft ) ) );
    around1 += uSkyLight * OPEN_SIDE * line1 * smoothstep( 0.1, 0.75, mirror.x ) * smoothstep( 0.6, 0.2, n.z ) * ( 1.0 - uFacadeNight );
    // a camera sees black paint black: the blue of the sky is weaker in it. Gold stays gold
    around1 = mix( vec3( luminance( around1 ) ), around1, metal > 0.0 ? 0.3 : mix( 0.55, 0.7, uFacadeNight ) );
    bool lampFrame = kind == 4 && vMeters.x > 0.5 && vMeters.y > 0.45; // a quiet frame, the lamps are what one looks at
    if ( kind == 4 && ! wheel ) {
      float bright = luminance( around1 );
      around1 = mix( vec3( bright ), around1, 0.4 ) * smoothstep( 0.02, mix( 0.5, 0.12, uFacadeNight ), bright ) * 1.15;
      around1 /= 1.0 + 0.9 * luminance( around1 );
      if ( lampFrame ) around1 *= mix( 0.6, 1.0, uFacadeNight );
      around1 += vec3( 1.0, 0.78, 0.5 ) * 0.36 * beside * beside;
    }
    float a = max( rough * rough, 0.0006 );
    // as wide as a pixel at least, or the sun would jump from one to the next
    vec3 glint = uSunLight * sun * ggx( nh, sqrt( a * a + 0.00002 + 0.06 * spread * spread ) ) * 0.25 * max( faces, 0.0 );
    if ( lampFrame ) glint *= 0.03;
    // lacquer is never perfectly clean: where the sun falls on it, its dust glows a little, most of it lies on top
    if ( kind == 0 ) result += uSunLight * sun * max( faces, 0.0 ) * ( 0.7 + 0.6 * max( n.y, 0.0 ) ) * SUN_ON_LACQUER;
    if ( kind == 0 && n.y > 0.8 && vMeters.x > 0.2 && uFacadeNight < 0.98 ) result += sunInHood( v ) * smoothstep( 0.8, 0.95, n.y ) * smoothstep( 0.82, 0.78, vMeters.x ) * ( 1.0 - uFacadeNight );
    if ( coat > 0.0 ) {
      float lacquer = ( 0.045 + 0.955 * fresnel ) * ( wheel ? 1.0 : 1.0 - 0.6 * metal );
      if ( metal > 0.0 ) {
        // gold film under the lacquer. The wheels are not that smooth: they also catch light from all sides
        float film = luminance( around( vPlace, mirror, kind == 4 ? 0.10 : 0.35 ) );
        film = wheel ? film * 1.5 * seen + luminance( light ) * ( kind == 4 ? 0.3 : 0.6 ) : film * 1.1;
        result += color * metal * ( film + uSunLight * sun * ggx( nh, 0.16 ) * 0.25 + ( wheel ? 0.0 : GOLD_FLAKES * 1.5 * luminance( uSkyLight ) ) );
      }
      // at night the photographer opens the lens for the paint: without it the sides sink into the dark
      result = result * ( 1.0 - lacquer ) + ( around1 * seen * ( 1.0 + PAINT_AT_NIGHT * uFacadeNight ) + min( glint, 60.0 ) ) * lacquer;
    } else result += ( around1 * seen + min( glint, 40.0 ) ) * shine;
    // the evening light and the house around it would turn everything black on the car into brown. Not where the sun is
    if ( kind == 0 || kind == 1 || kind == 2 || kind == 3 || kind == 7 ) result = mix( result, luminance( result ) * ( kind == 7 ? vec3( 1.03, 1.0, 0.95 ) : vec3( 0.98, 1.0, 1.04 ) ), ( kind == 7 ? 0.9 : 0.5 ) * ( 1.0 - sun ) * ( 1.0 - uFacadeNight ) * ( 1.0 - min( metal * 1.9, 1.0 ) ) );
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
      result += mix( vec3( 0.62, 0.15, 0.008 ), vec3( 1.0, 0.42, 0.07 ), bulb ) * uCarLights * ( 0.22 + 1.7 * bulb * bulb ) * ( 0.7 + 0.5 * rib ) * ( 1.0 - 0.8 * wire );
    }
    #ifdef GLASS
      float glassy = 0.05 + 0.95 * fresnel;
      float alpha = 1.0 - mix( 0.62, 0.42, uFacadeNight ) * ( 1.0 - glassy );
      vec3 dust = uSunLight * sun * max( faces, 0.0 ) * SUN_ON_GLASS;
      gl_FragColor = vec4( ( around1 * mix( vec3( 1.08, 1.21, 1.32 ), vec3( 0.45 ), uFacadeNight ) * glassy + dust ) / alpha, alpha );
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
