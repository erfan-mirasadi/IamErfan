"""
An American studio loudspeaker of the seventies, as old as the car in front of the house: walnut,
a black front, a 12 inch woofer with a white paper cone. It lost its grille long ago and got old in
the room it stands in: the oil dried out, the edges are worn, the paper is yellow and dusty.

Millimeters: x to the right, y up, z to the front. y = 0 is the lower side of the box, z = 0 its
front edge. The floor is at y = -FEET.

Usage: python shape.py <work dir>
Writes speaker.glb, which step 1 of the light bake (scripts/lighting) puts into the house. The cone
of the woofer is a part of its own, the music moves it (src/components/sound/Sound.jsx).
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, map_coordinates
from shapely.geometry import box

sys.path.append(str(Path(__file__).parent.parent / "bicycle"))
import solid
from solid import circle, creased, cut, finer, joined, triangles_of

[work] = sys.argv[1:]
rng = np.random.default_rng(7)
parts = {}

WIDE, HIGH, DEEP = 362, 597, 346
PANEL = 19  # how thick the walnut is
BAFFLE = -24  # the black front lies this far behind the edge
FEET = 40  # a cable of the workshop runs through below it
WOOFER, MIDDLE, TWEETER, PORT, PLATE = (0, 184), (-80, 462), (84, 506), (-116, 350), (88, 396)
CONE_Z = BAFFLE + 3  # the plane the edge of the white cone hangs in


def add(material, *pieces):
    parts.setdefault(material, []).extend(pieces)


# ---------- helpers ----------
def seen(piece, eye):
    """Turns a piece so that it looks at a point."""
    v, n, f = piece
    if (n * (np.asarray(eye, float) - v)).sum(1).mean() < 0:
        return v, -n, f[:, ::-1]
    return piece


def lathe(profile, center, around, angle=35, eye=None):
    """Turned around an axis that looks to the front. profile: radius, z. Radius 0 closes it."""
    profile = np.asarray(profile, float)
    turn = np.arange(around) / around * 2 * np.pi
    r, z = profile.T
    v = np.stack([center[0] + r * np.cos(turn)[:, None], center[1] + r * np.sin(turn)[:, None], np.repeat(z[None], around, 0)], -1)
    n = len(profile)
    i, j = (a.ravel() for a in np.meshgrid(np.arange(around), np.arange(n - 1), indexing="ij"))
    a, b, c, d = i * n + j, (i + 1) % around * n + j, (i + 1) % around * n + j + 1, i * n + j + 1
    f = np.concatenate([np.stack([a, b, c], -1), np.stack([a, c, d], -1)])
    return seen(creased(v.reshape(-1, 3), f, angle), eye or (*center, 400))


def block(x0, x1, y0, y1, z0, z1, soft=1.2):
    """A box with broken edges, seen from everywhere."""
    v, f = [], []
    size = np.array([[x0, x1], [y0, y1], [z0, z1]], float)
    middle, half = size.mean(1), np.diff(size, axis=1)[:, 0] / 2
    for axis in range(3):
        for side in (-1, 1):
            u, w = (axis + 1) % 3, (axis + 2) % 3
            corner = np.zeros((4, 3))
            corner[:, axis] = side * half[axis]
            corner[:, u] = np.array([-1, 1, 1, -1]) * (half[u] - soft)
            corner[:, w] = np.array([-1, -1, 1, 1]) * (half[w] - soft)
            start = len(v) * 4
            v.append(corner)
            f += [[start, start + 1, start + 2], [start, start + 2, start + 3]] if side > 0 else [[start, start + 2, start + 1], [start, start + 3, start + 2]]
    points = np.vstack(v)
    from scipy.spatial import ConvexHull

    hull = ConvexHull(points)
    faces = hull.simplices.copy()
    wrong = np.einsum("ij,ij->i", np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]]), hull.equations[:, :3]) < 0
    faces[wrong] = faces[wrong][:, ::-1]
    return creased(points + middle, faces, 30)


def fine(piece, longest=160):
    """The light is stored in the corners, so they can't be far apart."""
    v, n, f = piece
    points, faces = finer(np.c_[v, n], f, longest)
    return points[:, :3], points[:, 3:], faces


