# Baked light of the house

The light in the rooms (sky through the windows, bounces of the sun, glowing screens and
light strips) is path traced here once and stored in files. The website only looks it up, so
it costs less per frame than the lights it replaced. Only the direct sun is still live.

Nothing in this folder ships with the site. Run it again after changing `main-draco.glb`,
`venice_sunset_1k.hdr` or `scene.json`.

## Run

Needs Node 20+, Python 3.13 and about half an hour on a 4 core CPU.

```bash
cd scripts/lighting && npm install && pip install bpy==5.3.1 && cd ../..
pip install scikit-image shapely mapbox_earcut fast-simplification fonttools brotli scipy pillow
WORK=/tmp/house-light && mkdir -p $WORK
SKY=public/hdri/venice_sunset_1k.hdr
python scripts/bicycle/shape.py $WORK public/fonts/anybody-latin.woff2
python scripts/tar/shape.py $WORK
python scripts/speaker/shape.py $WORK
node scripts/lighting/1-prepare.mjs public/models/main-draco.glb $WORK
python scripts/lighting/2-bake.py $WORK $SKY
python scripts/lighting/3-denoise.py $WORK
node scripts/lighting/4-pack.mjs $WORK $SKY .
node scripts/lighting/5-split.mjs .
pip install embreex
node scripts/lighting/occlusion.mjs $WORK .
python scripts/lighting/occlusion.py $WORK .
```

`SAMPLES_MAP=16 SAMPLES_VERTEX=16 SAMPLES_PROBE=32` makes a quick, noisy draft. A single job
can be baked again with its name, for example `2-bake.py $WORK $SKY sun:map lamps:vertex`, and
one light denoised again with `3-denoise.py $WORK sun`.

| Step | What it does |
| --- | --- |
| `../bicycle/shape.py` | builds the white road bike out of outlines (see the top of the file) and writes `bicycle.glb`. Step 1 puts it where the old bicycle of `main-draco.glb` stood; without this file the old one stays |
| `../tar/shape.py` | builds the tar the same way and writes `tar.glb`. Step 1 lays it on the floor beside the setar |
| `../speaker/shape.py` | builds the old loudspeaker the same way and writes `speaker.glb`. Step 1 puts it into the workshop. Its white cone stays a part of its own, the music moves it |
| `1-prepare.mjs` | merges duplicate materials, drops triangles smaller than a pixel, sorts surfaces into *lightmap* (walls, floors, cabinets) and *vertex* (bike, cables, plants) and gives the first group a second UV set |
| `2-bake.py` | path traces five lights on their own: `sky`, `sun` (bounces outside), `patch` (bounces of the sunny spot in the room), `lamps`, `plant` |
| `3-denoise.py` | fills texels the bake missed and removes the noise |
| `4-pack.mjs` | mixes the lights into the *day* and *lamp* layers and writes the files of the site |
| `5-split.mjs` | takes the house apart: first what one sees from the yard, then the rooms, the bicycle last. The pictures come after their shapes, in the order of the walk (`picture-order.json`), small versions of the ones behind the window first |
| `first-picture.mjs` | used by step 5: walks the first part of the camera path and finds out what the first picture needs of the house, and what only throws a shadow into it. Opens a browser (`npx playwright install chromium` once) |
| `seen-from-gate.mjs` | used by step 5: finds out which surfaces and pictures the terrace shows. The rest is not drawn out there (`loading/gateView.js`), and the opening does not wait for it |
| `lost-light.mjs` | used by step 4: gives light back to surfaces the bake left black (modelled inside out, or panes with their corners buried in a frame) |
| `occlusion.mjs`, `occlusion.py` | after step 5: how open every spot of the house is, for "See how I built this house" (`src/components/portfolio3d/scene/layers.js`). Has to match the shapes of step 5 |
| `sky.mjs` | used by step 4: the sky around the house, with dark trees and hills at its edge (alone: `node scripts/lighting/sky.mjs $SKY .`) |
| `open-sea.mjs` | used by `sky.mjs`: takes the city out of the photographed sky |
| `detail-texture.mjs` | makes `surface-detail.webp`, the grain shared by all surfaces (run on its own: `node scripts/lighting/detail-texture.mjs .`) |
| `boards-texture.mjs` | makes `boards.webp`, the planks of the terrace floor (`node scripts/lighting/boards-texture.mjs .`) |

## Where to change what

- Brightness and warmth of the rooms: `LOOK` in `4-pack.mjs` (only steps 4 and 5 again, seconds).
- Balance between day and night: `BAKED` and `NIGHT` in
  `src/components/portfolio3d/daylight/lighting.js` (no bake needed).
- Direction of the sun, turn of the sky, windows: `scene.json` (steps 2 to 5).
- Shape and colors of the bicycle, the tar and the loudspeaker: `scripts/bicycle/shape.py`, `scripts/tar/shape.py`, `scripts/speaker/shape.py`, where they are and how they lie or lean: `at` and `turn` in `scene.json`. `moved` in there does the same for things of the model, like the setar (everything from the start).
- The model itself: everything, starting with step 1.

## Files it writes

- `scripts/lighting/house.glb`: the whole house with its light on the vertices of detailed things. Not served, step 5 reads it
- `public/models/house.*`, `rooms.*`, `bicycle.*`: the shape of what the yard shows, of the rooms and of the bicycle, each a small description and the geometry
- `public/textures/house/`: the pictures on their surfaces, named after their content
- `src/components/portfolio3d/loading/pictures.data.json`: the list of those pictures
- `public/textures/light-day.webp`, `light-lamps.webp`: the two lightmaps. The `-yard` versions hold only what the first picture needs
- `public/textures/room-day.webp`, `room-lamps.webp`: panoramas of the living room, for reflections
- `public/textures/sky-day.webp`: the sunset sky (instead of the 1.4MB `.hdr`)
- `src/components/portfolio3d/daylight/bakedLight.data.json`: numbers the shaders need

Light is stored as 8 bit logarithms: `light = 2^(value * stops + darkest) - 2^darkest`.
