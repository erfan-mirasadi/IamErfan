import { ShaderMaterial } from "three";
import { facadeHead, facadeUniforms } from "../../daylight/facade";
import { DECK, WALL_LEFT } from "../outdoor/yard";
import { CAR_AROUND_WIDTH } from "../../loading/sceneAssets";
import { carUniforms } from "./carUniforms";
import { LAMPS, STEER } from "./place";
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
const lampMiddle = /* glsl */ `
  vec2 lampMiddle( vec2 at ) {
    vec2 middle = abs( at.x ) > 0.56 ? vec2( ${LAMPS[3][2].toFixed(3)}, ${LAMPS[3][1].toFixed(3)} ) : vec2( ${LAMPS[2][2].toFixed(3)}, ${LAMPS[2][1].toFixed(3)} );
    return middle * vec2( sign( at.x ), 1.0 );
  }
`;
const LAMPS_BY_DAY = 0.95;
const SEAM = 704; // millimeters: where the nose meets the wing (scripts/pontiac/nose.py)
const FRAME = 1.09; // the glass of the model grows by this much: the steel frame goes around it

// the gold lines lie on the paint: a hair nearer to the eye, or the two flicker
const placeOf = (kind) => /* glsl */ `
    if ( abs( ${kind} - 6.0 ) < 0.5 ) world.xyz += normalize( cameraPosition - world.xyz ) * 0.012;
    gl_Position = projectionMatrix * viewMatrix * world;`;

const vertexShader = /* glsl */ `
  invariant gl_Position;
  attribute vec4 color;
  varying vec3 vPlace;
  varying vec3 vMeters;
  varying vec3 vLook;
  varying vec4 vShade;
  varying vec3 vUnder;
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
    color *= uSkyLight * open + uSunLight * OUTSIDE_SUN.y * RECIPROCAL_PI * carSun( hit ) * SUN_ON_FLOOR( hit ) + vec3( 1.0, 0.86, 0.66 ) * carBeams( hit, vec3( 0.0, 1.0, 0.0 ) );
    vec3 ring = vec3( PORTAL.x - hit.x, PORTAL.y - RIM - YARD_FLOOR, WALL_Z + 0.09 - hit.z );
    float far = length( ring );
    color += uFloorColor * 0.8 * HALO * 1.2 * ring.y / far / ( 0.02 + far * far * 0.5 + far * 0.12 );
    vec3 sky = textureLod( uSky, vec2( 0.5, 0.99 ), 7.7 ).rgb * uSkyDay * ( 1.0 - uFacadeNight ) + vec3( 0.0088, 0.0154, 0.0638 ) * uFacadeNight;
    return color + sky * open * 0.04;
  }

  ${lampMiddle}
  void main() {
    vec4 world = modelMatrix * vec4( position, 1.0 );
    #ifdef LENS
      vec2 middle = lampMiddle( position.zy );
      world = modelMatrix * vec4( position.x + 0.004, ( middle + ( position.zy - middle ) * ${FRAME.toFixed(3)} ).yx, 1.0 );
    #endif
    vPlace = world.xyz - uHouseOrigin;
    vMeters = position;
    vLook = mat3( modelMatrix ) * normal;
    // the light that reaches this point from above and from the floor (scripts/pontiac/pack.mjs)
    vShade = vec4( color.r * color.r, color.g * color.g, floor( color.b * 12.75 + 0.5 ), color.a );
    vUnder = floorGlow( vec3( vPlace.x, YARD_FLOOR, vPlace.z ) + vec3( vLook.x, 0.0, vLook.z ) * 1.6 );
    ${placeOf("vShade.z")}
  }
`;

// Only its shape, before everything else is drawn: what lies behind the car or deep inside it is
// never painted then. Up close that was half of the picture.
const shapeShader = /* glsl */ `
  attribute vec4 color;
  invariant gl_Position;
  void main() {
    vec4 world = modelMatrix * vec4( position, 1.0 );
    ${placeOf("floor( color.b * 12.75 + 0.5 )")}
  }
`;

