"""
The house as a miniature, for the loading screen: clay, a few lamps, and the black car with its golden
bird. From two sides, lying down and upright, each once with the lamps off and once with nothing but them.

Usage: blender -b --python scripts/maket/maket.py -- <work folder of shape.mjs> [samples] [wide|tall]
Writes wide-off.png, wide-on.png, tall-off.png and tall-on.png there. pack.mjs makes the small ones.
"""
import json
import math
import re
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

arguments = sys.argv[sys.argv.index("--") + 1:]
work = Path(arguments[0]).resolve()
samples = int(arguments[1]) if len(arguments) > 1 else 72
only = arguments[2] if len(arguments) > 2 else None
WIDTH = {"wide": 2000, "tall": 1000}

data = json.loads((work / "parts.json").read_text())
points = np.fromfile(work / "points.f32", np.float32).reshape(-1, 3)
index = np.fromfile(work / "index.u32", np.uint32)
FLOOR, TOP = -1.04, 0.75

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
add = scene.collection.objects.link
turned = lambda p: (p[0], -p[2], p[1])  # up is z in Blender


def linear(color):
    values = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values]


glowing = []  # what shines by itself when the lamps are on: [input, strength]


def material(name, color, rough=0.7, metal=0, coat=0, glow=None, strength=0):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    inputs = made.node_tree.nodes["Principled BSDF"].inputs
    inputs["Base Color"].default_value = [*linear(color), 1]
    inputs["Roughness"].default_value = rough
    inputs["Metallic"].default_value = metal
    inputs["Coat Weight"].default_value = coat
    inputs["Coat Roughness"].default_value = 0.06
    if glow:
        inputs["Emission Color"].default_value = [*linear(glow), 1]
        glowing.append((inputs["Emission Strength"], strength))
    return made


clay = material("clay", "#a59d92")
wall = material("wall", "#8d867d", 0.85)
floor = material("floor", "#5f5a56", 0.8)
deck = material("deck", "#4b413a", 0.55)
ground = material("ground", "#38373a", 1)
red = material("red", "#8c2b1d", 0.55)
green = material("green", "#4d6b3c", 0.6)
wood = material("wood", "#7b4a29", 0.5)
iron = material("iron", "#8f8a84", 0.45, 0.4)
cloth = material("cloth", "#b9ada0", 0.95)
steel = material("steel", "#77736e", 0.35, 0.8)
paint = material("paint", "#070708", 0.22, 0, 1)
glass = material("glass", "#0b0c0e", 0.05, 0, 1)
dark = material("dark", "#1b1c1f", 0.35)
water = material("water", "#2f8fa3", 0.5)
lens = material("lens", "#fff3da", 0.3, glow="#ffe2ae", strength=14)
lab_screen = material("lab screen", "#14181c", 0.3, glow="#a9cfff", strength=1.5)
work_screen = material("workshop screen", "#14181c", 0.3, glow="#ffd9ad", strength=1.3)
petal = material("petal", "#7a5a33", 0.6, glow="#ff7a1c", strength=1.15)


def mesh(name, corners, faces, look, bevel=0):
    shape = bpy.data.meshes.new(name)
    shape.from_pydata([turned(p) for p in corners], [], faces)
    shape.validate()
    shape.materials.append(look)
    made = bpy.data.objects.new(name, shape)
    add(made)
    if bevel:
        edge = made.modifiers.new("bevel", "BEVEL")
        edge.width, edge.segments, edge.limit_method = bevel, 3, "ANGLE"
    return made


def box(x0, y0, z0, x1, y1, z1, look, bevel=0.04):
    corners = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return mesh("box", corners, faces, look, bevel)


# ---------- what stands in the house ----------
# lids, cables and doubles that only make a small picture restless
NOISE = re.compile(
    r"\.(690|695|696|702|737|744|746|1480|1658|1852|2445|2563|2567|2575|2576|2613|28\d\d|2901|2902|764\d|763\d|7652|7590|7589"
    r"|16309|16349|16360|17767|17855|17896|17902|18465|19479|16637|048)$"
)
NOISE_IN_HOUSE = re.compile(r"\.(641|651|667|684|739|1175|1188|2689|2907)$")


IN_YARD = {"yard-rail": iron, "yard-palms": green, "yard-pots": wall}


