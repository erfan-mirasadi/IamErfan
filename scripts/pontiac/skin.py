"""Thin sheets of metal: smooth surfaces from a net of points, cut along lines, with folded edges."""
import mapbox_earcut
import numpy as np
from scipy.interpolate import Akima1DInterpolator, CubicSpline, RegularGridInterpolator
from shapely.geometry import box
from shapely.prepared import prep


class Sheet:
    """A smooth surface through a net of points, net[row][station] = x, y, z."""

    def __init__(self, net, nu, nv, along=None, down=None):
        net = np.asarray(net, float)
        rows, stations = net.shape[:2]
        u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(net, axis=1), axis=2).mean(0))]
        v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(net, axis=0), axis=2).mean(1))]
        self.u, self.v = u / u[-1], v / v[-1]
        self.net = net
        self.cross = CubicSpline(self.u, net, axis=1)
        s = np.linspace(0, 1, nu) if along is None else along
        t = np.linspace(0, 1, nv) if down is None else down
        self.s, self.t = s, t
        self.points = self.at(s, t)
        self.move(0)

    def move(self, way):
        self.points = self.points + way
        # the lines of the net are not evenly spaced: without their places every normal would lean a little
        du = np.gradient(self.points, self.s, axis=1)
        dv = np.gradient(self.points, self.t, axis=0)
        n = np.cross(du, dv)
        self.normals = n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)

    def at(self, s, t):
        rows = self.cross(s)  # rows, s, 3
        return Akima1DInterpolator(self.v, rows, axis=0, method="makima")(t)

    def mesh(self):
        nv, nu = self.points.shape[:2]
        i, j = np.meshgrid(np.arange(nv - 1), np.arange(nu - 1), indexing="ij")
        a = (i * nu + j).ravel()
        f = np.concatenate([np.stack([a, a + 1, a + nu + 1], 1), np.stack([a, a + nu + 1, a + nu], 1)])
        return self.points.reshape(-1, 3).copy(), self.normals.reshape(-1, 3).copy(), f


def clip(v, n, f, d):
    """Keeps the part of a mesh where d > 0, with a clean edge along d = 0. Also gives the edge as pairs."""
    d = np.where(np.abs(d) < 1e-6, 1e-6, d)
    inside = d[f] > 0
    count = inside.sum(1)
    new_v, new_n, made, out, edge = [], [], {}, [f[count == 3]], []

    def between(a, b):
        key = (min(a, b), max(a, b))
        if key not in made:
            t = d[key[0]] / (d[key[0]] - d[key[1]])
            made[key] = len(v) + len(new_v)
            new_v.append(v[key[0]] + (v[key[1]] - v[key[0]]) * t)
            m = n[key[0]] + (n[key[1]] - n[key[0]]) * t
            new_n.append(m / max(np.linalg.norm(m), 1e-9))
        return made[key]

    some = []
    for face, on in zip(f[(count == 1) | (count == 2)], inside[(count == 1) | (count == 2)]):
        k = int(np.argmax(on)) if on.sum() == 1 else int(np.argmin(on))
        a, b, c = face[k], face[(k + 1) % 3], face[(k + 2) % 3]
        p, q = between(a, b), between(a, c)
        if on.sum() == 1:
            some.append((a, p, q))
            edge.append((p, q))
        else:
            some += [(p, b, c), (p, c, q)]
            edge.append((q, p))
    if new_v:
        v, n = np.vstack([v, new_v]), np.vstack([n, new_n])
    if some:
        out.append(np.array(some))
    f = np.concatenate(out)
    used, back = np.unique(f, return_inverse=True)
    where = np.full(len(v), -1)
    where[used] = np.arange(len(used))
    edge = np.array([(where[a], where[b]) for a, b in edge if where[a] >= 0 and where[b] >= 0]).reshape(-1, 2)
    return v[used], n[used], back.reshape(-1, 3), edge


