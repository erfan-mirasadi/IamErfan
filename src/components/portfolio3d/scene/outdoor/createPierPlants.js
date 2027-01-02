import * as THREE from "three";
import { PLANTERS as SPOTS } from "./planters";
import { facadeUniforms } from "../../daylight/facade";
import { plainOf } from "../../daylight/bakedLight";
import { inYardLight } from "../../daylight/yardLight";
import { addLayers } from "../layers";
import { PALM_LEAVES as PALM, PALM_PLANTER as PLANTER } from "../model/houseNodes";

// Potted fan palms along the open edges of the front terrace, so the empty side of the
// intro view gets some life. They are the palm + planter from the kitchen counter:
// same geometry and materials (nothing new to download or upload), drawn as instanced
// meshes, so all of them together cost two draw calls.

const FLOOR_Y = -1.021;
// a breeze on the leaves (vertex shader only): the higher a leaf, the more it moves
const WIND = new THREE.Vector2(0.07, 0.035); // house units at the top of a palm
const PALM_HEIGHT = 3.4;
const LEAF_TINT = new THREE.Color(0.6, 0.74, 0.22); // out here the leaves are deeper green than in the kitchen

// By day no two leaves are alike: old ones are dark, young ones yellow, and deep in the palm there is less light
const LEAF_COLORS = /* glsl */ `
  float young = 0.5 + 0.5 * sin( vHousePlace.x * 3.1 + vGrown.y * 40.0 ) * sin( vHousePlace.y * 3.7 + vHousePlace.z * 2.3 );
  young = 0.55 * young + 0.45 * vGrown.y;
  vec3 leaf = mix( vec3( 0.52, 0.6, 0.45 ), vec3( 3.1, 1.85, 0.45 ), young * young ) * mix( 0.5, 1.1, smoothstep( 0.25, 0.9, vGrown.x ) );
  diffuseColor.rgb = byMoon( diffuseColor.rgb * mix( leaf, vec3( 1.0 ), uYardNight ) );
`;

export function windyLeaves(material) {
  const leaves = material.clone(); // same textures
  leaves.color.multiply(LEAF_TINT);
  const time = { value: 0 };
  leaves.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uWind = { value: WIND };
    shader.uniforms.uFloorY = { value: FLOOR_Y };
    shader.uniforms.uPalmHeight = { value: PALM_HEIGHT };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uTime;\nuniform vec2 uWind;\nuniform float uFloorY;\nuniform float uPalmHeight;\nvarying vec3 vHousePlace;\nvarying vec2 vGrown;",
      )
      .replace(
        "#include <project_vertex>",
        /* glsl */ `
        vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          float lift = clamp( ( mvPosition.y - uFloorY ) / uPalmHeight, 0.0, 1.6 );
          vec3 root = instanceMatrix[ 3 ].xyz; // every palm keeps its own rhythm
          float phase = root.x * 0.9 + root.z * 1.7;
          float gust = sin( uTime * 1.1 + phase ) * 0.65 + sin( uTime * 2.3 + phase * 1.3 ) * 0.35;
          float flutter = sin( uTime * 6.5 + dot( mvPosition.xyz, vec3( 4.1, 3.3, 2.7 ) ) ) * 0.22;
          mvPosition.xz += uWind * ( gust + flutter ) * lift * lift;
          vGrown = vec2( lift, fract( sin( phase * 12.9 ) * 43758.5 ) );
        #endif
        vHousePlace = mvPosition.xyz;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
        `,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHousePlace;\nvarying vec2 vGrown; // how high on the palm, and which palm")
      .replace("#include <color_fragment>", `#include <color_fragment>\n${LEAF_COLORS}`)
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
        reflectedLight.directDiffuse += throughLeaf( normal, diffuseColor.rgb ) * yardSun( vHousePlace );
        // a grey sheen all over them is what makes leaves look like plastic
        reflectedLight.directSpecular *= mix( 0.3, 1.0, uYardNight );
        reflectedLight.indirectSpecular *= mix( 0.3, 1.0, uYardNight );`,
      );
    inYardLight(shader, "vHousePlace", "0.6 * yardSun( vHousePlace )");
    addLayers(shader);
  };
  leaves.customProgramCacheKey = () => "terrace-palm-wind";
  return { material: leaves, time };
}

// Planters of dark cast stone. The kitchen one is glossy white with a yellow print on it, out
// here in the sun it looked like a plastic bowl.
export function stonePlanter() {
  const material = new THREE.MeshStandardMaterial({ color: "#3b3835", roughness: 0.78, metalness: 0, envMapIntensity: 0.6 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDetailMap = facadeUniforms.uDetailMap;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPlace;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvPlace = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPlace;\nuniform sampler2D uDetailMap;")
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        vec2 stoneAt = vec2( ( vPlace.x - vPlace.z ) * 0.9, vPlace.y );
        vec3 stone = texture2D( uDetailMap, stoneAt * 1.9 ).xyz * 2.0 - 1.0;
        float stain = texture2D( uDetailMap, stoneAt * 0.23 ).z;
        normal = normalize( normal + vec3( stone.xy, 0.0 ) * 0.22 );
        diffuseColor.rgb *= ( 1.0 + stone.z * 0.3 ) * ( 0.7 + stain * 0.7 );
        diffuseColor.rgb *= mix( 0.35, 1.0, smoothstep( ${FLOOR_Y.toFixed(3)}, ${(FLOOR_Y + 0.5).toFixed(3)}, vPlace.y ) ); // darker toward the floor
        roughnessFactor = clamp( roughnessFactor + stone.z * 0.2, 0.3, 1.0 );`,
      );
    inYardLight(shader, "vPlace");
    addLayers(shader);
  };
  material.customProgramCacheKey = () => "terrace-planter";
  return material;
}

