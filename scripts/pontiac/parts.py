"""What sits in and on the body: lights, grille, badge, scoop, stripes, wheels and the cabin."""
import mapbox_earcut
import numpy as np
from scipy.interpolate import LinearNDInterpolator, RegularGridInterpolator
from shapely.geometry import LineString, Polygon, box as block
from shapely.ops import unary_union

import solid
from decals import word
from nose import SEAM
from rim import rim
from skin import clip, polygon_distance, soft_outline

AXLE, TIRE = 306, 350  # height of the axles, radius of the tires: tall and wide, like on every muscle car
STEER = np.radians(26)  # it was parked with the wheel turned to the right: so its left rim looks at the camera
REAR = -2748  # where the back wheels are


def flat(outline, x, material_depth=0.0):
    """A flat piece that looks forward, cut out of a fine grid. outline: (z, y)"""
    lo, hi = outline.min(0) - 6, outline.max(0) + 6
    z, y = np.arange(lo[0], hi[0] + 8, 8), np.arange(lo[1], hi[1] + 8, 8)
    Z, Y = np.meshgrid(z, y, indexing="ij")
    v = np.c_[np.zeros(Z.size), Y.ravel(), Z.ravel()]
    v[:, 0] = x(v[:, 2]) if callable(x) else x
    c = len(y)
    i, j = np.meshgrid(np.arange(len(z) - 1), np.arange(c - 1), indexing="ij")
    a = (i * c + j).ravel()
    f = np.concatenate([np.stack([a, a + 1, a + c + 1], 1), np.stack([a, a + c + 1, a + c], 1)])
    v, n, f, _ = clip(v, np.tile([1.0, 0, 0], (len(v), 1)), f, polygon_distance(v[:, [2, 1]], outline))
    return solid.outward(v, n, f)


def prism(outline, back, front, soft=1.5):
    """An outline (z, y) pushed out to the front, with a softened edge. back and front: x, or x of (z, y)."""
    p = np.asarray(outline, float)
    k = len(p)
    way = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
    area = (p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]).sum()
    inward = np.c_[-way[:, 1], way[:, 0]] * np.sign(area)
    at = lambda q, x: np.c_[x(q) if callable(x) else np.full(k, x), q[:, 1], q[:, 0]]
    q = p + inward * soft
    rings = [at(p, back), at(p, front) - [soft, 0, 0], at(p + inward * soft * 0.3, front) - [soft * 0.3, 0, 0], at(q, front)]
    v = np.vstack(rings)
    i = np.arange(k)
    f = [np.stack([r * k + i, r * k + (i + 1) % k, (r + 1) * k + (i + 1) % k, r * k + i, (r + 1) * k + (i + 1) % k, (r + 1) * k + i], 1).reshape(-1, 3) for r in range(3)]
    f.append(mapbox_earcut.triangulate_float64(q, np.array([k], np.uint32)).reshape(-1, 3).astype(int) + 3 * k)
    f = np.concatenate(f)
    # the front looks forward
    t = v[f[-1]]
    if np.cross(t[1] - t[0], t[2] - t[0])[0] < 0:
        f[-(len(f) - 6 * k) :] = f[-(len(f) - 6 * k) :][:, ::-1]
    if np.sign(area) > 0:
        f[: 6 * k] = f[: 6 * k][:, ::-1]
    return solid.creased(v, f, 40)


def box(z0, z1, y0, y1, r, steps=5):
    return soft_outline([(z0, y0), (z1, y0), (z1, y1), (z0, y1)], r, steps)


def ribbons(quads, place):
    """Flat strokes of a word put onto a surface. place(q) -> points, normal"""
    v, n = place(np.array(quads, float).reshape(-1, 2))
    a = np.arange(len(quads)) * 4
    f = np.concatenate([np.stack([a, a + 1, a + 2], 1), np.stack([a, a + 2, a + 3], 1)])
    return solid.outward(v, np.broadcast_to(n, v.shape).copy(), f)


class Surface:
    """The skin of the nose, asked from ahead: at (z, y) -> points and normals."""

    def __init__(self, nose):
        p, n, _ = nose.mesh()
        on = (p[:, 0] > 715) & (np.abs(p[:, 1] - 480) < 222) & (p[:, 2] > -40) & (p[:, 2] < 800)
        self.table = LinearNDInterpolator(p[on][:, [2, 1]], np.c_[p[on][:, 0], n[on]])

    def __call__(self, zy):
        q = self.table(zy)
        return np.c_[q[:, 0], zy[:, 1], zy[:, 0]], q[:, 1:] / np.linalg.norm(q[:, 1:], axis=1, keepdims=True)


