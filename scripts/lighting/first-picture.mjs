/**
 * What does the first picture need of the house? The visitor stands in the yard, and of the rooms
 * only what the round window shows is there. Everything else can come while they look around.
 * Used by step 5.
 *
 * The camera goes along the first part of its path once more, looks into all directions and
 * notes the number of the triangle in every pixel. The sun looks too: what only throws a shadow
 * into the picture has to be there as well, but its bare shape is enough.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { chromium } from "playwright";
import { Matrix4, Quaternion, Vector3 } from "three";
import { createPathCamera, poseCamera } from "../../src/components/portfolio3d/cameraPath.js";
import { HOLD } from "../../src/components/portfolio3d/journey.js";
import { OPENING_END, flyIn, opening } from "../../src/components/portfolio3d/opening.js";
import { HOUSE_AT } from "../../src/components/portfolio3d/place.js";
import { SUN } from "../../src/components/portfolio3d/daylight/lighting.js";

export const FIRST = 1; // seen from the yard
export const SUNLIT = 2; // the sun meets it first
const NEAR = 0.2; // the next look is taken when the camera has moved this far
const FACE = 2048; // pixels for a quarter turn: as fine as the long lens out there
const BROWSERS = 3; // at work at the same time, a browser draws on one core only

/** Every place the camera comes to before it has to wait for the rooms, in house coordinates */
function walk() {
  const camera = createPathCamera(0);
  const home = new Vector3(...HOUSE_AT);
  const stops = [];
  const last = new Vector3(Infinity);
  const turn = new Quaternion();
  for (let place = 0; place <= HOLD + 0.01; place += 0.002) {
    // the camera moves a little with the cursor. A phone held upright starts further to the left
    const [wide, tall] = [1.8, 0.5];
    for (const [yaw, pitch, aspect] of [[0, 0, wide], [0.4, 0.2, wide], [-0.4, 0.2, wide], [0.4, -0.2, wide], [-0.4, -0.2, wide], [-0.4, 0.2, tall], [-0.4, -0.2, tall]]) {
      opening.place = place;
      poseCamera(camera, OPENING_END);
      flyIn(camera.position, turn.copy(camera.quaternion), { yaw, pitch }, aspect);
      if (Number.isNaN(camera.position.x)) throw new Error("the camera is nowhere");
      if (yaw === 0) {
        if (camera.position.distanceTo(last) < NEAR) break;
        last.copy(camera.position);
      }
      stops.push(camera.position.clone().sub(home));
    }
  }
  return stops;
}

// runs in the page
async function look({ stops, sun, face, solid }) {
  const soup = new Float32Array(await (await fetch("soup.bin")).arrayBuffer());
  const count = soup.length / 9;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2");
  const program = gl.createProgram();
  for (const [type, code] of [
    [gl.VERTEX_SHADER, "in vec3 at; uniform mat4 view; flat out uint id; void main() { id = uint( gl_VertexID / 3 ) + 1u; gl_Position = view * vec4( at, 1.0 ); }"],
    [gl.FRAGMENT_SHADER, "precision highp float; precision highp int; flat in uint id; out uint color; uniform int side; void main() { if ( side == 1 && gl_FrontFacing ) discard; color = id; }"],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#version 300 es\n${code}`);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, soup, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(gl.getAttribLocation(program, "at"), 3, gl.FLOAT, false, 0, 0);
  const target = (size) => {
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    for (const [format, point] of [[gl.R32UI, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT32F, gl.DEPTH_ATTACHMENT]]) {
      const buffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorage(gl.RENDERBUFFER, format, size, size);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, buffer);
    }
    return { frame, size, pixels: new Uint32Array(size * size) };
  };
  gl.enable(gl.DEPTH_TEST);
  const seen = new Uint8Array(count + 1);
  const from = (matrix, flag, { frame, size, pixels }, side = 0) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.viewport(0, 0, size, size);
    gl.uniform1i(gl.getUniformLocation(program, "side"), side);
    gl.uniformMatrix4fv(gl.getUniformLocation(program, "view"), false, matrix);
    const read = () => {
      gl.readPixels(0, 0, size, size, gl.RED_INTEGER, gl.UNSIGNED_INT, pixels);
      for (let i = 0; i < pixels.length; i++) seen[pixels[i]] |= flag;
    };
    gl.clearBufferuiv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.clearBufferfv(gl.DEPTH, 0, [1]);
    gl.drawArrays(gl.TRIANGLES, 0, solid * 3);
    read();
    if (solid === count) return;
    // glass and leaves hide nothing, but have to be in front of what does: once the last of them
    // is noted, once the nearest
    for (const hides of [false, true]) {
      gl.depthMask(hides);
      gl.clearBufferuiv(gl.COLOR, 0, [0, 0, 0, 0]);
      gl.drawArrays(gl.TRIANGLES, solid * 3, (count - solid) * 3);
      read();
    }
  };
  const small = target(face);
  for (const { matrix, flag } of stops) from(matrix, flag, small);
  if (sun) for (const side of [0, 1]) from(sun.matrix, sun.flag, target(4096), side);
  let text = "";
  for (const flag of seen.subarray(1)) text += String.fromCharCode(48 + flag);
  return text;
}

