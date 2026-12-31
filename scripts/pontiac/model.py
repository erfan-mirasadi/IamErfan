"""The car of 1977 as an artist built it (Pontiac Firebird / Trans Am by kanistra, sketchfab.com), in place
of the body that was made from the one of 1970. Its cabin is an empty tub: the one of the car in the
repo stays (pack.mjs).

Usage: python model.py <folder of the model: its .gltf, .bin and images> <work dir>
       node pack.mjs <work dir> <repo root> --model
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

from decals import LEFT, RANGE, SIZE, TOP

folder, work = Path(sys.argv[1]), Path(sys.argv[2])
NUMBERS = {5120: "i1", 5121: "u1", 5122: "i2", 5123: "u2", 5125: "u4", 5126: "f4"}
WIDE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
# millimeters of the model: its front axle, the floor its front tires are pressed on (ours is 44 below zero),
# its middle
AXLE_AHEAD, DOWN, MIDDLE = 1635, 54, 12.5
FLOOR = -47  # the lowest point of every tire: a little under the floor, as rubber gives way
# it was parked with the wheel turned to the right: so its left rim looks at the camera (STEER, TIRE in place.js)
STEER, PIN = np.radians(26), 712


def turned(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def meshes():
    """Every material of the model in our frame: millimeters, x ahead of the front axle, y up, z to the right."""
    file = json.loads(next(folder.glob("*.gltf")).read_text())
    raw = (folder / file["buffers"][0]["uri"]).read_bytes()

    def numbers(i):
        a = file["accessors"][i]
        view = file["bufferViews"][a["bufferView"]]
        kind, wide = np.dtype(NUMBERS[a["componentType"]]), WIDE[a["type"]]
        at = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.array(np.ndarray((a["count"], wide), kind, raw, at, (view.get("byteStride", kind.itemsize * wide), kind.itemsize)))

    def place(node):
        if "matrix" in node:
            return np.array(node["matrix"], float).reshape(4, 4).T
        m = np.eye(4)
        m[:3, :3] = turned(node.get("rotation", [0, 0, 0, 1])) * np.array(node.get("scale", [1, 1, 1]))
        m[:3, 3] = node.get("translation", [0, 0, 0])
        return m

    ours = np.array([[0, 0, 10.0], [0, 10.0, 0], [-10.0, 0, 0]])  # it is in centimeters, its front looks along z
    found = {}

    def walk(i, above):
        node = file["nodes"][i]
        world = above @ place(node)
        for p in file["meshes"][node["mesh"]]["primitives"] if "mesh" in node else []:
            to = ours @ world[:3, :3]
            v = numbers(p["attributes"]["POSITION"]) @ to.T + ours @ world[:3, 3] - [AXLE_AHEAD, DOWN, MIDDLE]
            n = numbers(p["attributes"]["NORMAL"]) @ np.linalg.inv(to)
            uv = numbers(p["attributes"]["TEXCOORD_0"]) if "TEXCOORD_0" in p["attributes"] else np.zeros((len(v), 2))
            found.setdefault(file["materials"][p["material"]]["name"], []).append((v, n / np.linalg.norm(n, axis=1, keepdims=True), uv, numbers(p["indices"]).reshape(-1, 3).astype(int)))
        for child in node.get("children", []):
            walk(child, world)

    for i in file["scenes"][0]["nodes"]:
        walk(i, np.eye(4))
    for name, list_ in found.items():
        first = np.cumsum([0] + [len(q[0]) for q in list_])
        yield (name, *(np.vstack([q[k] for q in list_]) for k in range(3)), np.vstack([q[3] + at for q, at in zip(list_, first)]))


def islands(v, f):
    """Which piece every triangle belongs to: pieces touch nowhere."""
    _, same = np.unique(np.round(v / 0.5).astype(np.int64), axis=0, return_inverse=True)
    g = same.ravel()[f]
    count = g.max() + 1
    _, of = connected_components(coo_matrix((np.ones(len(g) * 2), (np.r_[g[:, 0], g[:, 1]], np.r_[g[:, 1], g[:, 2]])), shape=(count, count)), directed=False)
    return of[g[:, 0]]


def picture(name):
    return np.asarray(Image.open(folder / "images" / name).convert("RGB")).astype(float)


def shade(name, uv, f):
    """The colour of a picture in the middle of every triangle: red, green, blue."""
    map_ = picture(name)
    u = uv[f].mean(1) % 1
    return map_[(u[:, 1] * map_.shape[0]).astype(int), (u[:, 0] * map_.shape[1]).astype(int)].T


def wheels(v, n, f):
    """Every tire stands on the floor, the front ones are steered."""
    turn = np.array([[np.cos(STEER), 0, np.sin(STEER)], [0, 1, 0], [-np.sin(STEER), 0, np.cos(STEER)]])
    for x in (v[:, 0] > -1400, v[:, 0] < -1400):
        for z in (v[:, 2] > 0, v[:, 2] < 0):
            own = x & z
            v[own, 1] += FLOOR - v[own, 1].min()
            if v[own, 0].max() > 0:
                pin = [0, 0, PIN * np.sign(v[own, 2].mean())]
                v[own], n[own] = (v[own] - pin) @ turn + pin, n[own] @ turn


def material(name, v, n, uv, f):
    """Which of our materials every triangle of a mesh is made of."""
    at, up = v[f].mean(1), n[f].mean(1)[:, 1]
    plain = {"12 - Default": "paint", "Material #0": "chrome", "15 - Default": "glass", "TransAm_mirrors": "steel", "TransAm_underbody": "black", "TransAm_lightsglass": "lens"}
    if name in plain:
        return np.full(len(f), plain[name])
    if name == "Material #1":
        made = np.full(len(f), "satin", dtype="U8")
        piece = islands(v, f)
        for one in np.unique(piece):
            own = piece == one
            low, high = v[f[own]].reshape(-1, 3).min(0), v[f[own]].reshape(-1, 3).max(0)
            if own.sum() > 1000 and low[0] > 700:
                made[own] = "mesh"  # the honeycomb of the grille
            elif high[0] - low[0] > 250 and low[1] > 480 and high[0] > 900:
                # the tunnel around lamps and grille is painted gold. Beside the grille only its shelf shows
                made[own & ((up > 0.4) | (np.abs(at[:, 2]) > 380))] = "bezel"
        return made
    if name == "08 - Default":
        # gold paint and bare aluminium share one picture, with the dark between them. Tire and drum are
        # pieces of their own
        r, g, b = shade("Wheel_TA_Base_ColorB.tga.png", uv, f)
        made = np.where(r < 70, "black", np.where(r > 1.25 * b, "rim", "steel")).astype("U8")
        piece = islands(v, f)
        for one, size in zip(*np.unique(piece, return_counts=True)):
            if size in (528, 98):
                made[piece == one] = "rubber" if size == 528 else "black"
        return made
    if name == "TransAm_lights":
        # their colour is in the picture
        r, g, b = shade("TransAm_lights.png", uv, f)
        clear = np.where(at[:, 0] > 850, "amber", np.where(at[:, 0] > 0, "bucket", "steel"))  # parking lights, the lamps behind their glass, the rear
        return np.where(r > 1.6 * g, np.where(at[:, 0] > 0, "amber", "red"), clear)
    return np.full(len(f), "")


def bird(v, n, uv, f):
    """The gold on the hood as decals.py draws it: seen from above, distances to its edge."""
    fine = 2  # pixels in a millimeter
    paint = picture("TransAm_body_black.tga.png")
    high = np.full((SIZE[1] * fine, SIZE[0] * fine), -1e9)
    gold = np.zeros(high.shape)
    at = np.c_[(v[:, 2] - LEFT) * fine, (TOP - v[:, 0]) * fine]  # column, row
    for a, b, c in f:
        (xa, ya), (xb, yb), (xc, yc) = at[a], at[b], at[c]
        whole = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya)
        x0, x1 = int(max(np.floor(min(xa, xb, xc)), 0)), int(min(np.ceil(max(xa, xb, xc)), high.shape[1] - 1))
        y0, y1 = int(max(np.floor(min(ya, yb, yc)), 0)), int(min(np.ceil(max(ya, yb, yc)), high.shape[0] - 1))
        if n[[a, b, c], 1].sum() < 0.6 or x1 < x0 or y1 < y0 or abs(whole) < 1e-9:  # it does not look up, or lies outside
            continue
        x, y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        share = np.stack([(xb - x) * (yc - y) - (xc - x) * (yb - y), (xc - x) * (ya - y) - (xa - x) * (yc - y), (xa - x) * (yb - y) - (xb - x) * (ya - y)]) / whole
        up = share[0] * v[a, 1] + share[1] * v[b, 1] + share[2] * v[c, 1]
        window = (slice(y0, y1 + 1), slice(x0, x1 + 1))
        top = (share.min(0) >= 0) & (up > high[window])
        u = (share[0, top, None] * uv[a] + share[1, top, None] * uv[b] + share[2, top, None] * uv[c]) % 1 * [paint.shape[1], paint.shape[0]] - 0.5
        high[window][top] = up[top]
        gold[window][top] = ndimage.map_coordinates(paint[..., 0], [u[:, 1], u[:, 0]], order=1, mode="nearest")
    gold = gold > 70  # the paint is as dark as 17, the bird as bright as 150
    d = (ndimage.distance_transform_edt(gold) - ndimage.distance_transform_edt(~gold)) / fine
    h, w = d.shape
    d = d.reshape(h // fine, fine, w // fine, fine).mean((1, 3))
    Image.fromarray(np.clip(128 + d * 127 / RANGE, 0, 255).astype(np.uint8)).save(work / "gold.png")


parts = {}
for name, v, n, uv, f in meshes():
    if name == "08 - Default":
        wheels(v, n, f)
    made = material(name, v, n, uv, f)
    for one in np.unique(made):
        if one:
            used, g = np.unique(f[made == one], return_inverse=True)
            parts.setdefault(one, []).append((v[used], n[used], uv[used], g.reshape(-1, 3)))
    if name == "12 - Default":
        bird(v, n, uv, f)
# the seams between its panels and the soft shadows in its folds: the artist baked them
shadows = Image.open(folder / "images/body_AO.png").convert("RGBA")
Image.alpha_composite(Image.new("RGBA", shadows.size, "white"), shadows).convert("L").save(work / "body.png")

plan, out, at = {}, [], 0
for name, list_ in parts.items():
    first = np.cumsum([0] + [len(q[0]) for q in list_])
    v, n, uv, f = (*(np.vstack([q[k] for q in list_]) for k in range(3)), np.vstack([q[3] + k for q, k in zip(list_, first)]))
    plan[name] = {"points": len(v), "triangles": len(f), "at": at, "mapped": name == "paint"}
    for numbers in (v.astype("<f4"), n.astype("<f4"), f.astype("<u4")) + ((uv.astype("<f4"),) if name == "paint" else ()):
        out.append(numbers.tobytes())
        at += len(out[-1])
    print(name.ljust(8), len(v), "points", len(f), "triangles")
(work / "pontiac.json").write_text(json.dumps(plan))
(work / "pontiac.bin").write_bytes(b"".join(out))
