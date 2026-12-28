"""What sits in and on the body: lights, grille, badge, scoop, stripes, wheels and the cabin."""
import numpy as np

import solid
from decals import word
from skin import clip, fold, polygon_distance, soft_outline

SEAM = 704  # where the nose meets the fender
AXLE, TIRE = 292, 336  # height of the front axle, radius of the tire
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
    import mapbox_earcut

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


def band(nose, *sides):
    """A thin gold strip on the nose, where every side is positive (in millimeters)."""
    v, n, f = nose.mesh()
    sides = (*sides, v[:, 0] - SEAM - 2)
    f = f[(np.min(sides, axis=0)[f] > -30).any(1)]
    for k in range(len(sides)):
        # the others are cut with it
        more = np.c_[v, np.stack(sides[k:], 1)] if k == 0 else np.c_[v, rest]
        w, m, f, _ = clip(more, n, f, more[:, 3])
        v, rest, n = w[:, :3], w[:, 4:], m
    return v + n * 0.35, n, f


def lights(add, nose, edge, LIGHTS):
    p, m, e, _ = edge
    # chrome around the hole, then the golden bucket
    *chrome, line, e = fold(p, m, e, [(0.8, 0.2), (1.6, -2.4), (4.6, -3.8), (8.6, -2.6), (10.2, 0.6), (10.6, 9)], last=True)
    add("steel", *chrome)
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

    # honeycomb
    pitch, wall, thick = 24.0, 2.6, 20
    inset = lambda q: polygon_distance(q, LIGHTS) - 19
    turn = np.radians(60 * np.arange(6) + 30)
    hexagon = np.c_[np.cos(turn), np.sin(turn)]
    V, F = [], []
    for row in range(-1, 9):
        for col in range(0, 15):
            c = np.array([66 + (col + 0.5 * (row % 2)) * pitch, 512 + row * pitch * 0.866])
            ring = c + hexagon * pitch / np.sqrt(3)
            if c[0] > 362 or (inset(ring) < -5).any():
                continue
            hole = c + hexagon * (pitch / np.sqrt(3) - wall / 2 / 0.866)
            x = deep(np.r_[ring[:, 0], hole[:, 0]]) + thick + 4
            b = sum(len(q) for q in V)
            V.append(np.r_[np.c_[x[:6], ring[:, 1], ring[:, 0]], np.c_[x[6:], hole[:, 1], hole[:, 0]], np.c_[x[6:] - thick, hole[:, 1], hole[:, 0]]])
            i, j = np.arange(6), (np.arange(6) + 1) % 6
            F += [np.stack([i, i + 6, j + 6], 1) + b, np.stack([i, j + 6, j], 1) + b, np.stack([i + 6, i + 12, j + 12], 1) + b, np.stack([i + 6, j + 12, j + 6], 1) + b]
    add("satin", *solid.creased(np.vstack(V), np.vstack(F), 25))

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


def badge(add):
    # the red arrowhead: it lies on the beak between the lights
    slope = lambda q, more=0: np.interp(q[:, 1], [540, 552, 622, 692], [1053, 1048, 1018, 986]) + more - np.abs(q[:, 0]) * 0.1
    outline = lambda g: np.array([(0, 548 + g * 3.4), (12 - g * 0.9, 600), (30 - g * 1.5, 664 - g * 1.2), (9, 652 - g * 0.9), (0, 646 - g * 0.6), (-9, 652 - g * 0.9), (-(30 - g * 1.5), 664 - g * 1.2), (-(12 - g * 0.9), 600)])
    add("steel", *prism(outline(0), lambda q: slope(q, -8), lambda q: slope(q, 7), 1.2), mirror=False)
    add("red", *prism(outline(4.2), lambda q: slope(q, 5), lambda q: slope(q, 8.4), 1.0), mirror=False)
    # the name in the grille, on the left side only
    quads, long = word("PONTIAC", 1.9, 0)
    k = 96 / long

    def place(q):
        z = -(258 + q[:, 0] * k)
        return np.c_[np.interp(-z, [50, 372], [932, 864]) + 29, 563 + q[:, 1] * k, z], np.array([1.0, 0, 0])

    add("steel", *ribbons(quads, place), mirror=False)


def front(add, nose, LIGHTS):
    # amber lights in the slot below the bumper, dark behind
    base = lambda z: np.interp(np.abs(z), [0, 110, 270, 430, 570], [1010, 993, 962, 937, 914])
    slot = np.array([(0, 310), (640, 310), (640, 452), (0, 452)], float)
    add("black", *flat(slot, lambda z: base(z) - 95))
    for k in range(4):
        y = 356 + k * 12.4
        add("amber", *prism(box(350, 476, y, y + 12.0, 2, 2), lambda q: base(q[:, 0]) - 60, lambda q: base(q[:, 0]) - 7 - 0.0016 * np.maximum(q[:, 0] - 440, 0) ** 2 * 8, 2.6))
    # gold lines: around the lights, on the edge of the bumper, along the bottom
    v, _, _ = nose.mesh()
    out = -polygon_distance(v[:, [2, 1]], LIGHTS)
    add("line", *band(nose, 2.4 - out + 12.6, 2.4 + out - 12.6, v[:, 1] - 492, v[:, 1] - 470 - 0.2 * (v[:, 2] - 700), v[:, 0] - 720))
    t = np.repeat(nose.t, len(nose.s))
    long = np.linalg.norm(np.diff(nose.points[:, 40], axis=0), axis=1).sum()
    for row, wide in ((10, 2.3), (len(nose.v) - 4, 2.6)):
        d = (t - nose.v[row]) * long
        add("line", *band(nose, wide + d, wide - d))


