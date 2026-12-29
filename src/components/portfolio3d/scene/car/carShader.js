import { ShaderMaterial } from "three";
import { facadeHead, facadeUniforms } from "../../daylight/facade";
import { DECK, WALL_LEFT } from "../outdoor/yard";
import { carUniforms } from "./carUniforms";
import { LAMPS, STEER } from "./place";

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
  uniform vec3 uEye;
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

  // The garden behind the visitor: tall trees with the sky between their leaves. Nobody ever looks
  // at them, but black paint without anything sharp in it looks like plastic. 0: sky, 1: leaves
  float garden( vec3 d, float soft ) {
    if ( d.z < - 0.2 || d.y > 0.62 ) return 0.0;
    vec2 at = vec2( atan( d.x, d.z ), d.y );
    float crown = 0.09 + 0.15 * speck( vec2( at.x * 2.6 + 7.3, 0.5 ) ) + 0.08 * speck( vec2( at.x * 7.0, 3.5 ) );
    // branches, twigs, leaves: what is smaller than the spot one sees falls together
    vec3 fine = 1.0 - smoothstep( vec3( 0.02, 0.007, 0.0028 ), vec3( 0.09, 0.03, 0.012 ), vec3( soft ) );
    float deep = ( crown - at.y ) * 6.0; // how far inside the crown
    if ( fine.x > 0.0 ) deep += 0.55 * fine.x * ( speck( at * vec2( 14.0, 17.0 ) ) - 0.5 );
    if ( fine.y > 0.0 ) deep += 0.5 * fine.y * ( speck( at * vec2( 44.0, 50.0 ) + 5.0 ) - 0.5 );
    if ( fine.z > 0.0 ) deep += 0.4 * fine.z * ( speck( at * vec2( 120.0, 135.0 ) ) - 0.5 );
    float edge = 0.05 + soft * 5.0;
    return smoothstep( - edge, edge, deep ) * smoothstep( - 0.2, 0.15, d.z );
  }

  #define NOSE_LIGHT 0.9
  // soft: half the angle that is seen as one spot
  vec3 skyAt( vec3 d, float soft ) {
    vec3 color = vec3( 0.0 );
    if ( uFacadeNight < 0.999 ) {
      vec2 at = vec2( atan( d.z, d.x ) * RECIPROCAL_PI2 + 0.5, asin( clamp( d.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5 );
      at.x -= 0.13; // the sun of the picture to where the light comes from
      color = textureLod( uSky, at, log2( max( soft * 325.0, 1.0 ) ) ).rgb * uSkyDay * ( 1.0 - uFacadeNight );
    }
    if ( uFacadeNight > 0.001 ) {
      float h = abs( d.y );
      vec3 night = mix( vec3( 0.019, 0.023, 0.085 ), vec3( 0.004, 0.007, 0.029 ), smoothstep( 0.0, 0.2, h ) );
      night += vec3( 0.012, 0.03, 0.045 ) * exp( - h * 30.0 ) + vec3( 0.055, 0.07, 0.12 ) * exp( - pow2( ( h - 0.05 ) * 11.0 ) );
      // the moon behind the visitor and the bright mist around it: they draw the edges of a black car
      float moon = max( dot( d, vec3( 0.30, 0.42, 0.856 ) ), 0.0 );
      // a thin line of it: a wide one lies on the paint like dust
      float mist = 0.7 * exp( - pow2( ( d.y - 0.30 ) / ( 0.06 + soft ) ) ) * smoothstep( - 0.25, 0.95, d.z );
      mist += 1.5 * exp( - pow2( ( d.y - 0.16 ) * 5.5 ) ) * smoothstep( 0.02, 0.6, d.x ); // and over the water next to the yard
      night += vec3( 0.30, 0.36, 0.55 ) * ( 0.8 * mist + 1.5 * pow( moon, 70.0 ) + 0.16 * pow( moon, 7.0 ) );
      // and what the house throws into the damp air above it
      night += vec3( 0.17, 0.11, 0.06 ) * exp( - h * 5.0 ) * smoothstep( 0.2, - 0.9, d.z );
      color += night * uFacadeNight * ( d.y < 0.0 ? 0.3 : 1.0 );
    }
    float leaves = garden( d, soft );
    if ( leaves > 0.0 ) color *= mix( vec3( 1.0 ), mix( vec3( 0.055, 0.06, 0.04 ), vec3( 0.2 ), uFacadeNight ), leaves );
    // the last light over the garden behind the visitor: one long soft line on every edge of the nose
    if ( d.z > 0.0 ) color += vec3( 1.0, 0.76, 0.52 ) * NOSE_LIGHT * ( 1.0 - uFacadeNight ) * exp( - pow2( ( d.y - 0.24 ) / ( 0.13 + soft ) ) ) * smoothstep( 0.55, - 0.35, d.x ) * smoothstep( 0.0, 0.5, d.z );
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
    vec3 wall = uWallColor * ( uSkyLight * 0.55 + uSunLight * 0.2 * wallSun( hit ) );
    wall += uWallColor * HALO * 0.42 / ( 0.05 + soft + pow2( max( r - RIM, 0.0 ) ) );
    Sheet s = sheetAt( hit );
    wall += lightBehind( r, s.number ) * 0.5 * s.ray * s.ray;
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
  vec3 around( vec3 p, vec3 d, float soft ) {
    vec3 color = skyAt( d, soft );
    float blend = soft + 0.0015;
    if ( d.z < - 0.001 ) {
      float t = ( WALL_Z - p.z ) / d.z;
      vec3 hit = p + d * t;
      float s = blend * t;
      float on = smoothstep( ${WALL_LEFT.toFixed(1)} - s, ${WALL_LEFT.toFixed(1)} + s, hit.x ) * ( 1.0 - smoothstep( 9.0 - s, 9.0 + s, hit.x ) ) * ( 1.0 - smoothstep( 5.35 - s, 5.35 + s, hit.y ) );
      if ( on > 0.0 ) color = mix( color, wallAt( hit.xy, s ), on );
    }
    if ( d.y < - 0.0005 ) {
      float t = ( YARD_FLOOR - p.y ) / d.y;
      vec3 hit = p + d * t;
      float s = blend * t;
      float on = smoothstep( YARD.x - s, YARD.x + s, hit.x ) * ( 1.0 - smoothstep( YARD.z - s, YARD.z + s, hit.x ) ) * smoothstep( YARD.y - s, YARD.y + s, hit.z ) * ( 1.0 - smoothstep( YARD.w - s, YARD.w + s, hit.z ) );
      if ( on > 0.0 ) color = mix( color, floorAt( hit, d, s ) * 1.7, on ); // the lens of a photographer sees more in the dark half than ours
    }
    return color + vec3( 1.0, 0.56, 0.2 ) * 5.0 * strings( p, d, soft );
  }

  #define PAINT_AT_NIGHT 0.3

  // Between the house next door and the trees one beam of the low sun still gets through, and it
  // falls on the nose of the car: seen along the sun, a soft window a little wider than the car
  float noseBeam( vec3 p ) {
    vec2 at = vec2( p.y, p.z ) - p.x * OUTSIDE_SUN.yz / OUTSIDE_SUN.x;
    return smoothstep( 19.6, 21.4, at.y ) * ( 1.0 - smoothstep( 22.6, 24.0, at.y ) ) * ( 1.0 - uFacadeNight );
  }

  // the sky around that sun: what the nose mirrors of it. The trees stand in front of its lower half
  vec3 lowSun( vec3 d, float soft ) {
    float off = 1.0 - dot( d, OUTSIDE_SUN );
    float wide = 1.0 + soft * 20.0; // the edge of a seam mirrors all of the sky at once: a wide and weak spot, no sparks
    float glow = 5.0 * exp( - off * 16.0 / wide ) / ( wide * wide ) + 0.7 * exp( - off * 5.0 ) / ( 1.0 + soft * 6.0 );
    vec3 color = uSunLight / 17.0 * glow * ( 1.0 - 0.85 * garden( d, soft + 0.02 ) );
    // and the bright sky once more in the wet boards in front of the car: that draws the bumper
    float wet = exp( - pow2( ( d.y + 0.22 ) / ( 0.30 + soft ) ) ) * smoothstep( 0.08 + soft, - 0.30 - soft, d.y );
    color += vec3( 0.60, 0.61, 0.62 ) * 2.9 * wet * smoothstep( 0.1, 0.7, d.z );
    return color;
  }

  float ggx( float nh, float a ) {
    float d = nh * nh * ( a * a - 1.0 ) + 1.0;
    return a * a / ( PI * d * d );
  }
`;

// one square headlight: a silver bowl, photographed from where the visitor starts
// (scripts/pontiac/lamps.py), behind ribbed glass in a frame of steel. What lies deep in it moves
// when the visitor does, the ribs stay on the glass and break it up
const lens = /* glsl */ `
  uniform sampler2D uLamps;
  uniform vec3 uLampSight; // the eye while they were photographed
  ${lampMiddle}

  vec4 headlight( vec3 n, vec3 v ) {
    vec2 at = vMeters.zy;
    bool outer = abs( at.x ) > 0.56;
    vec2 middle = lampMiddle( at );
    vec2 q = ( at - middle ) / vec2( - 0.079, 0.050 ); // - 1 .. 1, x to the right as one looks at it
    vec3 before = normalize( uLampSight - vPlace );
    vec2 slide = v.xy / max( v.z, 0.25 ) - before.xy / before.z;
    float edge = max( abs( q.x ), abs( q.y ) );

    // from the outside to the inside: nothing, the frame, a dark seam, the glass. In meters
    const vec2 HALF = vec2( ${(0.079 * FRAME).toFixed(4)}, ${(0.05 * FRAME).toFixed(4)} );
    vec2 box = abs( q ) * HALF - HALF + 0.0125;
    float rim = length( max( box, 0.0 ) ) + min( max( box.x, box.y ), 0.0 ) - 0.0125;
    float pixel = fwidth( rim );
    float frame = smoothstep( - 0.0056 - pixel * 0.5, - 0.0056 + pixel * 0.5, rim );
    float dark = 0.85 * smoothstep( - 0.0072 - pixel, - 0.0066, rim ) * ( 1.0 - frame ) + 0.40 * smoothstep( - 0.0150, - 0.0066, rim );

    // upright ribs, pressed deeper above and below than in the middle. Too far away to be seen one
    // by one they only blur. Nothing in here may jump from one rib to the next: while the visitor
    // moves every jump would flicker
    float rib = q.x * 14.5 + ( outer ? 0.5 * q.y * smoothstep( 0.3, 0.9, q.x ) : 0.0 );
    float across = fract( rib ) * 2.0 - 1.0;
    float fine = 1.0 - smoothstep( 0.30, 0.75, fwidth( q.x ) * 14.5 );
    float deep = mix( outer ? 0.5 : 0.32, 1.0, smoothstep( 0.18, 0.62, abs( q.y + 0.08 ) ) );
    vec2 p = q * 0.97 - vec2( slide.x, slide.y * 1.5 ) * 0.32 * ( 1.0 - 0.8 * q * q );
    vec2 bend = vec2( sin( rib * PI2 ) * 0.05 * deep * fine, 0.018 * sin( q.x * 9.0 ) * deep );
    vec2 tile = vec2( outer ? 1.0 : 0.0, at.x < 0.0 ? 1.0 : 0.0 );
    vec2 smallest = vec2( 0.5 / 160.0, 0.5 / 101.0 );
    vec2 uv = ( clamp( ( p + bend ) * 0.5 + 0.5, smallest, 1.0 - smallest ) + tile ) * 0.5;
    vec3 glass = textureGrad( uLamps, uv, dFdx( p ) * 0.25, dFdy( p ) * 0.25 ).rgb;
    glass *= glass; // back to light, near enough
    float grey = luminance( glass );
    vec3 light = uSkyLight + uSunLight * 0.055;
    vec3 tint = mix( vec3( 1.13, 1.0, 0.72 ), vec3( 1.0 ), uFacadeNight ); // old glass in the last sun
    light *= mix( 0.42, 1.0, uFacadeNight ); // switched off they never shine
    // That is how it left the factory. Forty-five years later the silver has gone dull: what it
    // mirrors has soft edges, nothing is black or white any more, and every flute of the glass
    // breaks it up a little differently
    float flute = q.x * 23.0 + ( outer ? 0.8 * q.y * smoothstep( 0.3, 0.9, q.x ) : 0.0 );
    float near = 1.0 - smoothstep( 0.14, 0.40, fwidth( q.x ) * 23.0 );
    float own = speck( vec2( flute * 0.9, outer ? 4.5 : 9.5 ) ) - 0.5;
    // small prisms are cast into it, higher ones above and below the middle. They stay where they are,
    // only what is seen through them moves
    float prism = speck( vec2( flute * 0.55 + 30.0, q.y * 5.0 + ( outer ? 2.7 : 7.2 ) ) ) - 0.5;
    vec2 worn = p + vec2( sin( flute * PI2 ) * 0.022 * near, own * 0.10 * deep * near + prism * 0.16 * deep );
    worn = ( clamp( worn * 0.5 + 0.5, smallest * 5.0, 1.0 - smallest * 5.0 ) + tile ) * 0.5;
    vec3 silver = mix( textureLod( uLamps, worn, 1.8 ).rgb, textureLod( uLamps, worn, 3.4 ).rgb, 0.45 );
    silver = mix( vec3( luminance( silver ) ), silver, 0.62 ) * ( 1.0 + 0.24 * own * near + 0.30 * prism );
    silver = 0.07 + 0.73 * silver;
    vec3 color = luminance( light ) * tint * silver * silver * 1.9;
    // every flute is round: one side of it is a little darker
    color *= 1.0 + 0.24 * cos( flute * PI2 + 0.6 ) * near * deep;
    // and level bars across them, above and below. Here and there one of the prisms catches the light
    float bar = q.y * 5.5 + ( outer ? 0.2 : 0.0 );
    float level = ( 1.0 - smoothstep( 0.14, 0.40, fwidth( bar ) ) ) * smoothstep( 0.30, 0.60, abs( q.y + 0.05 ) );
    color *= 1.0 + 0.16 * cos( bar * PI2 ) * level;
    color *= 1.0 + 0.55 * near * deep * smoothstep( 0.62, 0.95, speck( vec2( flute + 3.0, bar * 1.4 + 11.0 ) ) );
    // the road on the glass: a thin film, and more of it where the rain leaves it behind
    vec3 grit = texture2D( uDetailMap, at * 3.1 ).xyz;
    float dust = 0.05 + 0.14 * smoothstep( 0.35, 0.75, grit.z ) + 0.30 * smoothstep( 0.55, 1.0, edge ) * smoothstep( 0.5, - 1.0, q.y );
    color = mix( color, light * vec3( 0.215, 0.205, 0.185 ), dust );
    // the three small feet the lamp is adjusted with
    vec2 foot = ( vec2( abs( q.x ), q.y ) - vec2( 0.85, - 0.77 ) ) * HALF;
    float ring = length( foot ) - 0.0024;
    color = mix( color, light * ( 0.10 + 0.20 * smoothstep( - 0.002, 0.002, foot.y - foot.x ) ), 0.55 * ( 1.0 - smoothstep( 0.0004, 0.0004 + pixel, abs( ring ) - 0.0003 ) ) );
    color *= 1.0 - min( dark, 1.0 );
    // switched on: the whole bowl is full of light, blinding for whoever stands in the beam
    if ( uCarLights > 0.0 ) {
      vec2 off = q - slide * 0.5;
      float bulb = length( off * vec2( 1.0, 0.62 ) );
      float glow = exp( - bulb * bulb * 5.0 );
      // every rib shows the filament once more
      float ribs = mix( 0.44, pow( 0.5 + 0.5 * cos( across * PI ), 1.6 ), fine );
      float bowl = exp( - pow2( off.y * 1.9 ) ) * ( 0.35 + 1.25 * ribs ) + 0.10;
      float hot = ( 0.55 * bowl + 7.5 * glow * glow * glow + 1.3 * glow * ( 0.55 + ribs ) ) * ( 0.3 + 1.5 * grey + 0.5 * glow ) * ( 1.0 - 0.72 * smoothstep( 0.78, 1.0, edge ) ) * ( 1.0 - min( dark, 1.0 ) );
      color += uCarLights * mix( vec3( 1.0, 0.64, 0.31 ), vec3( 1.0, 0.91, 0.76 ), saturate( glow * 1.5 ) ) * hot * mix( 0.6, 6.0, smoothstep( 0.55, 1.0, v.z ) );
    }
    // the outside of the glass
    float shine = 0.04 + 0.96 * pow( 1.0 - saturate( dot( n, v ) ), 5.0 );
    color = color * ( 1.0 - shine ) + skyAt( reflect( - v, n ), 0.004 ) * shine;
    if ( frame > 0.0 ) {
      // satin steel, round on top
      vec2 way = max( box, 0.0 );
      way = ( way.x + way.y > 0.0 ? normalize( way ) : ( box.x > box.y ? vec2( 1.0, 0.0 ) : vec2( 0.0, 1.0 ) ) ) * sign( q );
      float round1 = clamp( 1.0 + rim / 0.0036, - 1.0, 1.0 ); // 1 on the outside, - 1 at the glass
      vec3 r = reflect( - v, normalize( n + vec3( way * round1 * 0.75, 0.0 ) ) );
      vec3 steel = mix( vec3( luminance( vUnder ) ), vUnder, 0.5 ) * 1.5;
      steel = 0.40 * mix( steel, skyAt( r, 0.16 ), smoothstep( - 0.2, 0.1, r.y ) );
      steel += luminance( light ) * vec3( 0.20, 0.198, 0.19 ) * ( 0.7 + 0.5 * r.y );
      steel *= 0.82 + 0.36 * grit.z;
      steel += vec3( 1.0, 0.80, 0.55 ) * uCarLights * 0.5 * saturate( - round1 ); // lit by its own lamp
      color = mix( color, steel * ( 1.0 - smoothstep( - 0.0009, 0.0, rim ) ), frame );
    }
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
    vec4( 0.60, 0.42, 0.20, 0.28 ), vec4( 0.013, 0.013, 0.014, 0.74 ), vec4( 0.24, 0.006, 0.008, 0.06 ),
    vec4( 0.62, 0.19, 0.012, 0.12 ), vec4( 0.016, 0.015, 0.016, 0.7 ), vec4( 0.0, 0.0, 0.0, 0.01 ), vec4( 0.0 )
  );
  const float METAL[ 13 ] = float[ 13 ]( 0.0, 0.0, 0.0, 0.0, 1.0, 0.85, 0.6, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0 );

  void main() {
    int kind = int( vShade.z + 0.5 );
    vec3 v = normalize( uEye - vPlace );
    vec3 n = normalize( vLook );
    if ( dot( n, v ) < 0.0 ) n = normalize( n - v * ( dot( n, v ) - 0.02 ) ); // the last sliver of an edge
    #ifdef LENS
      gl_FragColor = headlight( n, v );
    #else
    vec4 look = LOOKS[ kind ];
    vec3 color = look.rgb;
    float rough = look.a;
    float metal = METAL[ kind ];
    float coat = kind == 0 ? 1.0 : 0.0; // clear lacquer over everything painted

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
          n += away * dot( off * exp( - off * off ), vec4( 0.9 ) ) * ( 1.0 - smoothstep( 0.0008, 0.003, pixel ) );
          float ribs = smoothstep( 0.3175, 0.3195, r ) * smoothstep( 0.337, 0.334, r ) * ( 1.0 - smoothstep( 0.002, 0.005, pixel ) );
          n += vec3( - ahead.x * at.y, at.x, - ahead.y * at.y ) * sin( atan( at.y, at.x ) * 150.0 ) * 0.4 * ribs;
          n = normalize( n );
          color *= 1.6;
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
        color = mix( color, vec3( 0.50, 0.30, 0.085 ), gold );
        metal = 0.55 * gold;
        rough = mix( rough, 0.32, gold );
      }
      // the nose is made of painted rubber: no sheet of metal is that uneven
      float skin = smoothstep( 0.68, 0.74, vMeters.x );
      if ( skin > 0.0 ) {
        rough = mix( rough, mix( 0.30, 0.17, smoothstep( 0.35, 0.41, vMeters.y ) ), skin * ( 1.0 - metal ) ); // calm on the lip below
        n = normalize( n + skin * mix( 0.002, 0.014, smoothstep( 0.40, 0.50, vMeters.y ) ) * vec3( sin( vMeters.z * 31.0 + 1.7 * sin( vMeters.y * 23.0 ) ), sin( vMeters.y * 43.0 + 1.4 * sin( vMeters.z * 17.0 + 0.6 ) ), 0.0 ) );
      }
      // lacquer is never quite flat
      vec3 peel = textureLod( uDetailMap, vMeters.xz * 9.0 + vMeters.y * 7.0, 1.0 + log2( max( length( fwidth( vMeters ) ) * 4600.0, 1.0 ) ) ).xyz * 2.0 - 1.0;
      n = normalize( n + vec3( peel.x, peel.y, - peel.x ) * 0.0045 );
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
      color = vec3( 0.004 ) + enamel * vec3( 0.30, 0.0035, 0.007 ) * mix( 1.0, 0.30, smoothstep( - 0.7 * pixel, 0.7 * pixel, vMeters.z * 1000.0 ) );
      color = mix( color, vec3( 0.80, 0.79, 0.77 ), silver );
      metal = silver;
      rough = mix( 0.06, 0.16, silver );
    }

    // the gold lines around the lights and along the bottom: a wide one, a hair of black, a fine one
    float hair = 0.0;
    if ( kind == 6 && vShade.w < 0.999 && ( vMeters.y > 0.49 || vMeters.y < 0.24 ) ) {
      float pixel = max( length( vec2( dFdx( vShade.w ), dFdy( vShade.w ) ) ), 1e-4 );
      vec2 gap = vMeters.y > 0.49 ? vec2( 0.68, 0.79 ) : vec2( 0.60, 0.71 );
      vec2 inside = clamp( ( vec2( vShade.w ) - gap ) / pixel + 0.5, 0.0, 1.0 ); // as much of it as the pixel covers
      hair = 0.9 * ( inside.x - inside.y );
    }

    // printed on: the name is yellow, and so is the line along the bottom
    if ( kind == 6 && ( vMeters.y > 0.686 || vMeters.y < 0.24 ) ) {
      color = vec3( 0.78, 0.47, 0.065 );
      metal = 0.25;
    }
    if ( hair > 0.0 ) {
      color = mix( color, vec3( 0.004 ), hair );
      metal *= 1.0 - hair;
    }

    // light from everywhere
    float sky = vShade.x;
    float ground = vShade.y;
    float faces = dot( n, OUTSIDE_SUN );
    float sun = 0.0;
    if ( faces > 0.0 && uFacadeNight < 0.98 ) sun = smoothstep( 0.0, 0.1, faces ) * SUN_ON_CAR * smoothstep( 0.12, 0.5, sky + ground );
    float beam = noseBeam( vPlace ) * smoothstep( 0.0, 0.25, faces ) * smoothstep( 0.12, 0.5, sky + ground );
    sun = max( sun, 0.35 * beam );
    vec3 light = uSkyLight * sky * ( 0.75 + 0.35 * n.z ) + vUnder * ground;
    light += uSunLight * sun * max( faces, 0.0 ) * RECIPROCAL_PI;
    // the glow of the wall on whatever looks at it
    light += HALO * max( - n.z, 0.0 ) * 0.10;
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
      color = mix( vec3( 0.030, 0.017, 0.011 ), vec3( 0.21, 0.074, 0.011 ), 0.05 + 0.70 * bulb ) * ( 0.88 + 0.24 * streak ) * ( 1.0 + 0.22 * ribs );
      color += vec3( 0.13, 0.11, 0.08 ) * smoothstep( 0.6, 1.0, streak ) * smoothstep( - 0.008, - 0.024, pane.y ); // the edge at the bottom catches light
      color = mix( color, vec3( 0.20, 0.195, 0.18 ), wire );
    }
    vec3 result = color * ( 1.0 - metal ) * light;
    if ( kind == 8 ) {
      result += color * enamel * luminance( uSkyLight ) * 1.1; // red enamel stays red in the shade
      result += color * uCarLights * 0.3; // the badge between the lamps
      result += vec3( 0.26, 0.258, 0.25 ) * silver * luminance( uSkyLight );
    }
    if ( letters ) result += vec3( 0.20, 0.203, 0.21 ) * uSkyLight;
    if ( kind == 3 ) result += vec3( 0.055 ) * luminance( uSkyLight ) * smoothstep( 0.6, 0.95, n.z ) * ( 1.0 - 0.6 * uFacadeNight ); // the worn edge of the mesh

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
    vec3 around1 = around( vPlace + n * 0.01, mirror, soft );
    // a camera sees black paint black: the blue of the sky is weaker in it. Gold stays gold
    around1 = mix( vec3( luminance( around1 ) ), around1, metal > 0.0 ? 0.3 : 0.5 );
    if ( kind == 4 && ! wheel ) {
      float bright = luminance( around1 );
      around1 = mix( vec3( bright ), around1, 0.4 ) * smoothstep( 0.02, mix( 0.5, 0.12, uFacadeNight ), bright ) * 1.15;
      around1 /= 1.0 + 0.9 * luminance( around1 );
    }
    float a = max( rough * rough, 0.0006 );
    vec3 glint = uSunLight * sun * ggx( nh, sqrt( a * a + 0.00002 ) ) * 0.25 * max( faces, 0.0 );
    if ( coat > 0.0 ) {
      float lacquer = 0.045 + 0.955 * fresnel;
      if ( metal > 0.0 ) {
        // gold film under the lacquer. The wheels are not that smooth: they also catch light from all sides
        float film = luminance( around( vPlace, mirror, 0.35 ) );
        film = wheel ? film * 1.5 * seen + luminance( light ) * 0.6 : film * 1.1;
        result += color * metal * ( film + uSunLight * sun * ggx( nh, 0.16 ) * 0.25 );
      }
      // at night the photographer opens the lens for the paint: without it the sides sink into the dark
      result = result * ( 1.0 - lacquer ) + ( around1 * seen * ( 1.0 + PAINT_AT_NIGHT * uFacadeNight ) + min( glint, 60.0 ) ) * lacquer;
      // no lacquer is without dust and fine scratches: in the beam they catch the light, and the shape of the nose shows
      result += uSunLight * beam * faces * ( 0.0002 + 0.0007 * ggx( nh, 0.27 ) + 0.0008 * ggx( nh, 0.13 ) );
    } else result += ( around1 * seen + min( glint, 40.0 ) ) * shine;
    // the evening light and the house around it would turn everything black on the car into brown
    float sunny = noseBeam( vPlace ) * smoothstep( 0.12, 0.5, sky + ground );
    if ( kind == 0 || kind == 1 || kind == 2 || kind == 3 || kind == 7 ) {
      float bright = luminance( result );
      // only what the nose mirrors of the evening behind the visitor keeps the colour of the sun, as on the wall
      vec3 tint = mix( vec3( 0.94, 0.99, 1.08 ), vec3( 1.26, 0.95, 0.60 ), sunny * smoothstep( 0.0, 0.5, mirror.z ) * smoothstep( - 0.15, 0.1, mirror.y ) * smoothstep( 0.005, 0.03, bright ) );
      result = mix( result, bright * tint, 0.85 * ( 1.0 - uFacadeNight ) * ( 1.0 - min( metal * 1.9, 1.0 ) ) );
    }
    if ( sunny > 0.0 ) result += lowSun( mirror, soft ) * sunny * seen * ( coat > 0.0 ? 0.045 + 0.955 * fresnel : luminance( shine ) * ( metal > 0.5 ? 0.5 : 0.4 ) );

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
      float alpha = 1.0 - 0.42 * ( 1.0 - glassy );
      gl_FragColor = vec4( around1 * glassy / alpha, alpha );
    #else
      gl_FragColor = vec4( result, 1.0 );
    #endif
    #endif
  }
`;

const materialOf = (name, defines, more) => {
  const material = new ShaderMaterial({ name, vertexShader, fragmentShader, defines, ...more });
  // shared with the wall and the floor of the house, so not a copy
  material.uniforms = { ...facadeUniforms, ...carUniforms };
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
