import { InstancedMesh, LineSegments, BufferAttribute, BufferGeometry, Vector3 } from "three";
import { isShown, layerUniforms } from "./layers";

// Step 0 of layers.js: the meshes themselves, the same triangles the visitor has been looking at all
// the time. Nobody needs them before, so the lines are made when somebody asks, a little in every
// frame. They wear a copy of the material of their mesh: same shader, nothing to compile, and they
// move with everything that moves.

const SKIP = new Set(["wire", "depthFirst", "pontiac-shape", "shade", "sun beam", "Headlight flare", "Behind the wall", "StringLightBulbs", "Painted sky"]);
const SLICE = 6000; // triangles between two looks at the clock
const NEARER = 2.5e-5; // lines win against their own surface

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();

/**
 * Every edge once, and two triangles that make a flat quad without the line between them: that is
 * how it was modelled. Pauses now and then, returns [index, how long an edge is on average].
 */
function* edgesOf({ index, attributes: { position } }) {
  const corners = index ? index.array : Uint32Array.from({ length: position.count }, (_, i) => i);
  const { array: at, itemSize } = position;
  const triangles = Math.floor(corners.length / 3);
  // edges in a table of numbers, a Map would take ten times as long
  const size = 2 ** Math.ceil(Math.log2(triangles * 6 + 8));
  const table = new Int32Array(size).fill(-1);
  const ends = new Uint32Array(triangles * 6);
  const owner = new Int32Array(triangles * 3); // whose longest side it is, -1: a short side of somebody
  const gone = new Uint8Array(triangles * 3);
  const normals = new Float32Array(triangles * 3);
  let edges = 0;
  let long = 0;

  for (let t = 0; t < triangles; t++) {
    if (t % SLICE === SLICE - 1) yield null;
    const [i, j, k] = [corners[t * 3], corners[t * 3 + 1], corners[t * 3 + 2]];
    _a.fromArray(at, i * itemSize);
    _b.fromArray(at, j * itemSize);
    _c.fromArray(at, k * itemSize);
    const sides = [_a.distanceTo(_b), _b.distanceTo(_c), _c.distanceTo(_a)];
    const longest = Math.max(...sides);
    _b.sub(_a).cross(_c.sub(_a)).normalize().toArray(normals, t * 3);
    for (let side = 0; side < 3; side++) {
      const from = side === 0 ? i : side === 1 ? j : k;
      const to = side === 0 ? j : side === 1 ? k : i;
      const low = Math.min(from, to);
      const high = Math.max(from, to);
      const across = sides[side] > longest * 0.999 ? t : -1;
      let slot = (Math.imul(low, 73856093) ^ Math.imul(high, 19349663)) & (size - 1);
      while (table[slot] >= 0 && (ends[table[slot] * 2] !== low || ends[table[slot] * 2 + 1] !== high)) slot = (slot + 1) & (size - 1);
      const edge = table[slot];
      if (edge < 0) {
        table[slot] = edges;
        ends[edges * 2] = low;
        ends[edges * 2 + 1] = high;
        owner[edges++] = across;
        long += sides[side];
      } else if (across >= 0 && owner[edge] >= 0) {
        const other = owner[edge] * 3;
        const same = normals[other] * normals[t * 3] + normals[other + 1] * normals[t * 3 + 1] + normals[other + 2] * normals[t * 3 + 2];
        if (same > 0.9995) gone[edge] = 1;
        owner[edge] = -1; // no more than two make a quad
      }
    }
  }
  yield null;
  const lines = new Uint32Array(edges * 2);
  let n = 0;
  for (let edge = 0; edge < edges; edge++) {
    if (gone[edge]) continue;
    lines[n++] = ends[edge * 2];
    lines[n++] = ends[edge * 2 + 1];
  }
  return [lines.slice(0, n), long / Math.max(edges, 1)];
}