def behind(add, nose):
    v, n, f = nose.mesh()
    at = v[f].mean(1)
    f = f[(at[:, 0] < SEAM + 14) & (at[:, 0] > SEAM - 40) & (at[:, 1] > 300)]
    used, f = np.unique(f, return_inverse=True)
    add("black", v[used] - n[used] * 7, n[used], f.reshape(-1, 3))


def lettering(add, nose):
    """TRANS AM over the left lights, traced from the photos: millimeters across, height 0..28."""
    from scipy.interpolate import LinearNDInterpolator
    from shapely.geometry import Polygon, box as block
    from shapely.ops import unary_union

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
        add("line", *solid.outward((w + m * 0.3) * [1, 1, -1], m * [1, 1, -1], f), mirror=False)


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


def wheel(add, x):
    """One wheel, the outside looks to the right (z)."""
    at = lambda piece: (piece[0] + [x, AXLE, 0], *piece[1:])
    tread = [(322, 846)]
    for z in (822, 787, 751, 715, 680):
        r = TIRE - abs(z - 751) ** 2 * 0.0007
        tread += [(r, z + 5), (r - 7, z + 4), (r - 7, z - 4), (r, z - 5)]
    profile = [(193, 838), (199, 847), (212, 856), (236, 863), (238, 864.5), (262, 865), (266, 864), (290, 861), (311, 854)] + tread + [(322, 656), (300, 643), (262, 637), (215, 646), (194, 664)]
    add("rubber", *at(solid.turned(profile, 84, angle=32)))
    add("bucket", *at(solid.turned([(187, 832), (183, 800), (176, 770), (172, 700), (174, 700), (178, 770), (185, 800), (189, 832)], 60, angle=40)))
    add("rim", *at(solid.turned([(181, 834), (182, 838), (187, 846), (193, 850), (197, 849), (199, 844), (196, 836), (190, 830)], 72, angle=60)))
    add("black", *at(solid.turned([(20, 770), (178, 770), (178, 765), (20, 765)], 40)))
    # the snowflake: ten webs that fork on their way out
    r, t = np.meshgrid(np.r_[np.linspace(40, 60, 4), np.linspace(64, 187, 42)], np.radians(np.linspace(-18, 18, 41)), indexing="ij")
    face = lambda r: 836 - 11 * np.clip((187 - r) / 147, 0, 1) ** 1.4
    v = np.c_[(r * np.cos(t)).ravel(), (r * np.sin(t)).ravel(), face(r).ravel()]
    c = r.shape[1]
    i, j = np.meshgrid(np.arange(r.shape[0] - 1), np.arange(c - 1), indexing="ij")
    a = (i * c + j).ravel()
    f = np.concatenate([np.stack([a, a + c, a + c + 1], 1), np.stack([a, a + c + 1, a + 1], 1)])
    polar = lambda r, d: (r * np.cos(np.radians(d)), r * np.sin(np.radians(d)))
    long = [polar(46, -18), polar(126, -18), polar(192, -4.5), polar(192, 4.5), polar(126, 18), polar(46, 18)]
    forks = [[polar(126, s * 18), polar(192, s * 18 - 13.5), polar(192, s * 18 + 13.5)] for s in (1, -1)]
    R = np.hypot(v[:, 0], v[:, 1])
    d = np.minimum(polygon_distance(v[:, :2], long) - 6.6, np.minimum(R - 62, 182 - R))
    for fork in forks:
        d = np.maximum(d, np.minimum(polygon_distance(v[:, :2], fork) - 6.6, 182 - R))
    n = np.tile([0.0, 0, 1], (len(v), 1))
    v, n, f, edge = clip(v, n, f, -d)
    plate, wall = (v, n, f), fold(v, n, edge, [(0.7, 0.3), (1.3, 1.6), (2.6, 34)])
    for k in range(10):
        w = np.radians(36 * k)
        turn = np.array([[np.cos(w), np.sin(w), 0], [-np.sin(w), np.cos(w), 0], [0, 0, 1]])
        add("rim", *at((plate[0] @ turn, plate[1] @ turn, plate[2])))
        add("bucket", *at((wall[0] @ turn, wall[1] @ turn, wall[2])))
    add("steel", *at(solid.turned([(0, 874), (25, 874), (29, 872), (31, 867), (33, 850), (36, 836), (47, 832), (49, 824), (0, 824)], 40, angle=30)))
    add("black", *at(solid.turned([(0, 875), (22.5, 875), (23, 873), (0, 873)], 28)))
    add("red", *at(solid.turned([(6, 875.6), (13, 875.6), (13, 875), (6, 875)], 24)))
    for k in range(5):
        w = np.radians(72 * k + 18)
        add("steel", *at(solid.turned([(0, 850), (6, 850), (8.5, 846), (9, 828), (0, 828)], 6, center=(60 * np.cos(w), 60 * np.sin(w)))))


def add_parts(add, nose, edge, heights, old, LIGHTS):
    lights(add, nose, edge, LIGHTS)
    badge(add)
    front(add, nose, LIGHTS)
    behind(add, nose)
    lettering(add, nose)
    arch(add, old["260"], 0)
    arch(add, old["13"], REAR)
    scoop(add, heights)
    for x in (0, REAR):
        wheel(add, x)
    add("amber", *old["128"], mirror=False)
    for name in ("218", "221", "209", "155", "224", "230", "188", "194"):
        add("cabin", *old[name], mirror=False)
