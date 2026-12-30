<div align="center">
  <a href="https://iamerfan.me">
    <picture>
      <source media="(prefers-color-scheme: light)" srcset="docs/house-day.jpg" />
      <img src="docs/house.jpg" width="100%" alt="The yard of the house: a black Trans Am, a round window in a wall cut like the rays of a sun, and the edge of a pool" />
    </picture>
  </a>
  <br />
  <sub>The house follows the clock of its visitor. This page follows your theme: change GitHub from dark to light and the sun comes up.</sub>
  <br /><br />
  <img src="public/icons/icon.svg" width="64" alt="" />
  <h1>The House I Built.</h1>
  <p>An interactive autobiography by Erfan Mirasadi.</p>
  <p><strong>An immersive 3D portfolio in Three.js and WebGL that you walk through. One house, one scroll, everything in it is real 3D.</strong></p>
  <p>
    <a href="https://iamerfan.me"><strong>Visit iamerfan.me</strong></a> ·
    <a href="https://webgpu.com/showcase/erfan-mirasadis-three-js-theatre-js-portfolio/">Featured on WebGPU.com</a> ·
    <a href="https://www.webdesignawards.io/winners/2025/portfolio">Web Design Awards winner 2025</a>
  </p>
</div>

## The idea

My portfolio is a house. You scroll, and a camera walks past the car in the yard, through a round window and from room to room. The things in its rooms tell a story, and my projects play on its screens.

It starts as an architect's drawing: thin lines on matte black. Then a wave of light goes through it and gives everything its colours. Everything that tells a story keeps a small hole in reality, where the drawing shows through. Press one and the house turns back into lines, while the thing you pressed stays real.

<table>
  <tr>
    <td width="50%"><img src="docs/loading.jpg" alt="The floor plan of the house, the yard and the car, half drawn, with 52% written in the largest room" /></td>
    <td width="50%"><img src="public/images/pages/house-wave.webp" alt="The lab while the wave of light passes: in front it is a line drawing, behind it is real" /></td>
  </tr>
  <tr>
    <td><strong>The pen.</strong> It draws the walls, then the yard, then the car. How far it has come is how much of the house has arrived.</td>
    <td><strong>The wave.</strong> It travels through real space, from drawing to picture and back.</td>
  </tr>
</table>

## A walk through it

| Place | What is there |
| :-- | :-- |
| **Yard** | A black Trans Am, a wall of dark metal cut like the rays of a sun, ivy, palms, string lights and a pool. The camera passes the headlights and flies through the middle of the round window. |
| **Garden** | Plants, and a door that slides. |
| **Art** | A tar, a setar and a book on the floor. The camera sits down in front of the tar and the setar, and both can be played. |
| **Gym** | A white race bike and a rack of weights. |
| **Lab** | Screens with the tools behind all of it: Nuke, Maya, Three.js, React and Next.js. |
| **Workshop** | Five screens. Every project plays a short film of itself, and on the last one somebody types, live. The music comes out of the old loudspeaker beside them. |

<table>
  <tr>
    <td width="50%"><img src="docs/night.jpg" alt="The living room at night, with a book and a tar on the floor" /></td>
    <td width="50%"><img src="docs/workshop.jpg" alt="The workshop: an old loudspeaker and five screens, each plays its own project" /></td>
  </tr>
  <tr>
    <td><strong>Night.</strong> The house follows the clock of the visitor. The little clock made of light turns day into night.</td>
    <td><strong>Workshop.</strong> Menu 3D, Sably, Voleryn Labs and the Velin Dor Luxury Menu, and the next one being typed.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/gym.jpg" alt="The gym at night: a white race bike and a rack of weights" /></td>
    <td width="50%"><img src="docs/inside.jpg" alt="The living room by day: a round window, the lab, a book and a tar on the floor" /></td>
  </tr>
  <tr>
    <td><strong>Gym.</strong> The bike is built by a script, out of outlines read off a side view.</td>
    <td><strong>Day.</strong> The same room as above, with the sun outside.</td>
  </tr>
</table>

### Things that answer

Some things have no text, they just answer when somebody touches them. Three short strokes of the pen give them away, one at a time, and only when the visitor stands still.

- The **headlights** flash twice, and the light behind the **wall** flares up
- The **pool** makes rings, the **string lights** swing
- The **night sky** sends a shooting star
- The **door** slides, the **chair** in the workshop turns once around
- The **loudspeaker** loses its bass and its cone stands still, until the next touch. If there is no music, the first touch starts it

Arrow keys walk as well. On a phone the view follows the way it is held.

### Taken apart

The stories of Nuke, Maya and Three.js have a button: **See how I built this house**. A line then wipes over the picture and builds the place the visitor stands in, step by step, and they can pull it anywhere themselves:

