"""
The four square headlights, as a photographer by the nose of the car sees them: a silver bowl cut
off by a shelf above and below, a bulb with its cap in the middle, and in all of it the sky, the
garden and the yard. That mirrors itself too often for a browser, and the visitor hardly moves in
front of them, so they are photographed here once. The glass with its ribs and the frame around it
stay out of the picture: carShader.js puts them in front, so the bowl lies deep behind them.

Usage: python lamps.py <work dir> [samples]   (pip install bpy pillow numpy)
Writes <work dir>/lamps.png: two rows of two. pack.mjs takes it from there.
"""
import sys

import bpy
import numpy as np
from mathutils import Vector

work = sys.argv[1]
samples = int(sys.argv[2]) if len(sys.argv) > 2 else 192
# meters of the car: x forward, y up, z to its right. The eye at the first moment (opening.js)
EYE = np.array([2.84, 0.64, -0.656])
LAMPS = [(0.885, 0.585, -0.469), (0.847, 0.585, -0.65), (0.885, 0.585, 0.469), (0.847, 0.585, 0.65)]
HALF = (0.79, 0.50)  # of the glass, in tenths of a meter like everything below
TILE = (320, 202)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def grid(name, X, Y, Z, flip=False):
    r, c = X.shape
    i, j = np.meshgrid(np.arange(r - 1), np.arange(c - 1), indexing="ij")
    a = (i * c + j).ravel()
    f = np.stack([a, a + c, a + c + 1, a + 1], 1)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(np.stack([X, Y, Z], -1).reshape(-1, 3).tolist(), [], (f[:, ::-1] if flip else f).tolist())
    mesh.shade_smooth()
    thing = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(thing)
    return thing


def material(name, **values):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    shader = made.node_tree.nodes["Principled BSDF"]
    for key, value in values.items():
        shader.inputs[key.replace("_", " ")].default_value = value
    return made


silver = material("silver", Base_Color=(0.90, 0.91, 0.91, 1), Metallic=1, Roughness=0.03)
cap = material("cap", Base_Color=(0.50, 0.50, 0.49, 1), Metallic=1, Roughness=0.12)
socket = material("socket", Base_Color=(0.05, 0.05, 0.05, 1), Metallic=0, Roughness=0.4)

def lamp():
    """One lamp around its own middle: x to the right as one looks at it, y up, z out."""
    f, deep = 0.235, 0.86
    depth = lambda x, y: np.minimum(-deep + (x**2 + y**2) / (4 * f), -0.06)
    x, y = np.linspace(-HALF[0], HALF[0], 300), np.linspace(-HALF[1], HALF[1], 220)
    X, Y = np.meshgrid(x, y, indexing="ij")
    # pressed metal is never quite true: a little unrest breaks up what it mirrors
    unrest = 0.0006 * np.sin(X * 7.1 + 0.7) * np.sin(Y * 8.3 + 0.3) + 0.0002 * np.sin(X * 23 + Y * 17)
    bowl = grid("bowl", X, Y, depth(X, Y) + unrest)
    things = [bowl]
    for a, b in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
        t = np.linspace(0, 1, 90)
        px, py = (HALF[k] * (a[k] + (b[k] - a[k]) * t) for k in (0, 1))
        h = np.linspace(0, 1, 40)
        low = depth(px, py)
        # the shelves open toward the glass, like the bowl does
        lean = 1 + 0.05 * (h - 1)
        things.append(grid("wall", np.outer(px, lean), np.outer(py, lean), low[:, None] + (0.03 - low[:, None]) * h, flip=True))
    for thing in things:
        thing.data.materials.append(silver)
    # the socket, and the bulb that looks out of it with a silver cap over its tip
    for radius, length, z, look in ((0.135, 0.05, -deep + 0.03, socket), (0.085, 0.3, -deep + 0.17, cap)):
        bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=length, location=(0, 0, z), vertices=64)
        bpy.ops.object.shade_smooth_by_angle()
        things.append(bpy.context.object)
        things[-1].data.materials.append(look)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.085, location=(0, 0, -deep + 0.32), segments=48, ring_count=24)
    bpy.ops.object.shade_smooth()
    things.append(bpy.context.object)
    things[-1].data.materials.append(cap)
    return things


