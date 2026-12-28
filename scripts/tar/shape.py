"""
The shape of the tar, the long-necked Persian lute with two bowls and two skins, and of its stand.

Read off photos of real ones, in millimeters: x to the right, y up along the neck, z to the
front. y starts at the bottom of the bowl, the skins lie at z = 0.

Usage: python shape.py <work dir>
Writes tar.glb, which step 1 of the light bake (scripts/lighting) puts into the house.
"""
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from shapely.geometry import Polygon, box

sys.path.append(str(Path(__file__).parent.parent / "bicycle"))
import solid
from solid import Volume, circle, closed, curve, cut, depth_in, finer, joined, swept, triangles_of, turned

[work] = sys.argv[1:]
rng = np.random.default_rng(4)
parts = {}


def add(material, *pieces):
    parts.setdefault(material, []).extend(pieces)


def along(keys, y, column=1):
    keys = np.array(sorted(keys), float)
    return np.interp(y, keys[:, 0], keys[:, column])


def smooth(keys, y, column=1):
    """The same without corners."""
    fine = np.arange(-30, 380, 1.0)
    padded = gaussian_filter(along(keys, fine, column), 3.5, mode="nearest")
    return np.interp(y, fine, padded)


# ---------- bowl ----------
WAIST = 226  # where the two skins meet
# half of the wooden rim around each skin, from the waist outward: y, x
LOWER_RIM = [(226, 0), (219, 12), (196, 38), (173, 64), (150, 80), (121, 86), (94, 81), (73, 64), (60, 38), (55, 0)]
UPPER_RIM = [(226, 0), (235, 19), (248, 38), (264, 53), (279, 57), (292, 54), (301, 43), (306, 25), (307, 0)]
# height: half width, where it is widest (z), back
LOWER = [
    (0, 24, -105, -120), (3, 44, -104, -132), (10, 70, -100, -145), (29, 92, -92, -162), (60, 106, -84, -174), (100, 109, -80, -182),
    (132, 104, -76, -179), (150, 97, -68, -160), (170, 88, -56, -128), (190, 74, -40, -88), (208, 52, -22, -50), (226, 14, -6, -14),
]
UPPER = [
    (60, 10, -140, -150), (96, 36, -140, -178), (132, 54, -136, -182), (178, 76, -118, -171), (211, 87, -104, -161), (245, 95, -90, -148),
    (286, 96, -78, -125), (317, 79, -72, -106), (330, 57, -70, -93), (337, 36, -69, -80), (340, 14, -68, -72),
]


def rim_at(rim, y):
    points = curve(rim, 200)
    order = np.argsort(points[:, 0])
    return np.interp(y, points[order, 0], points[order, 1], left=0, right=0)


def bowl(keys, rim, front, power=2.25):
    """Cut across, it is an oval that is just as wide as the rim of the skin where it meets it."""

    def field(x, y, z):
        h = y[0, :, 0]
        wide, middle, back = (smooth([(k[0], k[i]) for k in keys], h) for i in (1, 2, 3))
        ends = np.clip(np.minimum(h - keys[0][0], keys[-1][0] - h), 0, None)
        wide = np.maximum(wide * np.clip(ends / 3, 0, 1) ** 0.5, 0.5)
        opening = np.minimum(rim_at(rim, h) / wide, 0.985)
        reach = -middle / np.maximum(1 - opening**power, 0.03) ** (1 / power)
        reach = np.maximum(np.minimum(reach, along(front, h) - middle), 1)
        depth = np.where(z > middle[None, :, None], reach[None, :, None], np.maximum(middle - back, 1)[None, :, None])
        across = np.abs(x) / wide[None, :, None]
        deep = np.abs(z - middle[None, :, None]) / depth
        return ((across**power + deep**power) ** (1 / power) - 1) * np.minimum(wide[None, :, None], depth)

    field.box = (-112, keys[0][0], 112, keys[-1][0])
    return field


