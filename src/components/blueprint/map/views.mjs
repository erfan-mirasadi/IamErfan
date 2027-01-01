// What the map shows and from where. The page and the script that draws its lines
// (scripts/wireframe/map.mjs) both read this: a line hidden from here is not in the file.

export const PIVOT = [-1.3, 1.2, 8.8]; // the house turns around this: the middle of its floor plan

// span: the meters that have to fit on the screen, with the names. middle: what stands in the middle of it,
// in meters on the screen (right, up) from the middle of the floor plan
export const VIEWS = {
  wide: { yaw: 1.1, pitch: 0.82, deep: 0.012, span: { wide: 51.4, high: 25.4 }, middle: [4.5, 1.6] },
  tall: { yaw: 0.2, pitch: 0.76, deep: 0.012, span: { wide: 27.6, high: 42.6 }, middle: [-1.9, -1.1] },
};

// The same house as a small drawing, the way an upright window sees it but without perspective
// (blueprint/HouseDrawing.jsx, scripts/wireframe/drawing.mjs). wide, high: its sheet. perMeter: so many
// of its units are a meter. x, y: where PIVOT lies on it.
export const DRAWING = { wide: 1090, high: 1195, perMeter: 40, x: 559, y: 684 };

// The miniature one sees while the house loads (scripts/maket), lying down and upright. span: so many meters
// its picture is wide. high: its height, if it is 1 wide. middle: as above
export const MAKET = {
  wide: { yaw: 1.1, pitch: 0.82, span: 55, high: 0.56, middle: [0.2, 1.2] },
  tall: { yaw: 0.2, pitch: 0.76, span: 31, high: 1.4, middle: [-1.8, -0.9] },
};

export const FLOOR = -1.04;
// The bird lies on the hood of the car: how high that is at z, and how it falls to the nose
export const HOOD = { at: 22.2, high: 1.31, falls: 0.112 };
// the floor of the house, and the low walls around it, as in plan.json: [x, z, x, z] in meters
export const ROOMS = [
  [-11, -14.2, 1.1, 11.8],
  [1.1, -10.4, 5, -6.2],
  [1.1, -6.2, 8.4, 10.8],
];
// the floor each place has, in the order of PLACES in things.js: [x, z, x, z] in meters
export const AREAS = [
  [-12.4, 14.4, -6.4, 27.8], // outside, with the car
  [-4.3, -14.2, -0.75, -12.7], // door
  [-0.75, -12.7, 1.1, -9.9], // garden
  [-6.4, 2.2, -0.6, 9.9], // art
  [-11, -0.9, -8.2, 6.7], // gym
  [1.1, 1.2, 8.1, 10.5], // lab
  [-11, 7, -7.4, 10.4], // workshop
  null, // contact is the end of the walk, not a room
];
export const HOUSE = AREAS.length; // lines that belong to nobody: walls, kitchen, bed
export const WINDOW = AREAS.length + 1; // the round window one comes in by
export const WAY = AREAS.length + 2; // the walk through the house

// Where the names stand. at: what they belong to, in the house. end: where the line from there ends, in
// meters on the screen (right, up) from the middle of the floor plan. side: where the name stands seen
// from that end (blueprint.css).
export const NAMES = {
  wide: [
    { at: [-9.3, 1.6, 23.4], end: [-16.4, 7], side: "right" },
    { at: [-1.9, 1, -13.8], end: [18.3, 13.2], side: "right" },
    { at: [0.2, 1.8, -11.6], end: [20.6, 5.4], side: "end" },
    { at: [-3.4, -0.4, 3.4], end: [5.2, 4.9], side: "end" },
    { at: [-10, 1.2, 1.6], end: [2.3, 14], side: "right" },
    { at: [5.5, 0.5, 5], end: [6.5, -10.8], side: "low" },
    { at: [-9.3, 2.4, 8.4], end: [-3.1, 14], side: "left" },
    { at: [-7.8, -1, 6.9], end: [-4.6, -6.6], side: "left" },
  ],
  tall: [
    { at: [-9.3, 0.8, 25.4], end: [-14.8, -14.8], side: "under" },
    { at: [-1.9, 1, -13.8], end: [3.3, 17], side: "left" },
    { at: [0.2, 1.8, -11.6], end: [4.7, 17.6], side: "over" },
    { at: [-4.4, -0.6, 3], end: [-2.2, 9.2], side: "right" },
    { at: [-10, 1.4, 4], end: [-7.3, 15.3], side: "left" },
    { at: [1.6, 0.8, 9.5], end: [1.4, -5.8], side: "under" },
    { at: [-7.9, 1, 9.2], end: [-2.4, -11], side: "under" },
    { at: [-8.7, -1, 6.9], end: [-3.3, -18.4], side: "under" },
  ],
};
