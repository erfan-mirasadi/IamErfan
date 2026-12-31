// Where the car stands, in house coordinates: nose away from the house, on the wooden yard. One meter is
// 2.5 units there. The model is in meters: x forward from its front axle, y up, z to its right.
export const METER = 2.5;
export const YARD_FLOOR = -1.021;
export const CAR = { x: -9.3, z: 24.3 };
const LIFT = 0.044; // the zero of the model is that much above the ground

/** meters of the car -> house coordinates */
export const fromCar = (x, y, z) => [CAR.x - z * METER, YARD_FLOOR + (y + LIFT) * METER, CAR.z + x * METER];

// where they were photographed from (scripts/pontiac/lamps.py)
export const LAMP_SIGHT = [2.84, 0.64, -0.656];
// middle of every headlight in meters of the car: the glass of the model (scripts/pontiac/model.py)
export const LAMPS = [
  [0.785, 0.5975, -0.4545],
  [0.785, 0.5955, -0.6205],
  [0.785, 0.5975, 0.4545],
  [0.785, 0.5955, 0.6205],
];
// the two inner ones are dipped
export const INNER_LAMP = 0.35;
// they shine straight ahead: how much of one gets to an eye. way: from the lamp to the eye, in the house
export const inBeam = /* glsl */ `
  float inBeam( vec3 way ) { return 1.0 - smoothstep( 0.12, 0.42, abs( way.x ) / max( way.z, 1e-3 ) ); }
`;
// where the hood mirrors the sun to whoever stands in front of the car: right beside the ridge in its middle, between
// the tail of the bird and the front edge, in meters. way: the paint would have to look there to do it, in the house
export const GLINT = { at: [0.75, 0.76, -0.05], way: [-0.313, 0.279, 0.908] };
// the tires in meters: how far out their middle is, radius, half their width, how far behind the front ones
// the rear ones are (scripts/pontiac/model.py). The rear ones are a little taller than the front ones
export const TIRE = { side: 0.7855, radius: 0.3545, half: 0.1385, rear: 2.7605 };