def screw(x, y, z, r=4.2):
    return lathe([(r, z), (r, z + 1.0), (r * 0.7, z + 2.1), (r * 0.36, z + 1.9), (0, z + 0.7)], (x, y), 8, 50)


# ---------- box ----------
# four boards with mitred corners. Each from the back along the outside, over the worn edge, inside
# down to the black front
ring = [(0, -DEEP), *[(0, z) for z in np.linspace(-DEEP, -2.2, 8)[1:]], (0.7, -0.6), (2.4, 0), (PANEL - 1.6, 0), (PANEL, -1.6), (PANEL, BAFFLE)]
SIDES = ("wood_top", "wood_right", "wood_low", "wood_left")
for name, count in zip(SIDES, (8, 14, 8, 14)):
    v = []
    for inset, z in ring:
        w, low, high = WIDE / 2 - inset, inset, HIGH - inset
        a, b = {"wood_top": ((-w, high), (w, high)), "wood_right": ((w, high), (w, low)), "wood_low": ((w, low), (-w, low)), "wood_left": ((-w, low), (-w, high))}[name]
        t = np.linspace(0, 1, count + 1)[:, None]
        v.append(np.c_[np.array(a) * (1 - t) + np.array(b) * t, np.full(count + 1, z)])
    f = []
    for k in range(len(ring) - 1):
        i = np.arange(count) + k * (count + 1)
        j = i + count + 1
        f += [np.stack([i, j, j + 1], -1), np.stack([i, j + 1, i + 1], -1)]
    v, n, f = creased(np.vstack(v), np.concatenate(f), 50)
    outside = v[:, 2] < -30
    if (n[outside] * (v[outside] - [0, HIGH / 2, -DEEP / 2])).sum(1).mean() < 0:
        n, f = -n, f[:, ::-1]
    add(name, (v, n, f))
add("dark", fine((np.array([[-181, 0, -DEEP], [181, 0, -DEEP], [181, HIGH, -DEEP], [-181, HIGH, -DEEP]], float), np.tile([0, 0, -1.0], (4, 1)), np.array([[0, 2, 1], [0, 3, 2]]))))

# the board that carries everything, with holes for what goes deep
board = box(-WIDE / 2 + PANEL, PANEL, WIDE / 2 - PANEL, HIGH - PANEL)
for center, r, corners in ((WOOFER, 143, 32), (MIDDLE, 58, 20), (PORT, 37, 24), (TWEETER, 26, 12)):
    board = board.difference(circle(r, center, corners))
flat, faces, _ = triangles_of(board)
flat, faces = finer(flat, faces, 40)
a, b, c = (flat[faces[:, k]] for k in range(3))
faces = np.where((((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]) < 0)[:, None], faces[:, ::-1], faces)
add("board", (np.c_[flat, np.full(len(flat), BAFFLE)], np.tile([0, 0, 1.0], (len(flat), 1)), faces))

# four short round legs
for x in (-WIDE / 2 + 40, WIDE / 2 - 40):
    for z in (-40, -DEEP + 40):
        v, n, f = lathe([(15, 0), (15, FEET - 2), (13, FEET), (0, FEET)], (0, 0), 12, 30)
        add("dark", (np.stack([v[:, 0] + x, -v[:, 2], v[:, 1] + z], 1), np.stack([n[:, 0], -n[:, 2], n[:, 1]], 1), f))

# ---------- woofer ----------
x, y = WOOFER
b = BAFFLE
add("cast", lathe([(154, b), (154, b + 5), (152, b + 7), (146, b + 7), (144.5, b + 5.4)], WOOFER, 56, 30))
add("gasket", lathe([(144.5, b + 5.4), (143.5, b + 6.4), (135, b + 6.4), (133.5, b + 5), (133.5, CONE_Z - 1)], WOOFER, 56, 30))
for k in range(8):
    t = (k + 0.5) * np.pi / 4
    add("bolt", screw(x + 149.2 * np.cos(t), y + 149.2 * np.sin(t), b + 6.6, 3.6))

