"""
A black 1977 Pontiac Trans Am with the gold bird, in millimeters: x forward from the front axle,
y up from the ground, z to the side (the right half is built, the left one is its mirror).

Nose, hood, scoop, grilles, lights and wheels are built here out of numbers. Doors, fenders, roof
and windows did not change between 1970 and 1977: they come from "1970 Pontiac Firebird Trans Am"
by everhard, changed. https://sketchfab.com/3d-models/1970-pontiac-firebird-trans-am-192ee303d279425b974ccfe4eb3edfff
CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ The cabin of the car on the site is still from it.

Usage: python shape.py <1970 model.glb> <work dir>
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy import sparse
from scipy.interpolate import LinearNDInterpolator, RectBivariateSpline, RegularGridInterpolator
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from shapely.geometry import LineString, box
from shapely.ops import linemerge, polygonize, unary_union

sys.path.append(str(Path(__file__).parent))
sys.path.append(str(Path(__file__).parent.parent / "bicycle"))
import panels
import solid
from nose import RIDGE, SEAM, WIDE, Nose, smooth
from parts import add_parts
from skin import clip, fold, polygon_distance, rounded, soft_outline, tiles

source, work = sys.argv[1:]
parts = {}


def add(material, v, n, f, mirror=True):
    parts.setdefault(material, []).append((v, n, f))
    if mirror:
        other = np.r_[1, 1, -1, np.ones(v.shape[1] - 3)]  # a stripe has a fourth number, see stripe() in parts.py
        parts[material].append((v * other, n * [1, 1, -1], f[:, ::-1]))


old = panels.read(source)

# ---------- the nose ----------
nose = Nose(old["260"])

# ---------- the hood ----------
# the heights of the old one, drawn on smoothly to the longer nose and closed where the scoop was
GRID = 12.0
gx, gz = np.arange(-852, 961, GRID), np.arange(0, 721, GRID)


def creases(x, z, end=620, soft=700):
    """The ridge in the middle and the soft valley near the fender. The valley runs out toward the nose."""
    fade = np.clip((x + 70) / 200, 0, 1)
    ridge = RIDGE * np.exp(-((z / WIDE) ** 2)) * fade**2 * (3 - 2 * fade)
    valley = np.clip(2 + (x + 300) * 0.0067, 2, 9) * np.exp(-(((z - 556 - (740 - x) * 0.03) / 27) ** 2)) * smooth((end - x) / soft)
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
    # where the valley is, nothing but the clean one is left of it
    on = (v[:, 2] < 695) & (np.abs(v[:, 2] - 568) > 46) & (v[:, 0] < 780) & ~((v[:, 2] < 215) & (v[:, 0] < -215) & (v[:, 0] > -835))
    w = nose.points.reshape(-1, 3)
    m = nose.normals.reshape(-1, 3)
    top = (m[:, 1] > 0.75) & (w[:, 0] > 700) & (w[:, 2] < 716) & (w[:, 2] >= 0) & (w[:, 0] > 805 - w[:, 2] * 0.06)
    p = np.vstack([v[on], w[top][::3]])
    weight = np.r_[np.where(corner[on], 1.0, np.where(v[on][:, 2] > 610, 1.5, 0.2)) * (1 - 0.97 * smooth((v[on][:, 0] - 480) / 250)), np.full(len(w[top][::3]), 0.4)]  # to the front it follows the nose
    drawn = np.r_[creases(v[on][:, 0], v[on][:, 2], 5000), np.zeros(len(w[top][::3]))]  # on the old hood the valley went on to the edge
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
    calmed = 900.0 * sum(q.T @ q for q in L)
    W = sparse.diags(weight)
    h = spsolve((A.T @ W @ A + calmed + 1e-9 * sparse.eye(nx * nz)).tocsc(), A.T @ W @ (p[:, 1] - drawn))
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


def gap(v):
    """Half of the gap around the hood. In front it is thinner than a pixel and would break into dots:
    there the sheets touch, and carShader.js draws the line."""
    return 0.1 + 1.8 * smooth((np.abs(v[:, 2]) - 610) / 60)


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
sheet, folds = cut(hood_v, hood_n, hood_f, [(lambda p: -hood_line(p) - gap(p), SEAM_FOLD)])
add("paint", *sheet)
for piece in folds:
    add("paint", *fold(*piece))

# ---------- the holes in the front, seen from ahead: (z, y) ----------
LIGHTS, LIGHTS_WAY = rounded([(42, 512), (746, 507), (750, 663), (159, 663)], [13, 18, 26, 150])
INTAKE = soft_outline([(130, 418), (300, 417), (440, 415), (503, 410), (497, 324), (440, 320), (300, 319), (130, 320)], [18, 100, 60, 16, 20, 60, 100, 22])  # a pocket on each side

# near the seam the nose has the same height as the hood
nose.lift(lambda x, z: calm.ev(x.clip(gx[0], gx[-1]), z.clip(0, 716)), smooth(1 - np.maximum(hood_line(nose.points.reshape(-1, 3)), 0).reshape(nose.points.shape[:2]) / 55))
nose.ridge()
nose.box()
nose.half()
v, n, f = nose.mesh()
inside = lambda p, shape: polygon_distance(p[:, [2, 1]], shape)
only = lambda p, d: np.where(p[:, 0] > 720, d, 60.0)
HOLE_FOLD = [(2.4, 0.4), (5.6, 2.3), (7.8, 6.6), (8.4, 40)]  # soft: the skin is made of rubber
NOSE_FOLD = [(1.4, 0.8), (1.8, 14)]
NOSE_CUTS = [
    (lambda p: hood_line(p) - gap(p), NOSE_FOLD),
    (lambda p: p[:, 0] - SEAM - 0.1 + 15 * np.clip((352 - p[:, 1]) / 14, 0, 1) + 47 * np.clip((300 - p[:, 1]) / 6, 0, 1), NOSE_FOLD),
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
    # two triangles find the same point twice, a hair apart: the line would have gaps
    ends = q[edge, 3:].reshape(-1, 2)
    close = cKDTree(ends).query_pairs(2e-3, output_type="ndarray")
    _, group = connected_components(sparse.csr_matrix((np.ones(len(close)), close.T), (len(ends), len(ends))), directed=False)
    _, first = np.unique(group, return_index=True)
    ends, group = ends[first], group.reshape(-1, 2)
    pieces = linemerge([LineString(ends[e]) for e in np.unique(np.sort(group[group[:, 0] != group[:, 1]], 1), axis=0)])
    for run in getattr(pieces, "geoms", [pieces]):
        run = np.array(run.simplify(0.04).coords)
        if np.linalg.norm(run[0] - run[-1]) > 1e-3:  # it ends at the border of the sheet: a little over it
            run = np.vstack([run[0] + (run[0] - run[1]) * 0.05, run, run[-1] + (run[-1] - run[-2]) * 0.05])
        borders.append(LineString(run))
surface = RegularGridInterpolator((high, wide), points)
stays = lambda q: min(line(surface([[q.y, q.x]]))[0] for line, _ in NOSE_CUTS) > 0
region = unary_union([piece for piece in polygonize(unary_union(borders)) if stays(piece.representative_point())])
v, n, f, edge = tiles(wide, high, points, normals, region, halves=[nose.corner], error=0.12, turn=0.03)  # the corner is much rounder than the front
add("nose", v, n, f)
middles = v[edge].mean(1)
near_to = np.abs([line(middles) for line, _ in NOSE_CUTS])
for k, (_, steps) in enumerate(NOSE_CUTS):
    if steps:
        add("nose", *fold(v, n, edge[(near_to.argmin(0) == k) & (near_to[k] < 0.8)], steps, even=1))

# ---------- what stays of the old car ----------
def evened(v, n, far=170.0, rounds=5):
    """Its panels are flat pieces, and paint shows every one of them. Each normal becomes the mean of those
    around it, but never over an edge."""
    tree = cKDTree(v)
    pairs = tree.sparse_distance_matrix(tree, far, output_type="coo_matrix")
    i, j = pairs.row, pairs.col
    near = np.exp(-((pairs.data / far * 1.6) ** 2))
    for _ in range(rounds):
        same = np.clip(((n[i] * n[j]).sum(1) - 0.90) / 0.06, 0, 1)
        out = n.copy()
        np.add.at(out, i, n[j] * (near * same)[:, None])
        n = out / np.linalg.norm(out, axis=1, keepdims=True)
    return n


v, n, f = old["260"]
sheet, folds = cut(v, evened(v, n), f, [(lambda p: SEAM - 0.1 - p[:, 0], [])])
add("paint", *sheet, mirror=False)
for name in ("10", "13", "248"):
    v, n, f = old[name]
    add("paint", v, evened(v, n), f, mirror=False)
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