STEP = 2.5
body = Volume((-112, -2, 112, 342), (-186, 6), STEP)
# how far each of them comes to the front where it has no skin
body.add(bowl(LOWER, LOWER_RIM, [(0, -90), (8, -68), (22, -42), (42, -12), (55, 0), (56, 400), (226, 400)]))
body.add(bowl(UPPER, UPPER_RIM, [(60, -138), (96, -118), (138, -90), (159, -62), (188, -32), (205, -16), (225, -2), (226, 400), (306, 400), (307, 0), (318, -8), (330, -34), (340, -62)]), 2.5)
FRAME = 9  # the rim the skin is glued on, standing on the wood
z = body.axes[2][None, None, :]
body.values = np.maximum(body.values, z + FRAME - 1)
add("bowl", body.surface(9000))


def closed_rim(rim, inset=0.0):
    half = curve(rim, 44)
    shape = Polygon(np.vstack([half[:, ::-1], (half[1:-1, ::-1] * [-1, 1])[::-1]]))
    return shape.buffer(-inset) if inset else shape


for rim in (LOWER_RIM, UPPER_RIM):
    outside, inside = closed_rim(rim, 0.3), closed_rim(rim, 10.5)
    add("front", cut(outside.difference(inside), -FRAME, 0))
    points, faces, _ = triangles_of(inside.buffer(1))
    points, faces = finer(points, faces, 30)
    # the bridge presses the skin down a little
    sag = -1.0 - 1.6 * np.exp(-(((points[:, 0] / 34) ** 2) + ((points[:, 1] - 118) / 24) ** 2))
    v = np.c_[points, sag]
    normal = np.cross(v[faces[:, 1]] - v[faces[:, 0]], v[faces[:, 2]] - v[faces[:, 0]])
    faces = np.where(normal[:, 2:] < 0, faces[:, ::-1], faces)
    add("front", (v, np.tile([0.0, 0, 1], (len(v), 1)), faces))


# ---------- neck ----------
def bar(x0, x1, z0, z1, ys):
    """A straight piece, cut into lengths: its light is stored on its corners."""
    v = np.array([(x, y, z) for y in ys for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))], float)
    f = []
    for i in range(len(ys) - 1):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            f += [(a, b, b + 4), (a, b + 4, a + 4)]
    last = len(ys) * 4 - 4
    f += [(0, 2, 1), (0, 3, 2), (last, last + 1, last + 2), (last, last + 2, last + 3)]
    return closed(v, f)


NUT = 753
HALF = [(296, 17.6), (NUT, 16.2), (764, 16.2)]
BACK = [(312, 84), (325, 82), (331, 73), (342, 54), (359, 41), (376, 35), (400, 30.5), (470, 27.5), (600, 24.5), (764, 22)]
AROUND = np.linspace(0, np.pi, 17)


def neck_ring(y, more=0.0):
    half, deep = along(HALF, y) + more, along(BACK, y) - 4 + more
    c, s = np.cos(AROUND), np.sin(AROUND)
    return np.stack([half * np.sign(c) * np.abs(c) ** 0.8, np.full(len(c), y), -4 - deep * s**0.8], 1)


levels = np.r_[np.arange(312, 380, 6), np.linspace(380, 764, 14)]
v = np.array([neck_ring(y) for y in levels])
v[:, :, 0] = np.where(v[:, :, 1] < 330, v[:, :, 0] * 0.98, v[:, :, 0])
i, j = np.meshgrid(np.arange(len(levels) - 1), np.arange(len(AROUND)), indexing="ij")
n = len(AROUND)
a, b, c, d = i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j
faces = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
add("neck", closed(v.reshape(-1, 3), faces, 50))

steps = np.linspace(297, NUT, 9)
for side in (-1, 1):
    add("bone", bar(*sorted((side * 6.4, side * 17.4)), -4.2, 0.4, steps))
add("dark", bar(-6.4, 6.4, -4.2, 0.1, steps))
add("bone", bar(-16.6, 16.6, -2, 3.6, [NUT, NUT + 4]))

