import { Frustum, Matrix4, Sphere, Vector3 } from "three";
import { piecesOf } from "./mergeStaticMeshes";

// Every merged surface reaches through the whole house, so none of them was ever out of the
// picture as a whole and the graphics card worked through all the rooms. This looks at the pieces
// they were put together from and draws only the ones the camera can see. From the terrace the
// rooms are only seen through the round window. As long as the camera is out there this also
// leaves out
// - what no line of sight reaches from that far away (found out offline, scripts/lighting/seen-from-gate.mjs):
//   by the car that is five of six triangles
// - things of their own (bicycle, screens, plants) that are beside the view through the window.

// house coordinates. The camera path outside: seen-from-gate.mjs looked from everywhere in here
const STAND = { min: new Vector3(-7.95, 0.4, 12.95), max: new Vector3(-3.3, 2.3, 32.4) };
const WINDOW = new Sphere(new Vector3(-3.77, 1.91, 11.9), 1.5);
const WALL_Z = 12; // whatever reaches further than this is not only seen through the window
const NEAR_ENOUGH = 600; // corners: a gap this small is drawn too, that is less work than a new start

/**
 * Draws some pieces of a merged mesh instead of all of it. three.js draws the first run of pieces,
 * the others follow in one call while the shader and the buffers are still in place.
 */
function drawInPieces(mesh, pieces) {
  const { geometry } = mesh;
  const { BYTES_PER_ELEMENT: bytes } = geometry.index.array;
  const starts = new Int32Array(pieces.length);
  const counts = new Int32Array(pieces.length);
  let runs = 0;
  let all = true;

  mesh.onBeforeRender = (gl) => {
    if (all || !runs) return;
    const last = runs - 1;
    const inOneCall = gl.extensions.has("WEBGL_multi_draw");
    geometry.setDrawRange(starts[0], inOneCall ? counts[0] : starts[last] + counts[last] - starts[0]);
  };
  mesh.onAfterRender = (gl) => {
    if (all || !runs) return;
    // whoever looks for a hit on this mesh wants all of it
    geometry.setDrawRange(0, Infinity);
    if (runs < 2 || !gl.extensions.has("WEBGL_multi_draw")) return;
    const context = gl.getContext();
    for (let i = 1; i < runs; i++) starts[i] *= bytes;
    gl.extensions
      .get("WEBGL_multi_draw")
      .multiDrawElementsWEBGL(context.TRIANGLES, counts, 1, bytes === 4 ? context.UNSIGNED_INT : context.UNSIGNED_SHORT, starts, 1, runs - 1);
    for (let i = 1; i < runs; i++) starts[i] /= bytes;
  };

  return {
    mesh,
    showAll() {
      all = true;
      mesh.layers.mask = 1;
    },
    show(isSeen) {
      all = false;
      runs = 0;
      for (const piece of pieces) {
        if (!isSeen(piece)) continue;
        const end = runs ? starts[runs - 1] + counts[runs - 1] : -Infinity;
        if (piece.start - end <= NEAR_ENOUGH) counts[runs - 1] = piece.start + piece.count - starts[runs - 1];
        else {
          starts[runs] = piece.start;
          counts[runs++] = piece.count;
        }
      }
      mesh.layers.mask = runs ? 1 : 0;
    },
    letGo() {
      delete mesh.onBeforeRender;
      delete mesh.onAfterRender;
    },
  };
}

/** Returns what has to run right before the scene is drawn, with the camera where it will be. */
export function createGateView(house) {
  let surfaces = []; // merged ones, in pieces
  let things = []; // { mesh, sphere, seenFrom }, sphere: null = it reaches out of the window
  const toHouse = new Matrix4();
  const place = new Matrix4();
  const eye = new Vector3();
  const toWindow = new Vector3();
  const toThing = new Vector3();
  const view = new Frustum();
  let outside = false;
  let changed = true;

  const showAll = () => {
    outside = false;
    for (const surface of surfaces) surface.showAll();
    for (const { mesh } of things) mesh.layers.mask = 1;
  };

  const collect = () => {
    showAll();
    for (const surface of surfaces) surface.letGo();
    changed = false;
    [surfaces, things] = [[], []];
    house.updateWorldMatrix(true, true);
    toHouse.copy(house.matrixWorld).invert();
    house.traverse((mesh) => {
      if (!mesh.isMesh || mesh.isInstancedMesh || mesh.layers.mask !== 1) return;
      const { geometry } = mesh;
      const pieces = piecesOf(geometry);
      // (not the plants: they can be picked up)
      if (geometry.userData.pieces && mesh.parent === house) return surfaces.push(drawInPieces(mesh, pieces));
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const sphere = geometry.boundingSphere.clone().applyMatrix4(place.multiplyMatrices(toHouse, mesh.matrixWorld));
      const seenFrom = Math.max(...pieces.map((piece) => piece.seenFrom));
      const isInside = sphere.center.z + sphere.radius < WALL_Z;
      if (isInside || seenFrom < Infinity) things.push({ mesh, sphere: isInside ? sphere : null, seenFrom });
    });
  };
  // the rooms and the bicycle come later
  for (const event of ["childadded", "childremoved"]) house.addEventListener(event, () => (changed = true));

  const isSeen = ({ sphere, seenFrom }) => !(outside && eye.z > seenFrom) && view.intersectsSphere(sphere);

  // is any of it inside the cone from the eye through the window?
  const throughWindow = ({ center, radius }) => {
    toThing.subVectors(center, eye);
    const far = toThing.length();
    if (far <= radius) return true;
    return toThing.angleTo(toWindow) < Math.asin(radius / far) + Math.asin(Math.min(WINDOW.radius / toWindow.length(), 1));
  };

  return (gl, scene, camera) => {
    if (changed) collect();
    // the shadows are drawn once, with everything that throws one
    if (gl.shadowMap.autoUpdate || gl.shadowMap.needsUpdate) return showAll();
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toHouse.copy(house.matrixWorld).invert());
    const { min, max } = STAND;
    const there = eye.x > min.x && eye.x < max.x && eye.y > min.y && eye.y < max.y && eye.z > min.z && eye.z < max.z;
    if (outside && !there) for (const { mesh } of things) mesh.layers.mask = 1;
    outside = there;
    view.setFromProjectionMatrix(place.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(house.matrixWorld));
    for (const surface of surfaces) surface.show(isSeen);
    if (!outside) return;
    toWindow.subVectors(WINDOW.center, eye);
    for (const { mesh, sphere, seenFrom } of things) mesh.layers.mask = eye.z <= seenFrom && (!sphere || throughWindow(sphere)) ? 1 : 0;
  };
}