const fragmentHead = /* glsl */ `
  #include <common>
  uniform sampler2D uDetailMap;
  ${facadeHead}
  ${skyLights}
  uniform sampler2D uGold; // distance to the edge of the gold, seen from above
  uniform sampler2D uAroundDay; // what the paint mirrors, with mipmaps
  uniform sampler2D uAroundNight;
  #define AROUND_PIXELS ${(CAR_AROUND_WIDTH / Math.PI).toFixed(1)} // in one radian of it, twice
  uniform vec3 uEye;
  uniform float uTry; // TRY
  bool tryOn( float bit ) { return mod( floor( uTry / bit ), 2.0 ) > 0.5; }
  varying vec3 vPlace;
  varying vec3 vMeters;
  varying vec3 vLook;
  varying vec4 vShade;
  varying vec3 vUnder;

  const vec4 YARD = vec4( ${[DECK.left, DECK.back, DECK.right, DECK.front].map((n) => n.toFixed(2)).join(", ")} );

  float speck( vec2 p ) {
    vec2 i = floor( p );
    vec2 f = p - i;
    f *= f * ( 3.0 - 2.0 * f );
    vec4 at = vec4( i, i + 1.0 );
    vec4 h = fract( sin( at.xzxz * 127.1 + at.yyww * 311.7 ) * 43758.5453 );
    return mix( mix( h.x, h.y, f.x ), mix( h.z, h.w, f.x ), f.y );
  }

  // The place around the yard, photographed: by day under tall trees, at night the lamps of a hall
  // (scripts/pontiac/around.mjs). soft: half the angle that is seen as one spot
  vec3 skyAt( vec3 d, float soft ) {
    vec2 at = vec2( atan( d.z, d.x ) * RECIPROCAL_PI2 + 0.5, asin( clamp( d.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5 );
    float level = log2( max( soft * AROUND_PIXELS, 1.0 ) );
    vec3 color = vec3( 0.0 );
    if ( uFacadeNight < 0.999 ) color = textureLod( uAroundDay, at, level ).rgb * ( 1.0 - uFacadeNight );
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
    color *= uSkyLight * open + uSunLight * OUTSIDE_SUN.y * RECIPROCAL_PI * carSun( hit ) * SUN_ON_FLOOR( hit ) + vec3( 1.0, 0.86, 0.66 ) * carBeams( hit, vec3( 0.0, 1.0, 0.0 ) );
    // the ring of light around the window falls on the boards
    vec3 ring = vec3( PORTAL.x - hit.x, PORTAL.y - RIM - YARD_FLOOR, WALL_Z + 0.09 - hit.z );
    float far = length( ring );
    color += uFloorColor * 0.8 * HALO * 1.2 * ring.y / far / ( 0.02 + far * far * 0.5 + far * 0.12 );
    // wet: they mirror the sky and the glowing wall themselves
    float shine = 0.04 + 0.62 * pow3( 1.0 - abs( d.y ) );
    vec3 up = vec3( d.x, abs( d.y ), d.z );
    vec3 seen = skyAt( up, soft + 0.16 ) * open;
    if ( d.z < - 0.05 ) {
      float t = ( WALL_Z - hit.z ) / d.z;
      vec2 at = ( hit + up * t ).xy;
      float s = min( ( soft + 0.05 ) * t, 1.0 );
      seen = mix( seen, wallAt( at, s ), 1.0 - smoothstep( 5.35 - s, 5.35 + s, at.y ) );
    }
    return color + seen * shine;
  }

  // what one sees from p in the direction d
  float house = 1.0; // how bright the house and its yard are in it
  vec3 around( vec3 p, vec3 d, float soft ) {
    vec3 color = skyAt( d, soft );
    float blend = soft + 0.0015;
    if ( d.z < - 0.001 ) {
      float t = ( WALL_Z - p.z ) / d.z;
      vec3 hit = p + d * t;
      float s = blend * t;
      float on = smoothstep( ${WALL_LEFT.toFixed(1)} - s, ${WALL_LEFT.toFixed(1)} + s, hit.x ) * ( 1.0 - smoothstep( 9.0 - s, 9.0 + s, hit.x ) ) * ( 1.0 - smoothstep( 5.35 - s, 5.35 + s, hit.y ) );
      if ( on > 0.0 ) color = mix( color, wallAt( hit.xy, s ) * house, on );
    }
    if ( d.y < - 0.0005 ) {
      float t = ( YARD_FLOOR - p.y ) / d.y;
      vec3 hit = p + d * t;
      float s = blend * t;
      float on = smoothstep( YARD.x - s, YARD.x + s, hit.x ) * ( 1.0 - smoothstep( YARD.z - s, YARD.z + s, hit.x ) ) * smoothstep( YARD.y - s, YARD.y + s, hit.z ) * ( 1.0 - smoothstep( YARD.w - s, YARD.w + s, hit.z ) );
      if ( on > 0.0 ) color = mix( color, floorAt( hit, d, s ) * 1.7 * house, on );
    }
    return color + vec3( 1.0, 0.56, 0.2 ) * 5.0 * strings( p, d, soft );
  }

  #define PAINT_AT_NIGHT 0.3
  #define OPEN_SIDE 0.35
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
    bool outer = abs( at.x ) > 0.56;
    const vec2 HALF = vec2( ${(0.079 * FRAME).toFixed(4)}, ${(0.05 * FRAME).toFixed(4)} );
    const vec2 BOWL = vec2( 0.0772, 0.0462 );
    vec2 from = ( at - lampMiddle( at ) ) * vec2( - ${FRAME.toFixed(2)}, ${FRAME.toFixed(2)} ); // meters, x to the right as one looks at it
    vec2 q = from / BOWL; // - 1 .. 1
    vec3 before = normalize( uLampSight - vPlace );
    vec2 slide = v.xy / max( v.z, 0.25 ) - before.xy / before.z;

    // from the outside to the inside: a black collar, a bright ring, a dark seam, the glass. In meters
    vec2 box = abs( from ) - HALF + 0.0135;
    float rim = length( max( box, 0.0 ) ) + min( max( box.x, box.y ), 0.0 ) - 0.0135;
    float pixel = fwidth( rim );
    float collar = smoothstep( - 0.0056 - pixel * 0.5, - 0.0056 + pixel * 0.5, rim );
    float wide = max( 0.0007, pixel * 0.55 );
    float ring = ( 1.0 - smoothstep( wide * 0.6, wide * 1.4, abs( rim + 0.0062 ) ) ) * min( 1.0, 0.0009 / wide );
    float seam = 1.0 - smoothstep( - 0.0098, - 0.0076, rim );

    // the lamps on the other side of the car are the same ones the other way round
    vec2 p = q * vec2( at.x < 0.0 ? 1.0 : - 1.0, 1.0 );
    vec2 moved = p - slide * vec2( at.x < 0.0 ? 0.22 : - 0.22, 0.3 ) * ( 1.0 - 0.8 * p * p );
    vec2 tile = vec2( outer ? 0.5 : 0.0, 0.0 );
    #define LAMP_AT( p, edge ) ( clamp( ( p ) * 0.5 + 0.5, edge, 1.0 - edge ) * vec2( 0.5, 1.0 ) + tile )
    vec3 glass = textureGrad( uLamps, LAMP_AT( p, vec2( 0.004, 0.006 ) ), dFdx( p ) * vec2( 0.25, 0.5 ), dFdy( p ) * vec2( 0.25, 0.5 ) ).rgb;
    vec3 calm = textureLod( uLamps, LAMP_AT( p, vec2( 0.026, 0.042 ) ), 3.5 ).rgb;
    vec3 behind = textureLod( uLamps, LAMP_AT( moved, vec2( 0.026, 0.042 ) ), 3.5 ).rgb;
    glass = glass * glass * ( behind * behind + 0.02 ) / ( calm * calm + 0.02 );
    float grey = luminance( behind * behind );
    vec3 light = uSkyLight + uSunLight * 0.055;
    // by day the bowl is plain silver with deep shadows in it
    glass = mix( mix( vec3( luminance( glass ) ), glass, 0.6 ) * pow( luminance( glass ) * 1.8 + 0.001, 0.35 ), glass, uFacadeNight );
    vec3 color = luminance( light ) * mix( ${LAMPS_BY_DAY.toFixed(2)}, 0.55, uFacadeNight ) * glass;
    color *= seam;
    // switched on: the whole bowl is full of light, blinding for whoever stands in the beam
    if ( uCarLights > 0.0 ) {
      // upright ribs. Too far away to be seen one by one they only blur
      float rib = q.x * 14.5 + ( outer ? 0.5 * q.y * smoothstep( 0.3, 0.9, q.x ) : 0.0 );
      float across = fract( rib ) * 2.0 - 1.0;
      float fine = 1.0 - smoothstep( 0.30, 0.75, fwidth( q.x ) * 14.5 );
      vec2 off = q - slide * 0.5;
      float bulb = length( off * vec2( 1.0, 0.62 ) );
      float glow = exp( - bulb * bulb * 5.0 );
      // every rib shows the filament once more
      float ribs = mix( 0.44, pow( 0.5 + 0.5 * cos( across * PI ), 1.6 ), fine );
      float bowl = exp( - pow2( off.y * 1.9 ) ) * ( 0.35 + 1.25 * ribs ) + 0.10;
      float edge = max( abs( q.x ), abs( q.y ) );
      float hot = ( 0.55 * bowl + 7.5 * glow * glow * glow + 1.3 * glow * ( 0.55 + ribs ) ) * ( 0.3 + 1.5 * grey + 0.5 * glow ) * ( 1.0 - 0.72 * smoothstep( 0.78, 1.0, edge ) ) * seam;
      color += uCarLights * mix( vec3( 1.0, 0.64, 0.31 ), vec3( 1.0, 0.91, 0.76 ), saturate( glow * 1.5 ) ) * hot * mix( 0.6, 6.0, smoothstep( 0.55, 1.0, v.z ) );
    }
    if ( tryOn( 4.0 ) ) { // TRY 4: the lamp sits deep under the edge of the nose
      float brow = smoothstep( 1.05, 0.1, q.y ); // 0 at the top
      float corner = 1.0 - 0.55 * smoothstep( 0.55, 1.0, max( abs( q.x ), abs( q.y ) ) );
      color *= mix( 1.0, mix( 0.22, 1.0, brow * brow ) * mix( 1.0, corner, 0.7 ) * 0.92, 1.0 - 0.8 * uCarLights );
    }
    // the outside of the glass
    float shine = 0.04 + 0.96 * pow( 1.0 - saturate( dot( n, v ) ), 5.0 );
    color = color * ( 1.0 - shine ) + skyAt( reflect( - v, n ), 0.004 ) * shine * seam;
    if ( tryOn( 4.0 ) ) { // TRY 4: and its glass mirrors the sky as one soft band
      vec3 r = reflect( - v, normalize( n + vec3( q * vec2( 0.10, 0.16 ), 0.0 ) ) );
      color += vec3( 0.80, 0.86, 1.0 ) * luminance( uSkyLight ) * 0.5 * smoothstep( 0.52, 0.80, r.y ) * seam * ( 1.0 - uCarLights );
    }
    // satin black, round on top, and the ring of steel in it
    vec2 way = max( box, 0.0 );
    way = ( way.x + way.y > 0.0 ? normalize( way ) : ( box.x > box.y ? vec2( 1.0, 0.0 ) : vec2( 0.0, 1.0 ) ) ) * sign( from );
    float round1 = clamp( 1.0 + rim / 0.0028, - 1.0, 1.0 ); // 1 on the outside, - 1 at the ring
    vec3 r = reflect( - v, normalize( n + vec3( way * round1 * 0.75, 0.0 ) ) );
    vec3 black = luminance( light ) * vec3( 0.0125, 0.0125, 0.013 ) * ( 1.0 + 0.8 * r.y ) + 0.045 * mix( vUnder, skyAt( r, 0.25 ), smoothstep( - 0.2, 0.1, r.y ) );
    black += vec3( 1.0, 0.80, 0.55 ) * uCarLights * 0.12 * saturate( - round1 ); // lit by its own lamp
    color = mix( color, black * ( 1.0 - smoothstep( - 0.0009, 0.0, rim ) ), collar );
    vec3 steel = luminance( light ) * vec3( 0.42, 0.41, 0.39 ) * ( 0.75 + 0.35 * way.y ) + vec3( 1.0, 0.80, 0.55 ) * uCarLights * 0.5;
    color = mix( color, steel, ring );
    return vec4( color, 1.0 );
  }
`;

