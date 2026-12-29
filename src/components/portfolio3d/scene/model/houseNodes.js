// Nodes of the house model that code looks up by name at runtime. They have to stay
// separate meshes, so the loader never merges them (see loading/mergeStaticMeshes.js).
// Add a name here when a new component looks a node up.

// targets of the clickable markers (interactables/*)
export const INTERACTIVE_NODES = [
  "doorLock",
  "Plants",
  "Book",
  "BodyBulding",
  "Bike",
  "setar",
  "tar",
  "Project_1",
  "Project_2",
  "Project_3",
  "Project_4",
  "Project_5", // the television that is added to the workshop, see screens.js
];

// screens in the lab that tell a story. Only the glass is kept apart (one draw call each),
// the case around it is merged with the rest.
export const SKILL_SCREENS = [
  { name: "ScreenNuke", node: "Monitor_6" },
  { name: "ScreenMaya", node: "Monitor_15" },
  { name: "ScreenThree", node: "Monitor_7" },
  { name: "ScreenReact", node: "Monitor_11" },
  // JavaScript and Next.js side by side, once on each side of the room
  { name: "ScreenNext", node: "KB3D_CPI_IntGarage031" },
  { name: "ScreenNextLeft", node: "KB3D_CPI_IntGarage021" },
];

// Everything that belongs to the plants: the shelf they stand on, the curtain beside it and the
// pots. Moved under "Plants", so the whole corner is picked, framed and kept real together.
export const PLANT_CORNER = [
  "KB3D_CPI_IntApartments002", // shelf with its lamp
  "KB3D_CPI_IntApartments126", // curtain
  "Plants003",
  "Plants009",
  "CEREUS_PERUVIANUS_MAT001_CEREUS_PERUVIANUS_MAT_02779",
];

// the kitchen palm, copied onto the terrace (scene/outdoor/createPierPlants.js)
export const PALM_PLANTER = "PLANTER_TERRA_BASE_PLANTER_BOTTOM_CROSS_Mat_0001";
export const PALM_LEAVES = "LIVISTONA_CHINENSIS_LIVISTONA_CHINENSIS_Mat_0002";

// the sliding door of the bathroom, without its glass (see ../../touch.js)
export const DOOR_LEAF = "KB3D_CPI_IntApartments737";

// the red chair in the workshop, somebody may give it a push (see ../../touch.js)
export const CHAIR = "KB3D_CPI_IntGarage18951";

// the white cone of the old speaker, the music moves it (../../../sound/Sound.jsx)
export const SPEAKER_CONE = "speaker-cone";

export const KEEP_SEPARATE = [
  ...INTERACTIVE_NODES,
  ...SKILL_SCREENS.map(({ name }) => name),
  PALM_PLANTER,
  PALM_LEAVES,
  DOOR_LEAF,
  CHAIR,
  SPEAKER_CONE,
];