# gut, tied around the neck
FRETS = [727, 711, 694, 664, 648, 632, 606, 590, 576, 564, 550, 525, 514, 504, 484, 474, 466, 447, 431, 422, 413, 398, 386, 372, 360, 349, 338]
for y in FRETS:
    ring = neck_ring(y, 0.5)
    ring = np.vstack([ring, [(-17.6, y, 0.9), (0, y, 0.9), (17.6, y, 0.9)]])
    ring = ring[::-1]
    tube = [ring + (0, 1.0, 0), ring - (0, 1.0, 0)]
    out = ring + (ring - ring.mean(0)) / np.linalg.norm(ring - ring.mean(0), axis=1, keepdims=True) * 1.3
    v = np.vstack([tube[0], out, tube[1]])
    n = len(ring)
    j = np.arange(n)
    k = (j + 1) % n
    f = [np.stack(q, -1) for a, b in ((0, n), (n, 2 * n)) for q in ((a + j, b + j, b + k), (a + j, b + k, a + k))]
    add("gut", closed(v, np.concatenate(f), 80))

# ---------- pegbox ----------
def sideways(piece, x=0.0):
    """A plate that was cut in the plane (depth, height), turned to the side."""
    v, n, f = piece
    return v[:, [2, 1, 0]] + [x, 0, 0], n[:, [2, 1, 0]], f[:, ::-1]


side = Polygon([(-3, 764), (-83, 763), (-107, 796), (-109, 884), (-86, 911), (-24, 912), (-6, 924), (0, 922), (0, 764)])
hole = circle(13.5, (-56, 832), 24)
flower = [circle(2.2, (-56 + 21 * np.cos(t), 832 + 21 * np.sin(t)), 8) for t in np.arange(8) / 8 * 2 * np.pi]
for s in (-1, 1):
    add("side", sideways(cut(side.difference(hole), *sorted((s * 10, s * 19)))))
    add("dark", *(sideways(cut(dot, *sorted((s * 18.6, s * 19.25)))) for dot in flower))
    add("bone", bar(*sorted((s * 10.5, s * 18.6)), -0.5, 0.8, [764, 840, 922]))
# the slot for the strings is open to the front, the back is closed
floor = side.intersection(box(-120, 700, -80, 1000)).union(side.intersection(box(-120, 903, 10, 1000))).union(side.intersection(box(-120, 700, 10, 772)))
add("side", sideways(cut(floor.buffer(0), -10.2, 10.2)))

PEG = [
    (0, 78), (8, 77.5), (14, 75.5), (18, 71), (18.6, 66), (17, 61), (12.5, 57), (7.5, 53.5), (5.6, 51), (6.6, 48.5), (8.8, 45.5),
    (8.8, 43.5), (6.6, 41), (5.6, 37), (5, 28), (5, 17), (0, 17),
]
PEGS = [(-1, 891, -47), (-1, 850, -88), (-1, 805, -45), (1, 899, -64), (1, 844, -26), (1, 811, -84)]
for s, y, depth in PEGS:
    v, n, f = turned(PEG, 14, closed_profile=False, angle=42)
    v, n = v[:, [2, 1, 0]] * [s, 1, 1] + [0, y, depth], n[:, [2, 1, 0]] * [s, 1, 1]
    add("peg", (v, n, f[:, ::-1] if s > 0 else f))
    add("steel", swept([(-10, y, depth), (10, y, depth)], 4.2, 4.2, 8))  # the string on it

# ---------- bridge, strings ----------
BRIDGE = 118
arch = Polygon([
    (-27, 15), (-27, 11), (-23, 9), (-24, 4), (-26, -2), (-13, -2), (-14, 5), (-10, 8), (10, 8), (14, 5), (13, -2), (26, -2), (24, 4), (23, 9),
    (27, 11), (27, 15), (21, 16.5), (0, 16), (-21, 16.5),
])
v, n, f = cut(arch, -3.4, 3.4)
add("bone", (v[:, [0, 2, 1]] + [0, BRIDGE, 0], n[:, [0, 2, 1]], f[:, ::-1]))

skin = lambda x, y: float(body.front(np.array([[x, y]], float))[0])
low, high = (0, 20, skin(0, 20)), (0, 46, skin(0, 46))
holder = swept(np.array([low, high]) + [0, 0, 1], 15, 4, 6, up=(0, 0, 1), turn=np.pi / 6)
add("holder", holder)
# leather under the strings, where they cross the rim
add("leather", bar(-17, 17, -FRAME - 1, 1.0, [53.5, 67]))

