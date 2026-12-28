"""
The shape of the bicycle, a white endurance race bike with disc brakes.

Every outline below was read off a side view of the real thing, in points of that picture:
x to the front, y down, the rear axle at REAR. mm() makes real millimeters of it, seen from the
right: x to the front, y up, z to the right (the side of the chain), the rear axle in the middle.

Usage: python shape.py <work dir> <font.woff2>
Writes bicycle.glb, which step 1 of the light bake (scripts/lighting) puts into the house.
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

import solid
from solid import Volume, circle, closed, curve, cut, finer, flipped, joined, limb, mirrored, pillow, rod, swept, triangles_of, turned

work, font_file = sys.argv[1:]
REAR = np.array([597, 676])
SCALE = 1.2634  # millimeters in a point: a 700 x 32 tyre is 690 mm high
FRONT = (1400, 676)
CRANK = (927.5, 743)

parts = {}


def add(material, *pieces):
    parts.setdefault(material, []).extend(pieces)


def both(material, *pieces):
    add(material, *pieces, *(flipped(piece) for piece in pieces))


def mm(points):
    p = np.asarray(points, float)
    q = p.copy()
    q[..., 0] = (p[..., 0] - REAR[0]) * SCALE
    q[..., 1] = (REAR[1] - p[..., 1]) * SCALE
    return q


axle, crank = mm(FRONT), mm(CRANK)

# ---------- frame ----------
# the thin line between fork and frame
JOINT = [(1320, 386), (1297, 395.3), (1288, 398.6), (1262, 408), (1251, 412.5), (1246.6, 417.5), (1245, 426), (1242, 429), (1236, 445), (1236, 720), (1450, 720), (1450, 386)]
# around the whole front triangle, from the seat clockwise
AROUND = [
    (805, 364), (837, 352), (850, 349), (880, 341), (900, 337.5), (920, 332.5), (960, 325.5), (1000, 319.5), (1033, 314),
    (1080, 310), (1133, 307.3), (1183, 305), (1207, 303), (1230, 296), (1258, 287), (1270, 311), (1280, 335), (1290, 370),
    (1300, 404), (1291, 409), (1264, 417), (1253, 422), (1248, 426), (1243, 428.5), (1230, 437), (1215, 452), (1200, 469),
    (1180, 494), (1150, 533), (1120, 571), (1090, 608), (1060, 645), (1035, 675), (1020, 695), (1010, 716), (990, 738),
    (965, 757), (940, 767), (915, 768), (893, 764), (880, 750), (880, 730), (896, 712), (905, 695), (904, 660), (893, 630),
    (880, 597), (866, 562), (846, 505), (830, 452), (820, 420), (809, 382),
]
INSIDE = [
    (853, 384), (857, 377), (866, 372), (880, 368.5), (900, 364), (940, 355), (980, 346), (1010, 339.7), (1040, 336.3),
    (1080, 335.5), (1133, 337), (1175, 338), (1190, 339), (1200, 343), (1209, 355), (1216, 367), (1216, 375), (1210, 384),
    (1195, 403), (1180, 420), (1160, 441), (1140, 464), (1127, 487), (1113, 508), (1090, 538), (1060, 573), (1030, 608),
    (1000, 647), (988, 664), (980, 669.5), (965, 671.5), (950, 670), (941, 665), (936, 654), (923, 617), (912, 583),
    (903, 555), (893, 527), (878, 487), (868, 450), (862, 430), (853, 392),
]
# where, how far the rounding reaches in, half the width seen from the front
WIDTH = [
    (825, 370, 17, 15), (845, 430, 20, 14.5), (868, 510, 20, 15), (893, 590, 20, 17), (915, 660, 19, 24),
    (880, 355, 13, 14), (960, 338, 14, 17), (1060, 323, 14, 18.5), (1150, 321, 14, 20),
    (1235, 320, 23, 23), (1255, 365, 22, 24), (1272, 400, 20, 30), (1235, 415, 22, 27), (1200, 440, 24, 24), (1130, 525, 25, 25), (1060, 615, 25, 28),
    (1000, 690, 24, 33), (930, 740, 20, 35),
]
frame = Volume((mm((570, 0))[0], mm((0, 775))[1], mm((1302, 0))[0], mm((0, 280))[1]), 80, 1.7)
frame.add(pillow(mm(AROUND), np.c_[mm(np.array(WIDTH)[:, :2]), np.array(WIDTH)[:, 2:]], holes=[mm(INSIDE)], power=2.5))
STAYS = [
    # seat stay, x y z high thick
    [(596, 668, 69, 9, 5), (608, 654, 68.5, 9, 5.5), (625, 633, 66, 8.6, 6.5), (662, 599, 58, 8, 7), (705, 559, 48, 8, 7), (750, 519, 38, 8.4, 7), (786, 488, 29, 8.6, 7.5)],
    # it splits: up to the seat tube and straight on to it
    [(772, 499, 32, 8, 7), (790, 484, 28, 7.4, 7), (812, 468, 20, 7.2, 7), (836, 453, 10, 9, 8), (850, 446, 3, 11, 9)],
    [(772, 499, 32, 7, 7), (792, 495.5, 28, 5.8, 7.5), (820, 495, 22, 5.8, 8), (848, 494, 12, 7, 9), (862, 493, 4, 9, 10)],
    # chain stay
    [(604, 684, 69, 11, 5), (622, 687.5, 68, 13, 6), (650, 693, 65, 14.5, 8), (700, 704.5, 56, 18, 9), (760, 716, 45, 20, 9), (820, 728, 36, 21.5, 9), (862, 737, 30, 23, 9), (905, 744, 22, 25, 14)],
]
for stay in STAYS:
    one = limb([(*mm(p[:2]), *p[2:]) for p in stay])
    frame.add(one, soft=9).add(mirrored(one), soft=9)
END = [(579, 671), (603, 645), (622, 637), (609, 661), (612, 671), (640, 680), (640, 701), (608, 696), (601, 683), (592, 674)]
end = pillow(mm(END), (6, 6), z=68.5, power=2.2)
frame.add(end, soft=6).add(mirrored(end), soft=6)
frame.cut(mm(JOINT), 0.6)
add("paint", frame.surface(13000))
add("paint", closed(*turned([(12, -37), (23.5, -37), (24.5, -36), (24.5, 36), (23.5, 37), (12, 37)], 40, crank)[::2]))

# ---------- fork ----------
fork = Volume((mm((1238, 0))[0], mm((0, 700))[1], mm((1428, 0))[0], mm((0, 385))[1]), 74, 1.6)
CROWN = [(1300, 384), (1258, 398), (1238, 408), (1238, 426), (1247, 428), (1257, 436.5), (1268, 431), (1283, 423), (1301, 416.5), (1306, 416), (1303, 400)]
fork.add(pillow(mm(CROWN), (15, 30), power=2.6, corners=1))
BLADE = [
    (1296, 385), (1250, 401), (1238, 410), (1240, 424), (1247.5, 429), (1257, 443), (1267, 461), (1282, 492), (1300, 522), (1320, 548.5),
    (1338, 573), (1352, 594), (1367, 621), (1381, 647), (1386.5, 662), (1387, 668), (1380, 673), (1378.5, 680), (1382, 687), (1390, 693),
    (1402, 694.5), (1414, 692), (1420.5, 684), (1421, 670), (1418, 656), (1411, 638), (1399, 615), (1380, 580), (1360, 547), (1340, 516),
    (1323, 479), (1307, 433), (1299, 402),
]
BLADE_WIDTH = [
    (1268, 402, 14, 9, 19), (1276, 420, 14, 9, 25), (1287, 444, 13, 9, 29.5), (1303, 485, 13, 9, 33), (1330, 530, 12, 8.5, 38.5),
    (1358, 572, 11, 8, 45), (1383, 615, 10, 7.5, 51), (1398, 650, 9, 7, 55), (1400, 678, 9, 7, 57.5),
]
blade = pillow(solid.calmed(mm(BLADE), 11), np.c_[mm(np.array(BLADE_WIDTH)[:, :2]), np.array(BLADE_WIDTH)[:, 2:]], blur=40, power=2.3, corners=0)
fork.add(blade, soft=9).add(mirrored(blade), soft=9).cut(mm(JOINT), 1.0, keep=True)
add("paint", fork.surface(7000))

# ---------- seat post, saddle ----------
POST = [
    (737, 214), (742, 209), (757, 210), (773, 208), (783, 219), (797, 240), (808, 262), (819, 290), (828, 322), (837, 352),
    (843, 374), (811, 384), (806, 364), (803, 345), (795, 315), (786, 285), (778, 267), (768, 252), (755, 239), (743, 227),
]
post = Volume((*mm((735, 386)), *mm((845, 206))), 18, 1.6)
post.add(pillow(mm(POST), (15, 11.5), power=2.3))
add("paint", post.surface(1300))
add("gloss", cut(affinity.rotate(box(-3.2, -11, 3.2, 11), 16, origin=(0, 0)).buffer(0.6), -4, 4))
v, n, f = parts["gloss"].pop()
add("gloss", (v + [*mm((807, 376)), 0], n, f))  # the wedge that holds the post
for at in ((742.5, 217), (769, 217)):
    add("steel", rod((*mm(at), -14.5), (*mm(at), 14.5), 4.2, 14))
add("dark", swept(np.array([(*mm((734, 206.5)), 0), (*mm((781, 203)), 0)]), [27, 27], [4, 4], 10))


def saddle():
    """Loops from the tail to the nose: a dome on top, a hollow with a soft edge below."""
    line = np.array([  # x, height on top, height of the edge, half width, how much the wings hang
        (659, 161.5, 163.5, 30, 0), (663, 160.4, 168, 52, 0), (672, 160.4, 177, 66, 2), (690, 163, 188, 73, 3), (712, 166.4, 195.5, 70, 2),
        (735, 168.2, 193.5, 55, 1), (760, 168.8, 188, 38, 0), (785, 168.6, 184.5, 27, 0), (815, 169, 184, 22, 0), (840, 171, 187, 20.5, 0),
        (855, 174.5, 187, 17, 0), (860, 178, 182, 9, 0),
    ], float)
    rows = 34
    x = np.interp(np.linspace(0, 1, rows) ** 0.9, np.linspace(0, 1, len(line)), line[:, 0])
    top, edge, wide, hang = (np.interp(x, line[:, 0], line[:, k]) for k in range(1, 5))
    loops = []
    for i in range(rows):
        t = np.linspace(-1, 1, 25)
        z = wide[i] * np.sin(t * np.pi / 2)
        u = np.abs(z) / wide[i]
        channel = 6.5 * np.exp(-((z / 9) ** 2)) * np.clip((x[i] - 664) / 30, 0, 1) * np.clip((850 - x[i]) / 40, 0, 1)
        y = mm((0, top[i]))[1] - (edge[i] - top[i]) * SCALE * u**3.4 - hang[i] * 0.4 * u**4 - channel
        low = mm((0, edge[i]))[1] - hang[i] * 0.4 * u**4 - 1.5
        under = np.minimum(low + 7 * (1 - u**3), y - 3)
        loops.append(np.r_[np.c_[y, z], np.c_[under, z * 0.93][::-1][1:-1]])
    loops = np.array(loops)
    count = loops.shape[1]
    v = np.concatenate([np.repeat(mm(np.c_[x, x])[:, :1], count, 1)[..., None], loops], 2).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(rows - 1), np.arange(count), indexing="ij")
    a, b, c, d = i * count + j, i * count + (j + 1) % count, (i + 1) * count + (j + 1) % count, (i + 1) * count + j
    f = [np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)]
    for start in (0, (rows - 1) * count):
        v = np.vstack([v, v[start : start + count].mean(0)])
        k = np.arange(count) + start
        ring = np.stack([np.full(count, len(v) - 1), k, np.roll(k, -1)], -1)
        f.append(ring if start else ring[:, ::-1])
    return closed(v, np.concatenate(f), 60)


add("satin", saddle())
RAIL = [(672, 172, 14), (690, 186, 18), (712, 200, 21), (725, 203.5, 22), (758, 202.5, 22), (786, 201, 22), (799, 196, 20), (820, 187, 15), (846, 181.5, 9)]
rail = curve([(*mm(p[:2]), p[2]) for p in RAIL], 26)
both("gloss", swept(rail, 3.6, 4.4, 8))
both("steel", rod((*mm((742, 197)), 15), (*mm((742, 209)), 15), 3, 8), rod((*mm((768, 194)), 15), (*mm((768, 208)), 15), 3, 8))
both("dark", cut(Polygon(mm([(733, 197.5), (778, 195), (779, 199), (734, 201.5)])), 13, 28))

# ---------- cockpit ----------
stem = Volume((*mm((1184, 308)), *mm((1345, 226))), 62, 1.8)
STEM = [(1180, 266), (1212, 255.5), (1230, 250), (1260, 243), (1290, 237.5), (1312, 236.5), (1322, 243), (1321, 254), (1312, 262), (1290, 268.5), (1254, 276.5), (1257.5, 286), (1232, 295), (1208, 303), (1196, 307)]
stem.add(pillow(mm(STEM), np.c_[mm([(1210, 285), (1235, 262), (1275, 254), (1315, 248)]), [12, 12, 11, 10], [22, 21, 19, 22]], blur=26, power=2.6))
TOPS = [(1300, 250, 0, 13, 13), (1303, 249.5, 30, 12, 11), (1306, 248.5, 62, 12, 9)]
arm = lambda x, y, z: ((np.abs((x - mm((1307 + 0, 0))[0] - 0.02 * np.abs(z)) / 19) ** 2.3 + np.abs((y - mm((0, 248.5))[1]) / 8.5) ** 2.3) ** (1 / 2.3) - 1) * 8.5
arm.box = (*mm((1285, 262)), *mm((1330, 236)))
stem.add(arm, soft=14).cut(mm([(1194, 200), (1194, 262), (1208, 303.5), (1208, 330), (1400, 330), (1400, 200)]), keep=True)
add("satin", stem.surface(3600))

BAR = [(1307, 248.5, 60), (1309, 247.5, 105), (1312, 246, 150), (1319, 244.5, 180), (1334, 243.5, 198), (1352, 245.5, 205), (1370, 253, 207), (1383, 268, 208), (1388, 288, 209), (1384, 309, 210), (1370, 327, 212), (1349, 339, 214), (1322, 346, 216), (1296, 348.7, 217), (1277, 349, 217)]
bar = curve([(*mm(p[:2]), p[2]) for p in BAR], 220)
along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(bar, axis=0), axis=1))]
TAPE = 21.0  # one turn of the tape covers this much, its edge stands up a little
turns = np.arange(0, along[-1], TAPE)
at = np.sort(np.r_[turns + 0.01, turns + TAPE * 0.55, np.minimum(turns + TAPE - 0.9, along[-1])])
at = at[(at < along[-1] - 0.5)]
at = np.r_[at, along[-1]]
path = np.stack([np.interp(at, along, bar[:, k]) for k in range(3)], 1)
thick = 14.6 + 1.3 * ((at % TAPE) / TAPE) ** 0.7
flat = np.interp(at, [0, 110, 190], [1.32, 1.18, 1.0])
both("tape", swept(path, thick * flat, thick / flat**0.8, 12, angle=42))
end_at, back = path[-1], (path[-1] - path[-2]) / np.linalg.norm(path[-1] - path[-2])
both("gloss", swept(np.stack([end_at + back * k for k in (0, 3, 5)]), [15.4, 14, 8], [15.4, 14, 8], 14))

HOOD = [(1361, 233), (1378, 231), (1397, 228), (1413, 222.5), (1421, 212), (1426, 200), (1437, 194), (1449, 196.5), (1461, 206), (1462, 211), (1455, 221), (1444, 236), (1437, 243), (1423, 254), (1405, 261), (1392, 264), (1381, 258), (1368, 246)]
hood = Volume((*mm((1355, 268)), *mm((1468, 190))), (184, 226), 1.6)
hood.add(pillow(mm(HOOD), np.c_[mm([(1375, 242), (1405, 244), (1430, 225), (1448, 205)]), [15, 15, 14, 11], [16, 16.5, 15, 12]], z=205, blur=22, power=2.3))
both("rubber", hood.surface(1500))
LEVER = [(1450, 217), (1457, 211.5), (1462, 215), (1465, 235), (1466, 258), (1463.5, 283), (1459.5, 305), (1460, 313), (1465, 326), (1463.5, 333), (1458, 330), (1452, 318), (1450, 308), (1454, 285), (1456.5, 262), (1454, 245), (1447, 238), (1443, 233)]
lever = Volume((*mm((1440, 336)), *mm((1470, 208))), (192, 218), 1.4)
lever.add(pillow(mm(LEVER), np.c_[mm([(1455, 225), (1461, 260), (1457, 305), (1461, 326)]), [5, 4.5, 4, 3.5], [9, 8, 6, 5]], z=205, blur=20, corners=1))
both("gloss", lever.surface(900))
PADDLE = [(1438.5, 282), (1447, 276), (1455, 266), (1454, 290), (1451, 308), (1447, 314.5), (1438, 309)]
both("satin", cut(Polygon(mm(PADDLE)).buffer(2, join_style="round").buffer(-1), 200, 204.5))


# ---------- wheels ----------
def wave(turn, r):  # the edge of the rim runs up and down between the spokes
    return r + 4.6 * np.cos(turn * 12) * np.clip((302 - r) / 24, 0, 1)


TYRE = [(312, 12.8), (316, 14.8), (321, 16), (327, 16.1), (333, 14.4), (338.5, 11), (342.7, 6.6), (345, 0)]
RIM = [(317, 12.4), (316.6, 14.2), (312, 15), (303, 15), (294, 14.2), (285, 11.8), (277, 8), (272.5, 4), (271, 0)]
SPOKES = 24


def wheel(middle, flanges, disc_side=-1):
    whole = lambda half: [*half, *((r, -z) for r, z in half[::-1] if z)]
    add("rubber", turned([*whole(TYRE), (309, -10), (309, 10)], 96, middle, angle=50))
    # the shoulder of a tyre is brighter: a thin line where it leaves the rim
    add("rim", turned([*whole(RIM), (311, -10), (311, 10)], 120, middle, wave, angle=50))
    for i in range(SPOKES):
        z, r = flanges[i % 2]
        lean = (1 if (i // 2) % 2 else -1) * np.radians(62)
        out = (i + 0.5) / SPOKES * 2 * np.pi
        a = np.array([middle[0] + r * np.cos(out + lean), middle[1] + r * np.sin(out + lean), z])
        edge = 271 + 4.6 * np.cos(out * 12) + 2
        b = np.array([middle[0] + edge * np.cos(out), middle[1] + edge * np.sin(out), np.sign(z) * 2.0])
        way = (b - a) / np.linalg.norm(b - a)
        add("satin", swept(np.linspace(a, b - way * 14, 4), 1.7, 0.85, 4, (0, 0, 1), turn=np.pi / 4))
        add("satin", swept(np.stack([b - way * 15, b]), 2.0, 2.0, 5, (0, 0, 1)))
    valve = np.radians(-90)
    a = np.array([middle[0] + 282 * np.cos(valve), middle[1] + 282 * np.sin(valve), 0])
    add("steel", rod(a, a + [0, 40, 0], 2.6, 6), rod(a + [0, 40, 0], a + [0, 45, 0], 1.6, 6))


wheel((0, 0), [(33 * -1, 24), (18, 24)])
wheel(axle, [(-30, 24), (36, 21)])
add("gloss", turned([(6, -58), (12, -58), (13, -44), (13, -40), (26, -36), (27, -33), (26, -30), (13, -26), (12, 6), (13, 12), (26, 15), (27, 18), (26, 20), (14, 23), (14, 62), (6, 62)], 28, (0, 0)))
add("gloss", turned([(6, -49), (11, -49), (13, -38), (26, -33), (27, -30), (26, -27), (12, -22), (11, 26), (13, 31), (23, 34), (24, 36.5), (23, 39), (12, 42), (11, 49), (6, 49)], 28, axle))

# discs
def disc(middle, z):
    ring = circle(80, steps=96).difference(circle(64.5, steps=72))
    slots = [affinity.rotate(LineString([(68.5, -1.6), (76, 3.4)]).buffer(1.9, 3), k * 15 + (7.5 if row else 0), origin=(0, 0)) for k in range(24) for row in (0,)]
    waves = [affinity.rotate(Point(63.2, 0).buffer(4.6, 4), k * 30 + 15, origin=(0, 0)) for k in range(12)]
    flat = affinity.translate(ring.difference(unary_union(slots + waves)), *middle)
    add("steel", cut(flat, z - 0.9, z + 0.9))
    arm = Polygon([(17, -11), (34, -9), (49, -14), (60, -11.5), (67, -8), (67, 2), (57, 3), (44, 0), (34, 10), (17, 12)]).buffer(2).buffer(-1)
    star = unary_union([affinity.rotate(arm, k * 60, origin=(0, 0)) for k in range(6)] + [circle(23)]).difference(circle(12))
    add("satin", cut(affinity.translate(star, *middle), z - 1.8, z + 1.8))
    for k in range(6):
        t = np.radians(k * 60 - 4)
        p = np.array([middle[0] + 64 * np.cos(t), middle[1] + 64 * np.sin(t)])
        add("steel", rod((*p, z - 2.6), (*p, z + 2.6), 2.6, 8))
    add("dark", turned([(8, z - 6), (19, z - 6), (19, z - 1.6), (8, z - 1.6)], 24, middle))


disc((0, 0), -49)
disc(axle, -42)


def caliper(outline, piston, z):
    lump = Volume((*Polygon(mm(outline)).bounds,), (z - 18, z + 18), 1.6)
    lump.add(pillow(mm(outline), (7, 15), z=z, power=3))
    add("grey", lump.surface(700))
    add("satin", rod((*mm(piston), z - 16.6), (*mm(piston), z + 16.6), 9.5, 18))
    add("gloss", *(rod((*mm(p), z - 15.6), (*mm(p), z + 15.6), 3.2, 8) for p in (outline[1], outline[5])))


caliper([(1322, 653), (1326, 637), (1337, 621), (1352, 612), (1360, 618), (1362, 640), (1360, 660), (1346, 664), (1331, 662)], (1346, 643), -43)
caliper([(646, 668), (645, 652), (651, 638), (660, 636), (669, 648), (672, 668), (668, 681), (656, 683)], (657, 660), -50)

# axles
add("satin", rod((0, 0, 60), (0, 0, 75.5), 9, 20), rod((0, 0, -75), (0, 0, -62), 8, 20))
add("satin", rod((*axle, 52), (*axle, 64.5), 7, 20), rod((*axle, -64.5), (*axle, -52), 7, 20))

# ---------- what moves it ----------
PITCH = 12.7


def gear_radius(teeth):
    return PITCH / (2 * np.sin(np.pi / teeth))


def gear(teeth, tall=1.0, turn=0.0):
    r = gear_radius(teeth)
    step = 2 * np.pi / teeth
    points = []
    for k in range(teeth):
        for part, far in ((-0.27, r - 3.7), (0.27, r - 3.7), (0.40, r + 0.4), (0.465, r + 3.4 * tall), (0.535, r + 3.4 * tall), (0.60, r + 0.4)):
            t = (k + part) * step + turn
            points.append((far * np.cos(t), far * np.sin(t)))
    return Polygon(points)


COGS = [33, 28, 24, 21, 19, 17, 15, 14, 13, 12, 11, 10]
INNER, OUTER = 24.5, 61.5
for k, teeth in enumerate(COGS):
    z = INNER + (OUTER - INNER) * k / (len(COGS) - 1)
    hole = gear_radius(COGS[min(k + 2, len(COGS) - 1)]) - 7
    shape = gear(teeth, 0.9, k * 0.4).difference(circle(max(hole, 14), steps=36))
    if k < 4:  # the big ones are light: windows between their arms
        r = gear_radius(teeth)
        windows = [affinity.rotate(Point((hole + r) / 2 - 1, 0).buffer((r - hole) / 2 - 6.4, 4), a, origin=(0, 0)) for a in range(0, 360, 24)]
        shape = shape.difference(unary_union(windows))
    add("chain" if k > 1 else "steel", cut(shape, z - 0.9, z + 0.9, 30))
add("dark", turned([(13, 23), (22, 23), (22, 50), (17, 63), (13, 63)], 28))
add("steel", turned([(9, 62), (17.5, 62), (17.5, 65.5), (15, 66.5), (9, 66.5)], 28))

BIG, SMALL = 48, 35
rings = lambda shape: affinity.translate(shape, *crank)
holes = [affinity.rotate(affinity.scale(Point(70, 0).buffer(1, 5), 5.2, 7.4, origin=(70, 0)), a, origin=(0, 0)) for a in range(0, 360, 20)]
small_holes = [affinity.rotate(Point(80.5, 0).buffer(3.4, 4), a + 10, origin=(0, 0)) for a in range(0, 360, 20)]
add("gloss", cut(rings(circle(88, steps=96).difference(unary_union([circle(44), *holes, *small_holes]))), 45.6, 48.2))
add("steel", cut(rings(gear(BIG).difference(circle(86.5, steps=96))), 46.2, 48.8, 30))
legs = []
for a in (35, 111, 213, 288):  # four pairs, all of them pass beside the middle
    for off in (31, 48.5):
        reach = np.sqrt(91**2 - off**2)
        legs.append(affinity.rotate(box(0 if off > 43 else np.sqrt(44**2 - off**2), off - 3.2, reach, off + 3.2), a, origin=(0, 0)))
star = unary_union([*legs, circle(92.5, steps=96).difference(circle(86.8, steps=96)), circle(47.5, steps=64)]).difference(circle(43, steps=64))
add("grey", cut(rings(star.buffer(1.2, 3).buffer(-1.2, 3)), 48.2, 50.6))
add("grey", cut(rings(gear(SMALL, turn=0.05).difference(circle(58, steps=64))), 38.6, 40.8, 30))
small_holes = [affinity.rotate(Point(51, 0).buffer(4.8, 4), a, origin=(0, 0)) for a in range(0, 360, 20)]
add("gloss", cut(rings(circle(59, steps=64).difference(unary_union([circle(40), *small_holes]))), 38.9, 40.5))
add("satin", turned([(10, 40), (45.5, 40), (45.8, 52), (44, 56.5), (39, 58.6), (28, 59.4), (10, 59.4)], 64, crank))

END_OF_ARM = np.array(mm((1067.5, 719.5)))
way = END_OF_ARM - crank
length = np.linalg.norm(way)


def crank_arm(side):
    """side 1: the right one, it points to the front. The left one points back."""
    out = np.array([length, 0])
    outline = [(-23, 0), (-20, 13), (-10, 21.5), (4, 23.5), (22, 22), (60, 18.8), (length - 24, 16.4), (length, 16), (length + 11.5, 11), (length + 16, 0)]
    outline = np.array(outline + [(x, -y) for x, y in outline[-2:0:-1]])
    arm = Volume((-26, -26, length + 20, 26), (56, 84), 1.6)
    keys = [(0, 0, 9, 8.5), (60, 0, 9, 7.6), (length, 0, 7, 6.4)]
    # bends away from the frame on its way to the pedal
    lean = lambda x: 66 + 7.5 * np.clip(x / length, 0, 1) ** 1.3
    base = pillow(outline, keys, holes=[], blur=40, power=2.5, corners=2)
    field = lambda x, y, z: base(x, y, z - lean(x))
    field.box = base.box
    arm.add(field)
    v, n, f = arm.surface(1300)
    cos, sin = way / length * side
    turn = lambda p: np.stack([p[:, 0] * cos - p[:, 1] * sin, p[:, 0] * sin + p[:, 1] * cos, p[:, 2]], 1)
    v, n = turn(v), turn(n)
    v[:, :2] += crank
    piece = (v, n, f)
    if side < 0:  # the other side of the frame: turned around the crank, not mirrored
        v, n = v * [1, 1, -1], n * [1, 1, -1]
        piece = (v, n, f[:, ::-1])
    add("gloss", piece)
    end = crank + way * side
    s = side
    add("steel", turned([(7, 66), (10.4, 66), (10.4, 80.6), (7, 80.6)] if s > 0 else [(7, -80.6), (10.4, -80.6), (10.4, -66), (7, -66)], 24, end))
    add("steel", turned(sorted_ring(9, 14.5, 75 * s, 76 * s), 28, crank))
    add("gloss", rod((*crank, 74 * s), (*crank, 75.6 * s), 9.2, 6))
    # clipless pedals
    add("steel", rod((*end, 74 * s), (*end, 92 * s), 5, 10))
    PEDAL = [(-34, 2), (-20, 9), (8, 10), (30, 5), (42, -2), (40, -7), (22, -9), (-8, -9), (-24, -7), (-36, -4)]
    pedal = Volume((-40, -13, 46, 13), (96, 156) if s > 0 else (-156, -96), 2)
    pedal.add(pillow(PEDAL, (6, 26), z=126 * s, power=4))
    v, n, f = pedal.surface(800)
    add("satin", (v + [*end, 0], n, f))
    add("steel", closed(np.array([(x, y, z) for x in (-16, 14) for y in (9.4, 10.4) for z in (110 * s, 142 * s)]) + [*end, 0], BOX))


def sorted_ring(r0, r1, z0, z1):
    z0, z1 = sorted((z0, z1))
    return [(r0, z0), (r1, z0), (r1, z1), (r0, z1)]


BOX = np.array([(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)])
crank_arm(1)
crank_arm(-1)


# ---------- gears ----------
def lump(material, outline, z, half, reach=5, triangles=500, power=2.8, holes=(), corners=1, step=1.5):
    shape = mm(outline)
    volume = Volume((*shape.min(0), *shape.max(0)), (z - half, z + half), step)
    volume.add(pillow(shape, (reach, half), z=z, power=power, holes=[mm(hole) for hole in holes], corners=corners))
    add(material, volume.surface(triangles))


GUIDE, LOWER = mm((606, 747)), mm((598, 797))
lump("satin", [(577, 670), (590, 670), (599, 677), (603, 687), (607, 696), (597, 700), (583, 698), (577, 690)], 76, 5, 4, 500)
lump("satin", [(525.5, 717), (531, 712), (557, 710), (561, 728), (559, 745), (540, 748), (526, 745)], 84, 17, 6, 700)
lump("gloss", [(556, 718), (572, 710), (588, 711), (604, 717), (618, 728), (622, 742), (616, 751), (596, 753), (572, 750), (556, 744)], 78, 15, 13, 900, power=2.2, corners=2)
lump("satin", [(562, 742), (590, 744), (592, 756), (568, 757)], 82, 10, 4, 300)
lump("steel", [(556, 707), (578, 699), (585, 700), (585, 709), (577, 712), (565, 716), (559, 730), (556, 745), (552, 758), (545, 757), (547, 742), (552, 724)], 98, 4, 3, 600)
lump("steel", [(560, 734), (567, 728), (580, 727), (592, 728), (592, 734), (578, 735), (565, 741)], 95, 3.5, 3, 300)
add("steel", rod((*mm((578.5, 704.5)), 78), (*mm((578.5, 704.5)), 103), 7, 14))
CAGE = [(600, 748), (607, 743), (617, 745), (622, 752), (621, 772), (613, 798), (606, 816), (592, 820), (566, 811), (561, 804), (568, 800), (584, 800), (592, 806), (601, 792), (606, 772)]
add("satin", cut(Polygon(mm(CAGE)).buffer(1.5, 3), 66.5, 68.5), cut(Polygon(mm(CAGE)).buffer(1.5, 3), 52.5, 54.5))
for middle, teeth in ((GUIDE, 12), (LOWER, 14)):
    spokes = [affinity.rotate(box(6, -2.2, gear_radius(teeth) - 5, 2.2), a, origin=(0, 0)) for a in range(0, 360, 60)]
    shape = unary_union([gear(teeth, 0.8).difference(circle(gear_radius(teeth) - 7.5)), circle(8.5), *spokes])
    add("gloss", cut(affinity.translate(shape, *middle), 59.4, 61.6))
    add("steel", rod((*middle, 51.5), (*middle, 69.5), 4.2, 12))

lump("satin", [(855, 612), (862, 605), (889, 599), (902, 607), (906, 622), (902, 637), (884, 641), (860, 640), (855, 630)], 45, 14, 6, 700)
lump("gloss", [(892, 612), (905, 610), (915, 624), (913, 640), (906, 647), (890, 645), (886, 630)], 36, 15, 5, 700)
FENCE = [(893, 648), (910, 644), (920, 648), (917, 658), (904, 664), (888, 678), (872, 696), (856, 703), (852, 694), (870, 676)]
add("gloss", cut(Polygon(mm(FENCE)).buffer(1.5, 3), 55, 56.8), cut(Polygon(mm(FENCE)).buffer(1.5, 3), 36.5, 38))
add("steel", cut(Polygon(mm([(878, 664), (888, 655), (894, 650), (889, 662), (879, 673)])), 56.8, 57.4))


# the chain: a belt around all the gears, then one link after the other
def belt():
    stops = [((0.0, 0.0), gear_radius(10), 1), (tuple(crank), gear_radius(BIG), 1), (tuple(LOWER), gear_radius(14), 1), (tuple(GUIDE), gear_radius(12), -1)]
    lines = []
    for (c1, r1, s1), (c2, r2, s2) in zip(stops, stops[1:] + stops[:1]):
        gap = np.subtract(c2, c1)
        far = np.linalg.norm(gap)
        ahead = gap / far
        cos = (s1 * r1 - s2 * r2) / far
        normal = ahead * cos + np.array([-ahead[1], ahead[0]]) * np.sqrt(1 - cos * cos)
        lines.append((np.add(c1, normal * r1 * s1), np.add(c2, normal * r2 * s2)))
    points = []
    for k, ((c, r, s), (start, end)) in enumerate(zip(stops, lines)):
        arrive = lines[k - 1][1]
        a, b = (np.arctan2(*np.subtract(p, c)[::-1]) for p in (arrive, start))
        sweep = -((a - b) % (2 * np.pi)) if s > 0 else (b - a) % (2 * np.pi)
        t = a + np.linspace(0, 1, 60) * sweep
        points += [np.c_[c[0] + r * np.cos(t), c[1] + r * np.sin(t)], np.linspace(start, end, 60)[1:-1]]
    return np.vstack(points)


line = belt()
line = np.vstack([line, line[:1]])
along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
links = 2 * round(along[-1] / PITCH / 2)
at = np.arange(links) * along[-1] / links
pins = np.stack([np.interp(at, along, line[:, k]) for k in range(2)], 1)
depth = np.interp(pins[:, 0], [0, 40, crank[0] - 60, crank[0] + 200], [60.5, 60.5, 47.5, 47.5])
print("links:", links)
for k in range(links):
    a, b = pins[k], pins[(k + 1) % links]
    z = (depth[k] + depth[(k + 1) % links]) / 2
    side = np.array([-(b - a)[1], (b - a)[0]]) / np.linalg.norm(b - a)
    ahead = (b - a) / np.linalg.norm(b - a)
    waist = (a + b) / 2
    half = [a - ahead * 3.4 + side * 2.2, a + side * 4, waist + side * 2.7, b + side * 4, b + ahead * 3.4 + side * 2.2]
    plate = Polygon([*half, *(p - side * 2 * np.dot(p - a, side) for p in half[::-1])])
    near, far = (1.4, 2.3) if k % 2 else (2.3, 3.2)
    add("chain", cut(plate, z + near, z + far), cut(plate, z - far, z - near))
    add("chain", rod((*a, depth[k] - 3.4), (*a, depth[k] + 3.4), 2.6, 5))

# ---------- small things ----------
for at, turn in (((898, 535), 16), ((904.5, 583), 16), ((929, 633), 17), ((1082, 545), 142), ((1051, 585), 142)):
    out = np.array([np.cos(np.radians(turn)), np.sin(np.radians(turn))])
    p = np.array(mm(at)) - out * 5
    add("satin", swept(np.array([(*p, 0), (*(p + out * 6), 0), (*(p + out * 7.5), 0)]), [4.4, 4.4, 2.6], [4.4, 4.4, 2.6], 10, (0, 0, 1)))

# ---------- lettering, laid on the paint ----------
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

font = instantiateVariableFont(TTFont(font_file), {"wdth": 150, "wght": 800})
glyphs, names = font.getGlyphSet(), font.getBestCmap()
CAPITAL = font["OS/2"].sCapHeight


def word(text, high, slant=0.36, gap=-0.06):
    """The outline of a word, `high` millimeters high, starting at 0, 0."""
    shapes, x = [], 0.0
    for letter in text:
        pen = DecomposingRecordingPen(glyphs)
        glyphs[names[ord(letter)]].draw(pen)
        loops, loop = [], []
        for name, values in pen.value:
            if name in ("moveTo", "lineTo"):
                loop.append(values[0])
            elif name == "qCurveTo":
                start, points = loop[-1], list(values)
                for i in range(len(points) - 1):
                    control = np.array(points[i])
                    end = np.array(points[i + 1]) if i == len(points) - 2 else (control + points[i + 1]) / 2
                    for t in (0.34, 0.67, 1.0):
                        loop.append(tuple((1 - t) ** 2 * np.array(start) + 2 * t * (1 - t) * control + t * t * end))
                    start = end
            elif name == "curveTo":
                start = np.array(loop[-1])
                c1, c2, end = map(np.array, values)
                for t in (0.25, 0.5, 0.75, 1.0):
                    loop.append(tuple((1 - t) ** 3 * start + 3 * t * (1 - t) ** 2 * c1 + 3 * t * t * (1 - t) * c2 + t**3 * end))
            elif name in ("closePath", "endPath"):
                loops.append(loop)
                loop = []
        shape = Polygon()
        for loop in sorted((Polygon(loop).buffer(0) for loop in loops if len(loop) > 2), key=lambda p: -p.area):
            shape = shape.symmetric_difference(loop)
        shapes.append(affinity.translate(shape, x, 0))
        x += glyphs[names[ord(letter)]].width + gap * CAPITAL
    k = high / CAPITAL
    whole = affinity.scale(unary_union(shapes), k, k, origin=(0, 0))
    return affinity.affine_transform(whole, [1, slant, 0, 1, 0, 0]).simplify(0.12)


def lettering(shape, start, end, volume, longest=9.0, fit=True, left=None):
    """Lays a flat shape on both sides, from start to end. On the left it runs the other way, so it
    reads right too (or it is a shape of its own)."""
    a, b = np.array(mm(start)), np.array(mm(end))
    wide = shape.bounds[2] - shape.bounds[0]
    k = np.linalg.norm(b - a) / wide if fit else 1.0
    for side in (1, -1):
        shape = left if left and side < 0 else shape
        p, q = (a, b) if side > 0 else (b, a)
        ahead = (q - p) / np.linalg.norm(q - p)
        over = np.array([-ahead[1], ahead[0]]) * side
        for piece in getattr(shape, "geoms", [shape]):
            points, faces, _ = triangles_of(piece)
            points, faces = finer(points, faces, longest)
            along = (points[:, 0] - shape.bounds[0]) / wide
            middle = (shape.bounds[1] + shape.bounds[3]) / 2
            xy = p + ahead * ((points[:, 0] - shape.bounds[0]) * k)[:, None] + over * ((points[:, 1] - middle) * k)[:, None]
            v = np.c_[xy, volume.front(xy, side)]
            n = volume.at(v, slope=True)
            v, n, f = solid.outward(v + n * 1.3, n, faces)
            high = (points[:, 1] - shape.bounds[1]) / (shape.bounds[3] - shape.bounds[1])
            parts.setdefault("ink", []).append((v, n, f, np.c_[along, high]))


lettering(word("PINARELLO", 33), (1020.5, 658.5), (1215.5, 411.5), frame)
lettering(word("DOGMA", 11), (612, 687), (716, 705), frame, 6)
BADGE = Polygon(mm([(808.5, 368), (856, 357), (848, 370), (850, 374), (812.5, 383.5)]))
middle = np.array(BADGE.centroid.coords[0]) - [2, 0]
cross = affinity.rotate(word("X", 16, 0.1), 13, origin=(0, 0))
cross = affinity.translate(cross, *(-np.array(cross.centroid.coords[0])))
mirror = lambda shape: affinity.scale(shape, -1, 1, origin=(0, 0))
badge = affinity.translate(BADGE, *-middle)
right, left = badge.difference(cross), mirror(badge).difference(mirror(cross))
low, high = badge.bounds[1], badge.bounds[3]
ends = [((middle[0] + x) / SCALE + REAR[0], REAR[1] - (middle[1] + (low + high) / 2) / SCALE) for x in (badge.bounds[0], badge.bounds[2])]
lettering(right, *ends, frame, 6, fit=False, left=left)

# ---------- one file, one material ----------
# Every material is one point of a small picture, only the ink is a gradient: in the light of the
# room it turns from blue to purple to rose. So the whole bicycle is a single draw call.
# material: color (as on a screen), roughness, metalness (a little of it takes the grey shine off black)
LOOK = {
    "paint": ((216, 215, 210), 0.22, 0.0), "gloss": ((17, 17, 19), 0.24, 0.15), "satin": ((20, 20, 22), 0.46, 0.35),
    "dark": ((44, 44, 47), 0.5, 0.5), "steel": ((205, 206, 208), 0.27, 1.0), "chain": ((172, 168, 161), 0.36, 1.0),
    "grey": ((168, 169, 172), 0.36, 1.0), "tape": ((15, 15, 16), 0.66, 0.5), "rubber": ((17, 17, 18), 0.74, 0.5),
    "rim": ((17, 17, 19), 0.34, 0.25), "ink": (None, 0.26, 0.2),
}
INK = [  # bottom to top, start to end of a word
    [(150, 92, 140), (104, 66, 128), (146, 104, 150), (92, 74, 142), (178, 132, 166), (120, 96, 160), (86, 78, 150), (170, 116, 158)],
    [(96, 58, 118), (78, 62, 134), (92, 70, 140), (74, 78, 152), (112, 88, 152), (96, 82, 150), (74, 64, 138), (96, 62, 128)],
    [(84, 66, 134), (72, 76, 148), (74, 82, 152), (70, 98, 166), (74, 116, 178), (86, 92, 160), (78, 72, 144), (88, 62, 130)],
    [(108, 134, 186), (98, 124, 184), (92, 108, 172), (88, 128, 186), (92, 152, 200), (112, 124, 182), (112, 108, 170), (150, 112, 160)],
]
picture = np.zeros((8, 8, 3), np.uint8)
shine = np.zeros((8, 8, 3), np.uint8)
picture[4:] = np.array(INK)[::-1] * 0.8
shine[4:] = (255, round(LOOK["ink"][1] * 255), round(LOOK["ink"][2] * 255))

v, n, f, uv, start = [], [], [], [], 0
for number, material in enumerate(LOOK):
    if material not in parts:
        continue
    pieces = parts[material]
    if material == "ink":
        places = np.vstack([piece[3] for piece in pieces])
        places = np.c_[(places[:, 0] * 7 + 0.5) / 8, (7.5 - places[:, 1] * 3) / 8]
    else:
        row, column = divmod(number, 8)
        color, rough, metal = LOOK[material]
        picture[row, column] = color
        shine[row, column] = (255, round(rough * 255), round(metal * 255))
        places = np.tile([(column + 0.5) / 8, (row + 0.5) / 8], (sum(len(piece[0]) for piece in pieces), 1))
    a, b, c = joined([piece[:3] for piece in pieces])
    print(f"{material:7s} {len(a):6d} points {len(c):6d} triangles")
    v.append(a), n.append(b), f.append(c + start), uv.append(places)
    start += len(a)
v, n, f, uv = map(np.vstack, (v, n, f, uv))
print("all", len(v), "points", len(f), "triangles")


def png(pixels):
    file = io.BytesIO()
    Image.fromarray(pixels).save(file, "PNG")
    return file.getvalue()


chunks = [v.astype("<f4").tobytes(), n.astype("<f4").tobytes(), uv.astype("<f4").tobytes(), f.astype("<u4").tobytes(), png(picture), png(shine)]
views, blob = [], b""
for chunk in chunks:
    views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(chunk)})
    blob += chunk + b"\0" * (-len(chunk) % 4)
low, high = v.astype("<f4").min(0).tolist(), v.astype("<f4").max(0).tolist()
model = {
    "asset": {"version": "2.0", "generator": "scripts/bicycle/shape.py"},
    "scene": 0,
    "scenes": [{"nodes": [0]}],
    "nodes": [{"name": "Bike", "mesh": 0}],
    "meshes": [{"name": "Bike", "primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}, "indices": 3, "material": 0}]}],
    "materials": [{"name": "Bike", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 1}}}],
    "textures": [{"source": 0, "sampler": 0}, {"source": 1, "sampler": 0}],
    "samplers": [{"magFilter": 9729, "minFilter": 9729, "wrapS": 33071, "wrapT": 33071}],
    "images": [{"name": "Bike_color", "mimeType": "image/png", "bufferView": 4}, {"name": "Bike_shine", "mimeType": "image/png", "bufferView": 5}],
    "accessors": [
        {"bufferView": 0, "componentType": 5126, "count": len(v), "type": "VEC3", "min": low, "max": high},
        {"bufferView": 1, "componentType": 5126, "count": len(v), "type": "VEC3"},
        {"bufferView": 2, "componentType": 5126, "count": len(v), "type": "VEC2"},
        {"bufferView": 3, "componentType": 5125, "count": f.size, "type": "SCALAR"},
    ],
    "bufferViews": views,
    "buffers": [{"byteLength": len(blob)}],
}
text = json.dumps(model).encode()
text += b" " * (-len(text) % 4)
with open(f"{work}/bicycle.glb", "wb") as file:
    file.write(struct.pack("<4sIIII", b"glTF", 2, 28 + len(text) + len(blob), len(text), 0x4E4F534A) + text + struct.pack("<II", len(blob), 0x004E4942) + blob)
