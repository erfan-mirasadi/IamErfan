"""
The four square headlights, as a photographer by the nose of the car sees them: real glass with
its ribs and prisms, a silver bowl behind it, a bulb with its cap in the middle. All of that bends
light too often for a browser, and the visitor hardly moves in front of them, so they are
photographed here once. The shader only moves the picture a little with the eye.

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
TILE = (256, 162)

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


silver = material("silver", Base_Color=(0.86, 0.87, 0.86, 1), Metallic=1, Roughness=0.045)
cap = material("cap", Base_Color=(0.62, 0.62, 0.60, 1), Metallic=1, Roughness=0.16)
glass = material("glass", Base_Color=(0.80, 0.91, 0.84, 1), Roughness=0.0, IOR=1.5, Transmission_Weight=1)

bump = lambda t: np.sqrt(np.clip(1 - (2 * (t - np.floor(t)) - 1) ** 2 * 0.94, 0, 1))  # round ribs side by side


def pattern(x, y, outer):
    """How thick the ribs on the inside of the glass are."""
    middle = np.abs(x) < 0.31
    ribs = 0.0085 * bump(x / 0.058)  # upright ones, they spread the light to the sides
    fine = 0.0045 * bump(x / 0.036) + 0.0045 * bump(y / 0.05)  # pillows
    side = np.where(y > 0.12, ribs, np.where(y < -0.22, fine, ribs * 0.55 + 0.012 * np.abs((y / 0.17) % 1 - 0.5)))
    if outer:
        spokes = np.abs(np.sin(np.arctan2(y, np.abs(x) - 0.25) * 3))
        side = np.where(np.abs(y) < 0.2, 0.006 * bump(y / 0.082) + 0.003 * bump(x / 0.09), np.where(y > 0.2, 0.0065 * bump(x / 0.052), fine)) + 0.004 * (spokes < 0.035)
        lens = np.where(np.abs(y) < 0.26, 0.075 * bump((y + 0.26) / 0.52), 0.011 * bump(y / 0.12) + 0.004 * bump(x / 0.05))
    else:
        lens = np.where(np.abs(y) < 0.24, 0.026 * bump((y + 0.24) / 0.16) + 0.004 * bump(x / 0.075), 0.02 * bump(y / 0.13) + 0.003 * bump(x / 0.04))
    edge = np.minimum(HALF[0] - np.abs(x), HALF[1] - np.abs(y))
    return np.where(middle, lens, side) * np.clip((edge - 0.02) / 0.03, 0, 1)


def lamp(z, outer, side):
    """One lamp around its own middle: x to the right as one looks at it, y up, z out."""
    x, y = np.linspace(-HALF[0], HALF[0], 640), np.linspace(-HALF[1], HALF[1], 420)
    X, Y = np.meshgrid(x, y, indexing="ij")
    dome = 0.05 * (1 - (X / HALF[0]) ** 2 / 2 - (Y / HALF[1]) ** 2 / 2)
    front = grid("front", X, Y, dome)
    back = grid("back", X, Y, dome - 0.045 - pattern(X * side, Y, outer), flip=True)
    x, y = np.linspace(-HALF[0], HALF[0], 220), np.linspace(-HALF[1], HALF[1], 160)
    X, Y = np.meshgrid(x, y, indexing="ij")
    f, deep = 0.27, 0.78
    bowl = grid("bowl", X, Y, np.minimum(-deep + (X**2 + Y**2) / (4 * f), -0.1))
    walls = []
    for a, b in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
        t = np.linspace(0, 1, 60)
        px, py = (HALF[k] * (a[k] + (b[k] - a[k]) * t) for k in (0, 1))
        h = np.linspace(0, 1, 24)
        low = np.minimum(-deep + (px**2 + py**2) / (4 * f), -0.1)
        walls.append(grid("wall", np.outer(px, np.ones(24)), np.outer(py, np.ones(24)), low[:, None] + (0.03 - low[:, None]) * h, flip=True))
    bpy.ops.mesh.primitive_cylinder_add(radius=0.075, depth=0.36, location=(0, 0, -deep + f + 0.06), rotation=(0, np.pi / 2, 0), vertices=48)
    bulb = bpy.context.object
    bpy.ops.object.shade_smooth()
    for thing in (front, back):
        thing.data.materials.append(glass)
    for thing in (bowl, *walls):
        thing.data.materials.append(silver)
    bulb.data.materials.append(cap)
    return [front, back, bowl, bulb, *walls]


def around():
    """What stands in front of the car: the evening sky, dark trees below it, the wet boards."""
    h, w = 256, 512
    up = np.radians(np.linspace(-90, 90, h))[:, None]
    turn = np.linspace(-np.pi, np.pi, w)[None]
    rng = np.random.default_rng(5)
    trees = 0.075 + sum(rng.uniform(0.2, 1) * np.sin(turn * k + rng.uniform(0, 7)) for k in (3, 7, 13, 23, 41)) * 0.012
    sky = 0.55 + 0.9 * np.exp(-((up / 0.35) ** 2)) + 1.6 * np.exp(-((up - 0.2) ** 2) / 0.03 - (turn - 0.5) ** 2 / 0.12)
    warm = np.exp(-((up / 0.4) ** 2))
    color = np.stack([sky * (0.92 + 0.2 * warm), sky * 0.95, sky * (1.02 - 0.24 * warm)], -1)
    color = np.where((up < trees)[..., None], [0.018, 0.02, 0.016], color)
    boards = 0.10 * (1 + 0.25 * np.sin(turn * 60)) * np.exp(up * 0.8) + 0.25 * np.exp(-((up + 0.16) / 0.1) ** 2)
    color = np.where((up < -0.03)[..., None], boards[..., None] * [1.0, 0.8, 0.62], color)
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
scene.cycles.max_bounces = scene.cycles.transmission_bounces = scene.cycles.glossy_bounces = 14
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
    things = lamp(z, outer=abs(z) > 0.56, side=-np.sign(z))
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
    spots = np.stack([u * HALF[0], v * HALF[1], 0.05 * (1 - u**2 / 2 - v**2 / 2)], -1) - np.array(eye)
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