def strip(r, k, closed_ring=False):
    """The triangles between r rows of k points."""
    i, j = np.meshgrid(np.arange(r - 1), np.arange(k if closed_ring else k - 1), indexing="ij")
    a, b = (i * k + j).ravel(), (i * k + (j + 1) % k).ravel()
    return np.concatenate([np.stack([a, b, b + k], 1), np.stack([a, b + k, a + k], 1)])


def few(line, error, longest=60.0):
    """Which points of a line in space are enough to draw it."""
    kept, open_ones = {0, len(line) - 1}, [(0, len(line) - 1)]
    while open_ones:
        a, b = open_ones.pop()
        if b - a < 2:
            continue
        w = line[b] - line[a]
        t = np.clip((line[a:b] - line[a]) @ w / max(w @ w, 1e-9), 0, 1)
        off = np.linalg.norm(line[a:b] - line[a] - t[:, None] * w, axis=1)
        k = a + int(off.argmax())
        if off.max() < error:
            if np.linalg.norm(w) < longest:
                continue
            k = (a + b) // 2
        kept.add(k)
        open_ones += [(a, k), (k, b)]
    return np.array(sorted(kept))


def stripe(points, normals):
    """A gold line: points[across][along]. The fourth number of a point runs from 0
    on one side of it to 1 on the other: carShader.js draws the fine lines in it, and leaves a twentieth free on both sides
    for a soft edge."""
    r, k = points.shape[:2]
    v = np.c_[(points + normals * 0.7).reshape(-1, 3), np.repeat(np.linspace(0, 1, r), k)]
    f = strip(r, k)
    t = v[f][..., :3]
    f = f[np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1) > 1e-3]
    _, n, f = solid.outward(v[:, :3], normals.reshape(-1, 3), f)
    return v, n, f