# what moves: two folds of treated cloth, the white cone with its three ribs, the cap over the coil
fold = np.linspace(0, 1, 15)
cloth = np.c_[134.5 - 17.5 * fold, CONE_Z + 3.4 * np.abs(np.sin(2 * np.pi * fold)) ** 0.8 * np.where(fold < 0.5, 1, 0.8)]
inward = np.linspace(0, 1, 20)
r = 117 - 77 * inward
paper = np.c_[r, CONE_Z - 1.5 - 60 * inward**0.86 + sum(1.3 * np.exp(-(((r - at) / 1.7) ** 2)) for at in (101, 86, 71))]
t = np.linspace(0, 1, 7)
cap = np.c_[41 * np.cos(t * np.pi / 2), paper[-1, 1] + 1 + 15.5 * np.sin(t * np.pi / 2)]
cone = {
    "cloth": [lathe(cloth, WOOFER, 56, 80)],
    "cone": [lathe(paper, WOOFER, 56, 60), lathe(cap, WOOFER, 32, 60)],
    "gasket": [lathe([(41.5, paper[-1, 1] + 3.5), (43.5, paper[-1, 1] + 3.0), (44.5, paper[-1, 1] + 1.0)], WOOFER, 32, 60)],
}

# ---------- middle ----------
add("cast", lathe([(68, b), (68, b + 3.2), (66.6, b + 4.4), (60, b + 4.4), (58.6, b + 3)], MIDDLE, 40, 30))
add("cloth", lathe([(58.6, b + 3), (56, b + 4.6), (53, b + 4.4), (50.6, b + 1.6)], MIDDLE, 40, 80))
add("paper", lathe([(50.6, b + 1.6), (42, b - 6.5), (31, b - 15.5), (19, b - 24)], MIDDLE, 40, 60))
add("silver", lathe([(20, b - 24), (18.6, b - 20), (14.5, b - 16.6), (8, b - 14.6), (0, b - 14)], MIDDLE, 28, 60))
for k in range(4):
    t = (k + 0.5) * np.pi / 2
    add("bolt", screw(MIDDLE[0] + 63.6 * np.cos(t), MIDDLE[1] + 63.6 * np.sin(t), b + 4.2, 3.2))

# ---------- tweeter in its square of black foam ----------
foam = cut(box(TWEETER[0] - 51, TWEETER[1] - 51, TWEETER[0] + 51, TWEETER[1] + 51).buffer(3, 2).difference(circle(30, TWEETER, 28)), b, b + 11, 30)
add("foam", foam)
add("cast", lathe([(30.5, b + 1), (26, b + 1), (24.6, b - 0.6)], TWEETER, 28, 30))
add("cloth", lathe([(24.6, b - 0.6), (22.4, b + 0.9), (20, b - 0.8)], TWEETER, 28, 80))
add("paper", lathe([(20, b - 0.8), (14, b - 5.5), (8.6, b - 9)], TWEETER, 28, 60))
add("silver", lathe([(9, b - 9), (7.6, b - 6.4), (4.4, b - 4.8), (0, b - 4.2)], TWEETER, 20, 60))

# ---------- port ----------
add("port", lathe([(40, b), (39.4, b + 1.6), (37.6, b + 2), (36, b + 0.4), (35.6, b - 6)], PORT, 36, 50))
add("deep", lathe([(35.6, b - 6), (35.6, b - 24), (35.6, b - 60), (20, b - 110), (0, b - 110)], PORT, 36, 50))