/** Which of these flags every triangle has. The first `solid` ones hide what is behind them. */
async function lookAt(soup, solid) {
  const views = [];
  const project = new Matrix4().makePerspective(-0.05, 0.05, 0.05, -0.05, 0.05, 70);
  // nothing of the house is behind the camera
  const directions = [[0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]].map((d) => new Vector3(...d));
  for (const eye of walk()) {
    for (const direction of directions) {
      const up = direction.y ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
      const pose = new Matrix4().lookAt(eye, eye.clone().add(direction), up).setPosition(eye);
      views.push({ matrix: project.clone().multiply(pose.invert()).toArray(), flag: FIRST });
    }
  }
  // the shadow camera of the sun, see HouseScene.jsx
  const aim = new Vector3(...SUN.aim);
  const from = new Vector3(...SUN.from).normalize().multiplyScalar(SUN.distance).add(aim);
  const pose = new Matrix4().lookAt(from, aim, new Vector3(0, 1, 0)).setPosition(from);
  const box = new Matrix4().makeOrthographic(-13.2, 13.2, 12.2, -12.2, 1, 50);
  const sun = { matrix: box.multiply(pose.invert()).toArray(), flag: SUNLIT };

  console.log(`looking from ${views.length} sides`);
  const parts = await Promise.all(
    Array.from({ length: BROWSERS }, async (_, i) => {
      const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
      const page = await browser.newPage();
      await page.route("http://house/**", (route) =>
        route.request().url().endsWith("soup.bin")
          ? route.fulfill({ body: Buffer.from(soup.buffer), contentType: "application/octet-stream" })
          : route.fulfill({ body: "<!doctype html>", contentType: "text/html" }),
      );
      await page.goto("http://house/");
      const flags = await page.evaluate(look, { stops: views.filter((_, k) => k % BROWSERS === i), sun: i ? null : sun, face: FACE, solid });
      await browser.close();
      return flags;
    }),
  );
  return Uint8Array.from({ length: soup.length / 9 }, (_, t) => parts.reduce((all, text) => all | (text.charCodeAt(t) - 48), 0));
}

/**
 * path: house.glb. Returns
 * nodes: numbers of the things the first picture shows
 * faces: "mesh/primitive" -> which of its triangles that are
 * shade: corners of all other triangles that throw a shadow, in house coordinates
 */
export async function firstPicture(path) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "draco3d.decoder": await draco3d.createDecoderModule() });
  const root = (await io.read(path)).getRoot();
  const meshes = root.listMeshes();
  const at = new Vector3();
  const parts = [];
  root.listNodes().forEach((node, n) => {
    const mesh = node.getMesh();
    if (!mesh) return;
    const toHouse = new Matrix4().fromArray(node.getWorldMatrix());
    mesh.listPrimitives().forEach((primitive, k) => {
      const position = primitive.getAttribute("POSITION");
      const corners = [];
      const corner = [];
      for (const v of primitive.getIndices().getArray()) corners.push(...at.fromArray(position.getElement(v, corner)).applyMatrix4(toHouse).toArray());
      parts.push({ n, name: `${meshes.indexOf(mesh)}/${k}`, corners, solid: primitive.getMaterial().getAlphaMode() === "OPAQUE" });
    });
  });
  parts.sort((a, b) => b.solid - a.solid);
  const soup = new Float32Array(parts.reduce((sum, { corners }) => sum + corners.length, 0));
  let from = 0;
  let solid = 0;
  for (const part of parts) {
    soup.set(part.corners, from);
    from += part.corners.length;
    if (part.solid) solid = from / 9;
  }
  const flags = await lookAt(soup, solid);

  const nodes = new Set();
  const faces = new Map();
  from = 0;
  for (const part of parts) {
    part.flags = flags.subarray(from, (from += part.corners.length / 9));
    faces.set(part.name, part.flags.map((flag) => flag & FIRST));
    if (part.flags.some((flag) => flag & FIRST)) nodes.add(part.n);
  }
  const shade = [];
  for (const { n, corners, flags, solid } of parts) {
    if (nodes.has(n) || !solid) continue;
    flags.forEach((flag, t) => flag & SUNLIT && shade.push(...corners.slice(t * 9, t * 9 + 9)));
  }
  return { nodes, faces, shade };
}
