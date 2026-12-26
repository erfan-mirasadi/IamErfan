"""
Step 3 of the light bake (see README.md): removes the path tracing noise.

Lightmaps go through Blender's OpenImageDenoise (after filling the gaps between the
charts, so black gaps never bleed into the light). Light stored on vertices is averaged
a little with the neighbours that face the same way.

Usage: python 3-denoise.py <work dir> [sky sun patch lamps plant]
Writes <light>-map-clean.npy and <light>-vertex-clean.npy
"""
import json
import os
import sys

import bpy
import numpy as np

work, *only = sys.argv[1:]
work = os.path.abspath(work)
SIZE = json.load(open(f"{work}/layout.json"))["atlas"]
LIGHTS = only or ["sky", "sun", "patch", "lamps", "plant"]


def grow(color, known, steps):
    """Fills unknown texels with the average of their known neighbours, ring by ring."""
    color = color * known[..., None]
    for _ in range(steps):
        total = np.zeros_like(color)
        weight = np.zeros(known.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if not dx and not dy:
                    continue
                total += np.roll(color, (dy, dx), (0, 1))
                weight += np.roll(known, (dy, dx), (0, 1))
        new = (known == 0) & (weight > 0)
        color[new] = total[new] / weight[new][:, None]
        known = np.where(new, 1, known).astype(np.float32)
    return color, known


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    tree = bpy.data.node_groups.new("denoise", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    source = tree.nodes.new("CompositorNodeImage")
    denoise = tree.nodes.new("CompositorNodeDenoise")
    output = tree.nodes.new("NodeGroupOutput")
    tree.links.new(source.outputs[0], denoise.inputs["Image"])
    tree.links.new(denoise.outputs[0], output.inputs[0])
    scene.render.compositor_device = "CPU"
    scene.compositing_node_group = tree
    return scene, source


# Texels the bake missed: parts of a surface thinner than a texel. One ring comes from the
# texels next to it, the rest from the light on the triangle's own corners.
triangle = np.fromfile(f"{work}/texel-triangle.bin", np.int32).reshape(SIZE, SIZE)
weights = np.fromfile(f"{work}/texel-weights.bin", np.float32).reshape(SIZE, SIZE, 2)
corners = np.fromfile(f"{work}/map-index.bin", np.uint32).reshape(-1, 3)


def fill_missed(color, known, light):
    color, known = grow(color, known, 1)
    missed = (known == 0) & (triangle >= 0)
    value = np.load(f"{work}/{light}-corners.npy").astype(np.float32)[:, :3]
    abc = corners[triangle[missed]]
    u, v = weights[missed][:, :1], weights[missed][:, 1:]
    color[missed] = value[abc[:, 0]] * u + value[abc[:, 1]] * v + value[abc[:, 2]] * (1 - u - v)
    return color, np.where(missed, 1, known).astype(np.float32)


scene, source = setup()
for light in LIGHTS:
    raw = np.load(f"{work}/{light}-map.npy").astype(np.float32)
    known = (raw[..., 3] > 0.5).astype(np.float32)
    patched, known = fill_missed(raw[..., :3], known, light)
    filled, _ = grow(patched, known, 6)
    # single bright pixels (fireflies): never brighter than 4x the average around them
    around = sum(np.roll(filled, (y, x), (0, 1)) for y in (-1, 0, 1) for x in (-1, 0, 1)) - filled
    filled = np.minimum(filled, around / 8 * 4 + 1e-4)
    # equal brightness for the denoiser whatever the light's strength
    scale = 0.25 / max(np.percentile(filled[known > 0].mean(axis=1), 75), 1e-6)

    image = bpy.data.images.new(light, SIZE, SIZE, alpha=True, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    rgba = np.ones((SIZE, SIZE, 4), np.float32)
    rgba[..., :3] = filled * scale
    image.pixels.foreach_set(rgba[::-1].ravel())
    image.update()
    source.image = image
    scene.render.filepath = f"{work}/{light}-map-clean.exr"
    bpy.ops.render.render(write_still=True)
    result = bpy.data.images.load(scene.render.filepath, check_existing=False)
    result.colorspace_settings.name = "Non-Color"
    pixels = np.empty(SIZE * SIZE * result.channels, np.float32)
    result.pixels.foreach_get(pixels)
    clean = pixels.reshape(SIZE, SIZE, result.channels)[::-1, :, :3] / scale
    clean = np.maximum(clean, 0)
    # charts keep only their own texels, then grow over the gaps again
    clean, covered = grow(clean, known, 8)
    out = np.dstack([clean, covered])
    np.save(f"{work}/{light}-map-clean.npy", out.astype(np.float16))
    print(f"[denoise] {light} map: coverage {known.mean():.2f}, mean {raw[..., :3].mean():.4f} -> {(clean * known[..., None]).mean():.4f}", flush=True)

position = np.fromfile(f"{work}/vertex-position.bin", np.float32).reshape(-1, 3)
normal = np.fromfile(f"{work}/vertex-normal.bin", np.float32).reshape(-1, 3)
index = np.fromfile(f"{work}/vertex-index.bin", np.uint32).reshape(-1, 3).astype(np.int64)
pairs = np.concatenate([index[:, [0, 1]], index[:, [1, 2]], index[:, [2, 0]]])
pairs = np.concatenate([pairs, pairs[:, ::-1]])
a, b = pairs[:, 0], pairs[:, 1]
distance = np.linalg.norm(position[a] - position[b], axis=1)
facing = np.clip((normal[a] * normal[b]).sum(1), 0, 1) ** 8
near = np.exp(-((distance / 0.06) ** 2)) * facing
for light in LIGHTS:
    value = np.load(f"{work}/{light}-vertex.npy").astype(np.float32)[:, :3]
    for _ in range(2):
        total = value.copy()
        weight = np.ones(len(value), np.float32)
        for channel in range(3):
            total[:, channel] += np.bincount(a, near * value[b, channel], len(value))
        weight += np.bincount(a, near, len(value)).astype(np.float32)
        value = total / weight[:, None]
    np.save(f"{work}/{light}-vertex-clean.npy", value.astype(np.float16))
    print(f"[denoise] {light} vertex: mean {value.mean():.4f}", flush=True)
