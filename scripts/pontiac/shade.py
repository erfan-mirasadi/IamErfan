"""
What the car takes away from the floor it stands on: the light of the sky under it and around its
tires, and the sun. Both are followed ray by ray against the real shape of the car, once, here.

Usage: python shade.py <repo root> [samples]   (pip install bpy pillow numpy, npm install in scripts/lighting)
Writes public/textures/pontiac-shade.webp: the sun above the sky. scene/car/carGround.js reads it.
"""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

repo = Path(sys.argv[1]).resolve()
samples = int(sys.argv[2]) if len(sys.argv) > 2 else 256
# the part of the floor it covers, in meters of the car: x forward, z to its right (SHADE_AREA in carGround.js)
AREA = ((-7.5, 2.5), (-4.5, 4.5))
WIDTH = 896
HEIGHT = round(WIDTH * (AREA[1][1] - AREA[1][0]) / (AREA[0][1] - AREA[0][0]))
FLOOR = -0.044  # LIFT in place.js
SUN = Vector((0.49, 0.34, 0.8)).normalized()  # OUTSIDE_SUN in yardLight.js, turned into the car

# the shape as plain numbers: the site keeps it packed with draco
work = Path(tempfile.mkdtemp())
subprocess.run(
    [
        "node",
        "--input-type=module",
        "-e",
        """
import { writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { KHRDracoMeshCompression } from "@gltf-transform/extensions";
import draco from "draco3dgltf";
const io = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({ "draco3d.decoder": await draco.createDecoderModule() });
const root = (await io.read(process.argv[2])).getRoot();
const parts = root.listMeshes().map((mesh) => mesh.listPrimitives()[0]).map((p) => ({ at: [...p.getAttribute("POSITION").getArray()], index: [...p.getIndices().getArray()] }));
writeFileSync(process.argv[1], JSON.stringify(parts));
""",
        str(work / "car.json"),
        str(repo / "public/models/pontiac.json"),
    ],
    cwd=os.environ.get("TOOLS", repo / "scripts/lighting"),
    check=True,
)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, color):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    nodes, links = made.node_tree.nodes, made.node_tree.links
    nodes.clear()
    surface, out = nodes.new("ShaderNodeBsdfDiffuse"), nodes.new("ShaderNodeOutputMaterial")
    surface.inputs[0].default_value = (color, color, color, 1)
    links.new(surface.outputs[0], out.inputs[0])
    return made


# here: x forward, y to the left of the car, z up
for k, part in enumerate(json.loads((work / "car.json").read_text())):
    at = np.array(part["at"]).reshape(-1, 3)
    mesh = bpy.data.meshes.new(f"car{k}")
    mesh.from_pydata(np.stack([at[:, 0], -at[:, 2], at[:, 1]], 1).tolist(), [], np.array(part["index"]).reshape(-1, 3).tolist())
    thing = bpy.data.objects.new(mesh.name, mesh)
    thing.data.materials.append(material(mesh.name, 0.0))
    thing.visible_camera = False
    scene.collection.objects.link(thing)
# the model has no inside, and nothing that the visitor never sees: the floor feels that anyway
solid = material("solid", 0.0)
for size, at in (((3.9, 1.15, 0.2), (-1.35, 0, 0.32)), ((4.7, 1.6, 0.34), (-1.56, 0, 0.5)), ((1.7, 1.2, 0.45), (-1.8, 0, 0.85))):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, scale=size)
    bpy.context.object.data.materials.append(solid)
for x, side in ((0, 1), (0, -1), (-2.7605, 1), (-2.7605, -1)):  # TIRE and STEER in place.js
    turn = 0 if x else np.radians(26)
    out = side * 0.0735
    bpy.ops.mesh.primitive_cylinder_add(
        radius=0.352, depth=0.27, vertices=96, rotation=(np.pi / 2, 0, turn), location=(x - out * np.sin(turn), side * 0.712 + out * np.cos(turn), 0.308)
    )
    bpy.context.object.data.materials.append(solid)
for thing in bpy.data.objects:
    thing.visible_camera = False
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, FLOOR))
bpy.context.object.data.materials.append(material("floor", 1.0))

world = scene.world = bpy.data.worlds.new("world")
world.use_nodes = True
sky = world.node_tree.nodes["Background"].inputs
# the evening is behind the car, over the house: its shadow reaches out in front of the nose
nodes, links = world.node_tree.nodes, world.node_tree.links
way, toward, power, scale = (nodes.new(f"ShaderNode{kind}") for kind in ("TexCoord", "VectorMath", "Math", "MapRange"))
toward.operation, toward.inputs[1].default_value = "DOT_PRODUCT", (-0.95, 0.0, 0.31)
power.operation, power.use_clamp, power.inputs[1].default_value = "POWER", True, 1.3
scale.inputs["To Min"].default_value, scale.inputs["To Max"].default_value = 0.12, 1.0
links.new(way.outputs["Generated"], toward.inputs[0])
links.new(toward.outputs["Value"], power.inputs[0])
links.new(power.outputs[0], scale.inputs["Value"])
links.new(scale.outputs[0], sky[0])
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.angle = np.radians(3)
sun.rotation_euler = Vector((SUN.x, -SUN.z, SUN.y)).to_track_quat("Z", "Y").to_euler()
scene.collection.objects.link(sun)

camera = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = "ORTHO"
camera.data.ortho_scale = AREA[0][1] - AREA[0][0]
camera.location = (sum(AREA[0]) / 2, -sum(AREA[1]) / 2, 10)
scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
scene.render.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 0
scene.view_settings.view_transform = "Raw"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_depth = "16"
scene.render.image_settings.color_mode = "BW"


def floor(light_of_sky, light_of_sun):
    sky[1].default_value = light_of_sky
    sun.data.energy = light_of_sun
    scene.render.filepath = str(work / "floor.png")
    bpy.ops.render.render(write_still=True)
    return np.asarray(Image.open(scene.render.filepath), float) / 65535


open_sky = floor(1.0, 0)
in_sun = floor(0, 0.98 * np.pi / SUN.y)
far = lambda picture: np.median(np.concatenate([picture[:4].ravel(), picture[-4:].ravel(), picture[:, -4:].ravel()]))
print("nothing in the way:", far(open_sky), np.percentile(in_sun, 95))
channels = [in_sun / np.percentile(in_sun, 95), open_sky / far(open_sky)]
# columns from its back to its nose
picture = np.clip(np.concatenate(channels), 0, 1)
path = repo / "public/textures/pontiac-shade.webp"
Image.fromarray((picture * 255).round().astype(np.uint8)).save(path, quality=80, method=6)
print(f"{path.name} {path.stat().st_size / 1024:.1f} KB")