def lights(add, skin, LIGHTS, WAY):
    # chrome around the hole: half a pipe that follows the outline without any corner
    p, m = skin(LIGHTS)
    inward = np.c_[np.zeros(len(p)), -WAY[:, 1], -WAY[:, 0]]
    inward -= m * (inward * m).sum(1, keepdims=True)
    inward /= np.linalg.norm(inward, axis=1, keepdims=True)
    k = len(p)
    t = np.radians(np.linspace(-15, 180, 7))
    v = np.concatenate([p + inward * (3.1 - 3.4 * np.cos(q)) + m * (3.6 * np.sin(q) - 0.2) for q in t] + [p + inward * 6.6 - m * 9])
    n = np.concatenate([m * np.sin(q) * 3.4 - inward * np.cos(q) * 3.6 for q in t] + [inward])
    add("chrome", *solid.outward(v, n / np.linalg.norm(n, axis=1, keepdims=True), strip(len(t) + 1, k, True)))
    line = v[-k:]
    e = np.stack([np.arange(k), (np.arange(k) + 1) % k], 1)
    # then the black bucket
    deep = lambda z: np.interp(z, [50, 372, 382, 556, 568, 760], [932, 864, 858, 854, 822, 816])
    zy = line[:, [2, 1]]
    here = polygon_distance(zy, LIGHTS)
    slope = np.c_[polygon_distance(zy + [0.5, 0], LIGHTS) - here, polygon_distance(zy + [0, 0.5], LIGHTS) - here] / 0.5
    slope /= np.maximum(np.linalg.norm(slope, axis=1, keepdims=True), 0.5)
    low = np.clip(slope[:, 1], 0, 1)  # the shelf at the bottom rises to the lights
    inner = zy + slope * (4 + 9 * low)[:, None]
    back = np.c_[deep(inner[:, 0]), inner[:, 1], inner[:, 0]]
    k = len(line)
    half = (line * 0.5 + back * 0.5)
    f = np.concatenate([np.stack([e[:, 0] + r * k, e[:, 1] + (r + 1) * k, e[:, 1] + r * k], 1) for r in range(2)] + [np.stack([e[:, 0] + r * k, e[:, 0] + (r + 1) * k, e[:, 1] + (r + 1) * k], 1) for r in range(2)])
    v = np.vstack([line, half, back])
    # they look into the bucket
    mid = v[f].mean(1)
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    toward = np.c_[np.zeros(len(mid)), 580 - mid[:, 1], np.interp(mid[:, 2], [50, 700], [200, 560]) - mid[:, 2]]
    turn = (face * toward).sum(1) < 0
    f[turn] = f[turn][:, ::-1]
    add("bucket", *solid.creased(v, f, 38))
    add("black", *flat(LIGHTS, lambda z: deep(z) - 2))

    # the mesh: two families of slanted wires in a thin frame
    region = Polygon(LIGHTS).buffer(-15).intersection(block(40, 480, 364, 680))
    face = lambda z: deep(z) + 24
    wide, high = 28.0, 36.0  # one diamond
    V, F = [], []
    for way in (1, -1):
        for k in range(-40, 60):
            middle = np.array([60 + k * wide, 520.0])
            along = np.array([way * wide, high]) / np.hypot(wide, high)
            inside = region.intersection(LineString([middle - along * 900, middle + along * 900]))
            for piece in getattr(inside, "geoms", [inside]):
                if piece.is_empty or piece.length < 6:
                    continue
                a, b = np.array(piece.coords)[[0, -1]]
                across = np.array([-along[1], along[0]])
                rows = [(q + across * off, back) for off, back in ((-1.5, 18), (-1.5, 1.4), (-0.7, 0), (0.7, 0), (1.5, 1.4), (1.5, 18)) for q in (a, b)]
                n = sum(map(len, V))
                V.append(np.array([[face(q[0]) - back - 0.4 * way, q[1], q[0]] for q, back in rows]))
                F += [np.array([[2 * r, 2 * r + 3, 2 * r + 1], [2 * r, 2 * r + 2, 2 * r + 3]]) + n for r in range(5)]
    v, n, f = solid.creased(np.vstack(V), np.vstack(F), 25)
    add("mesh", v, n, f)
    ring = np.array(region.simplify(0.4).exterior.coords)
    ring = np.r_[ring, ring[1:2]]
    add("mesh", *solid.swept(np.c_[face(ring[:, 0]) + 0.5, ring[:, 1], ring[:, 0]], 1.5, 1.5, 6))

    # two pairs of square lamps: black frame, thin ring of steel, glass
    for z0, z1, x in ((386, 552, 884), (567, 733, 846)):
        y0, y1 = 531, 639
        for material, o, i, far, near in (("satin", 9, -3, x - 34, x + 1), ("steel", -3, -7, x - 8, x + 4.5)):
            a, b = (box(z0 - g, z1 + g, y0 - g, y1 + g, max(13 + g, 4), 5) for g in (o, i))
            k = len(a)
            rings = [np.c_[np.full(k, far), a[:, 1], a[:, 0]], np.c_[np.full(k, near - 1), a[:, 1], a[:, 0]], np.c_[np.full(k, near), (a * 0.7 + b * 0.3)[:, 1], (a * 0.7 + b * 0.3)[:, 0]], np.c_[np.full(k, near - 0.5), b[:, 1], b[:, 0]], np.c_[np.full(k, near - 9), b[:, 1], b[:, 0]]]
            i_, j_ = np.arange(k), (np.arange(k) + 1) % k
            f = np.concatenate([np.stack([r * k + i_, (r + 1) * k + j_, r * k + j_], 1) for r in range(4)] + [np.stack([r * k + i_, (r + 1) * k + i_, (r + 1) * k + j_], 1) for r in range(4)])
            v = np.vstack(rings)
            t = v[f[2 * k]]
            if np.cross(t[1] - t[0], t[2] - t[0])[0] < 0:
                f = f[:, ::-1]
            add(material, *solid.creased(v, f, 40))
        # the glass is a little round
        outline = box(z0 + 6, z1 - 6, y0 + 6, y1 - 6, 9, 5)
        v, n, f = flat(outline, x)
        u = np.c_[(v[:, 2] - (z0 + z1) / 2) / 83, (v[:, 1] - 585) / 54]
        v[:, 0] = x - 1 + 5 * (1 - (u**2).sum(1) / 2)
        n = np.c_[np.ones(len(v)), u[:, 1] * 5 / 54, u[:, 0] * 5 / 83]
        add("lens", v, n / np.linalg.norm(n, axis=1, keepdims=True), f)