<a href="https://iamerfan.me/#steps">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/steps.jpg" />
    <img src="docs/steps.webp" width="100%" alt="The lab of the house. A line wipes over it, from the wireframe to clay, ambient occlusion, baked light, materials and the final render" />
  </picture>
</a>

**[Pull the line yourself](https://iamerfan.me/#steps)** · [How it works](https://iamerfan.me/writing/vfx-breakdown-wireframe-clay-render-threejs/)

Here it is a recording. In the house it is live. Every surface knows the step at its pixel and leaves out what comes later, so two steps next to each other cost no second render and no new shader. The lines are the real meshes, made on the spot. The occlusion (331 KB) is only downloaded when somebody opens this.

## How it is made

| Part | What it does |
| :-- | :-- |
| **Light** | Calculated offline with path tracing, once for daylight and once for the lamps. Big surfaces read it from two small pictures, 478 KB for the whole house, small things carry it in their own corners. The page only mixes the two, so real bounced light costs almost nothing per frame. |
| **Drawing** | One post-processing pass finds the edges of the scene from its depth and colours, and decides for every pixel whether it is drawn or real. |
| **Yard** | The wall, the wooden floor and the pool are written in shaders, in real size. The leaves of the ivy are real shapes in one draw call, and by day a few gulls circle over the roof. |
| **Car** | Black paint is a mirror, so all the work goes into what it mirrors: every reflected ray is followed to the wall, the floor or the sky. Its shadow is baked. |
| **Picture** | Developed like a photo: a lens that focuses on the nose of the car first, a short trace while one scrolls, air one can see, a little bloom, and a film curve at the end. |
| **Camera** | A path made in Theatre.js, played back by a few lines of code of its own. Every part of it has its own scroll distance, so there is time where there is something to see. |
| **Screens** | Short films as video textures. They load late and only play while someone is looking. |
| **Sound** | The music has a place, the loudspeaker in the workshop: dull through the glass in the yard, open once you are inside, and thin like a radio while the house is a drawing. Its cone, the light behind the front wall and the string lights move with it, the light in the rooms stays calm. Outside, the car idles under it, so quiet that one hardly notices. |
| **Tar and setar** | Tuned do-sol-do. The hand and the speed are the visitor's: over the body it plays a small chahar mezrab, every stroke with its string and its direction, up the neck every spot is a note of the scale. Every note comes from a recording of a real tar and a real setar. |
| **Loading** | The first download has only what one sees from the yard: 474 KB of shapes, while the 1.3 MB of the rooms follow later. Shaders are made before their shapes arrive, and everything new is drawn once where nobody sees it, so that the walk does not stop for it. |
| **Sharpness** | A slow device keeps every light and every effect and gets fewer pixels. A fast one gets more, up to twice as many in each direction. |
| **Weight** | About 540 meshes become one mesh per material while loading, and only the pieces in view are drawn. Geometry is compressed with Draco, pictures with WebP. |

Built with [Next.js](https://nextjs.org) 16, [React](https://react.dev) 19, [Three.js](https://threejs.org), [React Three Fiber](https://r3f.docs.pmnd.rs) 9, [postprocessing](https://github.com/pmndrs/postprocessing), GLSL, [Theatre.js](https://www.theatrejs.com), Tailwind CSS 4 and Blender.

## The pages around it

<a href="https://iamerfan.me/work/"><img src="docs/pages.jpg" width="100%" alt="The page Work and writing, with the whole house turning beside the title as a line drawing" /></a>

The house has a door to a quieter part: plain, fast pages without Three.js.

- [Work](https://iamerfan.me/work/): a case study of every project, the [house itself](https://iamerfan.me/work/3d-house/) included
- [Writing](https://iamerfan.me/writing/): how all of this was made, with measured numbers and the code that is really running
  - [A house you can take apart](https://iamerfan.me/writing/vfx-breakdown-wireframe-clay-render-threejs/)
  - [What a texture really costs in KTX2 and WebP](https://iamerfan.me/writing/ktx2-texture-compression-threejs/)
  - [A house that turns into its own drawing](https://iamerfan.me/writing/wireframe-transition-post-processing-shader/)
  - [Day and night in two small pictures](https://iamerfan.me/writing/baked-lighting-day-and-night-threejs/)
  - [A whole house on a phone](https://iamerfan.me/writing/optimize-threejs-scene-for-mobile/)
  - [Setting fire to a browser tab](https://iamerfan.me/writing/webgpu-fire-smoke-simulation/)
  - [A shader is a Nuke script without the boxes](https://iamerfan.me/writing/from-vfx-compositing-to-webgl/)
- [About](https://iamerfan.me/about/)

The floor plan in their corner is the way back. It stands up as a line drawing of the real models and lies down again where the house begins to draw itself.

## Run it

```bash
git clone https://github.com/erfan-mirasadi/IamErfan.git
cd IamErfan
yarn install
yarn dev
```

Then open `http://localhost:3000`. `yarn build` and `yarn start` show it the way visitors get it. A push to `main` exports it as a static site and puts it on GitHub Pages.

| Where | What |
| :-- | :-- |
| `src/app/(house)`, `src/app/(pages)` | the house, and the pages around it. Each has a layout of its own, so neither loads what the other needs |
| `src/components/portfolio3d` | the house: loading, light, outdoors, camera |
| `src/components/portfolio3d/journey.js` | how far to scroll for every part of the walk |
| `src/components/portfolio3d/touch.js` | the things that answer to a touch |
| `src/components/portfolio3d/scene/look.js` | how the house is lit and photographed, by day and at night |
| `src/components/blueprint` | the drawing and everything written on top of it |
| `src/components/blueprint/things.js` | the texts, the places and the projects |
| `src/components/blueprint/corner` | the floor plan stands up in its corner and is a small model of the house: where one is, and the way to the map |
| `src/components/blueprint/map` | the map: the small model grows into the house in lines, opened from above, with a name on every place |
| `src/components/portfolio3d/scene/layers.js` | the six steps the house can be taken apart into, with `wireframe.js` and `occlusion.js` beside it |
| `src/components/sound` | the music, the strings, the engine of the car and everything that moves with them |
| `src/content` | the case studies and articles (MDX), and the lists they are in |
| `src/components/pages` | what the pages are made of, `house` is the drawing that leads back |
| `src/app/seo.js` | titles, descriptions, structured data, and the ids of Google Analytics and Search Console |
| `scripts/bicycle`, `scripts/tar`, `scripts/speaker` | build the bicycle, the tar and the loudspeaker out of their outlines |
| `scripts/pontiac` | builds the car: a 1977 nose, hood and wheels on a body from 1970, its shadow on the floor and what its paint mirrors |
| `scripts/strings` | cuts and balances the single notes of the tar and the setar |
| `scripts/engine` | makes a loop without a seam out of the recording of an idling V8 |
| `scripts/lighting` | calculates the light and the occlusion again after the model changes |
| `scripts/wireframe` | writes the lines of the house for the pages (`public/models/wire.bin`) and for the map (`map-*.bin`) |
| `scripts/pictures` | makes the pictures of the pages, each with its drawing, and the preview cards for links |

### A new article

1. Write `src/content/writing/<id>.mdx`. The headings become the ruler at its side by themselves.
2. Add it to `src/content/articles.js`. The list, the sitemap, the feed and the search data follow.
3. Make its preview card: `node scripts/pictures/cards.mjs http://localhost:3000 <id>`.

## Credits

- Music: "Roscoe" by Midlake. The song is theirs and not part of the license below.
- Car: doors, fenders, roof and windows come from ["1970 Pontiac Firebird Trans Am"](https://sketchfab.com/3d-models/1970-pontiac-firebird-trans-am-192ee303d279425b974ccfe4eb3edfff) by everhard, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed. Everything else on it is built in code.
- Light on the car: ["Forest Slope"](https://polyhaven.com/a/forest_slope) by day and ["Empty Warehouse 01"](https://polyhaven.com/a/empty_warehouse_01) at night, both from Poly Haven, CC0.
- Tar: single strokes from the [Persian Tar Sample Pack](https://remix.berklee.edu/bisa-persian-tar/) of the Berklee Intersectional Soundbox Archive, Berklee College of Music. Played by Erfan Hessampour, recorded by Yangyang Hua, edited by Shuyi Xiong, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: cut to the single stroke, cleaned of hum, brought to the same loudness and played faster or slower to reach other notes. Used are String #01, #02 and #03, Forte (C3), (Bb3), (Ab4) and (Db5), Down Motion (Eb4).
- Setar: single strokes from ["Setar, Alireza Farrokhzadi"](https://freesound.org/people/sonsbcnintercultural/sounds/256120/), played by Alireza Farrokhzadi, published by sonsbcnintercultural, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Changed: cut to the single stroke, cleaned of hiss, brought to the same loudness, short strokes ring out longer, and played faster or slower to reach other notes.
- Engine of the car: ["080316 Dodge truck revving in driveway"](https://freesound.org/people/BoilingSand/sounds/49988/) by BoilingSand, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Changed: only the idle, put together to a loop, a little slower and clearer.

## Contact

[Upwork](https://www.upwork.com/freelancers/erfanmirasadi/) · [LinkedIn](https://www.linkedin.com/in/erfan-mirasadi) · [iamerfan.me](https://iamerfan.me)

## License

**© 2026 Erfan Mirasadi.** The code is open: copy it, change it and use it in your own projects.

That goes for the code only. The 3D models, the pictures, the texts and the identity of the site stay mine, and what is listed under [Credits](#credits) belongs to the people named there, under their own terms.