const fragmentShader = /* glsl */ `
  ${fragmentHead}
  ${lens}
  // satin, black, plastic of the grille, chrome, rim, lines, rubber, red, amber, cabin: color, roughness
  const vec4 LOOKS[ 13 ] = vec4[ 13 ](
    vec4( 0.0030, 0.0030, 0.0034, 0.02 ), vec4( 0.012, 0.012, 0.013, 0.42 ), vec4( 0.004, 0.004, 0.004, 0.8 ),
    vec4( 0.015, 0.015, 0.016, 0.34 ), vec4( 0.78, 0.79, 0.80, 0.05 ), vec4( 0.62, 0.47, 0.24, 0.24 ),
    vec4( 0.84, 0.57, 0.27, 0.28 ), vec4( 0.013, 0.013, 0.014, 0.74 ), vec4( 0.24, 0.006, 0.008, 0.06 ),
    vec4( 0.62, 0.19, 0.012, 0.12 ), vec4( 0.016, 0.015, 0.016, 0.7 ), vec4( 0.0, 0.0, 0.0, 0.01 ), vec4( 0.0 )
  );
  const float METAL[ 13 ] = float[ 13 ]( 0.0, 0.0, 0.0, 0.0, 1.0, 0.85, 0.25, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0 );

  void main() {
    int kind = int( vShade.z + 0.5 );
    vec3 v = normalize( uEye - vPlace );
    vec3 n = normalize( vLook );
    if ( dot( n, v ) < 0.0 ) n = normalize( n - v * ( dot( n, v ) - 0.02 ) ); // the last sliver of an edge
    bool lip = tryOn( 64.0 ) && kind == 0 && abs( vMeters.z ) > 0.78 && vMeters.x > - 0.2 && vMeters.x < 0.72 && n.z > 0.32; // TRY 64: the lip of the wheel arch, seen from in front
    if ( lip ) n = normalize( vec3( - sign( vMeters.z ), 0.12, 0.3 ) );
    #ifdef LENS
      gl_FragColor = layer < 4.0 ? vec4( mix( 0.8 * uSkyLight, headlight( n, v ).rgb, uCarLights ), 1.0 ) : headlight( n, v );
    #else
    vec4 look = LOOKS[ kind ];
    vec3 color = look.rgb;
    float rough = look.a;
    float metal = METAL[ kind ];
    float coat = kind == 0 ? 1.0 : 0.0; // clear lacquer over everything painted
    if ( tryOn( 1.0 ) ) { // TRY 1: four blacks
      if ( kind == 1 ) color *= 2.6;
      if ( kind == 2 ) color *= 3.0;
      if ( kind == 3 ) color *= 3.2;
      if ( kind == 10 ) color *= 2.0;
    }

    // the wheels: how far from their axle, and which way that is
    bool wheel = false;
    if ( ( kind == 4 || kind == 5 || kind == 7 ) && vMeters.y < 0.67 && abs( vMeters.z ) > 0.42 ) {
      vec2 at = vec2( toTire( vMeters.xz ).x, vMeters.y - 0.306 );
      float r = length( at );
      wheel = r < 0.36;
      if ( wheel ) {
        at /= max( r, 1e-3 );
        vec2 ahead = vMeters.x < - 1.4 ? vec2( 0.0, 1.0 ) : vec2( ${(-Math.sin(STEER)).toFixed(4)}, ${Math.cos(STEER).toFixed(4)} );
        vec3 away = vec3( ahead.x * at.x, at.y, ahead.y * at.x );
        float pixel = fwidth( r );
        if ( kind == 7 ) {
          // the side of a tire is never smooth: a few raised rings, and short ribs at the shoulder
          vec4 off = ( r - vec4( 0.2215, 0.2275, 0.3125, 0.3165 ) ) / 0.0013;
          n += away * dot( off * exp( - off * off ), vec4( 1.7 ) ) * ( 1.0 - smoothstep( 0.0008, 0.003, pixel ) );
          float ribs = smoothstep( 0.3175, 0.3195, r ) * smoothstep( 0.337, 0.334, r ) * ( 1.0 - smoothstep( 0.002, 0.005, pixel ) );
          n += vec3( - ahead.x * at.y, at.x, - ahead.y * at.y ) * sin( atan( at.y, at.x ) * 150.0 ) * 0.25 * ribs;
          n = normalize( n );
          color *= 3.0 + 2.0 * smoothstep( 0.265, 0.215, r ); // rubbed grey next to the rim
          if ( tryOn( 16.0 ) ) color *= 1.3; // TRY 16
        } else {
          // bare aluminium from the lathe with its fine grooves, or gold paint. Both under clear lacquer
          coat = 1.0;
          if ( kind == 4 ) {
            color = vec3( 0.80, 0.775, 0.74 );
            n = normalize( n + away * ( speck( vec2( r * 900.0, 3.0 ) ) - 0.5 ) * 0.35 * ( 1.0 - smoothstep( 0.0006, 0.002, pixel ) ) );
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
        color = mix( color, vec3( 0.66, 0.36, 0.11 ), gold );
        metal = 0.55 * gold;
        rough = mix( rough, 0.32, gold );
      }
      // the nose is made of painted rubber: a little softer than the metal behind it
      float skin = smoothstep( 0.68, 0.74, vMeters.x );
      rough = mix( rough, mix( 0.105, 0.06, smoothstep( 0.35, 0.41, vMeters.y ) ), skin * ( 1.0 - metal ) );
    }

    // the badge between the lights: two silver edges with a dark groove, red enamel folded in the
    // middle, and the small star. Millimeters, the corners are those of badge() in parts.py
    float enamel = 0.0;
    float silver = 0.0;
    if ( kind == 8 ) {
      vec2 at = vec2( abs( vMeters.z ), vMeters.y ) * 1000.0;
      const vec2 TOP = vec2( 10.0, - 36.0 ) / 37.363;
      const vec2 SIDE = vec2( - 116.0, 36.0 ) / 121.458;
      float top = dot( at - vec2( 0.0, 654.0 ), TOP );
      float flank = dot( at - vec2( 36.0, 664.0 ), SIDE );
      float deep = min( top, flank ); // from the edge
      float pixel = max( length( vec2( dFdx( at.y ), dFdy( at.y ) ) ), 0.05 );
      vec3 step1 = smoothstep( - 0.6 * pixel, 0.6 * pixel, deep - vec3( 3.8, 5.8, 9.0 ) );
      enamel = step1.z;
      silver = 1.0 - step1.x + step1.y - step1.z;
      vec2 star = sqrt( abs( vec2( at.x, at.y - 636.0 ) ) / vec2( 10.0, 6.5 ) );
      float ray = 1.0 - star.x - star.y;
      ray = smoothstep( 0.0, 0.10 + 0.05 * pixel, ray ) * enamel;
      silver = mix( silver, 1.0, 0.85 * ray );
      enamel *= 1.0 - 0.85 * ray;
      // the edges are half round
      vec2 lean = top < flank ? TOP : SIDE;
      float bow = ( deep < 4.8 ? ( deep - 1.9 ) / 1.9 : ( deep - 7.4 ) / 1.6 ) * ( 1.0 - step1.z );
      n = normalize( n + vec3( 0.0, lean.y, lean.x * sign( vMeters.z ) ) * clamp( bow, - 1.0, 1.0 ) * 0.7 * smoothstep( 2.5, 0.8, pixel ) );
      // the half that looks to the light and the one that looks away
      color = vec3( 0.004 ) + enamel * vec3( 0.42, 0.006, 0.009 ) * mix( 1.0, 0.42, smoothstep( - 0.7 * pixel, 0.7 * pixel, vMeters.z * 1000.0 ) );
      color = mix( color, vec3( 0.80, 0.79, 0.77 ), silver );
      metal = silver;
      rough = mix( 0.06, 0.16, silver );
    }

    // the gold lines around the lights and along the bottom: a wide one, a hair of black, a fine one
    float hair = 0.0;
    float across = vShade.w * 1.25; // from 0 to 1. Printed letters have the same number everywhere
    float pixel = length( vec2( dFdx( across ), dFdy( across ) ) );
    if ( kind == 6 && ( pixel > 0.001 || vShade.w < 0.9 ) ) {
      pixel = max( pixel, 1e-4 );
      // as much of it as the pixel covers
      if ( vMeters.y > 0.49 || vMeters.y < 0.24 ) {
        vec2 gap = vMeters.y > 0.49 ? vec2( 0.66, 0.76 ) : vec2( 0.59, 0.69 );
        vec2 inside = clamp( ( vec2( across ) - gap ) / pixel + 0.5, 0.0, 1.0 );
        hair = 0.9 * ( inside.x - inside.y );
      }
      hair = max( hair, 1.0 - clamp( ( 0.45 - abs( across - 0.5 ) ) / pixel + 0.5, 0.0, 1.0 ) );
    }

    // printed on: the name is yellow, and so is the line along the bottom
    if ( kind == 6 && ( vMeters.y > 0.686 || vMeters.y < 0.24 ) ) {
      color = vec3( 0.86, 0.48, 0.075 );
    }
    if ( hair > 0.0 ) {
      color = mix( color, vec3( 0.004 ), hair );
      metal *= 1.0 - hair;
    }

    // light from everywhere
    float sky = vShade.x;
    float ground = vShade.y;
    if ( lip ) { sky = 0.6; ground = 0.4; }
    #ifdef GLASS
      if ( layer < 4.0 ) { sky = 0.8; ground = 0.15; } // what is behind the glass does not matter yet
    #endif
    float faces = dot( n, OUTSIDE_SUN );
    float sun = 0.0;
    if ( faces > 0.0 && uFacadeNight < 0.98 ) sun = smoothstep( 0.0, 0.1, faces ) * SUN_ON_CAR * smoothstep( 0.12, 0.5, sky + ground );
    vec3 light = uSkyLight * sky * ( 0.75 + 0.35 * n.z ) + vUnder * ground;
    light += uSunLight * sun * max( faces, 0.0 ) * RECIPROCAL_PI;
    // the glow of the wall on whatever looks at it
    light += HALO * max( - n.z, 0.0 ) * 0.10;
    if ( tryOn( 8.0 ) && vMeters.x < - 0.75 && vMeters.y > 0.72 && abs( vMeters.z ) < 0.74 && ( kind == 1 || kind == 2 || kind == 10 ) ) // TRY 8: what comes in through the windows
      light += mix( vec3( 1.0, 0.86, 0.68 ) * 1.5, vec3( 0.5, 0.6, 1.0 ) * 0.2, uFacadeNight ) * ( 0.55 + 0.45 * n.y );
    if ( ( tryOn( 1.0 ) && ( kind == 1 || kind == 2 || kind == 3 || kind == 10 ) ) || ( tryOn( 16.0 ) && kind == 7 ) ) // TRY 1, 16: the open sky above
      light += vec3( 1.0, 0.95, 0.86 ) * 1.7 * sky * ( 0.3 + 0.7 * max( n.y, 0.0 ) ) * ( 1.0 - 0.75 * uFacadeNight ) * ( 1.0 - smoothstep( 1.1, 1.18, vMeters.y ) );
    // and what the headlights spill on everything right next to them
    if ( uCarLights > 0.0 && vMeters.x > 0.55 ) {
      vec3 lamp = vec3( abs( vMeters.x - 0.9 ), vMeters.y - 0.585, max( abs( abs( vMeters.z ) - 0.56 ) - 0.14, 0.0 ) );
      float near = dot( lamp, lamp );
      light += vec3( 1.0, 0.78, 0.5 ) * uCarLights * ( 2.4 * exp( - near * 60.0 ) + 0.55 * exp( - near * 11.0 ) * ( 0.5 + 0.5 * saturate( n.z ) ) );
    }
    // small things deep in the nose: the mesh, the letters, the parking lights
    bool letters = kind == 4 && vMeters.z < - 0.255 && vMeters.z > - 0.36 && abs( vMeters.y - 0.585 ) < 0.04 && vMeters.x < 0.95 && vMeters.x > 0.8;
    bool parking = kind == 9 && vMeters.x > 0.7;
    float wire = 0.0;
    vec2 pane = vec2( abs( vMeters.z ) - 0.424, vMeters.y - 0.378 ); // from its middle, in meters
    if ( parking ) {
      // four panes of smoked amber glass in a thin frame of steel, ribbed on the inside
      light += uSkyLight * 0.45;
      float pixel = max( fwidth( pane.x ), fwidth( pane.y ) );
      vec2 inside = vec2( 0.062, 0.029 ) - abs( pane );
      float wide = max( 0.0007, pixel * 0.5 );
      wire = ( 1.0 - smoothstep( wide, wide * 2.0, min( abs( pane.x ), abs( pane.y ) ) ) ) * min( 1.0, 0.0011 / wide );
      wire = max( wire, ( 1.0 - smoothstep( 0.0012, 0.0012 + pixel, min( inside.x, inside.y ) ) ) * ( pane.x < 0.0 || pane.y < 0.0 ? 1.0 : 0.35 ) );
      float ribs = cos( pane.x * 1850.0 ) * ( 1.0 - smoothstep( 0.0009, 0.0021, pixel ) );
      float streak = speck( vec2( pane.x * 520.0, 2.0 + step( pane.y, 0.0 ) * 5.0 ) );
      float bulb = exp( - dot( pane - vec2( 0.034, 0.011 ), ( pane - vec2( 0.034, 0.011 ) ) * vec2( 1500.0, 4200.0 ) ) );
      color = mix( vec3( 0.030, 0.017, 0.011 ), vec3( 0.52, 0.150, 0.014 ), 0.42 + 0.58 * bulb ) * ( 0.88 + 0.24 * streak ) * ( 1.0 + 0.22 * ribs );
      color += vec3( 0.13, 0.11, 0.08 ) * smoothstep( 0.6, 1.0, streak ) * smoothstep( - 0.008, - 0.024, pane.y ); // the edge at the bottom catches light
      color = mix( color, vec3( 0.20, 0.195, 0.18 ), wire );
      color *= smoothstep( 0.5, 0.8, n.z ); // its sides sit deep in the bumper
    }
    vec3 result = color * ( 1.0 - metal ) * light;
    if ( kind == 8 ) {
      result += color * enamel * luminance( uSkyLight ) * 2.0; // red enamel stays red in the shade
      result += color * uCarLights * 0.3; // the badge between the lamps
      result += vec3( 0.26, 0.258, 0.25 ) * silver * luminance( uSkyLight );
    }
    // gold print is full of tiny flakes: some of them always look at the light
    if ( kind == 6 ) result += color * ( 1.0 - hair ) * GOLD_FLAKES * luminance( uSkyLight );
    if ( letters ) result += vec3( 1.0, 0.99, 0.97 ) * luminance( uSkyLight );
    if ( kind == 3 ) result += vec3( 0.12 ) * luminance( uSkyLight ) * smoothstep( 0.6, 0.95, n.z ) * ( 1.0 - 0.6 * uFacadeNight ); // the worn edge of the mesh

    // what it mirrors
    float facing = saturate( dot( n, v ) );
    vec3 mirror = reflect( - v, n );
    float spread = max( length( dFdx( mirror ) ), length( dFdy( mirror ) ) );
    float soft = 0.5 * spread + rough * rough * 0.9;
    // a dent only sees what is in front of it
    float open = sky + ground;
    float seen = saturate( pow( open + facing * 0.15, 1.0 + 1.5 * ( 1.0 - rough ) * ( 1.0 - open ) ) * 1.08 );
    if ( kind == 0 ) seen = mix( 1.0, seen, smoothstep( 0.75, 0.3, open ) );
    vec3 half1 = normalize( v + OUTSIDE_SUN );
    float nh = saturate( dot( n, half1 ) );
    float fresnel = pow( 1.0 - facing, 5.0 );
    vec3 f0 = mix( vec3( 0.04 ), color, metal );
    vec3 shine = ( f0 + ( 1.0 - f0 ) * fresnel * ( 1.0 - rough ) ) * ( 1.0 - 0.6 * enamel );
    // black paint stays black, however bright the wall beside it is. By day the sides need more of
    // it, what they mirror is all that shows their shape. But not where one looks along them
    if ( metal < 0.2 ) house = mix( 0.2, 0.62, smoothstep( 0.7, 0.25, n.z ) * smoothstep( 0.12, 0.42, facing ) * ( 1.0 - uFacadeNight ) );
    #ifdef GLASS
      soft = max( soft, 0.11 ); // it is bent and far away: no single branch in it
    #endif
    vec3 around1 = around( vPlace + n * 0.01, mirror, soft );
    if ( tryOn( 2.0 ) ) { // TRY 2: the open sky right above, between the crowns
      float gap = smoothstep( 0.972 - soft, 0.990 + soft, dot( mirror, vec3( 0.0, 0.9806, - 0.1961 ) ) );
      gap *= smoothstep( 0.06, 0.3, facing ) * ( 1.0 - smoothstep( 1.08, 1.16, vMeters.y ) );
      if ( kind == 0 && vMeters.x > 0.7 && vMeters.y > 0.6 ) gap *= smoothstep( 0.16, 0.5, abs( vMeters.z ) ) * 0.8;
      #ifdef GLASS
        gap *= 0.25;
      #endif
      around1 += mix( vec3( 1.0, 0.93, 0.82 ) * 4.2, vec3( 1.0, 0.82, 0.6 ) * 1.4, uFacadeNight ) * gap;
    }
    // the open sky over the water next to the yard, and once more in the wet boards: long soft lines
    // along every edge of the side
    float line1 = exp( - pow2( ( mirror.y - 0.20 ) / ( 0.15 + soft ) ) ) + 0.6 * exp( - pow2( ( mirror.y + 0.30 ) / ( 0.20 + soft ) ) );
    around1 += uSkyLight * OPEN_SIDE * line1 * smoothstep( 0.1, 0.75, mirror.x ) * smoothstep( 0.6, 0.2, n.z ) * ( 1.0 - uFacadeNight );
    // a camera sees black paint black: the blue of the sky is weaker in it. Gold stays gold
    around1 = mix( vec3( luminance( around1 ) ), around1, metal > 0.0 ? 0.3 : mix( 0.35, 0.7, uFacadeNight ) );
    if ( kind == 4 && ! wheel ) {
      float bright = luminance( around1 );
      around1 = mix( vec3( bright ), around1, 0.4 ) * smoothstep( 0.02, mix( 0.5, 0.12, uFacadeNight ), bright ) * 1.15;
      around1 /= 1.0 + 0.9 * luminance( around1 );
    }
    float a = max( rough * rough, 0.0006 );
    vec3 glint = uSunLight * sun * ggx( nh, sqrt( a * a + 0.00002 ) ) * 0.25 * max( faces, 0.0 );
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
    // the evening light and the house around it would turn everything black on the car into brown
    if ( kind == 0 || kind == 1 || kind == 2 || kind == 3 || kind == 7 ) result = mix( result, luminance( result ) * ( kind == 7 ? vec3( 1.03, 1.0, 0.95 ) : vec3( 0.94, 0.99, 1.08 ) ), ( kind == 7 ? 0.9 : 0.5 ) * ( 1.0 - uFacadeNight ) * ( 1.0 - min( metal * 1.9, 1.0 ) ) );
    // the gaps in front of the hood and in front of the wing
    if ( kind <= 2 && ! lip ) result *= 1.0 - 0.9 * smoothstep( 0.35, 1.1, spread ); // a fold thinner than a pixel would be a dotted line
    if ( kind == 0 ) {
      float side = abs( vMeters.z );
      float hood = vMeters.x - ( 0.884 + side * ( - 0.0207 + side * ( - 0.9605 + side * ( 2.9224 + side * ( - 3.7851 + side * 1.7559 ) ) ) ) );
      float wing = vMeters.x - ${(SEAM / 1000).toFixed(3)};
      vec2 pixel = fwidth( vec2( hood, wing ) );
      vec2 wide = max( vec2( 0.0014 ), pixel * 0.7 );
      vec2 line = ( 1.0 - smoothstep( wide * 0.5, wide * 1.4, abs( vec2( hood, wing ) ) ) ) * min( vec2( 1.0 ), 0.0014 / wide );
      result *= 1.0 - 0.9 * ( side < 0.66 ? line.x * step( 0.68, vMeters.y ) : line.y * step( 0.352, vMeters.y ) );
    }
    // deep in the wheel arch there is nothing to mirror, and rubber never shines
    if ( kind > 0 && kind <= 3 && abs( vMeters.x ) < 0.6 && vMeters.y < 0.6 && abs( vMeters.z ) > 0.4 ) result *= mix( 0.12, 1.0, smoothstep( 0.76, 0.81, abs( vMeters.z ) ) * smoothstep( 0.45, 0.1, n.z ) );
    if ( kind == 1 && vMeters.x > 0.7 ) result *= 0.4; // the box of the headlights
    if ( kind == 7 ) result /= 1.0 + 4.0 * luminance( result );

    if ( kind == 9 && uCarLights > 0.0 ) {
      // the marker lights: a small bulb behind ribbed amber glass, on the side or in the front
      bool side = abs( vMeters.z ) > 0.7;
      vec2 at = side ? vec2( vMeters.x - 0.616, vMeters.y - 0.515 ) : pane * vec2( 0.8, 1.3 );
      float rib = 0.5 + 0.5 * cos( at.x * 1400.0 ) * ( 1.0 - smoothstep( 0.002, 0.006, fwidth( at.x ) ) );
      float bulb = exp( - dot( at, at ) * ( side ? 420.0 : 700.0 ) );
      result += mix( vec3( 0.62, 0.15, 0.008 ), vec3( 1.0, 0.42, 0.07 ), bulb ) * uCarLights * ( 0.22 + 1.7 * bulb * bulb ) * ( 0.7 + 0.5 * rib ) * ( 1.0 - 0.8 * wire );
    }
    #ifdef GLASS
      float glassy = 0.05 + 0.95 * fresnel;
      if ( tryOn( 8.0 ) ) around1 += mix( vec3( 0.80, 0.86, 1.0 ) * 0.9, vec3( 0.25, 0.34, 0.6 ) * 0.25, uFacadeNight ) * smoothstep( 0.30, 0.85, mirror.y ) * smoothstep( 0.1, - 0.5, mirror.z ) * mix( 0.45, 1.25, smoothstep( 0.95, 1.2, vMeters.y ) ) * smoothstep( 0.05, 0.3, facing );
      float alpha = 1.0 - ( tryOn( 8.0 ) ? 0.6 : 0.42 ) * ( 1.0 - glassy );
      gl_FragColor = vec4( around1 * mix( vec3( 0.42, 0.47, 0.55 ), vec3( 0.45 ), uFacadeNight ) * glassy / alpha, alpha );
    #else
      gl_FragColor = vec4( result, 1.0 );
    #endif
    if ( layer < 4.0 ) gl_FragColor = vec4( 0.8 * light, 1.0 ); // see ../layers.js
    #ifndef GLASS
    if ( uTry > 4095.5 ) { // TRY: looking inside
      float what = uTry - 4096.0;
      vec3 raw = around( vPlace + n * 0.01, mirror, soft );
      if ( what < 0.5 ) gl_FragColor = vec4( raw * 0.3, 1.0 );
      else if ( what < 1.5 ) gl_FragColor = vec4( sky, ground, seen, 1.0 ) * 0.3;
      else if ( what < 2.5 ) gl_FragColor = vec4( ( n * 0.5 + 0.5 ) * 0.3, 1.0 );
      else if ( what < 3.5 ) gl_FragColor = vec4( vec3( float( kind ) / 12.0, fract( float( kind ) * 0.37 ), fract( float( kind ) * 0.71 ) ) * 0.3, 1.0 );
      else if ( what < 4.5 ) gl_FragColor = vec4( vec3( spread ) * 0.3, 1.0 );
      else if ( what < 5.5 ) gl_FragColor = vec4( dot( normalize( vLook ), v ) < 0.12 ? 0.5 : 0.0, kind == 0 ? 0.5 : 0.0, abs( vMeters.z ) > 0.78 ? 0.5 : 0.0, 1.0 );
      else gl_FragColor = vec4( fract( vMeters.x * 10.0 ) * 0.5, fract( vMeters.y * 10.0 ) * 0.5, fract( abs( vMeters.z ) * 10.0 ) * 0.5, 1.0 );
    }
    #endif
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
