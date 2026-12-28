"""Thin sheets of metal: smooth surfaces from a net of points, cut along lines, with folded edges."""
import numpy as np
from scipy.interpolate import Akima1DInterpolator, CubicSpline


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
        du = np.gradient(self.points, axis=1)
        dv = np.gradient(self.points, axis=0)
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


def fold(v, n, edge, steps, last=False):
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
    for _ in range(3):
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