def around():
    """What stands in front of the car: a blue sky with bright clouds, the garden below it, the yard."""
    h, w = 512, 1024
    up = np.radians(np.linspace(-90, 90, h))[:, None]
    turn = np.linspace(-np.pi, np.pi, w)[None]
    rng = np.random.default_rng(5)

    def cloth(low, high, stretch=1.0):
        """Soft noise out of many waves, the same on the left and the right edge."""
        waves = [(rng.integers(low, high), rng.uniform(low, high) * stretch, rng.uniform(0, 7), rng.uniform(0.4, 1)) for _ in range(26)]
        made = sum(size * np.sin(turn * k + up * m * np.sign(p - 3.5) + p) for k, m, p, size in waves)
        return made / made.std()

    mix = lambda a, b, t: np.asarray(a) * (1 - t[..., None]) + np.asarray(b) * t[..., None]
    step = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
    all_of = lambda x: np.broadcast_to(x, (h, w))
    color = mix([1.75, 1.68, 1.55], [0.42, 0.66, 1.05], step(all_of(up), 0.04, 0.5))
    color = mix(color, [0.12, 0.25, 0.58], step(all_of(up), 0.45, 1.4))
    clouds = step(cloth(2, 9, 2.4) + 0.5 * cloth(9, 24, 2.0), 0.25, 1.5) * step(all_of(up), 0.02, 0.2)
    color = mix(color, [1.9, 1.85, 1.78], 0.85 * clouds)
    color = color + np.array([3.6, 3.1, 2.4]) * np.exp(-((up - 0.62) ** 2) / 0.03 - (turn + 0.7) ** 2 / 0.05)[..., None]  # the sun behind a cloud
    # what lies near the horizon fills half of a bowl one looks straight into, so it stays calm there
    trees = 0.034 + 0.012 * cloth(2, 8)
    color = np.where((up < trees)[..., None], np.array([0.13, 0.145, 0.09]) * (1 + 0.25 * np.clip(cloth(5, 20), -1.5, 1.5))[..., None], color)
    boards = 0.11 + 0.75 * np.exp(-((up + 0.01) / 0.07) ** 2) + 0.16 * np.exp(-((up + 0.42) / 0.07) ** 2) + 0.03 * np.sin(turn * 7)
    color = np.where((up < 0.0)[..., None], (boards * np.ones((h, w)))[..., None] * np.array([1.0, 0.88, 0.75]), color)
    picture = bpy.data.images.new("around", w, h, float_buffer=True)
    picture.pixels.foreach_set(np.concatenate([color, np.ones((h, w, 1))], -1).astype(np.float32).ravel())
    picture.pack()
    return picture


world = bpy.data.worlds.new("world")
scene.world = world
world.use_nodes = True
nodes, links = world.node_tree.nodes, world.node_tree.links
sky = nodes.new("ShaderNodeTexEnvironment")
sky.image = around()
place, turned = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeMapping")
# the lamps look along z here, the picture has its middle along -y... and its top along z
turned.vector_type = "NORMAL"
turned.inputs["Rotation"].default_value = (np.pi / 2, 0, 0)
links.new(place.outputs["Generated"], turned.inputs[0])
links.new(turned.outputs[0], sky.inputs[0])
links.new(sky.outputs[0], nodes["Background"].inputs[0])

scene.render.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = scene.cycles.glossy_bounces = 10
scene.cycles.sample_clamp_indirect = 6
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x, scene.render.resolution_y = 640, 640
camera = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.clip_end = 100
camera.data.sensor_fit = "HORIZONTAL"

sheet = np.zeros((TILE[1] * 2, TILE[0] * 2, 3), np.uint8)
from PIL import Image  # noqa: E402  (after bpy, it brings its own libraries)

for k, (x, y, z) in enumerate(LAMPS):
    things = lamp()
    # as one looks at the car its right is on the left
    eye = Vector(((z - EYE[2]) * 10, (EYE[1] - y) * 10, (EYE[0] - x) * 10))
    camera.location = eye
    away = eye.length
    camera.rotation_euler = eye.to_track_quat("Z", "Y").to_euler()
    camera.data.angle = 2 * np.arctan(1.0 / away)
    scene.render.filepath = f"{work}/lamp.png"
    bpy.ops.render.render(write_still=True)
    # straightened: where every spot of the glass is in that picture
    look = np.array(camera.rotation_euler.to_matrix())
    u, v = np.meshgrid((np.arange(TILE[0]) + 0.5) / TILE[0] * 2 - 1, 1 - (np.arange(TILE[1]) + 0.5) / TILE[1] * 2)
    spots = np.stack([u * HALF[0], v * HALF[1], 0 * u], -1) - np.array(eye)
    seen = spots @ look
    across, down = (seen[..., i] / -seen[..., 2] * away for i in (0, 1))
    picture = np.asarray(Image.open(scene.render.filepath).convert("RGB"), float)
    px, py = (across + 1) * 320 - 0.5, (1 - down) * 320 - 0.5
    a, b = np.floor(px).astype(int).clip(0, 638), np.floor(py).astype(int).clip(0, 638)
    s, t = (px - a)[..., None], (py - b)[..., None]
    tile = (picture[b, a] * (1 - s) + picture[b, a + 1] * s) * (1 - t) + (picture[b + 1, a] * (1 - s) + picture[b + 1, a + 1] * s) * t
    r, c = divmod(k, 2)
    sheet[r * TILE[1] : (r + 1) * TILE[1], c * TILE[0] : (c + 1) * TILE[0]] = tile.round().astype(np.uint8)
    for thing in things:
        bpy.data.objects.remove(thing)
Image.fromarray(sheet).save(f"{work}/lamps.png")
