import * as THREE from "three";

// The paved yard in front of the house and its terrace. The car stands on it.
// House coordinates: left and right are x, back and front are z.
export const DECK = { left: -24.6, right: -1.2, back: 10.84, front: 35 };
export const WALL_LEFT = -24; // the wall of the house runs on to here, so there is house behind the car
const TERRACE = { left: -10.887, front: 15.716 }; // where the floor of the house ends
const FLOOR_Y = -1.021;
// for a finger (../../touch.js): the string lights hang along the rail, first here, then along DECK.right
export const TERRACE_EDGE = { x: 8.6, z: 15.58 };
export const RAIL_TOP = FLOOR_Y + 1.72;
const PORTAL = [-3.77, 1.91, 1.72]; // the round window: x, y, how far the dark behind the wall stays away
const BEHIND = 12.085; // just behind the outside of the wall
const WALL = { right: -11.06, front: 12.099, ledge: 12.223, top: 5.294, under: 5.1 }; // where the house itself ends
const JOINT = -8.47;
// the new pieces go on with the light of the old ones as it is at these spots: [seen from, looking]
const FLOOR_LIGHT = [[-5.6, 3, 15.2], [0, -1, 0]];
const WALL_LIGHT = [[-10.9, 2.5, 14], [0, 0, -1]];
const LEDGE_LIGHT = [[-10.9, 5.2, 14], [0, 0, -1]];

const _ray = new THREE.Raycaster();
/** The surface of the terrace one meets from there, and where it keeps its light. */
function lookAtHouse(house, [from, way]) {
  _ray.ray.origin.set(...from).applyMatrix4(house.matrixWorld);
  _ray.ray.direction.set(...way);
  _ray.far = 5;
  let nearest = null;
  house.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry.attributes.uv1 || mesh.material.defines?.FACADE === undefined) return;
    const [hit] = _ray.intersectObject(mesh, false);
    if (hit && !(hit.distance > nearest?.distance)) nearest = hit;
  });
  if (!nearest) return null;
  const { object, face, point } = nearest;
  const { position, uv1 } = object.geometry.attributes;
  const corners = [face.a, face.b, face.c];
  const light = new THREE.Vector2();
  THREE.Triangle.getInterpolation(
    object.worldToLocal(point.clone()),
    ...corners.map((v) => new THREE.Vector3().fromBufferAttribute(position, v)),
    ...corners.map((v) => new THREE.Vector2().fromBufferAttribute(uv1, v)),
    light,
  );
  return { object, light };
}

/** More of the terrace and its wall: the same materials, so no new shader and no new pictures. */
export function createYard(house) {
  house.updateWorldMatrix(true, true);
  const [floor, wall, ledge] = [FLOOR_LIGHT, WALL_LIGHT, LEDGE_LIGHT].map((spot) => lookAtHouse(house, spot));
  if (!floor || !wall || !ledge) return null;

  const pieces = new Map(); // material -> its flat pieces
  // four corners, against the clock as one looks at it
  const add = ({ object, light }, normal, corners) => {
    if (!pieces.has(object.material)) pieces.set(object.material, { shadow: object.receiveShadow, position: [], normal: [], uv1: [], index: [] });
    const piece = pieces.get(object.material);
    const first = piece.position.length / 3;
    for (const corner of corners) {
      piece.position.push(...corner);
      piece.normal.push(...normal);
      piece.uv1.push(light.x, light.y);
    }
    piece.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  const plank = (x0, x1, z0, z1) =>
    add(floor, [0, 1, 0], [[x0, FLOOR_Y, z0], [x0, FLOOR_Y, z1], [x1, FLOOR_Y, z1], [x1, FLOOR_Y, z0]]);
  plank(DECK.left, DECK.right, TERRACE.front - 0.02, DECK.front);
  plank(DECK.left, TERRACE.left + 0.02, DECK.back, TERRACE.front);
  const upright = (like, y0, y1, z, x0 = WALL_LEFT, x1 = WALL.right) =>
    add(like, [0, 0, 1], [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]);
  upright(wall, FLOOR_Y - 0.03, WALL.under + 0.15, WALL.front); // behind the ledge: from below one looks up there
  upright(ledge, WALL.under, WALL.top, WALL.ledge);
  // a joint in the wall kept a line of light from the room behind it, and the end of the house shows
  // the bright side of a panel in front of the wall, so thin that its depth is not exact: both covered with the same wall
  upright(wall, FLOOR_Y - 0.03, WALL.under + 0.02, WALL.front + 0.1, JOINT - 0.06, JOINT + 0.06);
  upright(wall, FLOOR_Y - 0.03, WALL.under + 0.02, WALL.front + 0.1, WALL.right - 0.06, WALL.right + 0.06);
  // at the other end the baked light stops a little too early and leaves a dark line
  upright(wall, FLOOR_Y, 4.33, 10.85, 8.24, 8.333);
  // and a white panel of a ceiling looks out from under the ledge there, seen from as far as the first picture
  const [x0, x1, y, z0, z1] = [8.3, 8.82, 4.322, 10.2, 11.05];
  add(ledge, [0, -1, 0], [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]]);

  const object = new THREE.Group();
  for (const [material, piece] of pieces) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(piece.position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(piece.normal, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Array(piece.uv1.length).fill(0), 2));
    geometry.setAttribute("uv1", new THREE.Float32BufferAttribute(piece.uv1, 2));
    geometry.setIndex(piece.index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "Yard";
    mesh.receiveShadow = piece.shadow;
    object.add(mesh);
  }

  // From out here the light behind the wall shows through its joints: close them with something
  // dark that nobody sees from inside, with a hole for the round window
  const back = new THREE.Shape([[-11, -1], [1, -1], [1, 5.2], [-11, 5.2]].map(([x, y]) => new THREE.Vector2(x, y)));
  back.holes.push(new THREE.Path().absarc(PORTAL[0], PORTAL[1], PORTAL[2], 0, Math.PI * 2, true));
  const dark = new THREE.Mesh(new THREE.ShapeGeometry(back, 24), new THREE.MeshBasicMaterial({ color: "#0d0b0a" }));
  dark.name = "Behind the wall";
  dark.position.z = BEHIND;
  object.add(dark);
  return {
    object,
    dispose() {
      object.children.forEach((mesh) => mesh.geometry.dispose());
      dark.material.dispose();
    },
  };
}
