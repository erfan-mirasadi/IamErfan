import { CAR, LAMPS, METER, YARD_FLOOR, fromCar } from "./place";

const vec3 = (v) => `vec3( ${v.map((n) => n.toFixed(4)).join(", ")} )`;

/** The part of the floor that carShade.js draws the shadow of, in meters of the car: x, z. */
export const SHADE_AREA = ["vec2( - 7.5, - 4.5 )", "vec2( 2.5, 4.5 )"];

export const carShape = /* glsl */ `
  float roundBox( vec3 p, vec3 size, float r ) {
    vec3 q = abs( p ) - size + r;
    return length( max( q, 0.0 ) ) + min( max( q.x, max( q.y, q.z ) ), 0.0 ) - r;
  }
  // its rough shape: the body, the cabin that leans, and the tires. Meters
  float carShape( vec3 p ) {
    float nose = max( p.x - 0.72, 0.0 );
    vec3 body = vec3( p.x + 1.38, p.y - 0.555 + nose * 0.05, abs( p.z ) + nose * 0.13 );
    float d = roundBox( body, vec3( 2.44, 0.27 - clamp( nose, 0.0, 0.4 ) * 0.06, 0.915 ), 0.09 );
    vec3 cabin = vec3( p.x + 1.72, p.y - 1.03, p.z );
    cabin.x += sign( cabin.x ) * ( p.y - 0.8 ) * 0.9;
    d = min( d, roundBox( cabin, vec3( 1.12, 0.265, 0.72 - ( p.y - 0.8 ) * 0.45 ), 0.1 ) * 0.8 );
    vec3 tire = vec3( p.x < - 1.4 ? p.x + 2.75 : p.x, p.y - 0.336, abs( p.z ) - 0.75 );
    return min( d, max( length( tire.xy ) - 0.336, abs( tire.z ) - 0.1 ) );
  }
`;

// What the car does to the floor around it: its shadow, its reflection in the wet boards and, at
// night, the light of its headlights. Used by the floor (daylight/facade.js) and by the car itself.
export const carGround = /* glsl */ `
  const float YARD_FLOOR = ${YARD_FLOOR.toFixed(3)};
  const vec3 LAMP_L = ${vec3(fromCar(LAMPS[0][0], LAMPS[0][1], (LAMPS[0][2] + LAMPS[1][2]) / 2))};
  const vec3 LAMP_R = ${vec3(fromCar(LAMPS[2][0], LAMPS[2][1], (LAMPS[2][2] + LAMPS[3][2]) / 2))};
  uniform float uCarHere; // 0 = it is not there
  uniform float uCarLights;
  uniform sampler2D uCarShade;

  // house coordinates -> meters of the car: x forward, y up, z to its right
  vec3 toCar( vec3 p ) { return vec3( ( p.z - ${CAR.z.toFixed(2)} ), p.y - YARD_FLOOR, ${CAR.x.toFixed(2)} - p.x ) / ${METER.toFixed(1)}; }
  ${carShape}
  // how much of the sky the floor still sees next to the car and under it
  float carSky( vec3 p ) {
    if ( uCarHere < 0.5 ) return 1.0;
    vec3 q = toCar( p );
    vec2 off = abs( q.xz - vec2( - 1.37, 0.0 ) ) - vec2( 2.35, 0.84 );
    float d = length( max( off, 0.0 ) ) + min( max( off.x, off.y ), 0.0 );
    float open = smoothstep( - 0.42, 0.75, d );
    // the tires stand on it
    vec2 t = vec2( q.x < - 1.4 ? q.x + 2.75 : q.x, abs( q.z ) - 0.75 );
    float tire = length( max( abs( t ) - vec2( 0.06, 0.09 ), 0.0 ) );
    return ( 0.04 + 0.96 * open ) * smoothstep( - 0.03, 0.2, tire );
  }

  // and how much of the sun gets past it, see carShade.js
  float carSun( vec3 p ) {
    if ( uCarHere < 0.5 ) return 1.0;
    vec2 at = ( toCar( p ).xz - ${SHADE_AREA[0]} ) / ( ${SHADE_AREA[1]} - ${SHADE_AREA[0]} );
    vec2 off = abs( at - 0.5 );
    return max( off.x, off.y ) > 0.5 ? 1.0 : textureLod( uCarShade, at, 0.0 ).r;
  }

  // the headlights on a surface: two soft cones, and what they spread to the sides
  float carBeams( vec3 p, vec3 n ) {
    float sum = 0.0;
    for ( int i = 0; i < 2; i ++ ) {
      vec3 v = p - ( i == 0 ? LAMP_L : LAMP_R );
      float far = length( v );
      v /= max( far, 1e-3 );
      float ahead = dot( v, vec3( 0.0, - 0.045, 0.99899 ) );
      float cone = 0.32 * smoothstep( - 0.45, 0.7, ahead ) + 0.10 * smoothstep( 0.80, 0.985, ahead ) + smoothstep( 0.955, 0.9985, ahead );
      sum += cone * max( dot( n, - v ), 0.0 ) / ( 0.4 + far * far * 0.16 );
    }
    return sum * uCarLights;
  }
`;
