"""The cast wheel of the Trans Am ("snowflake"), after photos of real ones.

Seen from the front it is a star with ten points. Every point forks and holds the outer ring with two
arms. The tops of all ridges and the wide lip are cut on a lathe and stay bare metal, everything that
lies lower is painted gold. The middle of the star is closed, between its points one sees the brake.
All in millimeters, the outside looks to +z.
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union
from skimage.measure import find_contours

import solid

TIP, VALLEY, WEB = 109, 62, 166  # radii: points of the star, between them, where the arms meet the ring
RIDGE = 6.4  # width of the bare tops
FLOOR, DEEP = 7.5, 27  # how deep the star is, and how thick the arms are
CAP = 36
GOLD = Path(__file__).parents[2] / "public/textures/pontiac-gold.webp"

polar = lambda r, d: (r * np.cos(np.radians(d)), r * np.sin(np.radians(d)))
circle = lambda r, steps: np.stack(polar(r, np.arange(steps) * 360 / steps), 1)
top = lambda r: 846 - 8 * np.clip(r / WEB, 0, 1.1) ** 2  # a little hollow towards the lip


def even(outline, longest):
    """More points on the long sides."""
    out = []
    for a, b in zip(outline, np.roll(outline, -1, 0)):
        k = max(int(np.ceil(np.linalg.norm(b - a) / longest)), 1)
        out.append(a + (b - a) * (np.arange(k) / k)[:, None])
    return np.concatenate(out)


def ring_of(shape):
    p = np.array(shape.exterior.coords[:-1])
    return p if shape.exterior.is_ccw else p[::-1]


def raised(p, drop=0.0):
    """Puts flat points on the face of the wheel, with its normals."""
    r = np.hypot(p[:, 0], p[:, 1])
    slope = 16 * r / WEB**2
    n = np.c_[p[:, 0] / np.maximum(r, 1e-6) * slope, p[:, 1] / np.maximum(r, 1e-6) * slope, np.ones(len(p))]
    return np.c_[p, top(r) - drop], n / np.linalg.norm(n, axis=1, keepdims=True)


def flat(shape, drop=0.0):
    import mapbox_earcut

    loops = [np.array(ring.coords[:-1]) for ring in (shape.exterior, *shape.interiors)]
    p = np.concatenate(loops)
    f = mapbox_earcut.triangulate_float64(p, np.cumsum([len(loop) for loop in loops]).astype(np.uint32)).reshape(-1, 3)
    v, n = raised(p, drop)
    return solid.outward(v, n, f.astype(int))


def wall(hole, steps):
    """The side of a hole, from the face down. steps: how far it reaches in, how deep that is."""
    first = ring_of(hole)
    levels = []
    for reach, drop in steps:
        if reach <= 0:
            q = first
        else:
            low = hole.buffer(-reach, quad_segs=6)
            edge = low.exterior
            q = np.array([edge.interpolate(edge.project(Point(p))).coords[0] for p in first])
        r = np.hypot(first[:, 0], first[:, 1])
        levels.append(np.c_[q, top(r) - drop])
    return levels


def strips(levels, crease):
    """Joins the levels. crease: after which of them the metal bends sharply."""
    out = []
    groups, start = [], 0
    for k in crease + [len(levels) - 1]:
        groups.append(levels[start : k + 1])
        start = k
    for group in groups:
        k, count = len(group), len(group[0])
        v = np.concatenate(group)
        i, j = np.meshgrid(np.arange(k - 1), np.arange(count), indexing="ij")
        a, b = (i * count + j).ravel(), (i * count + (j + 1) % count).ravel()
        f = np.concatenate([np.stack([a, b, b + count], 1), np.stack([a, b + count, a + count], 1)])
        size = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)
        f = f[size > 1e-4]
        out.append(solid.creased(v, f, 44))
    return out


def inwards(piece):
    """The walls of a hole look at its middle (or up)."""
    v, n, f = piece
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    middle = v[:, :2].mean(0)
    toward = np.einsum("ij,ij->i", face, np.c_[middle - v[f].mean(1)[:, :2], np.full(len(f), 3.0)])
    if toward.sum() < 0:
        n, f = -n, f[:, ::-1]
    return v, n, f


def bird(size):
    """The bird on the cap: the one on the hood, a little simpler."""
    drawn = np.asarray(Image.open(GOLD).convert("L")).astype(float) >= 128
    drawn[480:, 230:490] = False  # the frame of the scoop
    shape = ndimage.gaussian_filter(ndimage.binary_dilation(drawn, iterations=3).astype(float), 4)
    out = []
    for loop in sorted((Polygon(c[:, ::-1] - [360, 415]) for c in find_contours(np.pad(shape, 1), 0.5) if len(c) > 30), key=lambda p: -p.area):
        loop = loop.simplify(4).buffer(0)
        if loop.area < 700:
            continue
        inside = next((k for k, o in enumerate(out) if o.contains(loop.representative_point())), None)
        if inside is None:
            out.append(loop)
        else:
            out[inside] = out[inside].difference(loop)
    k = size / 315
    return [Polygon(np.array(o.exterior.coords) * k, [np.array(h.coords) * k for h in o.interiors]) for o in out if o.geom_type == "Polygon"]


def rim(put, phase, near):
    """put(material, piece). phase: how far it has rolled, in degrees. near: with everything one sees up close."""
    around = lambda steps: steps if near else steps * 5 // 8
    turned = lambda profile, steps, **more: solid.turned(profile, around(steps), **more)
    edge = [(0, 0), (0.5, 0.25), (0.9, 1.0)] if near else [(0, 0)]  # the paint ends in a small bevel
    fork = 9.0  # half the angle between the two arms of a point: so all twenty stand evenly
    half = RIDGE / 2
    arc = lambda a, b: [polar(WEB + half, d) for d in np.linspace(a, b, 5)]
    kites, forks = [], []
    for k in range(10):
        d = 36 * k + phase
        kite = Polygon([polar(VALLEY, d + 18), polar(TIP, d), *arc(d + fork, d + 36 - fork), polar(TIP, d + 36)]).buffer(-half, join_style="mitre")
        three = Polygon([polar(TIP, d), *arc(d - fork, d + fork)]).buffer(-half, join_style="mitre")
        # soft corners, as a cast part has them
        kites.append(kite.buffer(-3.2).buffer(3.2, quad_segs=3))
        forks.append(three.buffer(-3.0).buffer(3.0, quad_segs=3))
    star = Polygon([polar(TIP if k % 2 == 0 else VALLEY, 18 * k + phase) for k in range(20)]).buffer(-half, join_style="mitre")
    star = star.buffer(-2.4).buffer(4.8, quad_segs=3).buffer(-2.4, quad_segs=3)
    fine = lambda shape, longest: Polygon(even(ring_of(shape), longest if near else longest * 1.6))
    kites, forks, star = [fine(k, 16) for k in kites], [fine(k, 16) for k in forks], fine(star, 14)

    disc = Polygon(circle(WEB + 5, 80))
    put("steel", flat(disc.difference(unary_union([*kites, *forks, star]))))
    for hole in (*kites, *forks):
        levels = wall(hole, [*edge, (3.2, 15.0), (4.6, DEEP)])
        for piece in strips(levels, []):
            put("rim", inwards(piece))
    levels = wall(star, [*edge, (2.6, FLOOR - 1.4), (3.9, FLOOR)])
    for piece in strips(levels, []):
        put("rim", inwards(piece))
    low = star.buffer(-3.7, quad_segs=2).simplify(0.25)
    put("rim", flat(Polygon(even(ring_of(low), 14), [circle(CAP + 6, 30)[::-1]]), FLOOR))

    # the lip: a wide bare flange, and the step down to the face
    put("steel", turned([(168, 835), (170.4, top(171) - 0.3), (173.5, top(171) + 0.8), (176, 842), (178.5, 850), (180.5, 857), (182.5, 860.6), (185.5, 862), (194.5, 862.6), (197.6, 861.6), (199, 858.5), (199, 846), (168, 834)], 88, angle=26))
    # inside, behind the face
    put("black", turned([(169, 833), (167, 812), (172, 770), (174, 640), (177, 640), (178, 770), (172, 812), (171, 833)], 44, angle=40))
    # brake disc and the hub that carries the wheel
    put("satin", turned([(66, 786), (70, 778), (74, 764), (139, 764), (140, 763), (140, 752), (60, 752), (60, 786)], 48, angle=30))
    put("black", turned([(20, 742), (170, 742), (170, 738), (20, 738)], 30))

    # hub, cap and nuts
    face = top(CAP)
    put("rim", turned([(CAP + 9, face - FLOOR - 1), (CAP + 6.5, face - FLOOR + 0.6), (CAP + 4, face - FLOOR + 3), (CAP + 2.5, face - 1), (CAP - 1, face - 0.4), (CAP - 1, face - 12)], 40, angle=50))
    put("steel", turned([(CAP - 0.6, face - 4), (CAP - 0.6, face + 9), (CAP - 1.4, face + 12), (CAP - 3.4, face + 13.6), (CAP - 5.2, face + 13.4), (CAP - 6, face + 12), (CAP - 6, face - 4)], 44, angle=40))
    put("black", turned([(0, face + 13.4), (12, face + 13.1), (22, face + 12.5), (CAP - 5.6, face + 11.8), (CAP - 5.6, face + 9), (0, face + 9)], 30, angle=40))
    turn = np.radians(phase)
    turn = np.array([[np.cos(turn), np.sin(turn)], [-np.sin(turn), np.cos(turn)]])
    for shape in bird(23) if near else []:
        v, n, f = flat(shape)
        r = np.hypot(v[:, 0], v[:, 1])
        v = np.c_[v[:, :2] @ turn, face + 13.75 - 1.5 * (r / 30) ** 2]
        put("line", (v, np.tile([0.0, 0, 1], (len(v), 1)), f))
    for k in range(5):
        x, y = polar(60.3, 72 * k + phase)
        base = top(60) - FLOOR
        put("rim", turned([(15.5, base - 0.6), (14.6, base + 1.2), (13.2, base + 1.4), (12.4, base + 0.4), (11.6, base - 5), (15.5, base - 5)], 20, center=(x, y), angle=50))
        put("black", turned([(0, base - 3.6), (12.2, base - 3.6), (12.2, base - 5), (0, base - 5)], 14, center=(x, y)))
        w = np.radians(17 * k + 8)
        piece = solid.turned([(9.6, base - 4), (9.6, base + 7), (8.2, base + 9), (6.8, base + 11.5), (3.6, base + 13.4), (0.01, base + 13.8), (0.01, base - 4)], 6, angle=28)
        spin = np.array([[np.cos(w), np.sin(w), 0], [-np.sin(w), np.cos(w), 0], [0, 0, 1]])
        put("steel", (piece[0] @ spin + [x, y, 0], piece[1] @ spin, piece[2]))
    # the valve
    x, y = polar(175.5, phase - 63)
    put("satin", turned([(0.01, 868), (3.4, 867.6), (3.9, 866), (3.9, 857), (3.2, 856), (4.4, 846), (4.4, 838), (0.01, 838)], 10, center=(x, y), angle=40))
