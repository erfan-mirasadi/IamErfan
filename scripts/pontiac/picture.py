"""
The light on the paint and the windshield in the opening view, taken out of the picture that the first
view of the site is measured by. carShader.js throws it back onto the car from where it was taken
(PICTURE in place.js). Everything that is not paint or glass is filled from what lies around it, and
so is the gold of the bird, which the shader prints itself. What lies left of the picture is the
other side of the same car, so it takes the light of the same point on the right.

The picture is what one sees on the screen. The film of the site (film.js) is taken off again, with
its curve as measured on grey paint, and the light is stored as a cube root.

On its right the file also holds the wheel, straight from the side (wheels.mjs): one picture less to load.

Usage: python picture.py <picture, 1684 x 934> <work dir> <wheel.png>   (pip install pillow numpy)
Needs in <work dir> what the model shows from the opening camera, four floats per pixel, lower row
first: vMeters and the kind of the surface + 1.25, drawn with carShader.js
  view.raw   3368 x 1868, the body
  glass.raw  3368 x 1868, the glass: 1.25 on the windshield
  wide.raw   5120 x 2160, the body in a window of 21:9
  view.json, wide.json   w, h, and of the camera proj, view and the origin of the house
Writes public/textures/pontiac-picture.webp
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

picture, work = Image.open(sys.argv[1]).convert("RGB"), Path(sys.argv[2])
OUT = Path(__file__).parents[2] / "public/textures/pontiac-picture.webp"
WIDTH, HEIGHT = picture.size
LEFT, RIGHT, TOP, BOTTOM = -300, 760, 250, 826  # what is kept, in pixels of the picture
PAINT, CABIN, NOTHING = 0, 10, -1  # kinds in carShader.js
BRIGHT = 3.0  # the same in carShader.js
# the upper edge of the lip under the bumper
LIP = [(0, 767), (18, 767), (24, 748), (110, 750), (212, 746), (217, 763), (425, 753), (437, 737), (576, 733), (600, 733)]
SPECK = 11  # a light on the lip that is shorter than this in every direction is a speck
# the gap beside the hood from the nose to the windshield, and the one behind the nose: x and y. The model has its own
HOOD_GAP = [(673, 385), (671, 393), (666, 400), (651.5, 410), (640, 420), (630, 430), (621.5, 440), (614, 450), (609, 460), (603, 470), (597.5, 480), (593, 490), (586, 506), (584, 511)]
NOSE_GAP = [(578, 509), (605, 509), (620, 510.5), (632, 514), (640, 521)]
SEAM = 45  # pixels over which the picture goes over into the other side of the car

# grey paint of this light shows as this red, green and blue
CURVE = np.array([
    [0, 3.3, 3.3, 3.3], [0.002, 3.6, 3.6, 3.8], [0.005, 4.8, 5.1, 5.7], [0.01, 8.6, 10, 11.8],
    [0.02, 19.5, 22.9, 25.9], [0.04, 38.3, 44.1, 48.4], [0.08, 66.6, 73.9, 79.1], [0.16, 105.6, 110.6, 113.4],
    [0.32, 150.9, 149.8, 147.3], [0.64, 192.8, 186.3, 178.9], [1.28, 230.9, 222, 211.7], [2.56, 248.5, 238.4, 226.9],
    [4, 256, 256, 256],
])


def surfaces(name, size):
    return np.fromfile(work / f"{name}.raw", dtype=np.float32).reshape(size["h"], size["w"], 4)[::-1]


def kinds(seen):
    return np.floor(seen[..., 3]).astype(int) - 1


def filtered(mask, kernel):
    return np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(kernel)) / np.float32(255)


def grown(mask, pixels):
    return filtered(mask, ImageFilter.MaxFilter(2 * pixels + 1)) > 0.5


def filled(image, valid):
    """Push and pull: every hole takes the color of what lies around it."""
    levels = [(image * valid[..., None], valid.astype(np.float32))]
    while min(levels[-1][1].shape) > 2:
        color, weight = levels[-1]
        h, w = (weight.shape[0] + 1) // 2, (weight.shape[1] + 1) // 2
        odd = ((0, h * 2 - weight.shape[0]), (0, w * 2 - weight.shape[1]))
        color = np.pad(color, (*odd, (0, 0))).reshape(h, 2, w, 2, 3).sum((1, 3))
        weight = np.pad(weight, odd).reshape(h, 2, w, 2).sum((1, 3))
        levels.append((color / np.maximum(weight, 1)[..., None], np.minimum(weight, 1)))
    color, weight = levels.pop()
    out = color / np.maximum(weight, 1e-4)[..., None]
    for color, weight in reversed(levels):
        h, w = weight.shape
        out = np.stack([np.asarray(Image.fromarray(out[..., i]).resize((w, h), Image.BILINEAR)) for i in range(3)], -1)
        out = color + out * (1 - weight[..., None])
    return out


def sampled(image, x, y):
    x, y = np.clip(x, 0, image.shape[1] - 1.001), np.clip(y, 0, image.shape[0] - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    upper = image[y0, x0] * (1 - fx) + image[y0, x0 + 1] * fx
    lower = image[y0 + 1, x0] * (1 - fx) + image[y0 + 1, x0 + 1] * fx
    return upper * (1 - fy) + lower * fy


def specks(image, length):
    """How much of the light in a pixel belongs to something shorter than that in every direction."""
    light = image.max(-1)
    longer = np.zeros_like(light)
    for turn in np.arange(8) * np.pi / 8:
        steps = [(round(np.sin(turn) * step), round(np.cos(turn) * step)) for step in range(-(length // 2), length // 2 + 1)]
        darkest = np.min([np.roll(light, step, (0, 1)) for step in steps], 0)
        longer = np.maximum(longer, np.max([np.roll(darkest, step, (0, 1)) for step in steps], 0))
    return 1 - longer / np.maximum(light, 1)


shown = np.asarray(picture).astype(np.float32)
view, wide = (json.loads((work / f"{name}.json").read_text()) for name in ("view", "wide"))
kind = kinds(surfaces("view", view))[1::2, 1::2]
y, x = np.mgrid[0:HEIGHT, 0:WIDTH]

# the model shows a little of the frame and of the cabin where the picture has glass
glass = np.floor(surfaces("glass", view)[1::2, 1::2, 3]) == 1
glass &= ((kind == CABIN) | (kind == NOTHING) | ((kind != PAINT) & (y < 392)) | (y < 370)) & (y < 396)
missing = grown(~((kind == PAINT) | glass), 2)
# the bright frame around the headlights lies a little beside the one of the model, and would smear over the corner
# when one moves. Around the one of the model it is plain black paint
nose = grown((kind != PAINT) & (y > 520) & (y < 665) & (x < 625), 6)
shown += (np.float32([8, 10, 13]) - shown) * filtered(nose, ImageFilter.GaussianBlur(1.5))[..., None]
missing &= ~nose

# the lip mirrors the twigs as hundreds of small specks, and on the site they look like chipped paint. Its longer lights stay
lip = (y > np.interp(x, *zip(*LIP)) - 3) & (y < 800) & (x < 580)
shown *= 1 - 0.8 * (specks(shown, SPECK) * filtered(lip, ImageFilter.GaussianBlur(1)))[..., None]

# the same at the end of the bumper, which has to be a clean edge: only its long lines of light stay, and they die away
# toward the corner. In the picture they go on around it, on the car they would break off there like worn paint
end = filtered((y > 641) & (y < 703) & (x < 640), ImageFilter.GaussianBlur(1)) * np.clip((x - 425) / 45, 0, 1)
clean = shown * (1 - specks(shown, 31))[..., None]
along = np.exp(-((np.arange(-18, 19, 2) / 9) ** 2))
clean = sum(near * sampled(clean, x + step, y - 0.03 * step) for near, step in zip(along, range(-18, 19, 2))) / along.sum()
clean = (clean * 0.7 + clean.mean(-1, keepdims=True) * 0.3) * (1.5 - 1.1 * np.clip((x - 555) / 70, 0, 1))[..., None]
shown += (clean - shown) * end[..., None]

# what the picture shows slides over the paint when one moves, and a gap between two panels must not. So both are closed:
# the trees in the hood are drawn out sideways, and that is how they go on over it
def closed(image, offset, half, beside):
    before, after = (sum(beside(side * (half + step)) for step in (1, 2, 3)) / 3 for side in (-1, 1))
    over = np.clip(offset / half * 0.5 + 0.5, 0, 1)[..., None]
    inside = np.clip(half + 1 - np.abs(offset), 0, 1)[..., None]
    return image + (before + (after - before) * over - image) * inside


middle = np.interp(x, *zip(*NOSE_GAP))
closing = closed(shown, y - middle, 3.5, lambda step: sampled(shown, x, middle + step))
shown = np.where(((x > 590) & (x < 640))[..., None], closing, shown)
ahead, across = zip(*HOOD_GAP)
middle = np.interp(y, across, ahead)
closing = closed(shown, x - middle, 6.5, lambda step: sampled(shown, middle + step, y))
shown = np.where(((y > 384) & (y < 508))[..., None], closing, shown)

gold = (shown[..., 0] - shown[..., 2] > 34) & (shown[..., 0] > 95) & (y > 396) & (y < 492) & (x < 592) & (kind == PAINT)
gold &= ((x - 205) / 46) ** 2 + ((y - 478) / 17) ** 2 >= 1  # the sun on the hood is as warm as gold
gold = grown(gold, 2)

rows = slice(TOP, BOTTOM)
paint = filled(shown[rows], ~(missing | gold)[rows])
shade = 1 - 0.5 * filtered(gold, ImageFilter.GaussianBlur(1.5))[rows, :, None]  # between the feathers it is darker than around them
paint = np.where(gold[rows, :, None], paint * shade, paint)[:, :RIGHT]

# the other side: from the pixel to the car, across to its right side and back into the picture
y, x = np.mgrid[TOP:BOTTOM, LEFT:0]
wide_x = (((x + 0.5) * 2 / WIDTH - 1) / view["proj"][0] * wide["proj"][0] + 1) * wide["w"] / 2
wide_y = (y + 0.5) / HEIGHT * wide["h"]
there = surfaces("wide", wide)[np.clip(wide_y.astype(int), 0, wide["h"] - 1), np.clip(wide_x.astype(int), 0, wide["w"] - 1)]
ahead, up, right = there[..., 0], there[..., 1], there[..., 2]
place = np.stack([-9.3 + right * 2.5, -1.021 + (up + 0.044) * 2.5, 24.3 + ahead * 2.5], -1) + view["origin"]  # fromCar in place.js, with z turned around
camera = np.array(view["proj"]).reshape(4, 4).T @ np.array(view["view"]).reshape(4, 4).T
clip = np.concatenate([place, np.ones((*x.shape, 1))], -1) @ camera.T
at_x = (clip[..., 0] / clip[..., 3] * 0.5 + 0.5) * WIDTH - 0.5
at_y = (0.5 - clip[..., 1] / clip[..., 3] * 0.5) * HEIGHT - 0.5 - TOP
known = (wide_x >= 0) & (kinds(there) == PAINT) & (at_x > 0) & (at_x < RIGHT)
other = filled(sampled(paint, at_x, at_y), ~grown(~known, 1))

folded = sampled(paint, (1 - np.abs((x + 0.5) / (2 * SEAM) % 2 - 1)) * 2 * SEAM, y - TOP)
far = np.clip(-x / SEAM, 0, 1)[..., None]
far = far * far * (3 - 2 * far)
paint = np.concatenate([folded * (1 - far) + other * far, paint], 1)

root = np.stack([np.interp(paint[..., i], CURVE[:, i + 1], CURVE[:, 0] ** (1 / 3)) for i in range(3)], -1)
wheel = (np.asarray(Image.open(sys.argv[3]).convert("RGB")) / 255) ** (2.2 / 3)
between = np.repeat(root[:, -1:], 16, 1)  # so nothing of the wheel gets into the edge of the picture (WHEEL in place.js)
root = np.concatenate([root, between, wheel], 1)
Image.fromarray((np.clip(root / BRIGHT ** (1 / 3), 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT, quality=86, method=6)