def badge(add, skin):
    """The red arrowhead. It is folded over the ridge of the nose like in the photos, its silver edges and
    the star are drawn on it (carShader.js, which knows the same three corners)."""
    notch, shoulder, tip = (0, 654), (36, 664), (0, 548)
    x = lambda q: skin(np.array([q], float))[0][0, 0]
    # as flat as it can be without the ridge coming through
    top, low = x(notch) + 3.5, x(tip) + 3.5
    side = x(shoulder) + 2.5
    v = np.array([(top, notch[1], 0), (side, shoulder[1], shoulder[0]), (low, tip[1], 0)])
    inside = np.random.default_rng(1).dirichlet((1, 1, 1), 400)
    lift = (skin((inside @ v)[:, [2, 1]])[0][:, 0] - (inside @ v)[:, 0]).max() + 1.2
    v[:, 0] += max(lift, 0)
    k = 3
    out = np.array([(0, 0.4, -0.6), (0, 0.5, 0.8), (0, -1.0, 0)]) * 1.2  # its edge leans outward a little
    rings = np.vstack([v, v + out - [6, 0, 0]])
    f = np.array([(0, 1, 2), *((a, b, b + k) for a, b in ((0, 1), (1, 2))), *((a, b + k, a + k) for a, b in ((0, 1), (1, 2)))])
    w = rings[f]
    face = np.cross(w[:, 1] - w[:, 0], w[:, 2] - w[:, 0])
    away = w.mean(1) - np.array([v[:, 0].mean() - 40, 615, 8])
    turn = (face * away).sum(1) < 0
    f[turn] = f[turn][:, ::-1]
    add("red", *solid.creased(rings, f, 20))
    # the name in the grille, on the left side only: narrow round letters whose upright strokes are the strong ones
    arc = lambda x, y, rx, ry, a, b, n=16: [(x + rx * np.cos(t), y + ry * np.sin(t)) for t in np.radians(np.linspace(a, b, n))]
    moon = lambda x, y, rx, ry, dx, dy, a, b: Polygon([*arc(x, y, rx, ry, a, b, 26), *arc(x, y, rx - dx, ry - dy, b, a, 26)])
    bar = lambda *q: Polygon(q)
    U, W = 1.75, 1.25  # upright and level strokes of letters that are 10 high
    letters = [  # how wide, and its shape
        (6.9, [block(0, 0, U, 10), block(0, 10 - W, 3.9, 10), block(0, 4.1, 3.9, 4.1 + W), moon(3.8, 7.05, 3.1, 2.95, U, W, 90, -90)]),
        (8.9, [Polygon(arc(4.45, 5, 4.45, 5.15, 0, 360, 34)[:-1]).difference(Polygon(arc(4.45, 5, 4.45 - U, 5.15 - W, 0, 360, 34)[:-1]))]),
        (8.2, [block(0, 0, U * 0.86, 10), block(8.2 - U * 0.86, 0, 8.2, 10), bar((0, 10), (1.9, 10), (8.2, 0), (6.3, 0))]),
        (8.0, [block(0, 10 - W, 8.0, 10), block(4 - U / 2, 0, 4 + U / 2, 10)]),
        (U, [block(0, 0, U, 10)]),
        (9.4, [bar((0, 0), (1.6, 0), (5.2, 10), (3.9, 10)), bar((9.4, 0), (7.5, 0), (3.9, 10), (5.6, 10)), block(2.0, 2.5, 7.4, 2.5 + W)]),
        (8.0, [moon(4.75, 5, 4.75, 5.15, U, W, 46, 314)]),
    ]
    gap = 1.55
    start, k = 0.0, 94 / (sum(wide for wide, _ in letters) + gap * 6)
    for wide, strokes in letters:
        shape = unary_union(strokes).simplify(0.02)
        rings = [np.array(q.coords)[:-1] for q in (shape.exterior, *shape.interiors)]
        q = np.vstack(rings) + [start, 0]
        f = mapbox_earcut.triangulate_float64(q, np.cumsum([len(r) for r in rings]).astype(np.uint32)).reshape(-1, 3).astype(int)
        z = -(258 + q[:, 0] * k)
        v = np.c_[np.interp(-z, [50, 372], [932, 864]) + 29, 562 + q[:, 1] * k, z]
        add("chrome", *solid.outward(v, np.tile([1.0, 0, 0], (len(v), 1)), f), mirror=False)
        start += wide + gap


