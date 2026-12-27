/** Everything in the house stands in the sun and in the shadow of the rest. */
export function castShadows(root) {
  root.traverse((object) => {
    if (!object.isMesh || object.name === "depthFirst") return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
}
