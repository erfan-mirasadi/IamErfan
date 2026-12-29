"""
A black 1977 Pontiac Trans Am with the gold bird, in millimeters: x forward from the front axle,
y up from the ground, z to the side (the right half is built, the left one is its mirror).

Nose, hood, scoop, grilles, lights and wheels are built here out of numbers. Doors, fenders, roof
and windows did not change between 1970 and 1977: they come from "1970 Pontiac Firebird Trans Am"
by everhard (CC BY 4.0, see README.md).

Usage: python shape.py <1970 model.glb> <work dir>
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy import sparse
from scipy.interpolate import CubicSpline, LinearNDInterpolator, PchipInterpolator, RectBivariateSpline, RegularGridInterpolator
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from shapely.geometry import LineString, box
from shapely.ops import linemerge, polygonize, unary_union

sys.path.append(str(Path(__file__).parent))
sys.path.append(str(Path(__file__).parent.parent / "bicycle"))
import panels
import solid
from parts import add_parts
from skin import Sheet, clip, fold, polygon_distance, rounded, soft_outline, tiles

source, work = sys.argv[1:]
parts = {}


def add(material, v, n, f, mirror=True):
    parts.setdefault(material, []).append((v, n, f))
    if mirror:
        other = np.r_[1, 1, -1, np.ones(v.shape[1] - 3)]  # a stripe has a fourth number, see stripe() in parts.py
        parts[material].append((v * other, n * [1, 1, -1], f[:, ::-1]))


old = panels.read(source)

# ---------- the nose ----------
# every row runs from the middle of the car around the corner to the front wheel: (x, z, y).
# Its last two places lie on the fender, so the light runs on over the seam.
ROWS = [
    # on top, behind the seam of the hood
    [(790, 0, 767), (788, 50, 754), (785, 110, 750), (764, 270, 748), (746, 430, 745), (735, 570, 731), (728, 655, 736), (720, 697, 740), (711, 715, 743), (699, 728, 747), (640, 735, 757)],
    [(850, 0, 752), (848, 50, 740), (845, 110, 736), (824, 270, 735), (806, 430, 732), (790, 570, 725), (776, 655, 729), (764, 716, 734), (744, 762, 738), (705, 769, 747), (640, 768, 757)],
    [(905, 0, 741), (902, 50, 729), (897, 110, 725), (868, 270, 723), (846, 430, 720), (825, 570, 715), (806, 672, 718), (791, 736, 724), (764, 775, 731), (705, 781, 748), (640, 787, 765)],
    [(950, 0, 727), (944, 50, 716), (936, 110, 711), (905, 270, 707), (878, 430, 704), (853, 570, 701), (828, 690, 705), (806, 753, 711), (770, 786, 719), (705, 793, 733), (640, 799, 747)],
    # the edge over the lights
    [(974, 0, 711), (965, 50, 702), (956, 110, 697), (921, 270, 693), (893, 430, 690), (868, 570, 688), (840, 700, 691), (811, 766, 696), (773, 793, 702), (705, 799, 715), (640, 806, 728)],
    [(986, 0, 692), (975, 50, 688), (965, 110, 685), (928, 270, 682), (899, 430, 679), (874, 570, 678), (846, 706, 679), (818, 776, 681), (778, 800, 685), (705, 806, 693), (640, 813, 702)],
    # down to the bumper, leaning forward
    [(1018, 0, 622), (1004, 50, 622), (990, 110, 622), (954, 270, 622), (925, 430, 621), (899, 570, 620), (870, 706, 620), (839, 781, 621), (789, 808, 622), (705, 818, 622), (640, 831, 622)],
    [(1048, 0, 552), (1034, 50, 552), (1020, 110, 552), (984, 270, 552), (956, 430, 551), (930, 570, 550), (898, 705, 550), (862, 781, 550), (801, 809, 550), (705, 818, 550), (640, 830, 550)],
    [(1070, 0, 492), (1058, 50, 492), (1046, 110, 491), (1012, 270, 489), (984, 430, 488), (956, 570, 487), (922, 703, 486), (878, 777, 486), (807, 803, 486), (705, 805, 487), (640, 817, 488)],
    # the edge of the bumper
    [(1079, 0, 464), (1070, 50, 464), (1059, 110, 463), (1026, 270, 461), (998, 430, 459), (970, 570, 456), (934, 703, 453), (882, 772, 450), (806, 799, 450), (705, 796, 455), (640, 810, 456)],
    [(1083, 0, 453), (1074, 50, 453), (1063, 110, 452), (1030, 270, 450), (1002, 430, 448), (974, 570, 444), (938, 703, 440), (884, 771, 437), (807, 797, 438), (705, 793, 443), (640, 807, 444)],
    [(1082, 0, 445), (1073, 50, 445), (1062, 110, 444), (1029, 270, 442), (1001, 430, 440), (973, 570, 436), (937, 701, 432), (883, 769, 429), (806, 795, 430), (705, 791, 434), (640, 804, 435)],
    # and back under it
    [(1068, 0, 437), (1059, 50, 437), (1048, 110, 436), (1015, 270, 434), (988, 430, 432), (960, 570, 428), (925, 696, 424), (875, 763, 421), (801, 792, 421), (705, 788, 424), (640, 799, 424)],
    [(1036, 0, 424), (1027, 50, 424), (1017, 110, 423), (985, 270, 421), (959, 430, 419), (934, 570, 415), (902, 687, 410), (858, 755, 407), (792, 788, 406), (705, 785, 406), (640, 794, 406)],
    [(1016, 0, 396), (1008, 50, 396), (998, 110, 396), (967, 270, 395), (942, 430, 393), (918, 570, 390), (888, 684, 387), (847, 750, 385), (785, 785, 384), (705, 782, 384), (640, 791, 384)],
]
# the lower part: where it runs seen from above, how far every line of it stands out from there
LOWER = np.array([(1010, 0), (1002, 50), (993, 110), (962, 270), (937, 430), (914, 570), (884, 684), (842, 749), (781, 781), (705, 780), (640, 790)], float)
OUT = np.array([(1, 0), (0.985, 0.17), (0.98, 0.19), (0.98, 0.19), (0.985, 0.17), (0.97, 0.22), (0.86, 0.5), (0.6, 0.8), (0.25, 0.97), (0.03, 1), (0, 1)])
# height and how far it stands out: a lip like a box. Its top is almost level, its face is flat and
# leans back a little, both edges are round. Below it goes in again to one more small edge
FACE = [
    (366, 0), (360, 0.6), (356.5, 3), (354, 8), (352, 13), (349, 17), (344.5, 19.6), (338, 21), (320, 24.2), (302, 27.4), (294, 28.6),
    (288.5, 28.4), (284, 26), (281, 21.5), (278, 16), (271, 10.4), (262, 7.2), (258.5, 7.6), (255.5, 8.6), (252.5, 8.4), (249, 7), (240, 6), (225, 5.4), (210, 5), (201, 2), (195, -6), (192, -24),
]
# drawn by hand every row wavers by a millimeter or two, and black paint shows that. In front they are
# one calm curve now


def evened(row, k=slice(1, 6)):
    x, z, *y = np.array(row, float).T
    for q in (x, *y):
        q[k] = np.polyval(np.polyfit(z[k], q[k], 2), z[k])
    return np.stack([x, z, *y], 1)


ROWS[4:], LOWER = [evened(row) for row in ROWS[4:]], evened(LOWER)
for height, far in FACE:
    ROWS.append([(x, z, height) for x, z in LOWER])
net = np.array(ROWS, float)[:, :, [0, 2, 1]]
# the middle is round, not a fold: go through it to the other side
net = np.concatenate([net[:, 2:0:-1] * [1, 1, -1], net], axis=1)
nose = Sheet(net, 0, 0, along=[0, 1], down=[0, 1])
middle, corner = nose.u[2], nose.u[2 + 7]
near = corner + (nose.u[2 + 6] - corner) * 0.9


def places(*lists, apart):
    """All numbers of the lists in order, but no two that nearly are the same: they would make slivers."""
    out = []
    for q in np.unique(np.concatenate(lists)):
        if not out or q - out[-1] > apart:
            out.append(q)
    return np.array(out)


nose = Sheet(net, 0, 0, along=places(np.linspace(middle, near, 170), np.linspace(near, corner, 40), np.linspace(corner, 1, 40), np.linspace(nose.u[2 + 5] * 0.2 + near * 0.8, corner + (1 - corner) * 0.1, 60), apart=5e-4), down=places(np.linspace(0, 1, 260), np.linspace(nose.v[8], nose.v[13], 60), np.linspace(nose.v[15], nose.v[-1], 190), apart=6e-4))
# the face of the lower part stands out, and ends in a clean edge before the corner
far = PchipInterpolator(nose.v[len(ROWS) - len(FACE) :], [q[1] for q in FACE], extrapolate=False)(nose.t)
way = CubicSpline(nose.u[2:], OUT / np.linalg.norm(OUT, axis=1, keepdims=True))(nose.s)
stands = np.clip((728 - nose.points[..., 2]) / 20, 0, 1)
stands = stands**3 * (10 - 15 * stands + 6 * stands**2) * np.nan_to_num(far)[:, None]
nose.move(np.stack([way[:, 0] * stands, 0 * stands, way[:, 1] * stands], -1))
SEAM = 704  # where the nose meets the fender

# ---------- the hood ----------
# the heights of the old one, drawn on smoothly to the longer nose and closed where the scoop was
GRID = 12.0
gx, gz = np.arange(-852, 961, GRID), np.arange(0, 721, GRID)


def creases(x, z, end=785, soft=190):
    """The ridge in the middle and the soft valley near the fender. The valley runs out toward the nose."""
    fade = np.clip((x + 70) / 200, 0, 1)
    ridge = 18 * np.exp(-((z / 44) ** 2)) * fade**2 * (3 - 2 * fade) * np.clip((985 - x) / 130, 0, 1)
    valley = np.clip(2 + (x + 300) * 0.0067, 2, 9) * np.exp(-(((z - 556 - (740 - x) * 0.03) / 27) ** 2)) * np.clip((end - x) / soft, 0, 1) ** (1.5 if soft > 150 else 1)
    return ridge - valley


def height_field():
    nx, nz = len(gx), len(gz)
    v, n, _ = old["239"]
    v, n = v[(n[:, 1] > 0.6) & (v[:, 2] >= -1)], None
    # its corners alone are too few: take the flat faces between them too
    x, z = (q.ravel() for q in np.meshgrid(np.arange(-845, 784, 8.0), np.arange(0, 696, 8.0), indexing="ij"))
    y = LinearNDInterpolator(v[:, [0, 2]], v[:, 1])(x, z)
    v = np.vstack([v, np.c_[x, y, z][~np.isnan(y)]])
    corner = np.arange(len(v)) < len(v) - np.count_nonzero(~np.isnan(y))
    on = (v[:, 2] < 695) & (v[:, 0] < 780) & ~((v[:, 2] < 215) & (v[:, 0] < -215) & (v[:, 0] > -835))
    w = nose.points.reshape(-1, 3)
    m = nose.normals.reshape(-1, 3)
    top = (m[:, 1] > 0.75) & (w[:, 0] > 700) & (w[:, 2] < 716) & (w[:, 0] > 805 - w[:, 2] * 0.06)
    p = np.vstack([v[on], w[top][::3]])
    weight = np.r_[np.where(corner[on], 1.0, np.where(v[on][:, 2] > 610, 1.5, 0.2)), np.full(len(w[top][::3]), 0.15)]
    i, j = (p[:, 0] - gx[0]) / GRID, p[:, 2].clip(0) / GRID
    a, b = np.clip(np.floor(i).astype(int), 0, nx - 2), np.clip(np.floor(j).astype(int), 0, nz - 2)
    s, t = i - a, j - b
    row = np.arange(len(p))
    A = sparse.csr_matrix((np.concatenate([(1 - s) * (1 - t), s * (1 - t), (1 - s) * t, s * t]), (np.tile(row, 4), np.concatenate([a * nz + b, (a + 1) * nz + b, a * nz + b + 1, (a + 1) * nz + b + 1]))), (len(p), nx * nz))
    second = lambda k: sparse.diags([1.0, -2.0, 1.0], [-1, 0, 1], (k, k)).tolil()
    dx, dz = second(nx), second(nz)
    dx[0], dx[-1], dz[-1] = 0, 0, 0
    dz[0, 0:2] = [-2, 2]  # the same on the other side
    first = lambda k: sparse.diags([-1.0, 1.0], [0, 1], (k - 1, k))
    L = [sparse.kron(dx, sparse.eye(nz)), sparse.kron(sparse.eye(nx), dz), 1.4 * sparse.kron(first(nx), first(nz))]
    smooth = 60.0 * sum(q.T @ q for q in L)
    W = sparse.diags(weight)
    h = spsolve((A.T @ W @ A + smooth + 1e-9 * sparse.eye(nx * nz)).tocsc(), A.T @ W @ (p[:, 1] - creases(p[:, 0], p[:, 2], 900, 110)))  # on the old hood the valley went on to the edge
    return RectBivariateSpline(gx, gz, h.reshape(nx, nz))


calm = height_field()


class heights:
    """How high the hood is."""

    @staticmethod
    def ev(x, z, dx=0, dz=0):
        x, z = np.asarray(x, float), np.asarray(z, float)
        if dx or dz:
            e = 0.5
            return (heights.ev(x + e * dx, z + e * dz) - heights.ev(x - e * dx, z - e * dz)) / (2 * e)
        return calm.ev(x, np.abs(z)) + creases(x, np.abs(z))


# the seam between hood and nose, seen from above: (z, x)
HOOD_EDGE = np.array([(0, 884), (60, 881), (120, 872), (270, 848), (430, 826), (570, 808), (640, 797), (672, 788), (690, 768), (695.5, 740), (695.5, 300)], float)
for _ in range(3):  # cut the corners off until it is a curve
    a, b = HOOD_EDGE[:-1], HOOD_EDGE[1:]
    HOOD_EDGE = np.vstack([HOOD_EDGE[:1], np.stack([a * 0.75 + b * 0.25, a * 0.25 + b * 0.75], 1).reshape(-1, 2)[1:-1], HOOD_EDGE[-1:]])


def hood_line(v):
    """How far in front of the hood a point lies, seen from above."""
    outline = np.vstack([HOOD_EDGE, [(695.5, -905), (-50, -905), (-50, 884)]])
    return -polygon_distance(np.c_[np.abs(v[:, 2]), v[:, 0]], outline)


def cut(v, n, f, lines):
    """Cuts along lines and folds the edges in. lines: (distance, steps of the fold)"""
    edges = []
    for line, steps in lines:
        v, n, f, edge = clip(v, n, f, line(v))
        if len(edge) and steps:
            a, b, na, nb = v[edge[:, 0]], v[edge[:, 1]], n[edge[:, 0]], n[edge[:, 1]]
            both = np.vstack([a, b])
            # points that nearly touch are one point, or the fold would open there
            close = cKDTree(both).query_pairs(0.12, output_type="ndarray")
            count, back = connected_components(sparse.csr_matrix((np.ones(len(close)), close.T), (len(both), len(both))), directed=False)
            p = np.zeros((count, 3))
            np.add.at(p, back, both)
            p /= np.bincount(back)[:, None]
            m = np.zeros_like(p)
            np.add.at(m, back, np.vstack([na, nb]))
            m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
            e = np.c_[back[: len(a)], back[len(a) :]]
            edges.append((p, m, e[e[:, 0] != e[:, 1]], steps, line))
    # what a later cut takes away has no edge any more
    kept = []
    for p, m, e, steps, own in edges:
        stays = np.ones(len(p), bool)
        for line, _ in lines:
            if line is not own:
                stays &= line(p) > -0.05
        e = e[stays[e].all(1)]
        kept.append((p, m, e, steps))
    return (v, n, f), kept


SEAM_FOLD = [(1.0, 0.4), (1.7, 1.8), (1.8, 14)]
grid = np.meshgrid(np.r_[np.arange(-845, 700, 10), np.arange(700, 892, 4)], np.r_[np.arange(0, 84, 3), np.arange(84, 540, 12), np.arange(540, 612, 3), np.arange(612, 704, 4)], indexing="ij")
hx, hz = (q.ravel() for q in grid)
hood_v = np.c_[hx, heights.ev(hx, hz), hz]
hood_n = np.c_[-heights.ev(hx, hz, 1, 0), np.ones(len(hx)), -heights.ev(hx, hz, 0, 1)]
hood_n /= np.linalg.norm(hood_n, axis=1, keepdims=True)
r, c = grid[0].shape
i, j = np.meshgrid(np.arange(r - 1), np.arange(c - 1), indexing="ij")
a = (i * c + j).ravel()
hood_f = np.concatenate([np.stack([a, a + 1, a + c + 1], 1), np.stack([a, a + c + 1, a + c], 1)])
sheet, folds = cut(hood_v, hood_n, hood_f, [(lambda p: -hood_line(p) - 1.9, SEAM_FOLD)])
add("paint", *sheet)
for piece in folds:
    add("paint", *fold(*piece))

# ---------- the holes in the front, seen from ahead: (z, y) ----------
LIGHTS, LIGHTS_WAY = rounded([(42, 512), (746, 507), (750, 663), (159, 663)], [13, 18, 26, 150])
INTAKE = soft_outline([(130, 418), (300, 417), (440, 415), (503, 410), (497, 324), (440, 320), (300, 319), (130, 320)], [18, 100, 60, 16, 20, 60, 100, 22])  # a pocket on each side

v, n, f = nose.mesh()
# near the seam the nose has the same height as the hood
lift = np.clip((n[:, 1] - 0.55) / 0.2, 0, 1) * np.clip(1 - np.maximum(hood_line(v), 0) / 60, 0, 1) * np.clip((712 - v[:, 2]) / 18, 0, 1) * (v[:, 0] > 700)
v[:, 1] += (heights.ev(v[:, 0].clip(gx[0], gx[-1]), v[:, 2].clip(0, 716)) - v[:, 1]) * lift**2 * (3 - 2 * lift)
inside = lambda p, shape: polygon_distance(p[:, [2, 1]], shape)
only = lambda p, d: np.where(p[:, 0] > 720, d, 60.0)
HOLE_FOLD = [(2.4, 0.4), (5.6, 2.3), (7.8, 6.6), (8.4, 40)]  # soft: the skin is made of rubber
NOSE_FOLD = [(1.4, 0.8), (1.8, 14)]
n[np.abs(v[:, 2]) < 1e-6, 2] = 0  # both halves meet there
n /= np.linalg.norm(n, axis=1, keepdims=True)
NOSE_CUTS = [
    (lambda p: hood_line(p) - 1.9, NOSE_FOLD),
    (lambda p: p[:, 0] - SEAM - 1.6 + 15 * np.clip((352 - p[:, 1]) / 14, 0, 1) + 47 * np.clip((300 - p[:, 1]) / 6, 0, 1), NOSE_FOLD),
    (lambda p: only(p, -inside(p, LIGHTS)), []),  # chrome lies on this edge
    (lambda p: only(p, -inside(p, INTAKE)), HOLE_FOLD),
]
# where the cuts run on the unrolled sheet, in millimeters
points, normals = v.reshape(nose.points.shape), n.reshape(nose.points.shape)
wide = nose.s * np.linalg.norm(np.diff(points, axis=1), axis=2).sum(1).mean()
high = nose.t * np.linalg.norm(np.diff(points, axis=0), axis=2).sum(0).mean()
flat = np.stack(np.meshgrid(wide, high), -1).reshape(-1, 2)
borders = [box(wide[0], high[0], wide[-1], high[-1]).exterior]
for line, _ in NOSE_CUTS:
    q, _, _, edge = clip(np.c_[v, flat], n, f, line(v))
    pieces = linemerge([LineString(e) for e in np.round(q[edge, 3:], 5) if abs(e[0] - e[1]).max() > 2e-5])
    for run in getattr(pieces, "geoms", [pieces]):
        run = np.array(run.simplify(0.04).coords)
        if np.linalg.norm(run[0] - run[-1]) > 1e-3:  # it ends at the border of the sheet: a little over it
            run = np.vstack([run[0] + (run[0] - run[1]) * 0.05, run, run[-1] + (run[-1] - run[-2]) * 0.05])
        borders.append(LineString(run))
surface = RegularGridInterpolator((high, wide), points)
stays = lambda q: min(line(surface([[q.y, q.x]]))[0] for line, _ in NOSE_CUTS) > 0
region = unary_union([piece for piece in polygonize(unary_union(borders)) if stays(piece.representative_point())])
v, n, f, edge = tiles(wide, high, points, normals, region, halves=[int(np.searchsorted(nose.s, near))])  # the corner is much rounder than the front
add("nose", v, n, f)
middles = v[edge].mean(1)
near_to = np.abs([line(middles) for line, _ in NOSE_CUTS])
for k, (_, steps) in enumerate(NOSE_CUTS):
    if steps:
        add("nose", *fold(v, n, edge[(near_to.argmin(0) == k) & (near_to[k] < 0.8)], steps, even=1))

# ---------- what stays of the old car ----------
v, n, f = old["260"]
sheet, folds = cut(v, n, f, [(lambda p: SEAM - 1.6 - p[:, 0], [])])
add("paint", *sheet, mirror=False)
for name in ("10", "13", "248"):
    add("paint", *old[name], mirror=False)
add("satin", *old["101"], mirror=False)
add("glass", *old["215"], mirror=False)
add("steel", *old["212"], mirror=False)

add_parts(add, nose, heights, old, LIGHTS, LIGHTS_WAY)

if __name__ == "__main__":
    out, plan, at = [], {}, 0
    whole = {material: solid.joined(pieces) for material, pieces in parts.items()}
    for material, (v, n, f) in whole.items():
        plan[material] = {"points": len(v), "triangles": len(f), "at": at, "across": v.shape[1] > 3}
        out += [np.asarray(v[:, :3], "<f4").tobytes(), np.asarray(n, "<f4").tobytes(), np.asarray(f, "<u4").tobytes(), np.asarray(v[:, 3:], "<f4").tobytes()]
        at += sum(map(len, out[-4:]))
        print(f"{material:8s} {len(v):6d} points {len(f):6d} triangles")
    # for pack.mjs
    Path(work, "pontiac.bin").write_bytes(b"".join(out))
    Path(work, "pontiac.json").write_text(json.dumps(plan))
    # to look at it
    np.savez(f"{work}/pontiac.npz", **{f"{k}_{i}": x for k, piece in whole.items() for i, x in zip("vnf", piece)})