def front(add, nose, skin, LIGHTS, WAY):
    # a pocket below the bumper on each side, dark behind, and in its outer corner the parking light:
    # one flat box of glass, its frame and its cross are drawn on it (carShader.js)
    base = lambda z: np.interp(np.abs(z), [0, 110, 270, 430, 570], [1010, 993, 962, 937, 914])
    slot = np.array([(90, 300), (640, 300), (640, 452), (90, 452)], float)
    add("black", *flat(slot, lambda z: base(z) - 95))
    add("amber", *prism(box(362, 486, 349, 407, 3, 3), lambda q: base(q[:, 0]) - 60, lambda q: base(q[:, 0]) - 12, 1.4))
    # gold lines. Around the lights it follows the chrome, turns with it at both lower corners and ends
    # there in a sharp point like the horn of a bull
    first, last = 8.5, 17.0  # from here to there outside of the hole
    turn = np.degrees(np.arctan2(WAY[:, 1], WAY[:, 0])) % 360
    # from below the outer corner over the top to below the inner one
    start = np.flatnonzero((turn > 295) & (turn < 359))[0]
    k = (start + np.arange(len(LIGHTS))) % len(LIGHTS)
    k = k[: np.flatnonzero((turn[k] > 233) & (turn[k] < 270))[0]]
    middle = LIGHTS[k] + WAY[k] * (first + last) / 2
    far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(middle, axis=0), axis=1))]
    # more points where it gets thin
    at = np.unique(np.r_[far, np.linspace(0, 40, 14), far[-1] - np.linspace(0, 48, 16)])
    middle, way = (np.c_[np.interp(at, far, q[:, 0]), np.interp(at, far, q[:, 1])] for q in (middle, WAY[k]))
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    thin = np.clip(np.minimum(at / 36, (far[-1] - at) / 44), 0, 1)
    half = (last - first) / 1.8 * (1 - (1 - thin) ** 1.9)
    p, m = zip(*(skin(middle + way * (half * s)[:, None]) for s in (-1, 0, 1)))
    add("stripe", *stripe(np.array(p), np.array(m)))
    # just above the edge of the bumper, where the camera sees all of it, and along the bottom: a wide one
    # with a fine one above it. Both end where the corner has turned to the side
    own = [RegularGridInterpolator((nose.t, nose.s), q) for q in (nose.points, nose.normals)]
    for row, low, high, end, rows in ((nose.edge, -4.9, 0.1, 884, 5), (nose.bottom(207), -8.5, 4.9, 838, 2)):
        line = own[0](np.c_[np.full(len(nose.s), row), nose.s])
        line = line[line[:, 0] > end]
        # as few points as it takes to stay on the paint, and more of them around the corner
        s = nose.s[few(line, 0.08)]
        pace = np.linalg.norm(np.diff(nose.points[:, 40], axis=0), axis=1)
        # the edge is round: the line bends around it in several strips, or the paint would look through
        t = row + np.linspace(low, high, rows) / np.interp(row, nose.t[1:], pace / np.diff(nose.t))
        q = np.stack(np.meshgrid(t, s, indexing="ij"), -1)
        n = own[1](q)
        add("stripe", *stripe(own[0](q), n / np.linalg.norm(n, axis=-1, keepdims=True)))


def behind(add, nose):
    v, n, f = nose.mesh()
    at = v[f].mean(1)
    f = f[(at[:, 0] < SEAM + 14) & (at[:, 0] > SEAM - 40) & (at[:, 1] > 300)]
    used, f = np.unique(f, return_inverse=True)
    add("black", v[used] - n[used] * 7, n[used], f.reshape(-1, 3))


