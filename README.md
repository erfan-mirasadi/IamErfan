<div align="center">
  <a href="https://iamerfan.me"><img src="docs/house.jpg" width="100%" alt="The yard of the house at night: a black Trans Am with its headlights on, a glowing round window and the edge of a pool" /></a>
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

The house starts as an architect's drawing: thin lines on matte black. Once it is drawn, a wave of light gives everything its colours: a black Trans Am stands in front of the house, and the camera walks past it and into the house.

Everything that tells a story keeps a small hole in reality, where the drawing shows through. Press one and the house turns back into lines, while the thing you pressed stays real.

<table>
  <tr>
    <td width="50%"><img src="docs/workshop.jpg" alt="The workshop: five screens, each plays its own project" /></td>
    <td width="50%"><img src="docs/night.jpg" alt="The living room at night, with a book and a tar on the floor" /></td>
  </tr>
  <tr>
    <td><strong>Workshop.</strong> Every project plays a short film of itself. On the last screen the next one is being typed, live.</td>
    <td><strong>Night.</strong> The house follows the clock of the visitor. The little clock made of light turns day into night.</td>
  </tr>
</table>

<img src="docs/inside.jpg" width="100%" alt="The same room by day: a round window, the lab, a book and a tar on the floor" />

## How it is made

| Part | What it does |
| :-- | :-- |
| **Light** | Calculated offline with path tracing and stored in small textures, once for daylight and once for the lamps. The page only mixes the two, so real bounced light costs almost nothing per frame. |
| **Drawing** | One post-processing pass finds the edges of the scene from its depth and colours, and decides for every pixel whether it is drawn or real. |
| **Camera** | A path made in Theatre.js, played back by a few lines of code of its own. Every part of it has its own scroll distance, so there is time where there is something to see. |
| **Screens** | Short films as video textures. They load late and only play while someone is looking. |
| **Sound** | The music plays out of an old studio loudspeaker in the workshop, its white cone swings with the bass: dull through the wall on the terrace, open once you are inside, and thin like a radio while the house is a drawing. The light behind the front wall, the string lights and the rims of the small holes move with it, the light in the rooms stays calm. The strings of the tar can be played: the strokes are the visitor's, over the body they carry a small piece in Abu Ata, up the neck every spot is a note of its scale. Every note comes from a recording of a real tar. |
| **Loading** | The drawing of the house needs only its shape, so that comes first and the house draws itself while the pictures on its walls arrive. How far the pen has come is the loading bar. It starts with only what one sees from the yard: the rooms follow while the visitor is still in front of the window. |
| **Weight** | About 540 meshes become one mesh per material while loading. Geometry is compressed with Draco, pictures with WebP. |

Built with [Next.js](https://nextjs.org) 16, [React](https://react.dev) 19, [Three.js](https://threejs.org), [React Three Fiber](https://r3f.docs.pmnd.rs) 9, [postprocessing](https://github.com/pmndrs/postprocessing), GLSL, Tailwind CSS 4 and Blender.

## The pages around it

The house has a door to a quieter part: [the work](https://iamerfan.me/work/), a case study of every project, and [articles](https://iamerfan.me/writing/) about how all of this was made, for example [what a texture really costs in KTX2 and WebP](https://iamerfan.me/writing/ktx2-texture-compression-threejs/). They are plain, fast pages without Three.js. The floor plan in their corner is the way back: it stands up as a line drawing of the real models and lies down again where the house begins to draw itself.

## Run it

```bash
git clone https://github.com/erfan-mirasadi/IamErfan.git
cd IamErfan
yarn install
yarn dev
```

Then open `http://localhost:3000`. `yarn build` writes the static site.

| Where | What |
| :-- | :-- |
| `src/app/(house)`, `src/app/(pages)` | the house, and the pages around it. Each has a layout of its own, so neither loads what the other needs |
| `src/components/portfolio3d` | the house: loading, light, outdoors, camera |
| `src/components/blueprint` | the drawing and everything written on top of it |
| `src/components/blueprint/things.js` | the texts, the places and the projects |
| `src/components/portfolio3d/journey.js` | how far to scroll for every part of the walk |
| `src/components/sound` | the music, the strings and everything that moves with them |
| `src/content` | the case studies and articles (MDX), and the lists they are in |
| `src/components/pages` | what the pages are made of, `house` is the drawing that leads back |
| `src/app/seo.js` | titles, descriptions, structured data, and the ids of Google Analytics and Search Console |
| `scripts/bicycle`, `scripts/tar`, `scripts/speaker` | build the bicycle, the tar and the loudspeaker out of their outlines |
| `scripts/pontiac` | builds the car: a 1977 nose, hood and wheels on a body from 1970, its shadow on the floor and what its paint mirrors |
| `scripts/strings` | cuts and balances the single notes of the tar |
| `scripts/lighting` | calculates the light again after the model changes |
| `scripts/wireframe` | writes the lines of the house for the pages (`public/models/wire.bin`) |
| `scripts/pictures` | makes the pictures of the pages, each with its drawing, and the preview cards for links |

### A new article

1. Write `src/content/writing/<id>.mdx`. The headings become the ruler at its side by themselves.
2. Add it to `src/content/articles.js`. The list, the sitemap, the feed and the search data follow.
3. Make its preview card: `node scripts/pictures/cards.mjs http://localhost:3000 <id>`.

## Credits

- Car: doors, fenders, roof and windows come from ["1970 Pontiac Firebird Trans Am"](https://sketchfab.com/3d-models/1970-pontiac-firebird-trans-am-192ee303d279425b974ccfe4eb3edfff) by everhard, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed. Everything else on it is built in code.
- Light on the car: ["Forest Slope"](https://polyhaven.com/a/forest_slope) by day and ["Empty Warehouse 01"](https://polyhaven.com/a/empty_warehouse_01) at night, both from Poly Haven, CC0.
- Tar: single strokes from the [Persian Tar Sample Pack](https://remix.berklee.edu/bisa-persian-tar/) of the Berklee Intersectional Soundbox Archive, Berklee College of Music. Played by Erfan Hessampour, recorded by Yangyang Hua, edited by Shuyi Xiong, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: cut to the single stroke, cleaned of hum, brought to the same loudness and played faster or slower to reach other notes. Used are String #01, #02 and #03, Forte (C3), (Bb3), (Ab4) and (Db5), Down Motion (Eb4).

## Contact

[Upwork](https://www.upwork.com/freelancers/erfanmirasadi/) · [LinkedIn](https://www.linkedin.com/in/erfan-mirasadi) · [iamerfan.me](https://iamerfan.me)

## License

**© 2026 Erfan Mirasadi.** All rights reserved. The code is open to read and learn from. Copying the site, the 3D models or the identity, or using them commercially, is not allowed.
