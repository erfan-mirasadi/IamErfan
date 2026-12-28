"""Reads the body of the 1970 car (glb) and brings it into the space of ours."""
import json
import struct

import numpy as np

TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
UNIT = 30.7  # millimeters


def read(path):
    """name -> points, normals, triangles; x forward from the front axle, y up, z to the right."""
    raw = open(path, "rb").read()
    size = struct.unpack("<I", raw[12:16])[0]
    doc, data = json.loads(raw[20 : 20 + size]), raw[28 + size :]

    def values(i):
        a = doc["accessors"][i]
        view = doc["bufferViews"][a["bufferView"]]
        kind, wide = np.dtype(TYPES[a["componentType"]]), WIDTH[a["type"]]
        start, step = view.get("byteOffset", 0) + a.get("byteOffset", 0), view.get("byteStride") or wide * kind.itemsize
        flat = np.frombuffer(data, np.uint8, count=step * (a["count"] - 1) + wide * kind.itemsize, offset=start)
        rows = np.lib.stride_tricks.as_strided(flat, (a["count"], wide * kind.itemsize), (step, 1))
        return rows.copy().view(kind).reshape(a["count"], wide)

    def place(node):
        if "matrix" in node:
            return np.array(node["matrix"], float).reshape(4, 4).T
        x, y, z, w = node.get("rotation", [0, 0, 0, 1])
        turn = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
        m = np.eye(4)
        m[:3, :3] = np.array(turn) * node.get("scale", [1, 1, 1])
        m[:3, 3] = node.get("translation", [0, 0, 0])
        return m

    out = {}

    def walk(i, above):
        node = doc["nodes"][i]
        m = above @ place(node)
        if "mesh" in node:
            piece = doc["meshes"][node["mesh"]]["primitives"][0]
            v = values(piece["attributes"]["POSITION"]).astype(float) @ m[:3, :3].T + m[:3, 3]
            v = np.c_[-121.3 - v[:, 0], v[:, 1] - 72.4, 42.02 - v[:, 2]] * UNIT
            out[node["name"].replace("Object_", "")] = welded(v, values(piece["indices"]).reshape(-1, 3).astype(int))
        for child in node.get("children", []):
            walk(child, m)

    for root in doc["scenes"][doc.get("scene", 0)]["nodes"]:
        walk(root, np.eye(4))
    return out


def welded(v, f):
    """Points at the same place become one, and get the mean normal of what meets there."""
    q, back = np.unique(np.round(v, 1), axis=0, return_inverse=True)
    f = back.reshape(-1)[f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    t = q[f]
    flat = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    n = np.zeros_like(q)
    for k in range(3):
        np.add.at(n, f[:, k], flat)
    return q, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9), f