def lettering(add, nose):
    """TRANS AM over the left lights, traced from the photos: millimeters across, height 0..28."""
    H, UP, FLAT = 28, 5.6, 4.6  # height, and how thick the strokes are
    leg = lambda x, y0=0, y1=H, wide=UP: block(x, y0, x + wide, y1)
    bar = lambda x0, x1, y, high=FLAT: block(x0, y, x1, y + high)
    # an arch: straight on its left side, a round shoulder on the right
    arch = lambda wide, r=6.5: Polygon(soft_outline([(0, 0), (wide, 0), (wide, H), (0, H)], [0.4, 0.4, r, 0.8], 6))
    inner = lambda x0, x1, top, r=2.4: Polygon(soft_outline([(x0, -1), (x1, -1), (x1, top), (x0, top)], [0.3, 0.3, r, 0.5], 4))
    T = unary_union([Polygon([(0, H - 5.4), (2.2, H), (16.4, H), (16.4, H - FLAT), (3.2, H - FLAT)]), Polygon(soft_outline([(5.4, H - 1), (5.4, 0), (16.2, 0), (16.2, 6.2), (13.4, 4.8), (11, 4.8), (11, H - 1)], [0.3, 6.5, 1.6, 0.4, 1.2, 2.2, 0.3], 6))])
    bowl = Polygon(soft_outline([(0, 10.6), (15.4, 10.6), (15.4, H), (0, H)], [0.3, 4.6, 5.6, 0.8], 6)).difference(Polygon(soft_outline([(5.6, 14.6), (10.2, 14.6), (10.2, H - FLAT), (5.6, H - FLAT)], [0.3, 1.8, 2, 0.3], 4)))
    R = unary_union([leg(0), bowl, Polygon([(6.6, 12), (11.4, 12), (16.4, 0), (10.4, 0)])])
    A = unary_union([arch(15, 5.2).difference(inner(5.4, 9.8, H - FLAT)), bar(2, 13, 9.4, 4.2)])
    N = arch(15, 6.5).difference(inner(5.4, 9.6, H - FLAT))
    S = unary_union([bar(3, 14.6, H - FLAT), bar(3, 11, 11.8, 4.6), bar(0, 11, 0)])
    S = S.union(Polygon(soft_outline([(0, 11.8), (6, 11.8), (6, H), (0, H)], [4, 0.3, 0.3, 5], 5))).union(Polygon(soft_outline([(8.8, 0), (14.4, 0), (14.4, 16.4), (8.8, 16.4)], [0.3, 5, 4, 0.3], 5)))
    M = arch(23.6, 6.5).difference(unary_union([inner(5.4, 9.2, H - FLAT), inner(14.4, 18.2, H - FLAT)]))
    v, n, _ = nose.mesh()
    on = (v[:, 0] > 780) & (v[:, 1] > 684) & (np.abs(v[:, 2] - 605) < 110) & (n[:, 1] > 0.3)
    surface = LinearNDInterpolator(v[on][:, [2, 1]], np.c_[v[on], n[on]])
    for shape, at in zip((T, R, A, N, S, A, M), (0, 20, 39, 57.4, 75.6, 103, 122)):
        rings = [np.array(shape.exterior.coords)[:-1]] + [np.array(q.coords)[:-1] for q in shape.interiors]
        lo, hi = rings[0].min(0) - 1, rings[0].max(0) + 1
        x, y = np.arange(lo[0], hi[0] + 0.9, 0.9), np.arange(lo[1], hi[1] + 1.1, 1.1)
        X, Y = np.meshgrid(x, y, indexing="ij")
        p = np.c_[X.ravel(), Y.ravel(), np.zeros(X.size)]
        c = len(y)
        i, j = np.meshgrid(np.arange(len(x) - 1), np.arange(c - 1), indexing="ij")
        a = (i * c + j).ravel()
        f = np.concatenate([np.stack([a, a + 1, a + c + 1], 1), np.stack([a, a + c + 1, a + c], 1)])
        d = np.min([polygon_distance(p[:, :2], ring) * (1 if k == 0 else -1) for k, ring in enumerate(rings)], axis=0)
        p, _, f, _ = clip(p, np.tile([0.0, 0, 1], (len(p), 1)), f, d)
        # the letters stand on a line that sinks a little toward the fender
        z, t = 531 + at + p[:, 0], p[:, 1] / H
        s = (z - 531) / 146
        q = surface(np.c_[z, (692.4 - 0.6 * s) * (1 - t) + (711.6 - 4.9 * s) * t])
        w, m = q[:, :3], q[:, 3:] / np.linalg.norm(q[:, 3:], axis=1, keepdims=True)
        add("line", *solid.outward((w + m * 0.8) * [1, 1, -1], m * [1, 1, -1], f), mirror=False)