def look_of(part, name):
    if part["file"] == "yard":
        return IN_YARD[name]
    materials = "|".join(str(m) for m in part["materials"])
    if part["ring"] or name in ("Bike", "BodyBulding"):
        return steel
    if name.startswith("pontiac-body"):
        return paint
    if name.startswith("pontiac-glass"):
        return glass
    if name.startswith("pontiac-lens"):
        return lens
    if name.startswith("Monitor"):
        return lab_screen
    if name.startswith("Project") or name == "IntGarage.001":
        return work_screen
    if re.match(r"Plants$|LIVISTONA|CEREUS", name):
        return green
    if re.match(r"setar|tar$|speaker", name):
        return wood
    if re.search(r"\.(16617|18951)$", name):
        return red
    return cloth if "BedCloth" in materials or "Mattress" in materials else clay


for part in data["parts"]:
    name = part["name"].replace("KB3D_CPI_", "")
    if NOISE.search(name) or (part["file"] == "house" and not part["ring"] and NOISE_IN_HOUSE.search(name)):
        continue
    look = look_of(part, name)
    (first, count), (start, length) = part["points"], part["index"]
    made = mesh(name, points[first:first + count].tolist(), index[start:start + length].reshape(-1, 3).tolist(), look)
    if look in (lab_screen, work_screen):
        # only the side that looks into the room is a screen
        made.data.materials.clear()
        made.data.materials.append(dark)
        made.data.materials.append(look)
        x, z = (3.7, 5.6) if look is lab_screen else (-5.5, 4.5)
        for face in made.data.polygons:
            inwards = Vector((x - face.center.x, -z - face.center.y, 0)).normalized()
            face.material_index = int(face.normal.dot(inwards) > 0.6 and face.area > 0.02)
    if name.startswith("pontiac") or look in (cloth, wood):
        weld = made.modifiers.new("weld", "WELD")
        weld.merge_threshold = 0.002
        bpy.context.view_layer.objects.active = made
        made.select_set(True)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(32))
        made.select_set(False)

# ---------- walls and floor: the outline of the house, pushed outwards ----------
OUTLINE = [(-11, 11.8), (-11, -14.2), (1.1, -14.2), (1.1, -10.4), (5, -10.4), (5, -6.2), (8.4, -6.2), (8.4, 10.8), (1.1, 10.8), (1.1, 11.8)]
THICK = 0.42
count = len(OUTLINE)
area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(OUTLINE, OUTLINE[1:] + OUTLINE[:1]))


def outwards(a, b):
    x, z = b[0] - a[0], b[1] - a[1]
    long = math.hypot(x, z) * math.copysign(1, area)
    return z / long, -x / long


corners, faces = [], []
for i, (x, z) in enumerate(OUTLINE):
    before, after = outwards(OUTLINE[i - 1], (x, z)), outwards((x, z), OUTLINE[(i + 1) % count])
    far_x, far_z = x + (before[0] + after[0]) * THICK, z + (before[1] + after[1]) * THICK
    corners += [(x, FLOOR, z), (x, TOP, z), (far_x, FLOOR - 0.25, far_z), (far_x, TOP, far_z)]
    a, b = i * 4, (i + 1) % count * 4
    faces += [(a, b, b + 1, a + 1), (a + 1, b + 1, b + 3, a + 3), (a + 2, a + 3, b + 3, b + 2)]
mesh("walls", corners, faces, wall, 0.045)
mesh("floor", [(x, FLOOR, z) for x, z in OUTLINE], [tuple(range(count))], floor)
for x0, z0, x1, z1 in [(1.15, 0.75, 8.4, 1.13), (0.85, -6.7, 1.2, -4.4), (0.85, -14.2, 1.1, -10.3), (-4.3, -14.2, -3.5, -11.7), (-9.7, -14.2, -7.9, -12.6), (0.9, 10, 1.2, 11.8)]:
    box(x0, FLOOR, z0, x1, TOP, z1, wall)

# ---------- the yard: boards, the pool, the sun around the round window ----------
boards = data["boards"]
board = (boards["to"] - boards["from"]) / boards["count"]
for i in range(boards["count"]):
    x = boards["from"] + i * board
    box(x, FLOOR - 0.28, 12.5, x + board - 0.02, FLOOR - 0.02, 32, deck, 0.012)