const _matrix = new THREE.Matrix4();

// transform of `object` in the space of `root`, without touching anyone's matrices
function matrixInRoot(object, root) {
  const result = new THREE.Matrix4();
  for (let o = object; o && o !== root; o = o.parent) {
    result.premultiply(_matrix.compose(o.position, o.quaternion, o.scale));
  }
  return result;
}

// move `anchor` to (x, y, z) of the spot, turned and scaled around it
function place(spot, anchor, y, width, height = width) {
  return new THREE.Matrix4()
    .makeTranslation(spot.x, y, spot.z)
    .multiply(new THREE.Matrix4().makeRotationY(spot.turn))
    .multiply(new THREE.Matrix4().makeScale(width, height, width))
    .multiply(new THREE.Matrix4().makeTranslation(-anchor.x, -anchor.y, -anchor.z));
}

export function createPierPlants(house) {
  const planter = house.getObjectByName(PLANTER);
  const palm = house.getObjectByName(PALM);
  if (!planter?.isMesh || !palm?.isMesh) return null; // the model changed

  const planterInHouse = matrixInRoot(planter, house);
  const palmInHouse = matrixInRoot(palm, house);

  // the planter stands on its bottom center, the palm grows from the middle of its rim
  if (!planter.geometry.boundingBox) planter.geometry.computeBoundingBox();
  const box = planter.geometry.boundingBox.clone().applyMatrix4(planterInHouse);
  const center = box.getCenter(new THREE.Vector3());
  const bottom = new THREE.Vector3(center.x, box.min.y, center.z);
  const rim = new THREE.Vector3(center.x, box.max.y, center.z);
  const height = box.max.y - box.min.y;

  const parts = [
    {
      source: planter,
      placements: SPOTS.map(({ pot: [width, tall], ...spot }) =>
        place(spot, bottom, FLOOR_Y, width, tall).multiply(planterInHouse),
      ),
    },
    {
      source: palm,
      placements: SPOTS.map((spot) =>
        place(spot, rim, FLOOR_Y + height * spot.pot[1], spot.palm).multiply(palmInHouse),
      ),
    },
  ];

  const group = new THREE.Group();
  group.name = "PierPlants";

  // the terrace palms move in the wind (the kitchen one indoors stays still)
  // both without the light baked for the kitchen
  const plain = (mesh) => plainOf(mesh.material);
  const wind = windyLeaves(plain(palm));
  const stone = stonePlanter();
  const materials = [stone, wind.material];

  const meshes = parts.map(({ source }, part) => {
    const mesh = new THREE.InstancedMesh(source.geometry, materials[part], SPOTS.length);
    mesh.name = `PierPlants_${source.name}`;
    // out of the sun's shadow camera anyway, so skip the shadow passes
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
    return mesh;
  });

  // the leaves are alpha blended: draw the copies back to front, or a far palm
  // would paint over a nearer one
  let order = [];
  const writeOrder = (next) => {
    order = next;
    meshes.forEach((mesh, part) => {
      next.forEach((spotIndex, i) => mesh.setMatrixAt(i, parts[part].placements[spotIndex]));
      mesh.instanceMatrix.needsUpdate = true;
    });
  };
  writeOrder(SPOTS.map((_, i) => i));

  let camera = null;
  const distance = (i) => (SPOTS[i].x - camera.x) ** 2 + (SPOTS[i].z - camera.z) ** 2;

  return {
    object: group,
    // cameraInHouse: camera position in house model coordinates, time: seconds
    update(cameraInHouse, time) {
      wind.time.value = time;
      camera = cameraInHouse;
      for (let i = 1; i < order.length; i++) {
        if (distance(order[i - 1]) < distance(order[i])) {
          writeOrder([...order].sort((a, b) => distance(b) - distance(a)));
          break;
        }
      }
    },
    dispose() {
      // the geometry belongs to the house model
      meshes.forEach((mesh) => mesh.dispose());
      stone.dispose();
      wind.material.dispose();
    },
  };
}