STRINGS = [(-17, -10.6), (-12.5, -7.8), (-2.4, -1.6), (2.4, 1.6), (12.5, 7.8), (17, 10.6)]  # x at the bridge, at the nut
for k, (at_bridge, at_nut) in enumerate(STRINGS):
    s, y, depth = PEGS[k]
    line = [np.linspace((at_bridge, BRIDGE, 17), (at_nut, NUT + 2, 4.2), 9)]
    line = [[(at_bridge * 0.7, 44, skin(0, 44) + 5), (at_bridge * 0.9, 55, 2)], *line, [(at_nut * 0.7, y - 5, depth + 3)]]
    add("brass" if k in (2, 3) else "steel", swept(np.vstack(line), 0.62, 0.62, 4, up=(1, 0, 0), angle=80))

# ---------- stand ----------
LEAN = np.radians(11)  # the tar leans back on it
FLOOR = -118


def stands(points):
    """From the room into the space of the tar."""
    p = np.asarray(points, float)
    c, s = np.cos(LEAN), np.sin(LEAN)
    return np.stack([p[:, 0], c * p[:, 1] - s * p[:, 2], s * p[:, 1] + c * p[:, 2]], 1)


for s in (-1, 1):
    # a hook in front of the bowl, under it to the back and up to the yoke behind the waist
    hold = [(50, 58, 22), (52, 36, 10), (54, 14, -12), (54, -2, -50), (54, -13, -100), (54, -13, -165), (52, 8, -196), (46, 80, -199), (30, 150, -190), (0, 168, -186)]
    line = curve(np.array(hold) * [s, 1, 1], 34)
    add("black", swept(line, 4.2, 4.2, 8, up=(1, 0, 0)))
    add("rubber", swept(line[:9], 6.6, 6.6, 8, up=(1, 0, 0)))
    front = [(54 * s, -8, -62), (76 * s, FLOOR + 8, 42), (80 * s, FLOOR + 5, 62)]
    back = [(52 * s, 30, -198), (74 * s, FLOOR + 8, -262), (78 * s, FLOOR + 5, -282)]
    c, d = np.cos(LEAN), np.sin(LEAN)
    for leg in (front, back):
        top = np.array(leg[0], float)
        # the upper end sits on the frame (space of the tar), the feet stand on the floor (space of the room)
        feet = stands(np.array(leg[1:], float))
        path = curve(np.vstack([top, top + (feet[0] - top) * 0.5, feet]), 8)
        add("black", swept(path, 4.2, 4.2, 8, up=(1, 0, 0)))
        add("rubber", swept(path[-2:], 6, 6, 8, up=(1, 0, 0)))
add("rubber", swept(curve([(-40, 122, -194), (-30, 150, -190), (0, 168, -186), (30, 150, -190), (40, 122, -194)], 12), 7, 7, 8, up=(0, 0, 1)))

