"""
Step 2 of the light bake (see README.md): path traces the light of the whole house.

Independent light sources are baked on their own, so step 4 can mix them (and the site
can fade between day and night) without baking again:
  sky    the sunset sky coming in through the windows (direct + bounces)
  sun    the sun outside: only its bounces, its direct light stays a real light on the site
  patch  the sun inside: what the sunny spot under the round window gives back to the rooms
  lamps  everything that glows: light strips, screens, cables (direct + bounces)
  plant  the small lamp over the kitchen plants (direct + bounces)

Usage: python 2-bake.py <work dir> <sky.hdr> [sky:map sun:vertex lamps:probe ...]
Needs Blender as a python module (pip install bpy).
Results are irradiance / pi in linear colors: <light>-map.npy, <light>-vertex.npy,
<light>-corners.npy and <light>-probe.npy (what a mirror ball in the middle of the living room would see).
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

work, sky_file, *only = sys.argv[1:]
work = os.path.abspath(work)
layout = json.load(open(f"{work}/layout.json"))
SIZE = layout["atlas"]
SAMPLES_MAP = int(os.environ.get("SAMPLES_MAP", 128))
SAMPLES_VERTEX = int(os.environ.get("SAMPLES_VERTEX", 48))
SAMPLES_PROBE = int(os.environ.get("SAMPLES_PROBE", 256))

place = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "scene.json")))

to_blender = lambda v: (v[0], -v[2], v[1])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
cycles = scene.cycles
cycles.device = "CPU"
cycles.max_bounces = 6
cycles.diffuse_bounces = 5
cycles.transparent_max_bounces = 16
cycles.sample_clamp_indirect = 12
cycles.sample_clamp_direct = 0
cycles.caustics_reflective = False
cycles.caustics_refractive = False
cycles.use_light_tree = True

# ---------- materials ----------
# Only diffuse surfaces: what bounces around a room is almost all diffuse light, it keeps
# the noise low, and metal gets a brightness for its reflections to follow.
materials_info = json.load(open(f"{work}/materials.json"))


def image(file, color):
    img = bpy.data.images.load(f"{work}/{file}", check_existing=True)
    if not color:
        img.colorspace_settings.name = "Non-Color"
    return img


def make_material(name, info):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    new, link = tree.nodes.new, tree.links.new
    out = new("ShaderNodeOutputMaterial")
    uv = new("ShaderNodeUVMap")
    uv.uv_map = "uv0"

    def texture(file, color=True):
        node = new("ShaderNodeTexImage")
        node.image = image(file, color)
        link(uv.outputs[0], node.inputs[0])
        return node

    diffuse = new("ShaderNodeBsdfDiffuse")
    color_texture = None
    if info["colorMap"]:
        color_texture = texture(info["colorMap"])
        link(color_texture.outputs[0], diffuse.inputs["Color"])
    else:
        diffuse.inputs["Color"].default_value = (*[min(c, 0.9) for c in info["color"][:3]], 1)
    surface = diffuse.outputs[0]

    if info["transmission"] > 0 or name.startswith("KB3D_CPI_GlassTrimsTech"):
        # glass and the translucent tarp: light goes through
        clear = new("ShaderNodeBsdfTransparent")
        mix = new("ShaderNodeMixShader")
        mix.inputs[0].default_value = 0.8 if "Glass" in name else 0.55
        link(surface, mix.inputs[1])
        link(clear.outputs[0], mix.inputs[2])
        surface = mix.outputs[0]
    elif info["alphaMode"] == "BLEND" and color_texture:
        clear = new("ShaderNodeBsdfTransparent")
        mix = new("ShaderNodeMixShader")
        link(color_texture.outputs[1], mix.inputs[0])
        link(clear.outputs[0], mix.inputs[1])
        link(surface, mix.inputs[2])
        surface = mix.outputs[0]

    if info["emissiveMap"] and max(info["emissive"]) > 0.05:
        glow = new("ShaderNodeEmission")
        link(texture(info["emissiveMap"]).outputs[0], glow.inputs[0])
        glow.inputs[1].default_value = info["emissiveStrength"]
        add = new("ShaderNodeAddShader")
        link(surface, add.inputs[0])
        link(glow.outputs[0], add.inputs[1])
        surface = add.outputs[0]
        glowing.append((glow, info["emissiveStrength"]))
    link(surface, out.inputs[0])
    return material


glowing = []
materials = [make_material(name, info) for name, info in materials_info.items()]


# ---------- geometry ----------
def read(kind, name, dtype, width):
    return np.fromfile(f"{work}/{kind}-{name}.bin", dtype=dtype).reshape(-1, width)


def make_object(kind):
    position = read(kind, "position", np.float32, 3)
    normal = read(kind, "normal", np.float32, 3)
    index = read(kind, "index", np.uint32, 3).astype(np.int32)
    flip = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], axis=1)
    mesh = bpy.data.meshes.new(kind)
    mesh.vertices.add(len(position))
    mesh.vertices.foreach_set("co", flip(position).ravel())
    mesh.loops.add(index.size)
    mesh.loops.foreach_set("vertex_index", index.ravel())
    mesh.polygons.add(len(index))
    mesh.polygons.foreach_set("loop_start", np.arange(0, index.size, 3, dtype=np.int32))
    mesh.polygons.foreach_set("material_index", read(kind, "material", np.uint32, 1).ravel().astype(np.int32))
    for name in ("uv0", "uv1"):
        uv = read(kind, name, np.float32, 2)[index.ravel()].copy()
        uv[:, 1] = 1 - uv[:, 1]
        mesh.uv_layers.new(name=name).uv.foreach_set("vector", uv.ravel())
    for material in materials:
        mesh.materials.append(material)
    mesh.update(calc_edges=True)
    mesh.normals_split_custom_set_from_vertices(flip(normal).tolist())
    obj = bpy.data.objects.new(kind, mesh)
    scene.collection.objects.link(obj)
    return obj


objects = {kind: make_object(kind) for kind in ("map", "vertex")}
assert len(objects["map"].data.polygons) == len(read("map", "index", np.uint32, 3))

# ---------- lights ----------
world = bpy.data.worlds.new("sky")
scene.world = world
world.use_nodes = True
background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
environment = world.node_tree.nodes.new("ShaderNodeTexEnvironment")
environment.image = bpy.data.images.load(os.path.abspath(sky_file))
# the sky is turned so the sunset stands in the round window (4-pack.mjs does the same)
sky_width, sky_height = environment.image.size
pixels = np.empty(sky_width * sky_height * 4, np.float32)
environment.image.pixels.foreach_get(pixels)
turned = np.roll(pixels.reshape(sky_height, sky_width, 4), round(place["sky"]["turn"] / 360 * sky_width), axis=1)
environment.image.pixels.foreach_set(turned.ravel())
environment.image.update()
world.node_tree.links.new(environment.outputs[0], background.inputs[0])

sun_data = bpy.data.lights.new("sun", "SUN")
sun_data.color = place["sun"]["color"]
sun_data.energy = place["sun"]["irradiance"]
sun_data.angle = math.radians(1.5)
sun = bpy.data.objects.new("sun", sun_data)
sun.rotation_euler = Vector(to_blender(place["sun"]["from"])).to_track_quat("Z", "Y").to_euler()
scene.collection.objects.link(sun)

plant_data = bpy.data.lights.new("plant lamp", "POINT")
plant_data.color = place["plantLamp"]["color"]
plant_data.energy = place["plantLamp"]["watts"]
plant_data.shadow_soft_size = 0.12
plant = bpy.data.objects.new("plant lamp", plant_data)
plant.location = to_blender(place["plantLamp"]["at"])
scene.collection.objects.link(plant)


# Portals at the openings of the house: they only tell the path tracer where to look for the
# sky. Same result, far less noise.
for opening in place["windows"]:
    data = bpy.data.lights.new("window", "AREA")
    data.shape = "RECTANGLE"
    data.size, data.size_y = opening["size"]
    data.cycles.is_portal = True
    window = bpy.data.objects.new("window", data)
    window.location = to_blender(opening["center"])
    window.rotation_euler = Vector(to_blender(opening["into"])).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(window)


# The sunny spot is small: random paths rarely find it and the rooms would drown in noise.
# So the beam is followed first, and every little piece of the spot becomes a light of its own.
def sunny_spot(cell=0.12):
    clear = [i for i, (name, info) in enumerate(materials_info.items())
             if info["transmission"] > 0 or "Glass" in name or info["alphaMode"] != "OPAQUE"]
    position, index, material, uv, start = [], [], [], [], 0
    for kind in ("map", "vertex"):
        used = read(kind, "material", np.uint32, 1).ravel()
        solid = ~np.isin(used, clear)
        position.append(read(kind, "position", np.float32, 3))
        uv.append(read(kind, "uv0", np.float32, 2))
        index.append(read(kind, "index", np.uint32, 3).astype(np.int64)[solid] + start)
        material.append(used[solid])
        start += len(position[-1])
    position, index, material, uv = map(np.concatenate, (position, index, material, uv))
    house = BVHTree.FromPolygons(position.tolist(), index.tolist(), all_triangles=True)

    infos = list(materials_info.values())
    textures = {}

    def color_at(triangle, point):
        info = infos[material[triangle]]
        if not info["colorMap"]:
            return np.array(info["color"][:3])
        if info["colorMap"] not in textures:
            source = image(info["colorMap"], True)
            data = np.empty(len(source.pixels), np.float32)
            source.pixels.foreach_get(data)
            textures[info["colorMap"]] = data.reshape(source.size[1], source.size[0], -1)
        a, b, c = position[index[triangle]]
        u, v = np.linalg.lstsq(np.stack([b - a, c - a], 1), np.array(point) - a, rcond=None)[0]
        ua, ub, uc = uv[index[triangle]]
        x, y = ua * (1 - u - v) + ub * u + uc * v
        texture = textures[info["colorMap"]]
        srgb = texture[int((1 - y % 1) * texture.shape[0]) % texture.shape[0], int((x % 1) * texture.shape[1]), :3]
        return np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)

    sun_from = Vector(place["sun"]["from"]).normalized()
    opening = place["windows"][0]
    beam_area = cell * cell * abs(sun_from.dot(Vector(opening["into"])))
    lights = []
    width, height = opening["size"]
    for x in np.arange(-width / 2, width / 2, cell):
        for y in np.arange(-height / 2, height / 2, cell):
            at = Vector(opening["center"]) + Vector((x + cell / 2, y + cell / 2, 0))
            if house.ray_cast(at, sun_from)[0]:
                continue  # in the shade already
            point, normal, triangle, _ = house.ray_cast(at, -sun_from)
            if point is None or point.z > opening["center"][2] - 0.3:
                continue  # lands on the window frame
            if normal.dot(sun_from) < 0:
                normal = -normal
            power = color_at(triangle, point) * np.array(place["sun"]["color"]) * place["sun"]["irradiance"] * beam_area
            data = bpy.data.lights.new("sunny spot", "AREA")
            data.size = min(0.5, math.sqrt(beam_area / max(normal.dot(sun_from), 0.05)))
            data.energy = float(power.max())
            data.color = (power / max(power.max(), 1e-9)).tolist()
            light = bpy.data.objects.new("sunny spot", data)
            light.location = to_blender(point + normal * 0.02)
            light.rotation_euler = Vector(to_blender(normal)).to_track_quat("-Z", "Y").to_euler()
            scene.collection.objects.link(light)
            lights.append(light)
    print(f"[bake] the sunny spot became {len(lights)} lights", flush=True)
    return lights


spot = None


def light_only(which):
    global spot
    if which == "patch" and spot is None:
        spot = sunny_spot()
    for light in spot or []:
        light.hide_render = which != "patch"
    background.inputs[1].default_value = 1.0 if which == "sky" else 0.0
    sun.hide_render = which != "sun"
    plant.hide_render = which not in ("plant", "lamps")  # it is one of the lamps, "plant" adds to it
    for node, strength in glowing:
        node.inputs[1].default_value = strength if which == "lamps" else 0.0


# ---------- bake ----------
mesh_map, mesh_vertex = objects["map"].data, objects["vertex"].data
target = bpy.data.images.new("lightmap", SIZE, SIZE, alpha=True, float_buffer=True)
target.colorspace_settings.name = "Non-Color"
for material in materials:
    node = material.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = target
    node.select = True
    material.node_tree.nodes.active = node
mesh_map.uv_layers.active = mesh_map.uv_layers["uv1"]
for mesh in (mesh_map, mesh_vertex):
    mesh.color_attributes.active_color = mesh.color_attributes.new("light", "FLOAT_COLOR", "POINT")


def select(kind):
    for name, obj in objects.items():
        obj.select_set(name == kind)
    bpy.context.view_layer.objects.active = objects[kind]


def bake(kind, which):
    """kind: "map", "vertex" or "corners" (the vertices of the lightmap surfaces, for the
    edges too thin to catch a texel)"""
    started = time.time()
    mesh = mesh_vertex if kind == "vertex" else mesh_map
    select("vertex" if kind == "vertex" else "map")
    passes = {"INDIRECT"} if which == "sun" else {"DIRECT", "INDIRECT"}
    cycles.samples = SAMPLES_MAP if kind == "map" else SAMPLES_VERTEX
    if kind == "map":
        target.pixels.foreach_set(np.zeros(SIZE * SIZE * 4, dtype=np.float32))
        # margin 0: step 3 grows the charts itself, after removing the noise
        bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes, margin=0, use_clear=True, target="IMAGE_TEXTURES")
        result = np.empty(SIZE * SIZE * 4, dtype=np.float32)
        target.pixels.foreach_get(result)
        result = result.reshape(SIZE, SIZE, 4)[::-1]
    else:
        bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes, target="VERTEX_COLORS")
        result = np.empty(len(mesh.vertices) * 4, dtype=np.float32)
        mesh.color_attributes.active_color.data.foreach_get("color", result)
        result = result.reshape(-1, 4)
    np.save(f"{work}/{which}-{kind}.npy", result.astype(np.float16))
    print(f"[bake] {which} {kind}: {time.time() - started:.0f}s, mean {result[..., :3].mean():.4f}", flush=True)


def probe(which):
    started = time.time()
    data = bpy.data.cameras.new("probe")
    data.type = "PANO"
    data.panorama_type = "EQUIRECTANGULAR"
    camera = bpy.data.objects.new("probe", data)
    camera.location = to_blender(place["room"]["eye"])
    # looks at three's equirect center (+X)
    camera.rotation_euler = (math.radians(90), 0, math.radians(-90))
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = 512, 256
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.view_settings.view_transform = "Raw"
    cycles.samples = SAMPLES_PROBE
    cycles.use_denoising = True
    scene.render.filepath = f"{work}/{which}-probe.exr"
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(scene.render.filepath, check_existing=False)
    pixels = np.empty(512 * 256 * img.channels, dtype=np.float32)
    img.pixels.foreach_get(pixels)
    result = pixels.reshape(256, 512, img.channels)[::-1, :, :3]
    np.save(f"{work}/{which}-probe.npy", result)
    bpy.data.images.remove(img)
    bpy.data.objects.remove(camera)
    print(f"[bake] {which} probe: {time.time() - started:.0f}s, mean {result.mean():.4f}", flush=True)


jobs = only or [f"{light}:{kind}" for light in ("sky", "sun", "patch", "lamps", "plant") for kind in ("map", "vertex", "corners", "probe")]
for job in jobs:
    which, kind = job.split(":")
    light_only(which)
    probe(which) if kind == "probe" else bake(kind, which)
