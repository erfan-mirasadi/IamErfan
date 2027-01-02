"""
The light and the shade of the tree on the left half of the wall, taken out of the same picture as the
paint of the car (picture.py). facade.js lays it on the wall. What the car hides in the picture is
filled with the light right above it, upside down and fading out. A wider window shows more of the wall
on the left than the picture: there the same spots come once more. Below it in the same file: the moon
through the same tree, out of a picture of the night.

Usage: python wall.py <picture, 1684 x 934> <work dir of picture.py> <picture of the night, 1680 x 936>   (pip install pillow numpy)
Writes public/textures/yard-wall.webp: white is light, black is shade
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

picture, work = Image.open(sys.argv[1]).convert("RGB"), Path(sys.argv[2])
OUT = Path(__file__).parents[2] / "public/textures/yard-wall.webp"
WIDTH, HEIGHT = picture.size
LEFT, RIGHT, LOW, HIGH = -21.4, -7.9, 0.6, 5.06  # the piece of wall, in the house: WALL_LIGHT in facade.js
WALL_Z = 12.1
SIZE = (1024, 340)
CAR = [(0, 411), (50, 401), (124, 387), (134, 352), (170, 346), (236, 274), (262, 264), (300, 258), (420, 254), (560, 250), (660, 270), (700, 330), (760, 340)]  # the line above it, in pixels

grey = picture.filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.GaussianBlur(0.8))  # without the pores of the concrete
linear = (np.asarray(grey).astype(np.float32) / 255) ** 2.2 @ np.float32([0.2126, 0.7152, 0.0722])

view = json.loads((work / "view.json").read_text())
camera = np.array(view["proj"]).reshape(4, 4).T @ np.array(view["view"]).reshape(4, 4).T
x = LEFT + (np.arange(SIZE[0]) + 0.5) / SIZE[0] * (RIGHT - LEFT)
y = HIGH - (np.arange(SIZE[1]) + 0.5) / SIZE[1] * (HIGH - LOW)
x, y = np.meshgrid(x, y)
clip = np.stack([x, y, np.full_like(x, WALL_Z), np.ones_like(x)], -1)
clip[..., :3] += view["origin"]
clip = clip @ camera.T
at_x = (clip[..., 0] / clip[..., 3] * 0.5 + 0.5) * WIDTH
at_y = (0.5 - clip[..., 1] / clip[..., 3] * 0.5) * HEIGHT



def sun_at(at_x, at_y):
    line = np.interp(at_x, *zip(*CAR))
    below = np.maximum(at_y - line, 0)
    at_y = np.where(below > 0, line - below, at_y)
    seen = linear[np.clip(at_y, 0, HEIGHT - 1).astype(int), np.clip(at_x, 0, WIDTH - 1).astype(int)]
    shade = np.interp(at_x, [0, 60, 160, 260, 360, 460, 700], [0.013, 0.016, 0.030, 0.050, 0.053, 0.066, 0.070])  # darker to the edge of the picture
    full = np.interp(at_x, [250, 400], [9, 5.5])  # times brighter than the shade: under the tree the sun is no more than a soft spot
    return np.clip((seen / shade - 1.6) / (full - 1.6), 0, 1) * np.clip(1 - below / 30, 0, 1)


again = np.clip(-at_x / 70, 0, 1)
sun = sun_at(np.abs(at_x), at_y) * (1 - again) + sun_at(at_x % 290, at_y) * again
rows, columns = np.mgrid[0 : SIZE[1], 0 : SIZE[0]]
sun *= np.clip(columns / 40, 0, 1) * np.clip((SIZE[1] - 1 - rows) / 12, 0, 1)  # what lies outside of it is shade

# ---------- the night: that picture looks straight at the wall, so the ring of light around the portal says where everything is
night = Image.open(sys.argv[3]).convert("L")
RING, PER_METER = (1051.5, 297), 125 / 1.779
PORTAL = (-3.77, 1.91)
NIGHT_CAR = [(0, 400), (100, 385), (230, 335), (270, 330), (340, 238), (740, 238), (775, 290)]
# the leaves that hang in front of it are no shadows: bright things grow over them and shrink again
night = night.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(1.6))
glow = (np.asarray(night).astype(np.float32) / 255) ** 2.2
at_x = RING[0] + (x - PORTAL[0]) * PER_METER
at_y = RING[1] - (y - PORTAL[1]) * PER_METER
SHADE, FULL = 0.012, 0.17


def moon_at(at_x):
    line = np.interp(at_x, *zip(*NIGHT_CAR))
    below = np.maximum(at_y - line, 0)
    seen = np.clip(np.where(below > 0, line - below, at_y), 64, None)  # above it is the edge of the roof
    return np.clip((glow[seen.astype(int), np.maximum(at_x, 0).astype(int)] - SHADE) / (FULL - SHADE), 0, 1) * np.clip(1 - below / 25, 0, 1)


again = np.clip(-at_x / 40, 0, 1)
moon = moon_at(at_x) * (1 - again) + moon_at(at_x % 330) * again
moon *= np.clip(columns / 40, 0, 1) * np.clip((SIZE[0] - 1 - columns) / 60, 0, 1) * np.clip((SIZE[1] - 1 - rows) / 12, 0, 1)

Image.fromarray((np.concatenate([sun, moon]) * 255 + 0.5).astype(np.uint8)).save(OUT, quality=82, method=6)
print(OUT.stat().st_size, "bytes")