def arch(add, fender, x):
    """The gold line on the edge of the wheel arch, and the dark house of the wheel."""
    v, _, f = fender
    v = v - [x, 0, 0]
    _, place = np.unique(np.round(v * 5).astype(int), axis=0, return_inverse=True)
    e = np.sort(place.ravel()[np.concatenate([f[:, :2], f[:, 1:], f[:, [2, 0]]])], 1)
    e, count = np.unique(e, axis=0, return_counts=True)
    spot = np.zeros((place.max() + 1, 3))
    spot[place.ravel()] = v
    e = e[count == 1]
    p = spot[e]
    mid = p.mean(1)
    on = (mid[:, 2] > 700) & (np.hypot(mid[:, 0], mid[:, 1] - 336) < 470) & (mid[:, 1] > 150)
    # the outer edge only: the furthest point in every direction
    a = np.degrees(np.arctan2(mid[:, 1] - 336, mid[:, 0]))
    r = np.hypot(mid[:, 0], mid[:, 1] - 336)
    a[a < -90] += 360
    line = []
    for w in np.arange(-34, 187, 3.0):
        near = on & (np.abs(a - w) < 3.0) & (r < 402 + 40 * (w < 0) + 30 * (w > 165))
        if near.any():
            k = np.where(near)[0]
            line.append(mid[k[np.argmax(mid[k, 2])]])
    line = np.array(line)
    for _ in range(3):
        line[1:-1] = (line[:-2] + 2 * line[1:-1] + line[2:]) / 4
    line += [x, 0, 1.2]
    add("line", *solid.swept(line, 2.6, 2.6, 6))
    turn = np.linspace(np.radians(-15), np.radians(195), 42)
    wide = 410 if x == 0 else 436  # behind the edge of the metal
    ring = np.c_[x + wide * np.cos(turn), 336 + wide * np.sin(turn)]
    k = len(ring)
    # it reaches out to the inside of the metal, all the way round
    r, w = np.hypot(v[:, 0], v[:, 1] - 336), np.degrees(np.arctan2(v[:, 1] - 336, v[:, 0]))
    metal = v[:, 2] > 770
    out = []
    for t in np.degrees(turn):
        near = metal & (np.abs(r - wide) < 18) & (np.abs((w - t + 180) % 360 - 180) < 8)
        out.append(v[near, 2].min() - 3 if near.any() else 800)
    out = np.array(out)
    if x == 0:  # the sill has more layers in there
        out[turn < np.radians(15)] = out[turn >= np.radians(15)][0]
    v = np.vstack([np.c_[ring, z] for z in (out, np.full(k, 540))] + [[[x, 336, 540]]])
    i = np.arange(k - 1)
    f = np.concatenate([np.stack([i, i + 1, i + k + 1], 1), np.stack([i, i + k + 1, i + k], 1), np.stack([i + k, i + k + 1, np.full(k - 1, 2 * k)], 1)])
    for side in (f, f[:, ::-1]):  # pack.mjs throws the sides away that nobody sees
        add("black", *solid.creased(v, side, 30))