# ---------- the two levels ----------
PLATE_AREA = (PLATE[0] - 58, PLATE[1] - 33, 116, 66)
px, py, pw, ph = PLATE_AREA
add("plate", cut(box(px + 2, py + 2, px + pw - 2, py + ph - 2).buffer(2, 2), b, b + 1.2, 30))
KNOBS = [(PLATE[0] - 28, PLATE[1] - 4), (PLATE[0] + 28, PLATE[1] - 4)]
for knob, turn in zip(KNOBS, (0.35, -0.5)):
    around = 28
    add("knob", lathe([(12.5, b + 1.2), (12.5, b + 3), (9.8, b + 4), (9.2, b + 14.2), (8.2, b + 15.2), (0, b + 15.2)], knob, around, 30))
    c, s = np.cos(turn), np.sin(turn)
    v, n, f = block(-0.8, 0.8, 1.5, 9.3, 0, 1.0, 0.2)
    turned = lambda a: np.stack([a[:, 0] * c + a[:, 1] * s, -a[:, 0] * s + a[:, 1] * c, a[:, 2]], 1)
    add("bone", (turned(v) + [knob[0], knob[1], b + 14.9], turned(n), f))
for sx in (-52, 52):
    for sy in (-27, 27):
        add("bolt", screw(PLATE[0] + sx, PLATE[1] + sy, b + 1.0, 2.2))
# the pegs that hold the grille
for sx in (-1, 1):
    for sy in (32, HIGH - 32):
        add("dark", lathe([(6, b), (6, b + 9), (4.6, b + 10), (2.6, b + 10), (2.4, b + 4), (0, b + 4)], (sx * 148, sy), 12, 30))

# ---------- picture ----------
SIZE = 1024
picture = np.full((SIZE, SIZE, 3), 110.0)
shine = np.full((SIZE, SIZE, 3), (0, 200, 0), np.uint8)
clouds = [gaussian_filter(rng.standard_normal((64, 64, 64)), s, mode="wrap") for s in (2.2, 1.0)]
clouds = [c / c.std() for c in clouds]


def cloud(p, size, which=0):
    return map_coordinates(clouds[which], (p / size % 64).T, order=1, mode="wrap")


def pixels(area):
    x, y, w, h = area
    j, i = np.mgrid[y : y + h, x : x + w]
    return (i - x + 0.5) / w, (j - y + 0.5) / h


def paint(area, colors, rough, metal=0.0, grow=3):
    x, y, w, h = area
    colors = np.clip(np.broadcast_to(np.asarray(colors, float).reshape(-1, 3), (w * h, 3)), 0, 255).reshape(h, w, 3)
    rough = np.broadcast_to(np.asarray(rough, float).reshape(-1), (w * h,)).reshape(h, w)
    gloss = np.stack([0 * rough, np.clip(rough, 0, 1) * 255, 0 * rough + metal * 255], -1)
    y0, x0 = max(y - grow, 0), max(x - grow, 0)
    for target, values in ((picture, colors), (shine, np.round(gloss).astype(np.uint8))):
        piece = np.pad(values, ((grow, grow), (grow, grow), (0, 0)), "edge")[y0 - (y - grow) :, x0 - (x - grow) :][: SIZE - y0, : SIZE - x0]
        target[y0 : y0 + piece.shape[0], x0 : x0 + piece.shape[1]] = piece


WOOD, BOARD, CONE, PANEL_AREA = (4, 4, 1016, 300), (4, 314, 400, 690), (414, 314, 460, 460), (414, 784, 348, 198)
LONG = HIGH + WIDE  # the left side and the top hang together. The other two look like them

