"""Small tools to make solid things out of outlines, tubes and circles. All sizes in millimeters."""
import io
import json
import struct

import fast_simplification
import mapbox_earcut
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates
from shapely.geometry import Polygon
from skimage.measure import marching_cubes


# ---------- surfaces out of a field: below 0 is inside ----------
def rounded(outline, times=2):
    """Cuts the corners of a closed outline (Chaikin)."""
    p = np.asarray(outline, float)
    for _ in range(times):
        q = np.roll(p, -1, 0)
        p = np.stack([p * 0.75 + q * 0.25, p * 0.25 + q * 0.75], 1).reshape(-1, 2)
    return p


def depth_in(outline, x, y):
    """Distance to the outline, positive inside."""
    a = outline
    b = np.roll(a, -1, 0)
    best = np.full(x.shape, 1e9)
    inside = np.zeros(x.shape, bool)
    for (ax, ay), (bx, by) in zip(a, b):
        dx, dy = bx - ax, by - ay
        t = np.clip(((x - ax) * dx + (y - ay) * dy) / max(dx * dx + dy * dy, 1e-9), 0, 1)
        best = np.minimum(best, np.hypot(x - ax - t * dx, y - ay - t * dy))
        with np.errstate(divide="ignore", invalid="ignore"):
            inside ^= ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (by - ay) + ax)
    return np.where(inside, best, -best)


def near(keys, x, y, blur):
    """Values given at a few places, mixed smoothly in between. keys: x, y, value..."""
    keys = np.asarray(keys, float)
    total = np.zeros(x.shape)
    out = [np.zeros(x.shape) for _ in range(keys.shape[1] - 2)]
    for key in keys:
        weight = 1 / ((x - key[0]) ** 2 + (y - key[1]) ** 2 + blur**2) ** 2
        total += weight
        for value, k in zip(out, key[2:]):
            value += weight * k
    return [value / total for value in out]


def pillow(outline, keys, z=0, holes=(), blur=45, power=2.4, corners=2):
    """An outline seen from the side with some thickness: rounded edges, almost flat in the middle.
    keys: x, y, how far the rounding reaches in, half the thickness and (if not all the same) z."""
    outline = rounded(outline, corners)
    holes = [rounded(hole, corners) for hole in holes]

    def field(x, y, zz):
        d = depth_in(outline, x[:, :, 0], y[:, :, 0])
        for hole in holes:
            d = np.minimum(d, -depth_in(hole, x[:, :, 0], y[:, :, 0]))
        if np.ndim(keys[0]) == 0:
            reach, half = np.full(d.shape, float(keys[0])), np.full(d.shape, float(keys[1]))
            middle = []
        else:
            reach, half, *middle = near(keys, x[:, :, 0], y[:, :, 0], blur)
        edge = 1 - np.clip(d / reach, -6, 1)
        side = np.abs(zz - (middle[0][:, :, None] if middle else z)) / half[:, :, None]
        return ((edge[:, :, None] ** power + side**power) ** (1 / power) - 1) * np.minimum(reach, half)[:, :, None]

    field.box = (*outline.min(0), *outline.max(0))
    return field


