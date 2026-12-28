import { Matrix4, Sphere, Vector3 } from "three";

// From the terrace the rooms are only seen through the round window, but the graphics card
// worked through all of them. As long as the camera is out there this leaves out
// - what no line of sight reaches (found out offline, scripts/lighting/seen-from-gate.mjs)
// - things of their own (bicycle, screens, plants) that are beside the view through the window.
// Inside the house everything is drawn as always.

// house coordinates. The camera path outside: seen-from-gate.mjs looked from everywhere in here
const STAND = { min: new Vector3(-7.95, 0.4, 12.95), max: new Vector3(-3.3, 2.3, 31.7) };
const WINDOW = new Sphere(new Vector3(-3.77, 1.91, 11.9), 1.5);
const WALL_Z = 12; // whatever reaches further than this is not only seen through the window

/** Returns what has to run right before the scene is drawn, with the camera where it will be. */
export function createGateView(house) {
  let parts = []; // merged surfaces: [geometry, how much of it the terrace shows]
  let things = []; // { mesh, sphere }, sphere: null = never seen from there
  const toHouse = new Matrix4();
  const place = new Matrix4();
  const eye = new Vector3();
  const toWindow = new Vector3();
  const toThing = new Vector3();
  let outside = false;
  let changed = true;

  const showAll = () => {
    if (!outside) return;
    outside = false;
    for (const [geometry] of parts) geometry.setDrawRange(0, Infinity);
    for (const { mesh } of things) mesh.layers.mask = 1;
  };

  const collect = () => {
    showAll();
    changed = false;
    [parts, things] = [[], []];
    house.updateWorldMatrix(true, true);
    toHouse.copy(house.matrixWorld).invert();
    house.traverse((mesh) => {
      if (!mesh.isMesh || mesh.isInstancedMesh || mesh.layers.mask !== 1) return;
      const { geometry } = mesh;
      const { shown, behind } = geometry.userData;
      if (shown !== undefined) parts.push([geometry, shown]);
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const sphere = geometry.boundingSphere.clone().applyMatrix4(place.multiplyMatrices(toHouse, mesh.matrixWorld));
      if (behind || shown === 0) things.push({ mesh, sphere: null });
      else if (sphere.center.z + sphere.radius < WALL_Z) things.push({ mesh, sphere });
    });
  };
  // the rooms and the bicycle come later
  for (const event of ["childadded", "childremoved"]) house.addEventListener(event, () => (changed = true));

  // is any of it inside the cone from the eye through the window?
  const throughWindow = ({ center, radius }) => {
    toThing.subVectors(center, eye);
    const far = toThing.length();
    if (far <= radius) return true;
    return toThing.angleTo(toWindow) < Math.asin(radius / far) + Math.asin(Math.min(WINDOW.radius / toWindow.length(), 1));
  };

  return (gl, scene, camera) => {
    if (changed) collect();
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toHouse.copy(house.matrixWorld).invert());
    const { min, max } = STAND;
    const there = eye.x > min.x && eye.x < max.x && eye.y > min.y && eye.y < max.y && eye.z > min.z && eye.z < max.z;
    // the shadows are drawn once, with everything that throws one
    if (!there || gl.shadowMap.autoUpdate || gl.shadowMap.needsUpdate) return showAll();
    if (!outside) for (const [geometry, shown] of parts) geometry.setDrawRange(0, shown);
    outside = true;
    toWindow.subVectors(WINDOW.center, eye);
    for (const { mesh, sphere } of things) mesh.layers.mask = sphere && throughWindow(sphere) ? 1 : 0;
  };
}
