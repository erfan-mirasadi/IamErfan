import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial } from "three";

// The merged meshes each stretch over the whole house, so nothing sorts them front to back:
// walls got fully shaded and were then painted over by what stands in front of them. This
// draws the shape of the house first, into the depth buffer only. After that every pixel is
// shaded about once. It costs one cheap draw call and saves about a quarter of the frame.

// how much of a surface the terrace shows, see gateView.js
const shownOf = ({ userData: { shown, behind }, index }) => shown ?? (behind ? 0 : index.count);

/**
 * `meshes`: opaque and static, indexed, all without a place of their own. The result belongs next
 * to them. It pauses after each of them, like mergeSlowly().
 */
export function* createDepthFirst(meshes) {
  let vertices = 0;
  let corners = 0;
  for (const { geometry } of meshes) {
    vertices += geometry.attributes.position.count;
    corners += geometry.index.count;
  }
  const position = new Float32Array(vertices * 3);
  const index = new Uint32Array(corners);
  // what the terrace shows comes first here too (gateView.js)
  const shown = meshes.reduce((sum, { geometry }) => sum + shownOf(geometry), 0);
  let v = 0;
  let front = 0;
  let behind = shown;
  for (const { geometry } of meshes) {
    position.set(geometry.attributes.position.array, v * 3);
    const from = geometry.index.array;
    const seen = shownOf(geometry);
    for (let i = 0; i < from.length; i++) index[i < seen ? front++ : behind++] = from[i] + v;
    v += geometry.attributes.position.count;
    yield null;
  }
  const geometry = new BufferGeometry();
  geometry.userData.shown = shown;
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setIndex(new BufferAttribute(index, 1));

  const material = new MeshBasicMaterial({
    colorWrite: false,
    side: DoubleSide,
    // a hair behind the real surface, which then always passes the depth test: graphics
    // cards may round the same place a little differently in another shader, and every
    // pixel that loses would be a black hole
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 64,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\ninvariant gl_Position;");
  };
  const mesh = new Mesh(geometry, material);
  mesh.name = "depthFirst";
  mesh.renderOrder = -1;
  mesh.raycast = () => {}; // clicks belong to the real things
  yield mesh;
}
