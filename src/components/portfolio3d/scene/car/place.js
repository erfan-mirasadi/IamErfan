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
// the tires in meters: the upright line they are steered on (from the middle of the car), how much
// further out their middle is, radius, half their width. And how far the front ones are steered to the
// right of the car (scripts/pontiac/model.py). The rear ones are a little taller than the front ones
export const TIRE = { pin: 0.712, out: 0.0735, radius: 0.3545, half: 0.1385, rear: 2.7605 };
export const STEER = (26 * Math.PI) / 180;
