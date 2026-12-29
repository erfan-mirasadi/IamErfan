"""
The two square headlights next to the grille while they are switched off, cut out of the picture
that the first view of the site is measured by. Their glass is full of fine upright ribs with the
bowl, the bulb and the evening behind them. The picture is not large, so along x the edges of the
ribs get their sharpness back. The frame around them is drawn in carShader.js, and the lamps on the
other side of the car are the same ones the other way round.

Usage: python lamps.py <picture> <work dir>   (pip install pillow numpy)
Writes <work dir>/lamps.png: the inner one, the outer one. pack.mjs takes it from there.
"""
import sys

import numpy as np
from PIL import Image

picture, work = Image.open(sys.argv[1]).convert("RGB"), sys.argv[2]
SIZE = (320, 192)
GLASS = ((482.3, 384.6, 592.4, 450.1), (613.1, 384.6, 718.8, 449.6))  # in a picture 1774 pixels wide

tiles = []
for box in GLASS:
    light = (np.asarray(picture.resize(SIZE, Image.LANCZOS, box=box), float) / 255) ** 2.2
    for _ in range(2):  # a shock filter: every slope gets steeper, but only across the ribs
        grey = light @ [0.2126, 0.7152, 0.0722]
        slope = np.gradient(grey, axis=1)
        bend = np.gradient(slope, axis=1)
        light = light - (0.45 * np.tanh(bend * 60) * np.abs(slope) / np.maximum(grey, 1e-3))[..., None] * light
    tiles.append((np.clip(light, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8))
Image.fromarray(np.concatenate(tiles, 1)).save(f"{work}/lamps.png")
