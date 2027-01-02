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
// The opening view of the car was photographed once (scripts/pontiac/picture.py), and by day that photograph lies on its
// paint and its windshield. eye: where it was taken from, in the house. look: the axes of that camera, one row per axis of
// the house. frame: its left and lower edge, its width and its height, one unit in front of the eye
export const PICTURE = {
  eye: [-6.8553, 1.6213, 32.0914],
  look: [0.99823, 0.0057, -0.05919, 0, 0.9954, 0.09585, 0.05946, -0.09568, 0.99363],
  frame: [-0.83248, -0.2617, 0.77271, 0.41989],
};
// The same file shows a wheel on its right, straight from the side (scripts/pontiac/wheels.mjs). In parts of its width:
// how much belongs to the car, where the wheel begins. around: how far it goes, in radii of the tire
export const WHEEL = { car: 1060 / 1652, from: 1076 / 1652, around: 1.02 };
// the tires in meters: the upright line they are steered on (from the middle of the car), how much further out their
// middle is, radius, half their width, how far behind the front ones the rear ones are. Those are a little taller.
// And how far the front ones are steered to the right of the car (scripts/pontiac/model.py and wheels.mjs)
export const TIRE = { pin: 0.712, out: 0.0735, radius: 0.3545, half: 0.1385, rear: 2.7605 };
export const STEER = (6 * Math.PI) / 180;
