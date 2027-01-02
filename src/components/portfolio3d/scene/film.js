import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BlendFunction, BloomEffect, EffectComposer, EffectPass, RenderPass } from "postprocessing";
import { HalfFloatType, NoToneMapping, RGBAFormat, RGBFormat, UnsignedInt101111Type } from "three";
import { look as interfaceState } from "../../blueprint/state";
import { FringeEffect } from "./FringeEffect";
import { GlassEffect } from "./GlassEffect";
import { GrainEffect } from "./GrainEffect";
import { HazeEffect } from "./HazeEffect";
import { LookEffect } from "./LookEffect";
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

let pixels = null;
/**
 * The pixels the scene is drawn into: three small floats in the space of one number. That is half of what
 * half floats take, and with four samples each the way to the memory is what a frame waits for the longest.
 */
export function pixelsOf(gl) {
  if (pixels) return pixels;
  const context = gl.getContext();
  const samples = context.getInternalformatParameter(context.RENDERBUFFER, context.R11F_G11F_B10F, context.SAMPLES);
  pixels = samples?.[0] >= 4 ? { type: UnsignedInt101111Type, format: RGBFormat } : { type: HalfFloatType, format: RGBAFormat };
  return pixels;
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
    bloom.luminancePass.resolution.scale = 0.5; // it is all blurred anyway
    const haze = new HazeEffect();
    const look = new LookEffect();

    // multisampling: smooth edges, paid for by the lights and the refraction pass that are gone
    const composer = new EffectComposer(gl, { multisampling: 4, frameBufferType: HalfFloatType });
    composer.addPass(new RenderPass(scene, camera));
    // the fringe of the lens comes first: it reads the scene itself, two more looks in the pass that is there
    // anyway. The blueprint comes after the look, so the drawing keeps its exact colour, and the grain lies on all of it
    const develop = new EffectPass(camera, new GlassEffect(), new FringeEffect(), motionBlur, haze, bloom, look, blueprint, new GrainEffect());
    develop.fullscreenMaterial.encodeOutput = false; // the grain leaves the colours of the screen behind
    composer.addPass(develop);
    // after the passes: they would take over the type for the buffers of the bloom
    for (const { texture } of [composer.inputBuffer, composer.outputBuffer]) Object.assign(texture, pixelsOf(gl));
    return { composer, motionBlur, haze, bloom, look };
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
  useFrame((state, delta) => {
    if (!interfaceState.isCovered) film.composer.render(delta);
  }, 1);

  return film;
}