X0, X1, Z0, Z1 = 0.2, 5.4, 15.2, 26.4
yard = []
for x0, z0, x1, z1 in [(-90, -90, 90, Z0), (-90, Z1, 90, 90), (-90, Z0, X0, Z1), (X1, Z0, 90, Z1)]:
    yard.append(mesh("ground", [(x0, FLOOR - 0.3, z0), (x1, FLOOR - 0.3, z0), (x1, FLOOR - 0.3, z1), (x0, FLOOR - 0.3, z1)], [(0, 1, 2, 3)], ground))
basin = [(x, y, z) for y in (FLOOR - 1.5, FLOOR) for x, z in ((X0, Z0), (X1, Z0), (X1, Z1), (X0, Z1))]
mesh("basin", basin, [(0, 1, 2, 3), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], water)
for x0, z0, x1, z1 in [(X0 - 0.3, Z0 - 0.3, X0, Z1 + 0.3), (X1, Z0 - 0.3, X1 + 0.3, Z1 + 0.3), (X0, Z0 - 0.3, X1, Z0), (X0, Z1, X1, Z1 + 0.3)]:
    box(x0, FLOOR - 0.3, z0, x1, FLOOR + 0.06, z1, wall)

PETALS, STEPS = 24, 5
for i in range(PETALS):
    start, end = ((i + part) / PETALS * 2 * math.pi for part in (0.04, 0.96))
    corners = []
    for j in range(STEPS + 1):
        angle = start + (end - start) * j / STEPS
        corners += [(-3.765 + r * math.sin(angle), 1.91 + r * math.cos(angle), 12.0) for r in (1.86, 2.62)]
    if min(y for _, y, _ in corners) < FLOOR:
        continue
    made = mesh("petal", corners, [(2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2) for j in range(STEPS)], petal)
    made.modifiers.new("solid", "SOLIDIFY").thickness = 0.1

# ---------- the bird, laid on the hood ----------
bird_look = material("bird", "#f0b04a", 0.38, 0.3)
nodes = bird_look.node_tree
bird_inputs = nodes.nodes["Principled BSDF"].inputs
bird_inputs["Emission Color"].default_value = [*linear("#e0a040"), 1]
picture = nodes.nodes.new("ShaderNodeTexImage")
picture.image = bpy.data.images.load(str(work / "eagle.png"))
nodes.links.new(picture.outputs["Alpha"], bird_inputs["Alpha"])
GRID = 40
spots = [(i / GRID, j / GRID) for j in range(GRID + 1) for i in range(GRID + 1)]
rows = [j * (GRID + 1) + i for j in range(GRID) for i in range(GRID)]
# 7, 380, 40 and 32 are the sheet of eagle.json on the floor plan
bird = mesh("bird", [((7 + 40 * u) / 10 - 12 + data["carMoved"], 3, (380 + 32 * v) / 10 - 15) for u, v in spots], [(a, a + 1, a + GRID + 2, a + GRID + 1) for a in rows], bird_look)
layer = bird.data.uv_layers.new()
for corner in bird.data.loops:
    u, v = spots[corner.vertex_index]
    layer.data[corner.index].uv = u, 1 - v
wrap = bird.modifiers.new("hood", "SHRINKWRAP")
wrap.target = bpy.data.objects["pontiac-body"]
wrap.wrap_method = "PROJECT"
wrap.use_project_z = wrap.use_negative_direction = True
wrap.use_positive_direction = False
wrap.offset = 0.012

# ---------- lamps ----------
lamps = []


def lamp(kind, place, energy, color="#ffb766", soft=0.35, wide=70, to=None, blend=0.9):
    light = bpy.data.lights.new("lamp", kind)
    light.color, light.shadow_soft_size = linear(color), soft
    made = bpy.data.objects.new("lamp", light)
    made.location = turned(place)
    if kind == "SPOT":
        light.spot_size, light.spot_blend = math.radians(wide), blend
        aim = Vector(turned(to or (place[0], FLOOR, place[2]))) - made.location
        made.rotation_euler = aim.to_track_quat("-Z", "Y").to_euler()
    add(made)
    lamps.append((light, energy))


