import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BlendFunction,
  BloomEffect,
  EffectComposer,
  EffectPass,
  HueSaturationEffect,
  NoiseEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import { HalfFloatType, NoToneMapping } from "three";
import { HazeEffect } from "./HazeEffect";
import { LookEffect } from "./LookEffect";
import { theLook } from "./looks";
import { MotionBlurEffect } from "./MotionBlurEffect";

// One broken pixel (infinite: the sun exactly on polished metal, or not a number) is spread
// over the whole screen by the bloom blur and turns everything black. It stops here.
function keepBloomSane(material) {
  const read = "vec4 texel=texture2D(inputBuffer,vUv);";
  if (!material.fragmentShader.includes(read)) return;
  material.fragmentShader = material.fragmentShader.replace(
    read,
    `${read}texel.rgb=mix(vec3(0.0),min(texel.rgb,vec3(1000.0)),greaterThanEqual(texel.rgb,vec3(0.0)));`,
  );
  material.needsUpdate = true;
}

// The picture of ?look=0, without a look
function plainPicture() {
  // bright things roll off softly instead of clipping to flat white
  const toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  const color = new HueSaturationEffect({ saturation: 0.14 });
  const noise = new NoiseEffect({ blendFunction: BlendFunction.COLOR_DODGE });
  noise.blendMode.opacity.value = 0.04;
  return [toneMapping, color, noise, new VignetteEffect({ offset: 0.1, darkness: 0.9 })];
}

// What happens to the picture between the scene and the screen, all of it in one pass.
// Put together by hand: the React wrapper of this library brings every effect there is, with
// their pictures, and that was a quarter of the code a visitor had to download.
export function useFilm(blueprint) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const dpr = useThree((state) => state.viewport.dpr);

  // One and the same composer forever: a new one compiles all its passes again. That was a hitch
  // at every resolution change, and a crash (black for good) when it happened while the browser
  // had taken the graphics card away for a moment.
  const film = useMemo(() => {
    const motionBlur = new MotionBlurEffect();
    const bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.25 });
    keepBloomSane(bloom.luminancePass.fullscreenMaterial);
    const { gain, air, glow } = theLook();
    if (glow) bloom.setFragmentShader(bloom.getFragmentShader().replace("* intensity", `* intensity * vec3( ${glow.map((value) => value.toFixed(3)).join(", ")} )`));
    const haze = air ? new HazeEffect(air) : null;
    const look = gain ? new LookEffect(theLook()) : null;
    const developed = look ? [look] : plainPicture();

    // multisampling: smooth edges, paid for by the lights and the refraction pass that are gone
    const composer = new EffectComposer(gl, { multisampling: 4, frameBufferType: HalfFloatType });
    composer.addPass(new RenderPass(scene, camera));
    // the blueprint comes last, so the drawing keeps its exact colour
    composer.addPass(new EffectPass(camera, ...[motionBlur, haze, bloom, ...developed, blueprint].filter(Boolean)));
    return { composer, motionBlur, haze, bloom, look, vignette: look ? null : developed.at(-1) };
  }, [gl, scene, camera, blueprint]);

  // the composer only resizes its buffers when it is told to: without `dpr` here a lower
  // resolution shrank just the final copy, the scene itself still rendered full size
  useEffect(() => film.composer.setSize(size.width, size.height), [film, size, dpr]);

  // the pass above does it
  useEffect(() => {
    const before = gl.toneMapping;
    gl.toneMapping = NoToneMapping;
    return () => {
      gl.toneMapping = before;
    };
  }, [gl]);

  // a priority above 0: this draws the scene, not the canvas itself
  useFrame((state, delta) => film.composer.render(delta), 1);

  return film;
}
