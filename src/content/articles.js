// The articles, the most useful one first. The text of each one is writing/<id>.mdx
export const ARTICLES = [
  {
    id: "realistic-3d-car-threejs",
    name: "A photo under the paint",
    title: "How to Make a 3D Car Look Real in Three.js",
    description:
      "From game look to photo look in real time: take the light out of one picture, clean it with the model itself, and sink it under the paint so it moves like a reflection. The sunken plate, step by step, with the shader.",
    short: "My car looked like a game. Then I took the light out of a picture and laid it three metres under the paint. The method step by step, and the mistakes on the way.",
    published: "2027-01-02",
    picture: "car-paint",
    alt: "The front of a black Trans Am: trees and sky are mirrored in its hood and in its windshield.",
    topics: ["Three.js", "Photorealism", "Car paint", "Camera projection", "Reflections", "GLSL", "Real-time rendering"],
  },
  {
    id: "ktx2-texture-compression-threejs",
    name: "KTX2 or WebP: what a texture really costs",
    title: "KTX2 vs WebP in Three.js: What a Texture Really Costs",
    description:
      "File size is not GPU memory. I put all 92 textures of my 3D house through KTX2 (ETC1S and UASTC), measured size, quality and speed, and explain why one of my projects ships KTX2 and the other one WebP.",
    short: "File size is not memory. I put all the textures of my house through KTX2 and measured what happens, and why two of my projects chose opposite sides.",
    published: "2026-12-30",
    picture: "ktx2-cover",
    alt: "All 92 textures of the 3D house on one sheet, at the same scale.",
    topics: ["KTX2", "Basis Universal", "Texture compression", "WebP", "Three.js", "WebGL performance"],
  },
  {
    id: "vfx-breakdown-wireframe-clay-render-threejs",
    name: "A house you can take apart",
    title: "A Live VFX Breakdown in Three.js: Wireframe to Final Render",
    description:
      "How a 3D house takes itself apart in the browser: wireframe, clay render, ambient occlusion, baked lighting, materials and final render, live, in one pass, with a line one can pull.",
    short: "Wireframe, clay, occlusion, light, materials, final. One line wipes through all of them, live, without a second render and without a new shader.",
    published: "2026-12-30",
    picture: "making-cover",
    alt: "The round window of the 3D house, cut into six rays: each one shows the next step from the wireframe to the final render.",
    topics: ["VFX breakdown", "Three.js", "Clay render", "Ambient occlusion", "Wireframe", "GLSL", "Render passes"],
  },
  {
    id: "wireframe-transition-post-processing-shader",
    name: "A house that turns into its own drawing",
    title: "Real-Time Wireframe Transition in Three.js with One Shader",
    description:
      "How the 3D house turns into a blueprint and back in one post-processing pass: outlines from the depth buffer, a wave that travels through real space, lenses that melt together, and one object that stays real.",
    short: "Outlines from nothing but the depth buffer, a wave that travels through real space, and one object that stays real. One pass, no second render.",
    published: "2026-12-30",
    picture: "house-wave",
    alt: "The lab of the 3D house while the wave passes: in front it is a line drawing, behind it is real.",
    topics: ["Three.js", "GLSL", "Post-processing", "Edge detection", "Depth buffer", "Wireframe shader"],
  },
  {
    id: "baked-lighting-day-and-night-threejs",
    name: "Day and night in two small pictures",
    title: "Baked Lighting for Day and Night in Three.js",
    description:
      "Path traced light for a whole house in two lightmaps of 336 and 141 KB: five lights baked on their own, 8 bit logarithms instead of HDR files, and a sunset that needs no second bake.",
    short: "Path traced light for a whole house in 478 KB. Five lights baked apart, stored as logarithms, mixed in the shader when the sun goes down.",
    published: "2026-12-30",
    picture: "house-night",
    alt: "The living room of the 3D house at night, lit by its screens and lamps.",
    topics: ["Lightmaps", "Baked lighting", "Three.js", "Blender", "Global illumination"],
  },
  {
    id: "optimize-threejs-scene-for-mobile",
    name: "A whole house on a phone",
    title: "How I Optimized a Heavy Three.js Scene for Mobile",
    description:
      "What made a 3D house quick on a phone: a first picture that needs a fraction of the files, shaders compiled before their shapes arrive, textures uploaded in strips and a resolution that follows the frame rate.",
    short: "The first picture needs a fraction of the files. How the rest arrives while you look around, without a single frame that stops.",
    published: "2026-12-30",
    picture: "house-yard",
    alt: "The yard of the 3D house at sunset: a black Trans Am in front of a round window.",
    topics: ["Three.js performance", "Mobile WebGL", "Loading", "Shader compilation", "Core Web Vitals"],
  },
  {
    id: "webgpu-fire-smoke-simulation",
    name: "Setting fire to a browser tab",
    title: "Simulating Fire and Smoke in the Browser with WebGPU",
    description:
      "A real fluid solver in WebGPU compute shaders: staggered grid, MacCormack advection, multigrid pressure, blackbody fire, a domain that grows with the smoke, and multilayer EXR for Nuke.",
    short: "A real fluid solver in compute shaders: how air, heat and soot become a fire, and how it gets from a tab into Nuke.",
    published: "2026-12-30",
    picture: "voleryn-campfire",
    alt: "The studio of Voleryn Labs in the browser: a burning campfire, and its controls beside it.",
    topics: ["WebGPU", "Fluid simulation", "Compute shaders", "WGSL", "VFX", "OpenEXR"],
  },
  {
    id: "from-vfx-compositing-to-webgl",
    name: "A shader is a Nuke script without the boxes",
    title: "From VFX Compositing to Creative Web Development",
    description:
      "Premultiplied alpha, depth passes, grain, motion vectors: how four years of compositing map onto WebGL post-processing, node by node, with the shaders of my 3D house.",
    short: "Premultiplied alpha, depth passes, grain, motion vectors. How four years of compositing map onto WebGL, node by node.",
    published: "2026-12-30",
    picture: "house-workshop",
    alt: "The workshop of the 3D house with a loudspeaker and four screens.",
    topics: ["Compositing", "Nuke", "GLSL", "Post-processing", "WebGL", "Career change"],
  },
];