for x in (data["carMoved"] - 10.6, data["carMoved"] - 8.0):
    lamp("SPOT", (x, 0.62, 27.0), 1500, "#ffdfae", 0.1, 46, (x, -1.5, 29.6), 1)
lamp("SPOT", (-3.8, 2.2, 12.5), 1500, "#ff9430", 0.6, 110, (-3.8, -1, 18), 1)
for z in (17, 20.8, 24.6):
    lamp("POINT", (2.8, FLOOR - 0.35, z), 46, "#4fc3dc", 0.9)
lamp("POINT", (4.4, 0.2, 14.2), 70, "#ffb766", 0.3)  # the palms
for place, energy, wide, color in [
    ((-2.3, 4.4, -12.7), 1100, 58, "#ffb766"),
    ((0.1, 4.6, -10.6), 900, 52, "#ffc27a"),
    ((-3.4, 6, 5.6), 2300, 56, "#ffb766"),
    ((-9.7, 5.4, 3.2), 1500, 66, "#ffb766"),
    ((-9.7, 5, 0.2), 700, 56, "#ffb766"),
    ((4.4, 5.6, 6), 2000, 76, "#ffc58a"),
    ((-9, 5, 8.4), 1300, 56, "#ffb766"),
    ((-6.2, 5.5, -10.8), 1200, 62, "#ffae58"),
    ((-8.6, 5, -5.4), 900, 58, "#ffae58"),
    ((4.3, 5.4, -2.6), 1300, 66, "#ffae58"),
    ((3.2, 4.6, -8.4), 600, 58, "#ffae58"),
]:
    lamp("SPOT", place, energy, color, wide=wide)

# ---------- pictures ----------
cycles = bpy.context.preferences.addons["cycles"].preferences
cycles.compute_device_type = "METAL" if sys.platform == "darwin" else "OPTIX"
cycles.get_devices()
for device in cycles.devices:
    device.use = device.type != "CPU"
scene.render.engine = "CYCLES"
scene.cycles.device = "GPU"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
scene.cycles.sample_clamp_indirect = 6
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format = "PNG"

scene.world = bpy.data.worlds.new("sky")
scene.world.use_nodes = True
sky = scene.world.node_tree.nodes["Background"].inputs
sky["Color"].default_value = [*linear("#8f97a8"), 1]
moon = bpy.data.lights.new("moon", "SUN")
moon.angle, moon.color = 0.35, linear("#c8d0e4")
moon_at = bpy.data.objects.new("moon", moon)
moon_at.rotation_euler = Vector(turned((-0.5, -1, -0.75))).to_track_quat("-Z", "Y").to_euler()
add(moon_at)

camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
camera.data.type, camera.data.clip_end = "ORTHO", 400
add(camera)
scene.camera = camera


def stand(view):
    yaw, pitch = view["yaw"], view["pitch"]
    right = Vector(turned((math.cos(yaw), 0, -math.sin(yaw))))
    up = Vector(turned((-math.sin(yaw) * math.sin(pitch), math.cos(pitch), -math.cos(yaw) * math.sin(pitch))))
    back = right.cross(up)
    place = Matrix((right, up, back)).transposed().to_4x4()
    place.translation = Vector(turned(data["pivot"])) + back * 120 + right * view["middle"][0] + up * view["middle"][1]
    camera.matrix_world = place
    camera.data.ortho_scale = view["span"] * max(1, view["high"])


for name, view in data["views"].items():
    if only and name != only:
        continue
    stand(view)
    scene.render.resolution_x = WIDTH[name]
    scene.render.resolution_y = round(WIDTH[name] * view["high"])
    for state in ("off", "on"):
        is_on = state == "on"
        sky["Strength"].default_value = 0 if is_on else 0.42
        moon.energy = 0 if is_on else 0.8
        bird_inputs["Emission Strength"].default_value = 0.12 if is_on else 0.5
        for light, energy in lamps:
            light.energy = energy if is_on else 0
        for strength, value in glowing:
            strength.default_value = value if is_on else 0
        # off: the ground is the paper, and only carries shadows
        for part in yard:
            part.is_shadow_catcher = not is_on
        scene.render.film_transparent = not is_on
        scene.render.image_settings.color_mode = "RGB" if is_on else "RGBA"
        scene.render.filepath = str(work / f"{name}-{state}.png")
        bpy.ops.render.render(write_still=True)