# walnut that was oiled forty years ago: the grain runs up the side and over the top
along, across = pixels(WOOD)
s, d = along * LONG, across * DEEP
p = np.stack([d, s, 0 * s + 40], -1).reshape(-1, 3)
s, d = s.ravel(), d.ravel()
bent = d + 26 * cloud(p * [0.8, 0.09, 1], 30) + 9 * cloud(p * [1, 0.16, 1] + 300, 13) + 1.6 * cloud(p * [1, 0.3, 1] + 90, 4)
arch = np.exp(-(((bent - 170) / 95) ** 2))  # the open figure in the middle of the log
rings = bent / 12 + 3.4 * arch * (cloud(p * [0.5, 0.055, 1] + 700, 26) + 0.6)
t = rings % 1
line = t**1.7 * np.clip((1 - t) / 0.24, 0, 1) * np.clip(0.62 + 0.4 * cloud(p * [1, 0.2, 1] + 950, 24), 0.15, 1.1)
fiber = cloud(p * [1, 0.04, 1], 0.6, 1)
pores = np.clip(cloud(p * [1, 0.09, 1] + 500, 0.55, 1) - 1.0, 0, 1)
warm = np.clip(0.5 + 0.3 * cloud(p * [1, 0.2, 1] + 40, 42), 0, 1)[:, None]
color = np.array([113, 80, 53]) * warm + np.array([82, 58, 40]) * (1 - warm)
color = color * (1 - 0.34 * line)[:, None] * (1 + 0.045 * fiber)[:, None] * (1 - 0.13 * pores)[:, None] * (1 + 0.06 * cloud(p + 77, 9))[:, None]
# the sun reached the front half more often than the back
color *= (1.06 - 0.14 * d / DEEP)[:, None]
# knocks and rubbed off oil along every edge: there the wood is pale and dry
corner = np.minimum(np.abs(s - HIGH), np.minimum(s, LONG - s))
edge = np.minimum(np.where(d < PANEL + 6, np.minimum(np.abs(d - 1.5), np.abs(d - PANEL)), d - PANEL), corner)
rubbed = np.clip(1 - edge / (1.5 + 2.6 * np.clip(cloud(p, 14) + 0.3, 0, 2)), 0, 1) * np.clip(0.55 + 0.5 * cloud(p + 33, 5), 0, 1)
dents = np.clip(cloud(p + 610, 2.4) - 2.5, 0, 0.5) * 2 * np.exp(-edge / 22)
scratch = np.clip(1 - np.abs(cloud(p * [0.09, 0.7, 1] + 210, 3.0)) / 0.035, 0, 1) * np.clip(cloud(p + 820, 26) - 0.9, 0, 1)
bare = np.clip(rubbed + 0.7 * dents + 0.35 * scratch, 0, 1)[:, None]
color = color * (1 - 0.6 * bare) + np.array([150, 116, 82]) * 0.6 * bare
# on top: dust, and where a cup stood for a summer
top = np.clip((s - HIGH) / 4, 0, 1)
dust = top * np.clip(0.5 + 0.35 * cloud(p + 130, 22) + 0.2 * cloud(p + 410, 3), 0, 1.2)
cup = np.hypot(s - HIGH - 250, d - 130) + 0.7 * cloud(p + 5, 12)
mark = top * np.exp(-(((cup - 41) / 1.6) ** 2)) * np.clip(0.7 + 0.6 * cloud(p + 640, 14), 0.1, 1)
color = color * (1 - 0.20 * dust - 0.22 * mark)[:, None] + (np.array([148, 138, 122]) * 0.20)[None] * dust[:, None] + (np.array([170, 150, 122]) * 0.22)[None] * mark[:, None]
paint(WOOD, color, 0.70 + 0.04 * cloud(p, 20) + 0.05 * pores + 0.1 * bare.ravel() + 0.12 * dust)