def scoop(add, heights):
    """The shaker: it sits on the engine and looks through the hood, open to the rear."""
    x = np.r_[np.linspace(-66, -78, 4), np.linspace(-86, -170, 12), np.linspace(-180, -240, 7), np.linspace(-280, -548, 6)]
    rings = []
    for a in x:
        far = -66 - a
        up, along = far * 0.42 + 1.5, 36 + far * 0.046
        high = -np.log(np.exp(-up / 5) + np.exp(-along / 5)) * 5
        wide = 158 + far * 0.066 - 26 * np.exp(-far / 9)
        top = max(wide - 10 - high * 0.27, 40)
        line = [(0, high + 3), (top * 0.55, high + 2)]
        # the edge between the lid and the side
        p, q, r = np.array([top * 0.55, high + 2]), np.array([top, high]), np.array([wide, -14.0])
        soft = 20 * min(1, high / 45)
        s, e = q + (p - q) / np.linalg.norm(p - q) * soft, q + (r - q) / np.linalg.norm(r - q) * soft
        t = np.linspace(0, 1, 8)[:, None]
        line += [tuple(w) for w in (1 - t) ** 2 * s + 2 * t * (1 - t) * q + t**2 * e]
        line += [tuple(e * 0.5 + r * 0.5), tuple(r)]
        line = np.array(line)
        rings.append(np.c_[np.full(len(line), a), line[:, 1] + heights.ev(np.full(len(line), a), np.full(len(line), 190.0)), line[:, 0]])
    k = len(rings[0])
    v = np.vstack(rings)
    i, j = np.meshgrid(np.arange(len(x) - 1), np.arange(k - 1), indexing="ij")
    a = (i * k + j).ravel()
    f = np.concatenate([np.stack([a, a + k, a + k + 1], 1), np.stack([a, a + k + 1, a + 1], 1)])
    v, n, f = solid.creased(v, f, 60)
    n[v[:, 2] < 0.01, 2] = 0
    add("paint", *solid.outward(v, n / np.linalg.norm(n, axis=1, keepdims=True) * np.where(n[:, 1:2] < -0.2, -1, 1), f))
    end = rings[-1]
    add("black", np.vstack([end, [[x[-1], end[-1, 1], 0]]]), np.tile([-1.0, 0, 0], (k + 1, 1)), np.array([(q + 1, q, k) for q in range(k - 1)]))
    # T/A 6.6 on both sides, near the back
    quads, long = word("T/A 6.6", 2.6, 0.2)
    k = 122 / long
    side = np.array([(0, 0), (1, 0)])
    low, high = rings[-1][-2], rings[-1][-4]
    up = (high - low) / np.linalg.norm(high - low)
    normal = np.cross([1.0, 0, 0], up)
    normal *= np.sign(normal[2])
    for s in (1, -1):
        # both read from front to back or back to front, as one stands beside the car
        along = (lambda q: -408 - (122 - q[:, 0] * k)) if s > 0 else (lambda q: -408 - q[:, 0] * k)

        def place(q):
            a = along(q)
            start = np.c_[a, heights.ev(a, np.full(len(a), 190.0)), np.zeros(len(a))]
            edge = np.array([158 + (-66 - w) * 0.066 for w in a])
            p = start + np.c_[np.zeros(len(a)), np.full(len(a), -14.0), edge] + up * (27 + q[:, 1:2] * k * 0.95) + normal * 0.8
            return p * [1, 1, s], normal * [1, 1, s]

        add("line", *ribbons(quads, place), mirror=False)


def wheel(add, x, phase, steer=0.0, near=True):
    """Both wheels of one axle, built with the outside to the right (z). near: the camera comes close."""

    def put(material, piece):
        v, n, f = piece
        for side in (1, -1):
            w, m = v * [1, 1, side], n * [1, 1, side]
            # around the upright line it is steered on
            turn = np.array([[np.cos(steer), 0, np.sin(steer)], [0, 1, 0], [-np.sin(steer), 0, np.cos(steer)]])
            pin = np.array([0, 0, side * 712.0])
            add(material, *solid.outward((w - pin) @ turn + pin + [x, AXLE, 0], m @ turn, f), mirror=False)

    # five ribs, almost flat, up to square shoulders
    tread = [(341, 862)]
    for z in (838, 797, 756, 714, 673, 632):
        r = TIRE - abs(z - 735) ** 2 * 0.0004
        tread += [(r, z + 5), (r - 8, z + 4), (r - 8, z - 4), (r, z - 5)]
    profile = [(194, 846), (199.5, 859), (203, 864), (214, 869), (243, 877), (245, 879), (274, 881), (278, 880), (308, 877), (329, 870)] + tread + [(341, 608), (326, 596), (300, 589), (262, 586), (215, 600), (194, 640)]
    put("rubber", solid.turned(profile, 84 if near else 56, angle=32))
    rim(put, phase, near)


def add_parts(add, nose, heights, old, LIGHTS, WAY):
    skin = Surface(nose)
    lights(add, skin, LIGHTS, WAY)
    badge(add, skin)
    front(add, nose, skin, LIGHTS, WAY)
    behind(add, nose)
    lettering(add, nose)
    arch(add, old["260"], 0)
    arch(add, old["13"], REAR)
    scoop(add, heights)
    wheel(add, 0, 9, STEER)
    wheel(add, REAR, 24, near=False)
    add("amber", *old["128"], mirror=False)
    for name in ("218", "221", "209", "155", "224", "230", "188", "194"):
        add("cabin", *old[name], mirror=False)