def curve(points, steps=60):
    """A smooth line through all points (Catmull-Rom), evenly spaced."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        t = np.linspace(0, 1, 24, endpoint=False)[:, None]
        a, b, c, d = p[i - 1 : i + 3]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    out = np.vstack([*out, p[-2:-1]])
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(out[:, :3], axis=0), axis=1))]
    at = np.linspace(0, along[-1], steps)
    return np.stack([np.interp(at, along, out[:, k]) for k in range(out.shape[1])], 1)


def calmed(outline, soft, steps=240):
    """A closed line through the points without the small bumps of a hand-drawn one."""
    p = curve([*outline, outline[0]], steps + 1)[:-1]
    length = np.linalg.norm(p - np.roll(p, 1, 0), axis=1).sum()
    return gaussian_filter1d(p, soft / length * steps, axis=0, mode="wrap")


def limb(points, power=2.3, steps=40):
    """A tube that runs through the picture. points: x, y, z, half height in the picture, half thickness."""
    path = curve(points, steps)

    def field(x, y, zz):
        px, py = x[:, :, 0], y[:, :, 0]
        best = np.full(px.shape, 1e9)
        found = [np.zeros(px.shape) for _ in range(3)]
        for a, b in zip(path[:-1], path[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            t = np.clip(((px - a[0]) * dx + (py - a[1]) * dy) / max(dx * dx + dy * dy, 1e-9), 0, 1)
            off = np.hypot(px - a[0] - t * dx, py - a[1] - t * dy)
            closer = off < best
            best = np.where(closer, off, best)
            for k in range(3):
                found[k] = np.where(closer, a[2 + k] + t * (b[2 + k] - a[2 + k]), found[k])
        z, high, thick = found
        side = np.abs(zz - z[:, :, None]) / thick[:, :, None]
        return (((best / high)[:, :, None] ** power + side**power) ** (1 / power) - 1) * np.minimum(high, thick)[:, :, None]

    reach = path[:, 3].max()
    field.box = (path[:, 0].min() - reach, path[:, 1].min() - reach, path[:, 0].max() + reach, path[:, 1].max() + reach)
    return field


def mirrored(field):
    other = lambda x, y, z: field(x, y, -z)
    other.box = field.box
    return other


def melt(a, b, soft):
    h = np.clip(0.5 + 0.5 * (b - a) / soft, 0, 1)
    return b + (a - b) * h - soft * h * (1 - h)


class Volume:
    """A block of space filled with fields that melt into each other."""

    def __init__(self, box, half, step):
        x0, y0, x1, y1 = box
        z0, z1 = (-half, half) if np.ndim(half) == 0 else half
        pad = 3 * step
        self.step = step
        self.start = np.array([x0 - pad, y0 - pad, z0 - pad])
        self.axes = [np.arange(a - pad, b + pad, step) for a, b in ((x0, x1), (y0, y1), (z0, z1))]
        self.values = np.full([len(axis) for axis in self.axes], 1e3, np.float32)

    def add(self, field, soft=0.0, margin=26):
        x0, y0, x1, y1 = field.box
        i = np.searchsorted(self.axes[0], [x0 - margin, x1 + margin])
        j = np.searchsorted(self.axes[1], [y0 - margin, y1 + margin])
        block = (slice(*i), slice(*j))
        x, y, z = np.meshgrid(self.axes[0][block[0]], self.axes[1][block[1]], self.axes[2], indexing="ij", sparse=False)
        new = field(x, y, z).astype(np.float32)
        self.values[block] = melt(self.values[block], new, soft) if soft else np.minimum(self.values[block], new)
        return self

    def cut(self, outline, gap=0.0, keep=False):
        """Takes away everything inside an outline seen from the side, or everything outside of it."""
        x, y = np.meshgrid(self.axes[0], self.axes[1], indexing="ij")
        d = depth_in(np.asarray(outline, float), x, y).astype(np.float32)
        self.values = np.maximum(self.values, (gap - d if keep else d + gap)[:, :, None])
        return self

    def at(self, points, slope=False):
        grid = ((points - self.start) / self.step).T
        if not slope:
            return map_coordinates(self.values, grid, order=1, mode="nearest")
        smooth = gaussian_filter(np.clip(self.values, -30, 30), 1.1)
        g = np.stack([
            map_coordinates(smooth, grid + np.eye(3)[k][:, None], order=1, mode="nearest")
            - map_coordinates(smooth, grid - np.eye(3)[k][:, None], order=1, mode="nearest")
            for k in range(3)
        ], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def surface(self, triangles):
        v, f, _, _ = marching_cubes(self.values, 0.0, spacing=(self.step,) * 3)
        v = v + self.start
        for _ in range(4):
            if len(f) > triangles * 1.05:
                v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_count=triangles, agg=4)
        v = np.asarray(v, float)
        return outward(v, self.at(v, slope=True), np.asarray(f))

    def front(self, xy, side=1):
        """How far out the surface is at these places, seen from the side."""
        z = self.axes[2] if side > 0 else self.axes[2][::-1]
        grid = np.stack([(xy[:, 0] - self.start[0]) / self.step, (xy[:, 1] - self.start[1]) / self.step], 0)
        columns = np.stack([map_coordinates(self.values[:, :, k], grid, order=1, mode="nearest") for k in range(len(self.axes[2]))], 1)
        if side < 0:
            columns = columns[:, ::-1]
        last = columns.shape[1] - 1 - np.argmax((columns < 0)[:, ::-1], 1)
        row = np.arange(len(xy))
        a, b = columns[row, last], columns[row, np.minimum(last + 1, columns.shape[1] - 1)]
        return z[last] + (z[1] - z[0]) * a / np.where(a - b == 0, 1, a - b)


# ---------- surfaces out of numbers ----------
def outward(v, n, f):
    """Turns every triangle to the side its normals look at."""
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    wrong = (face * n[f].sum(1)).sum(1) < 0
    f = f.copy()
    f[wrong] = f[wrong][:, ::-1]
    return v, n, f


def creased(v, f, angle=35):
    """Normals for a plain mesh: round where it bends a little, sharp where it bends a lot."""
    v = np.asarray(v, float)
    f = np.asarray(f)
    _, place = np.unique(np.round(v / 1e-3).astype(np.int64), axis=0, return_inverse=True)
    place = place.ravel()
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    keep = np.linalg.norm(face, axis=1) > 1e-9
    f, face = f[keep], face[keep]
    unit = face / np.linalg.norm(face, axis=1, keepdims=True)
    corner = place[f].ravel()
    owner = np.repeat(np.arange(len(f)), 3)
    order = np.argsort(corner, kind="stable")
    count = np.bincount(corner)
    count = count[count > 0]
    start = np.r_[0, np.cumsum(count)[:-1]]
    left = np.repeat(order, np.repeat(count, count))
    right = order[np.concatenate([np.tile(np.arange(s, s + c), c) for s, c in zip(start, count)])]
    close = (unit[owner[left]] * unit[owner[right]]).sum(1) > np.cos(np.radians(angle))
    n = np.zeros((len(corner), 3))
    np.add.at(n, left[close], face[owner[right[close]]])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    p = v[f].reshape(-1, 3)
    _, first, index = np.unique(np.round(np.hstack([p * 200, n * 60])).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return p[first], n[first], index.reshape(-1, 3)


def closed(v, f, angle=35):
    """The same, and makes sure that the outside is outside."""
    f = np.asarray(f)
    p = np.asarray(v, float)[f]
    if np.einsum("ij,ij->i", p[:, 0], np.cross(p[:, 1], p[:, 2])).sum() < 0:
        f = f[:, ::-1]
    return creased(v, f, angle)


def turned(profile, around=96, center=(0, 0), wave=None, closed_profile=True, angle=35):
    """Turned on a lathe. profile: radius, z. wave(angle, radius) moves the radius."""
    profile = np.asarray(profile, float)
    turn = np.arange(around) / around * 2 * np.pi
    r = np.repeat(profile[None, :, 0], around, 0)
    if wave:
        r = wave(turn[:, None], r)
    v = np.stack([center[0] + r * np.cos(turn)[:, None], center[1] + r * np.sin(turn)[:, None], np.repeat(profile[None, :, 1], around, 0)], -1)
    n = len(profile)
    i, j = np.meshgrid(np.arange(around), np.arange(n if closed_profile else n - 1), indexing="ij")
    a, b, c, d = i * n + j, (i + 1) % around * n + j, (i + 1) % around * n + (j + 1) % n, i * n + (j + 1) % n
    f = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
    return closed(v.reshape(-1, 3), f, angle)


def swept(path, wide, high, around=12, up=(0, 1, 0), angle=50, turn=0.0):
    """A ring pulled along a line, with both ends closed. wide and high: half sizes along the way."""
    path = np.asarray(path, float)
    wide, high = np.broadcast_to(wide, len(path)), np.broadcast_to(high, len(path))
    ahead = np.gradient(path, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    side = np.cross(ahead, up)
    side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    over = np.cross(side, ahead)
    t = np.arange(around) / around * 2 * np.pi + turn
    rings = path[:, None] + side[:, None] * (np.cos(t) * wide[:, None])[..., None] + over[:, None] * (np.sin(t) * high[:, None])[..., None]
    v = np.vstack([rings.reshape(-1, 3), path[:1], path[-1:]])
    i, j = np.meshgrid(np.arange(len(path) - 1), np.arange(around), indexing="ij")
    a, b, c, d = i * around + j, i * around + (j + 1) % around, (i + 1) * around + (j + 1) % around, (i + 1) * around + j
    f = [np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)]
    j = np.arange(around)
    last = (len(path) - 1) * around
    f.append(np.stack([np.full(around, len(v) - 2), (j + 1) % around, j], -1))
    f.append(np.stack([np.full(around, len(v) - 1), last + j, last + (j + 1) % around], -1))
    return closed(v, np.concatenate(f), angle)


def triangles_of(shape):
    rings = [np.asarray(shape.exterior.coords)[:-1], *[np.asarray(ring.coords)[:-1] for ring in shape.interiors]]
    points = np.vstack(rings)
    return points, mapbox_earcut.triangulate_float64(points, np.cumsum([len(ring) for ring in rings])).reshape(-1, 3), rings


def cut(shape, z0, z1, angle=35):
    """A flat shape cut out of a plate."""
    pieces = []
    for part in getattr(shape, "geoms", [shape]):
        if part.is_empty or part.area < 0.05:
            continue
        points, faces, rings = triangles_of(part)
        n = len(points)
        v = np.vstack([np.c_[points, np.full(n, z0)], np.c_[points, np.full(n, z1)]])
        a, b, c = points[faces[:, 0]], points[faces[:, 1]], points[faces[:, 2]]
        sign = np.cross(np.c_[b - a, np.zeros(len(a))], np.c_[c - a, np.zeros(len(a))])[:, 2] < 0
        faces = np.where(sign[:, None], faces[:, ::-1], faces)
        f = [faces + n, faces[:, ::-1]]
        start = 0
        for ring in rings:
            i = np.arange(len(ring)) + start
            j = np.roll(i, -1)
            # counter clockwise outside, clockwise in holes: the wall always looks away from the metal
            area = np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1])
            if (area > 0) != (start == 0):
                i, j = j, i
            f += [np.stack([i, j, j + n], -1), np.stack([i, j + n, i + n], -1)]
            start += len(ring)
        pieces.append(creased(v, np.concatenate(f), angle))
    return joined(pieces)


def plate(outline, z0, z1, bevel=2.0, steps=3, corners=1, longest=2.6):
    """Flat parts with a soft edge on the side that looks at us (z1)."""
    ring = rounded(outline, corners)
    ring = Polygon(ring).simplify(0.12)
    ring = np.asarray(ring.exterior.coords)[:-1]
    if np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1]) < 0:
        ring = ring[::-1]
    far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([ring, ring[:1]]), axis=0), axis=1))]
    at = np.unique(np.concatenate([np.linspace(a, b, max(1, int(np.ceil((b - a) / longest))) + 1)[:-1] for a, b in zip(far, far[1:])]))
    ring = np.stack([np.interp(at, far, np.r_[ring[:, k], ring[0, k]]) for k in range(2)], 1)
    ahead = np.roll(ring, -1, 0) - np.roll(ring, 1, 0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    inside = np.stack([-ahead[:, 1], ahead[:, 0]], 1)
    n, turns = len(ring), np.linspace(0, np.pi / 2, steps + 1)
    rows = [np.c_[ring, np.full(n, z0)]]
    rows += [np.c_[ring + inside * bevel * (1 - np.cos(t)), np.full(n, z1 - bevel * (1 - np.sin(t)))] for t in turns]
    v, f, i = np.vstack(rows), [], np.arange(n)
    j = np.roll(i, -1)
    for k in range(len(rows) - 1):
        f += [np.stack([i + k * n, j + k * n, j + (k + 1) * n], -1), np.stack([i + k * n, j + (k + 1) * n, i + (k + 1) * n], -1)]
    for k, up in ((0, False), (len(rows) - 1, True)):
        flat = v[k * n : (k + 1) * n, :2]
        lid = mapbox_earcut.triangulate_float64(flat, np.array([n])).reshape(-1, 3)
        a, b, c = (flat[lid[:, m]] for m in range(3))
        sign = (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0] > 0
        f.append(np.where((sign == up)[:, None], lid, lid[:, ::-1]) + k * n)
    return creased(v, np.concatenate(f), 40)


def joined(pieces):
    v, n, f, start = [], [], [], 0
    for piece in pieces:
        v.append(piece[0]), n.append(piece[1]), f.append(piece[2] + start)
        start += len(piece[0])
    return np.vstack(v), np.vstack(n), np.vstack(f)


def flipped(piece):
    """The same thing on the other side of the bicycle."""
    v, n, f = piece
    return v * [1, 1, -1], n * [1, 1, -1], f[:, ::-1]


def circle(r, center=(0, 0), steps=48):
    t = np.arange(steps) / steps * 2 * np.pi
    return Polygon(np.stack([center[0] + r * np.cos(t), center[1] + r * np.sin(t)], 1))


def rod(a, b, r, around=8, ends=None):
    a, b = np.asarray(a, float), np.asarray(b, float)
    up = (0, 1, 0) if abs((b - a)[1]) < 0.9 * np.linalg.norm(b - a) else (1, 0, 0)
    return swept(np.stack([a, b]), [r, ends or r], [r, ends or r], around, up)


def finer(points, faces, longest):
    """Splits every edge that is longer than this, without leaving gaps. What follows x, y, z of a point is mixed too."""
    points = [tuple(p) for p in points]
    faces = [tuple(f) for f in faces]
    while True:
        middle = {}
        for f in faces:
            for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
                key = (min(a, b), max(a, b))
                if key not in middle and np.linalg.norm(np.subtract(points[a][:3], points[b][:3])) > longest:
                    middle[key] = len(points)
                    points.append(tuple(np.add(points[a], points[b]) / 2))
        if not middle:
            return np.array(points), np.array(faces)
        out = []
        for a, b, c in faces:
            ab, bc, ca = (middle.get((min(p, q), max(p, q))) for p, q in ((a, b), (b, c), (c, a)))
            ring = [i for i in (a, ab, b, bc, c, ca) if i is not None]
            if len(ring) == 6:
                out += [(a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca)]
            elif len(ring) == 5:  # from the corner between the two split edges
                k = next(i for i, (p, q) in enumerate(((ca, ab), (ab, bc), (bc, ca))) if p is not None and q is not None)
                corner, before, after = ((a, ca, ab), (b, ab, bc), (c, bc, ca))[k]
                far1, far2 = ((c, b), (a, c), (b, a))[k]
                out += [(corner, after, before), (before, after, far2), (before, far2, far1)]
            elif len(ring) == 4:
                if ab is not None:
                    out += [(a, ab, c), (ab, b, c)]
                elif bc is not None:
                    out += [(b, bc, a), (bc, c, a)]
                else:
                    out += [(c, ca, b), (ca, a, b)]
            else:
                out.append((a, b, c))
        faces = out


# ---------- a file ----------
def write(path, name, v, n, f, uv, picture, shine, more=None):
    """One mesh with one material as a .glb. picture: its colors, shine: roughness (green) and metalness (blue).
    more: parts that can move, name: (where their zero is, v, n, f, uv)."""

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
        "asset": {"version": "2.0", "generator": "scripts/bicycle/solid.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": name, "mesh": 0}],
        "meshes": [{"name": name, "primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}, "indices": 3, "material": 0}]}],
        "materials": [{"name": name, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 1}}}],
        "textures": [{"source": 0, "sampler": 0}, {"source": 1, "sampler": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9729, "wrapS": 33071, "wrapT": 33071}],
        "images": [{"name": f"{name}_color", "mimeType": "image/png", "bufferView": 4}, {"name": f"{name}_shine", "mimeType": "image/png", "bufferView": 5}],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(v), "type": "VEC3", "min": low, "max": high},
            {"bufferView": 1, "componentType": 5126, "count": len(v), "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": len(v), "type": "VEC2"},
            {"bufferView": 3, "componentType": 5125, "count": f.size, "type": "SCALAR"},
        ],
        "bufferViews": views,
        "buffers": [{"byteLength": len(blob)}],
    }
    for part, (at, *numbers) in (more or {}).items():
        first = len(model["accessors"])
        for k, (values, kind) in enumerate(zip(numbers[:2] + numbers[3:] + numbers[2:3], ("VEC3", "VEC3", "VEC2", "SCALAR"))):
            chunk = values.astype("<u4" if kind == "SCALAR" else "<f4").tobytes()
            model["accessors"].append({"bufferView": len(views), "componentType": 5125 if kind == "SCALAR" else 5126, "count": values.size if kind == "SCALAR" else len(values), "type": kind})
            if k == 0:
                model["accessors"][-1].update(min=values.astype("<f4").min(0).tolist(), max=values.astype("<f4").max(0).tolist())
            views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(chunk)})
            blob += chunk
        model["nodes"][0].setdefault("children", []).append(len(model["nodes"]))
        model["nodes"].append({"name": part, "mesh": len(model["meshes"]), "translation": list(map(float, at))})
        attributes = {"POSITION": first, "NORMAL": first + 1, "TEXCOORD_0": first + 2}
        model["meshes"].append({"name": part, "primitives": [{"attributes": attributes, "indices": first + 3, "material": 0}]})
    model["buffers"][0]["byteLength"] = len(blob)
    text = json.dumps(model).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as file:
        file.write(struct.pack("<4sIIII", b"glTF", 2, 28 + len(text) + len(blob), len(text), 0x4E4F534A) + text + struct.pack("<II", len(blob), 0x004E4942) + blob)
