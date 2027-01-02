// The miniature of the house: the loading screen, the small house in the corner and the map are all this one.
// The pages and the scripts that make its pictures (scripts/maket) both read this.

export const PIVOT = [-1.3, 1.2, 8.8]; // the house turns around this: the middle of its floor plan

// How its pictures see it, lying down and upright. span: so many meters a picture is wide. high: its height, if
// it is 1 wide. middle: what stands in the middle, in meters on the screen (right, up) from the middle of the
// floor plan
export const MAKET = {
  wide: { yaw: 1.1, pitch: 0.82, span: 55, high: 0.56, middle: [0.2, 1.2] },
  tall: { yaw: 0.2, pitch: 0.76, span: 29, high: 1.4, middle: [-0.8, -0.9] },
};

// The large map. span: the meters that have to fit on the screen, with the names. middle: as above
export const MAP = {
  wide: { span: { wide: 58, high: 25.4 }, middle: [1.6, 1.6] },
  tall: { span: { wide: 28.2, high: 42.6 }, middle: [-0.8, -1.1] },
};

export const FLOOR = -1.04;
export const HIGHEST = 5; // meters over the floor: nothing in the miniature is higher
// the floor each place has, in the order of PLACES in things.js: [x, z, x, z] in meters
export const AREAS = [
  [-11.4, 14.4, -5.6, 27.8], // outside, with the car
  [-4.3, -14.2, -0.75, -12.7], // door
  [-0.75, -12.7, 1.1, -9.9], // garden
  [-6.4, 2.2, -0.6, 9.9], // art
  [-11, -0.9, -8.2, 6.7], // gym
  [1.1, 1.2, 8.1, 10.5], // lab
  [-11, 7, -7.4, 10.4], // workshop
  null, // contact is the end of the walk, not a room
];
// Where the house turns real on the walk: [x, z, when the walk comes there, how far it reaches], and after
// that it spreads slowly. One for every place and for what lies between them
export const REAL = [
  [-3.8, 12, 0.35, 1.6],
  [-1.9, -12.8, 0.8, 3.2],
  [0.1, -11, 1.9, 2.2],
  [-7, -11, 1.5, 4.5],
  [-3, -5.5, 2.55, 3.2],
  [-8.8, -5, 2.75, 3.6],
  [-3.8, 4.6, 2.95, 4.6],
  [-10, 2, 4, 3.6],
  [5, -3, 5.5, 4.2],
  [3, -8.4, 5.7, 2.6],
  [4.6, 6, 5.8, 5.6],
  [-3.8, 11, 7.7, 3],
  [-9.6, 9.6, 8.6, 2.8],
  [-8, 7, 9.1, 2],
];

// Where the names stand. at: what they belong to, in the house. end: where the line from there ends, in
// meters on the screen (right, up) from the middle of the floor plan. side: where the name stands seen
// from that end (blueprint.css).
export const NAMES = {
  wide: [
    { at: [-8.55, 1.6, 23.4], end: [-16.4, 7], side: "right" },
    { at: [-1.9, 1, -13.8], end: [18.3, 13.2], side: "right" },
    { at: [0.2, 1.8, -11.6], end: [20.6, 5.4], side: "end" },
    { at: [-3.4, -0.4, 3.4], end: [5.2, 4.9], side: "end" },
    { at: [-10, 1.2, 1.6], end: [2.3, 14], side: "right" },
    { at: [5.5, 0.5, 5], end: [6.5, -10.8], side: "low" },
    { at: [-9.3, 2.4, 8.4], end: [0.2, 14], side: "left" },
    { at: [-7.8, -1, 6.9], end: [-11.7, 11], side: "left" },
  ],
  tall: [
    { at: [-8.55, 0.8, 25.4], end: [-14, -16.6], side: "under" },
    { at: [-1.9, 1, -13.8], end: [3.3, 17], side: "left" },
    { at: [0.2, 1.8, -11.6], end: [4.7, 17.6], side: "over" },
    { at: [-4.4, -0.6, 3], end: [-2.2, 9.2], side: "right" },
    { at: [-10, 1.4, 4], end: [-7.3, 15.3], side: "left" },
    { at: [5.5, 0.6, 8], end: [7, -7.4], side: "under" },
    { at: [-7.9, 1, 9.2], end: [-1.4, -15.2], side: "under" },
    { at: [-8.7, -1, 6.9], end: [-2.4, -18.9], side: "under" },
  ],
};