# white paper that turned to ivory, with the fibers one sees in it, and dust where it lies flat
across, down = pixels(CONE)
CONE_WIDE = 272
at = np.stack([(across - 0.5) * CONE_WIDE, (0.5 - down) * CONE_WIDE, 0 * across], -1).reshape(-1, 3)
r = np.hypot(at[:, 0], at[:, 1])
turn = np.arctan2(at[:, 1], at[:, 0])
pulp = 0.5 * cloud(at, 2.2) + 0.5 * cloud(at + 60, 0.7, 1)
streak = cloud(np.stack([turn * 40, r * 0.12, 0 * r], -1), 1.4)
color = np.array([160, 151, 131]) * (1 + 0.03 * pulp + 0.02 * streak * np.clip((r - 44) / 20, 0, 1) + 0.03 * cloud(at + 30, 26))[:, None]
color *= (1 - 0.10 * np.exp(-(((r - 117) / 7) ** 2)) - 0.30 * np.exp(-(((r - 42.5) / 2.4) ** 2)))[:, None]
aged = np.clip(0.5 + 0.45 * cloud(at + 500, 30) - at[:, 1] / 200, 0, 1.2)[:, None]  # dust lies on the lower half
color = color * (1 - 0.26 * aged) + np.array([118, 104, 82]) * 0.26 * aged
foxed = np.clip(cloud(at + 900, 3.2) - 1.9, 0, 0.6)[:, None]
color = color * (1 - 0.5 * foxed) + np.array([128, 96, 58]) * 0.5 * foxed
for spot, size in (((38, -62), 5), ((-71, 33), 3.4), ((-20, 92), 2.4)):
    away = np.hypot(at[:, 0] - spot[0], at[:, 1] - spot[1]) + 1.6 * cloud(at, 6)
    color *= (1 - 0.12 * np.clip((size - away) / 1.5, 0, 1) - 0.10 * np.exp(-(((away - size) / 0.9) ** 2)))[:, None]
paint(CONE, color, 0.88)

# black paint on wood, dull, a little dust on it
across, down = pixels(BOARD)
p = np.stack([across * 324, (1 - down) * 559, 0 * across], -1).reshape(-1, 3)
dust = np.clip(0.4 + 0.5 * cloud(p, 30) + 0.4 * cloud(p + 200, 7), 0, 1.4)
color = np.array([39, 37, 35]) * (1 + 0.10 * cloud(p, 1.0, 1))[:, None] + np.array([13, 12, 10]) * dust[:, None]
edge = np.minimum.reduce([p[:, 0], 324 - p[:, 0], p[:, 1], 559 - p[:, 1]])
color *= (0.45 + 0.55 * np.clip(edge / 26, 0, 1))[:, None]
# where something is screwed on, less light gets to the wood around it
at = p[:, :2] + [-162, PANEL]
for (x, y), r, far in ((WOOFER, 154, 9), (MIDDLE, 68, 7), (PORT, 40, 5)):
    color *= (1 - 0.55 * np.exp(-np.clip(np.hypot(at[:, 0] - x, at[:, 1] - y) - r, 0, None) / far))[:, None]
for (x, y), half, far in ((TWEETER, (54, 54), 9), (PLATE, (58, 33), 3)):
    color *= (1 - 0.55 * np.exp(-np.hypot(*np.clip(np.abs(at - [x, y]) - half, 0, None).T) / far))[:, None]
# the lower board of the frame collects the dust
color += np.array([34, 31, 26]) * (np.exp(-p[:, 1] / 9) * np.clip(0.6 + 0.4 * cloud(p + 700, 8), 0, 1))[:, None]
paint(BOARD, color, 0.55 + 0.1 * dust)

# brushed foil with printed scales
w, h = PANEL_AREA[2:]
BIG = 4
print_on = Image.new("L", (w * BIG, h * BIG), 0)
draw = ImageDraw.Draw(print_on)
unit = w * BIG / pw
spot = lambda x, y: ((x - px) * unit, (py + ph - y) * unit)
font = lambda size: ImageFont.load_default(size * unit)
for (kx, ky), word in zip(KNOBS, ("PRESENCE", "BRILLIANCE")):
    draw.text(spot(kx, ky + 30), word, 255, font(6.2), "mm")
    for k, value in enumerate(("-3", "-2", "-1", "0", "+1", "+2", "+3")):
        t = np.radians(-135 + 45 * k)
        a, b = (spot(kx + q * np.sin(t), ky + q * np.cos(t)) for q in (14.2, 17.2))
        draw.line([a, b], 255, int(0.7 * unit))
        draw.text(spot(kx + 21.5 * np.sin(t), ky + 21.5 * np.cos(t)), value, 255, font(4.2), "mm")