# ---------- picture ----------
# Left: the bowl, unrolled around its middle line (both halves come from one piece of wood that was
# split and opened like a book, so one half is enough). Right: the front as one sees it, below it the
# side of the pegbox. Underneath: the neck, and one patch of color for everything else.
SIZE = 512
BOWL = (0, 0, 352, 344)
FRONT = (356, 0, 156, 256)
SIDE = (356, 260, 112, 168)
NECK = (0, 348, 352, 80)
FRONT_AREA = (-84, 56, 168, 252)  # x, y, width, height in millimeters
SIDE_AREA = (-112, 760, 116, 168)
PATCHES = {  # color as on a screen, roughness, metalness
    "bone": ((198, 185, 158), 0.42, 0.0), "gut": ((158, 122, 74), 0.5, 0.0), "dark": ((44, 22, 16), 0.42, 0.0), "peg": ((82, 38, 22), 0.4, 0.0),
    "steel": ((206, 204, 198), 0.3, 1.0), "brass": ((214, 170, 92), 0.3, 1.0), "holder": ((58, 44, 34), 0.35, 0.6), "leather": ((92, 34, 22), 0.6, 0.0),
    "black": ((22, 22, 24), 0.42, 0.4), "rubber": ((26, 26, 27), 0.8, 0.0),
}
picture = np.zeros((SIZE, SIZE, 3))
shine = np.zeros((SIZE // 4, SIZE // 4, 3), np.uint8)
shine[..., 0] = 255


def polish(area, rough, metal=0.0):
    x, y, w, h = (int(np.ceil(k / 4)) for k in area)
    shine[y : y + h, x : x + w, 1:] = round(rough * 255), round(metal * 255)


clouds = [gaussian_filter(rng.standard_normal((64, 64, 64)), s, mode="wrap") for s in (2.2, 1.0)]
clouds = [c / c.std() for c in clouds]


def cloud(p, size, which=0):
    return map_coordinates(clouds[which], (p / size % 64).T, order=1, mode="wrap")


def wood(p, light=1.0):
    """What the wood looks like at any point inside a tree. p: millimeters."""
    p = np.asarray(p, float)
    bent = p + 11 * np.stack([cloud(p + k * 91, 26) for k in range(3)], 1) * [1, 0.4, 1]
    r = np.hypot(bent[:, 0] + 46 + 0.10 * bent[:, 1], bent[:, 2] - 46 + 0.16 * bent[:, 1])  # the heart of the tree
    ring = r / 5.2 + 0.4 * cloud(p, 40)
    t = ring % 1
    line = t**2 * np.clip((1 - t) / 0.16, 0, 1)  # slow growth to a dark line
    strong = 0.55 + 0.45 * np.sin(np.floor(ring) * 2.4)
    fiber = cloud(p * [1, 0.09, 1], 1.6, 1)
    warm = np.clip(0.5 + 0.23 * cloud(p, 62), 0, 1)[:, None]
    base = np.array([118, 50, 24]) * warm + np.array([84, 32, 17]) * (1 - warm)
    sap = np.clip((r - 150) / 26, 0, 1)[:, None] ** 1.5  # the light outer wood
    base = base * (1 - sap) + np.array([150, 78, 36]) * sap
    return base * light * (1 - 0.5 * (line * strong)[:, None]) * (1 + 0.055 * fiber[:, None])


def pixels(area):
    x, y, w, h = area
    j, i = np.mgrid[y : y + h, x : x + w]
    return i, j, (i - x + 0.5) / w, (j - y + 0.5) / h


def paint(area, colors, grow=2):
    x, y, w, h = area
    block = np.pad(np.clip(colors, 0, 255).reshape(h, w, 3), ((grow, grow), (grow, grow), (0, 0)), "edge")
    y0, x0 = max(y - grow, 0), max(x - grow, 0)
    block = block[y0 - (y - grow) :, x0 - (x - grow) :][: SIZE - y0, : SIZE - x0]
    picture[y0 : y0 + block.shape[0], x0 : x0 + block.shape[1]] = block


# the line around which the bowl is unrolled
MIDDLE = [(-5, -106), (60, -88), (120, -88), (200, -86), (280, -72), (345, -69)]
_, _, across, down = pixels(BOWL)
turn, height = across * np.pi, (1 - down) * 344
middle = smooth(MIDDLE, height)
far = np.zeros(turn.shape)
before = None
for r in range(0, 200, 2):  # the outermost point that is still wood
    p = np.stack([r * np.sin(turn), height, middle + r * np.cos(turn)], -1).reshape(-1, 3)
    now = body.at(p).reshape(turn.shape)
    if before is not None:
        far = np.where((before < 0) & (now >= 0), r - 2 * now / np.maximum(now - before, 1e-6), far)
    before = now
far = gaussian_filter(far, 2)
place = np.stack([far * np.sin(turn), height, middle + far * np.cos(turn)], -1).reshape(-1, 3)
paint(BOWL, wood(place, 0.84))
polish(BOWL, 0.25)


def bowl_uv(v):
    turn = np.arctan2(np.abs(v[:, 0]), v[:, 2] - smooth(MIDDLE, v[:, 1]))
    return np.stack([BOWL[0] + 0.5 + turn / np.pi * (BOWL[2] - 1), BOWL[1] + (1 - v[:, 1] / 344) * BOWL[3]], 1)


# the skins and the rims around them
_, _, across, down = pixels(FRONT)
x, y = FRONT_AREA[0] + across * FRONT_AREA[2], FRONT_AREA[1] + (1 - down) * FRONT_AREA[3]
p = np.stack([x, y, 0 * x], -1).reshape(-1, 3)
inside = np.maximum(*(depth_in(np.array(closed_rim(rim).exterior.coords)[:-1], x, y) for rim in (LOWER_RIM, UPPER_RIM)))
mottle = (0.6 * cloud(p, 9) + 0.5 * cloud(p + 300, 3.4)).reshape(x.shape)
worn = np.clip(mottle - 1.1, 0, 1) * np.exp(-(((np.abs(x) - 38) / 26) ** 2) - ((y - 128) / 40) ** 2)
skin_color = np.array([104, 98, 88]) * (1 + 0.075 * mottle + 0.5 * worn)[..., None]
skin_color *= (0.72 + 0.28 * np.clip((inside - 10.5) / 14, 0, 1))[..., None]  # it gets thicker, and darker, at the glue
rim_color = np.array([180, 130, 70]) * (1 + 0.07 * cloud(p * [1, 1, 1], 2.0, 1) + 0.09 * cloud(p, 7)).reshape(x.shape)[..., None]
line = np.exp(-(((inside - 1.6) / 0.9) ** 2))[..., None]
rim_color = rim_color * (1 - 0.62 * line)
on_rim = np.clip(11 - inside, 0, 1)[..., None]
paint(FRONT, rim_color * on_rim + skin_color * (1 - on_rim))
polish(FRONT, 0.46)

_, _, across, down = pixels(SIDE)
p = np.stack([0 * across + 30, SIDE_AREA[1] + (1 - down) * SIDE_AREA[3], SIDE_AREA[0] + across * SIDE_AREA[2]], -1).reshape(-1, 3)
paint(SIDE, wood(p + [40, 0, 30], 0.8))
polish(SIDE, 0.34)

_, _, across, down = pixels(NECK)
p = np.stack([17 * np.cos(down * np.pi), 310 + across * 456, -12 - 14 * np.sin(down * np.pi)], -1).reshape(-1, 3)
paint(NECK, wood(p * [1, 0.35, 1] + [30, 40, 10], 0.85))
polish(NECK, 0.32)

patch = {}
for k, (name, (color, rough, metal)) in enumerate(PATCHES.items()):
    area = (k * 48, 440, 48, 72)
    paint(area, np.tile(np.array(color, float), (48 * 72, 1)), 0)
    polish(area, rough, metal)
    patch[name] = (area[0] + 24, area[1] + 36)

flat = lambda v, area, real, a, b: np.stack(
    [area[0] + (v[:, a] - real[0]) / real[2] * area[2], area[1] + (1 - (v[:, b] - real[1]) / real[3]) * area[3]], 1
)
UV = {
    "bowl": bowl_uv,
    "front": lambda v: flat(v, FRONT, FRONT_AREA, 0, 1),
    "side": lambda v: flat(v, SIDE, SIDE_AREA, 2, 1),
    "neck": lambda v: np.stack([NECK[0] + (v[:, 1] - 310) / 456 * NECK[2], NECK[1] + np.arctan2(np.clip(-v[:, 2] - 4, 0, None), v[:, 0]) / np.pi * NECK[3]], 1),
}

v, n, f, uv, start = [], [], [], [], 0
for material, pieces in parts.items():
    a, b, c = joined(pieces)
    print(f"{material:8s} {len(a):6d} points {len(c):6d} triangles")
    places = UV[material](a) if material in UV else np.tile(patch[material], (len(a), 1))
    v.append(a), n.append(b), f.append(c + start), uv.append(places / SIZE)
    start += len(a)
v, n, f, uv = map(np.vstack, (v, n, f, uv))
print("all", len(v), "points", len(f), "triangles")
solid.write(f"{work}/tar.glb", "tar", v, n, f, uv, np.clip(picture, 0, 255).astype(np.uint8), shine)