def fold(v, n, edge, steps, last=False, even=3):
    """Folds the edge over: steps are (sideways, inward) in millimeters, seen from the edge.
    sideways goes away from the metal. Gives a new piece with a soft bend, and its last line too."""
    if not len(edge):
        return np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 3), int)
    side = np.zeros_like(v)
    along = v[edge[:, 1]] - v[edge[:, 0]]
    long = np.linalg.norm(along, axis=1, keepdims=True)
    edge, along = edge[long[:, 0] > 1e-6], along[long[:, 0] > 1e-6] / long[long[:, 0] > 1e-6]
    for k in range(2):
        np.add.at(side, edge[:, k], np.cross(along, n[edge[:, k]]))
    used = np.unique(edge)
    where = np.full(len(v), -1)
    where[used] = np.arange(len(used))
    p, m, s = v[used], n[used], side[used]
    s /= np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-9)
    # even out the direction along the line, a cut through triangles is a little ragged
    e = where[edge]
    for _ in range(even):
        soft = s.copy()
        np.add.at(soft, e[:, 0], s[e[:, 1]])
        np.add.at(soft, e[:, 1], s[e[:, 0]])
        s = soft / np.maximum(np.linalg.norm(soft, axis=1, keepdims=True), 1e-9)
    rings = [p] + [p + s * a - m * b for a, b in steps]
    ways = [np.array([1.0, 0.0])] + [np.array(q, float) - np.array(o, float) for o, q in zip([(0, 0)] + steps[:-1], steps)]
    nn = []
    for k in range(len(rings)):
        w = ways[min(k + 1, len(ways) - 1)] + (ways[k] if k else np.array([0.0, 0.0]))
        q = m * w[0] + s * w[1]
        nn.append(m if k == 0 else q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9))
    c, f = len(p), []
    for k in range(len(rings) - 1):
        a, b = e[:, 0] + k * c, e[:, 1] + k * c
        f += [np.stack([a, b + c, b], 1), np.stack([a, a + c, b + c], 1)]
    vv, nv, ff = np.vstack(rings), np.vstack(nn), np.concatenate(f)
    # every triangle looks where its normals look
    t = vv[ff]
    g = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    wrong = (g * nv[ff].sum(1)).sum(1) < 0
    ff[wrong] = ff[wrong][:, ::-1]
    return (vv, nv, ff, rings[-1], e) if last else (vv, nv, ff)


def polygon_distance(points, outline):
    """How deep inside a closed outline (negative: outside)."""
    a = np.asarray(outline, float)
    b = np.roll(a, -1, 0)
    best, inside = np.full(len(points), 1e9), np.zeros(len(points), bool)
    for p, q in zip(a, b):
        w = q - p
        t = np.clip(((points - p) @ w) / max(w @ w, 1e-9), 0, 1)
        best = np.minimum(best, np.linalg.norm(points - p - t[:, None] * w, axis=1))
        crosses = (p[1] > points[:, 1]) != (q[1] > points[:, 1])
        if crosses.any():
            x = p[0] + (points[:, 1] - p[1]) / np.where(q[1] - p[1] == 0, 1e-9, q[1] - p[1]) * (q[0] - p[0])
            inside ^= crosses & (points[:, 0] < x)
    return np.where(inside, best, -best)


def soft_outline(points, radii, steps=6):
    """A polygon with every corner rounded by its own radius."""
    p = np.asarray(points, float)
    out = []
    for i in range(len(p)):
        a, b, c = p[i - 1], p[i], p[(i + 1) % len(p)]
        r = radii[i] if np.ndim(radii) else radii
        u, w = (a - b) / np.linalg.norm(a - b), (c - b) / np.linalg.norm(c - b)
        half = np.arccos(np.clip(u @ w, -1, 1)) / 2
        far = min(r / max(np.tan(half), 1e-6), np.linalg.norm(a - b) * 0.49, np.linalg.norm(c - b) * 0.49)
        s, e = b + u * far, b + w * far
        t = np.linspace(0, 1, steps + 1)[:, None]
        out.append((1 - t) ** 2 * s + 2 * t * (1 - t) * b + t**2 * e)
    return np.vstack(out)


def rounded(corners, radii, longest=36.0, turn=7.0):
    """A closed outline out of straight lines and true arcs, with the direction that looks out of it:
    (points, ways). Unlike soft_outline it stays smooth under chrome. longest: millimeters of a straight
    piece, turn: degrees of one step around a corner."""
    p = np.asarray(corners, float)
    if np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]) < 0:
        p, radii = p[::-1], radii[::-1]
    arcs = []
    for i in range(len(p)):
        a, b, c = p[i - 1], p[i], p[(i + 1) % len(p)]
        u, w = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b)
        out = lambda q: np.array([q[1], -q[0]])
        half = np.arctan2(u[0] * w[1] - u[1] * w[0], u @ w) / 2
        start = b - u * radii[i] * np.tan(half)
        middle = start - out(u) * radii[i]
        first = np.arctan2(*out(u)[::-1])
        t = first + np.linspace(0, 2 * half, int(np.ceil(np.degrees(2 * half) / turn)) + 1)
        ways = np.c_[np.cos(t), np.sin(t)]
        arcs.append((middle + ways * radii[i], ways))
    points, ways = [], []
    for i, (q, n) in enumerate(arcs):
        after = arcs[(i + 1) % len(arcs)][0][0]
        far = np.linalg.norm(after - q[-1])
        t = np.linspace(0, 1, int(np.ceil(far / longest)) + 1)[1:-1, None]
        points += [q, q[-1] + (after - q[-1]) * t]
        ways += [n, np.repeat(n[-1:], len(t), 0)]
    return np.vstack(points), np.vstack(ways)