ink = np.asarray(print_on.resize((w, h), Image.BOX), float).reshape(-1, 1) / 255
across, down = pixels(PANEL_AREA)
p = np.stack([across * pw, down * ph, 0 * across], -1).reshape(-1, 3)
brushed = 0.6 * cloud(p * [0.03, 1, 1], 0.45, 1) + 0.3 * cloud(p * [0.1, 1, 1] + 60, 1.2)
color = np.array([122, 116, 104]) * (1 + 0.05 * brushed + 0.04 * cloud(p, 22))[:, None]
paint(PANEL_AREA, color * (1 - ink) + np.array([26, 24, 22]) * ink, 0.46 + 0.05 * brushed + 0.25 * ink.ravel(), 0.7)

PATCHES = {  # color as on a screen, roughness, metalness
    "dark": ((14, 13, 13), 0.8, 0), "cast": ((62, 60, 57), 0.5, 0.3), "gasket": ((36, 34, 32), 0.85, 0), "cloth": ((50, 47, 43), 0.6, 0), "deep": ((5, 5, 5), 0.95, 0),
    "paper": ((44, 42, 40), 0.7, 0), "silver": ((158, 154, 146), 0.42, 0.85), "foam": ((44, 42, 41), 0.95, 0), "port": ((34, 32, 30), 0.7, 0),
    "knob": ((22, 21, 21), 0.34, 0), "bone": ((176, 168, 148), 0.6, 0), "bolt": ((92, 88, 80), 0.45, 0.8),
}
patch = {}
for k, (name, (color, rough, metal)) in enumerate(PATCHES.items()):
    area = (772 + (k % 5) * 48, 784 + (k // 5) * 48, 40, 40)
    paint(area, color, rough, metal)
    patch[name] = (area[0] + 20, area[1] + 20)

flat_uv = lambda v, area, real: np.stack([area[0] + (v[:, 0] - real[0]) / real[2] * area[2], area[1] + (1 - (v[:, 1] - real[1]) / real[3]) * area[3]], 1)


def wood(name):
    """Along the board and over its front edge."""

    def places(v, n):
        left, right, top, low = v[:, 0] + WIDE / 2, WIDE / 2 - v[:, 0], HIGH - v[:, 1], v[:, 1]
        s = v[:, 1] if name in ("wood_left", "wood_right") else HIGH + left
        depth = -v[:, 2] + {"wood_left": left, "wood_right": right, "wood_top": top, "wood_low": low}[name]
        return np.stack([WOOD[0] + s / LONG * WOOD[2], WOOD[1] + np.clip(depth, 0, DEEP) / DEEP * WOOD[3]], 1)

    return places


UV = {
    **{name: wood(name) for name in SIDES},
    "board": lambda v, n: flat_uv(v, BOARD, (-162, PANEL, 324, 559)),
    "cone": lambda v, n: flat_uv(v, CONE, (WOOFER[0] - CONE_WIDE / 2, WOOFER[1] - CONE_WIDE / 2, CONE_WIDE, CONE_WIDE)),
    "plate": lambda v, n: flat_uv(v, PANEL_AREA, PLATE_AREA),
}


def packed(parts):
    v, n, f, uv, start = [], [], [], [], 0
    for material, pieces in parts.items():
        a, b, c = joined(pieces)
        print(f"{material:12s} {len(a):6d} points {len(c):6d} triangles")
        places = UV[material](a, b) if material in UV else np.tile(patch[material], (len(a), 1))
        v.append(a), n.append(b), f.append(c + start), uv.append(places / SIZE)
        start += len(a)
    return [np.vstack(x) for x in (v, n, f, uv)]


still, moving = packed(parts), packed(cone)
print("all", len(still[0]) + len(moving[0]), "points", len(still[2]) + len(moving[2]), "triangles")
pivot = (*WOOFER, CONE_Z)  # the edge stays where it is when the cone gets deeper
moving[0] = moving[0] - pivot
solid.write(f"{work}/speaker.glb", "speaker", *still, np.clip(picture, 0, 255).astype(np.uint8), shine, {"speaker-cone": (pivot, *moving)})
