import { HalfFloatType, WebGLRenderTarget } from "three";

// The first time something is drawn the graphics card gets all of its corners and puts its shader
// together with the rest of its settings. For a whole room at once that takes many frames' time,
// and it would be the frame in which the visitor walks past. So everything new is drawn once
// before anybody sees it, a few things per frame: one triangle each, into a picture of 4 pixels
// that is made like the real one.
const STAGE = 1; // the layer of what is on now, the camera of the visitor doesn't see it
const NOWHERE = 0;
const BYTES_PER_FRAME = 1e6;

const weightOf = ({ attributes, index }) =>
  Object.values(attributes).reduce((sum, { array }) => sum + (array?.byteLength ?? 0), index?.array.byteLength ?? 0);

export function createRehearsal(gl, scene, visitor) {
  const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
  const camera = visitor.clone();
  camera.layers.set(STAGE);
  scene.traverse((object) => object.isLight && object.layers.enable(STAGE));

  /** Hides a part of the house that is not ready yet. It has to be in the scene. */
  const hide = (mesh) => (mesh.layers.mask = NOWHERE);
  const show = (mesh) => mesh.layers.set(0);

  const play = (meshes) => {
    const before = meshes.map((mesh) => {
      const { frustumCulled, geometry } = mesh;
      const { start, count } = geometry.drawRange;
      mesh.frustumCulled = false;
      mesh.layers.set(STAGE);
      geometry.setDrawRange(0, 3);
      return () => {
        mesh.frustumCulled = frustumCulled;
        geometry.setDrawRange(start, count);
        hide(mesh);
      };
    });
    camera.position.copy(visitor.position);
    camera.quaternion.copy(visitor.quaternion);
    const previous = gl.getRenderTarget();
    const shadowsWait = gl.shadowMap.needsUpdate;
    gl.shadowMap.needsUpdate = false;
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(previous);
    gl.shadowMap.needsUpdate = shadowsWait;
    for (const undo of before) undo();
  };

  /** Cuts a list into parts that fit into a frame. */
  const inParts = (meshes, most = 4) => {
    const parts = [];
    let weight = Infinity;
    for (const mesh of meshes) {
      const own = weightOf(mesh.geometry);
      if (weight + own > BYTES_PER_FRAME || parts.at(-1).length >= most) {
        parts.push([]);
        weight = 0;
      }
      parts.at(-1).push(mesh);
      weight += own;
    }
    return parts;
  };

  return { hide, show, play, inParts, end: () => target.dispose() };
}