def enough(points, normals, error, turn, longest, among=None):
    """Which columns of a fine grid are enough: between two of them nothing is further than error away from
    a straight line, and no normal further than turn (radians) from the one in between."""
    among = np.arange(points.shape[1]) if among is None else among
    kept, k = [among[0]], 0

    def fits(a, b):
        w = points[:, b] - points[:, a]
        far = np.linalg.norm(w, axis=1, keepdims=True)
        if far.max() > longest:
            return False
        way = w / np.maximum(far, 1e-9)
        q = points[:, a + 1 : b] - points[:, a : a + 1]
        along = (q * way[:, None]).sum(2, keepdims=True)
        if np.linalg.norm(q - along * way[:, None], axis=2).max(initial=0) > error:
            return False
        t = np.clip(along / np.maximum(far[:, None], 1e-9), 0, 1)
        m = normals[:, a : a + 1] * (1 - t) + normals[:, b : b + 1] * t
        m /= np.linalg.norm(m, axis=2, keepdims=True)
        return np.linalg.norm(m - normals[:, a + 1 : b], axis=2).max(initial=0) < turn

    while k < len(among) - 1:
        n = k + 1
        while n < len(among) - 1 and fits(among[k], among[n + 1]):
            n += 1
        kept.append(among[n])
        k = n
    return np.array(kept)


def tiles(s, t, points, normals, region, halves=(), error=0.2, turn=0.12, longest=90, band=2):
    """A sheet out of as few even tiles as it needs, cut along the border of a region of (s, t). No
    simplifier: every line of the tiles runs along or across the metal, so nothing trembles in the paint.
    halves: columns where one part ends and the next begins, each of them has its own rows."""
    whole = prep(region)
    known, places, faces = {}, [], []

    def place(q):
        key = (round(q[0], 4), round(q[1], 4))
        if key not in known:
            known[key] = len(places)
            places.append(q)
        return known[key]

    def tile(a, b, c, d):
        square = box(s[c], t[a], s[d], t[b])
        if whole.contains(square):
            p, q, r, o = (place(x) for x in ((s[c], t[a]), (s[d], t[a]), (s[d], t[b]), (s[c], t[b])))
            faces.extend([(p, q, r), (p, r, o)])
        elif whole.intersects(square):
            piece = region.intersection(square)
            for part in getattr(piece, "geoms", [piece]):
                if part.geom_type != "Polygon" or part.area < 0.02:
                    continue
                rings = [np.array(ring.coords)[:-1] for ring in (part.exterior, *part.interiors)]
                flat = np.vstack(rings)
                ear = mapbox_earcut.triangulate_float64(flat, np.cumsum([len(r) for r in rings]).astype(np.uint32))
                k = [place(tuple(x)) for x in flat]
                faces.extend((k[x], k[y], k[z]) for x, y, z in ear.reshape(-1, 3))

    for left, right in zip((0, *halves), (*halves, len(s) - 1)):
        half = slice(left, right + 1)
        rows = enough(points[:, half].transpose(1, 0, 2), normals[:, half].transpose(1, 0, 2), error, turn, longest)
        columns = enough(points[:, half], normals[:, half], error, turn, longest)
        for first in range(0, len(rows) - 1, band):
            # every few rows have their own columns, only as many as the metal is bent there
            here = rows[first : first + band + 1]
            some = slice(here[0], here[-1] + 1)
            own = left + enough(points[some, half], normals[some, half], error, turn, longest, columns)
            for a, b in zip(here[:-1], here[1:]):
                for c, d in zip(own[:-1], own[1:]):
                    tile(a, b, c, d)
    # where the tiles on one side of a line have more points on it than the ones on the other side, those
    # get them too: no gaps
    at = np.array(places)
    for along in (0, 1):
        level = {}
        for k, y in enumerate(np.round(at[:, 1 - along], 4)):
            level.setdefault(y, []).append(k)
        level = {y: sorted(k, key=lambda i: at[i, along]) for y, k in level.items() if len(k) > 2}
        done = []
        for face in faces:
            for i in range(3):
                a, b, c = face[i], face[(i + 1) % 3], face[(i + 2) % 3]
                y = np.round(at[a, 1 - along], 4)
                if y == np.round(at[b, 1 - along], 4) and y in level:
                    lo, hi = sorted((at[a, along], at[b, along]))
                    between = [k for k in level[y] if lo + 1e-4 < at[k, along] < hi - 1e-4]
                    if between:
                        line = [a, *(between if at[a, along] < at[b, along] else between[::-1]), b]
                        done += [(p, q, c) for p, q in zip(line[:-1], line[1:])]
                        break
            else:
                done.append(face)
        faces = done
    ask = [RegularGridInterpolator((t, s), q, bounds_error=False, fill_value=None) for q in (points, normals)]
    q = np.array(places)[:, ::-1]
    v, n = ask[0](q), ask[1](q)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    f = np.array([x for x in faces if len(set(x)) == 3])
    w = v[f]
    g = np.cross(w[:, 1] - w[:, 0], w[:, 2] - w[:, 0])
    f = f[np.linalg.norm(g, axis=1) > 1e-4]
    wrong = (g[np.linalg.norm(g, axis=1) > 1e-4] * n[f].sum(1)).sum(1) < 0
    f[wrong] = f[wrong][:, ::-1]
    # the border: edges that belong to one triangle only, with the metal on their left
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    _, back, count = np.unique(np.sort(e, axis=1), axis=0, return_inverse=True, return_counts=True)
    return v, n, f, e[count[back.ravel()] == 1]