function wireMaterial(source, length) {
  const uWire = { value: length };
  const material = source.clone();
  material.defines = { ...source.defines };
  material.transparent = false;
  if (source.isShaderMaterial) material.uniforms = { ...source.uniforms, uWire };
  else {
    material.onBeforeCompile = (shader, gl) => {
      source.onBeforeCompile.call(material, shader, gl);
      shader.uniforms.uWire = uWire;
    };
    material.customProgramCacheKey = source.customProgramCacheKey;
  }
  return material;
}

// Only on their side of the line that wipes over the picture. three.js uses neither of the two here.
function onlyHere(renderer) {
  const gl = renderer.getContext();
  const { width, height } = renderer.getRenderTarget() ?? gl.canvas;
  const from = Math.round(Math.max(layerUniforms.uLayers.value.x, 0) * width);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(from, 0, width - from, height);
  gl.depthRange(0, 1 - NEARER);
}
function everywhere(renderer) {
  const gl = renderer.getContext();
  gl.disable(gl.SCISSOR_TEST);
  gl.depthRange(0, 1);
}

/** The shape of a mesh as lines, as a child of it. Pauses like edgesOf(). */
function* linesOf(mesh) {
  const { geometry, material: source } = mesh;
  let lines;
  let length;
  if (mesh.isInstancedMesh) {
    // one shape many times: that only works with its triangles
    [, length] = yield* edgesOf(geometry);
    const material = wireMaterial(source, length);
    material.wireframe = true;
    lines = new InstancedMesh(geometry, material, mesh.count);
    lines.instanceMatrix = mesh.instanceMatrix;
    lines.instanceColor = mesh.instanceColor;
  } else {
    let index;
    [index, length] = yield* edgesOf(geometry);
    const shape = new BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) shape.setAttribute(name, attribute);
    shape.setIndex(new BufferAttribute(index, 1));
    shape.boundingSphere = geometry.boundingSphere;
    lines = new LineSegments(shape, wireMaterial(source, length * mesh.getWorldScale(_a).x));
  }
  lines.name = "wire";
  lines.renderOrder = 5;
  lines.frustumCulled = mesh.frustumCulled && !mesh.isInstancedMesh;
  lines.raycast = () => {};
  lines.onBeforeRender = onlyHere;
  lines.onAfterRender = everywhere;
  return lines;
}

const canBeDrawn = (mesh) =>
  mesh.isMesh && !SKIP.has(mesh.name) && !Array.isArray(mesh.material) && (mesh.material.isMeshStandardMaterial || /^Car/.test(mesh.material.name)) && mesh.geometry.attributes.position;

/** All of the house as lines. `work(milliseconds)`: goes on with it, true when it is done. */
export function createWireframe(scene) {
  const made = [];
  const known = new Set();
  let triangles = 0;
  function* make() {
    const meshes = [];
    scene.traverse((mesh) => canBeDrawn(mesh) && !known.has(mesh) && meshes.push(mesh));
    // the largest first: they are what one sees
    const size = ({ geometry }) => (geometry.index ?? geometry.attributes.position).count;
    meshes.sort((a, b) => size(b) - size(a));
    for (const mesh of meshes) known.add(mesh);
    for (const mesh of meshes) triangles += (size(mesh) / 3) * (mesh.isInstancedMesh ? mesh.count : 1);
    for (const mesh of meshes) {
      const lines = yield* linesOf(mesh);
      lines.visible = false;
      mesh.add(lines);
      made.push(lines);
    }
  }
  let making = make();
  let done = false;
  return {
    scene,
    /** For meshes that came later. */
    goOn() {
      if (done) making = make();
      done = false;
    },
    triangles: () => Math.round(triangles),
    work(milliseconds) {
      const start = performance.now();
      while (!done && performance.now() - start < milliseconds) done = making.next().done;
      return done;
    },
    /** Every frame: they are only drawn while a part of the picture shows them. */
    update() {
      const shown = isShown(0);
      for (const lines of made) lines.visible = shown;
    },
  };
}
