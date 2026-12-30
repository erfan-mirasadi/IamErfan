"""Follows the rays for occlusion.mjs, see there."""
import multiprocessing as mp
import sys
import zlib

import numpy as np
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
from PIL import Image

WORK, ROOT = sys.argv[1:3]
RAYS = 400
FAR = 2.6  # house units (about a meter): what is further away takes no light
SIZE = 1024  # of the picture for the walls
SKIN = 0.006  # a ray starts this far in front of its surface
DARK = 0.2  # who sees less than this is most likely hidden under a surface of its own model


def read(name, kind=np.float32):
    return np.fromfile(f"{WORK}/{name}.raw", kind)


def directions():
    """Evenly over the half sphere, more of them where the surface looks."""
    i = np.arange(RAYS) + 0.5
    r = np.sqrt(i / RAYS)
    turn = i * np.pi * (3 - np.sqrt(5))
    return np.stack([r * np.cos(turn), r * np.sin(turn), np.sqrt(1 - r * r)], 1).astype(np.float32)


def look_around(job):
    at, looks, seed, skin = job
    n = len(at)
    looks = looks / np.maximum(np.linalg.norm(looks, axis=1, keepdims=True), 1e-9)
    side = np.where(np.abs(looks[:, 1:2]) < 0.9, [[0, 1, 0]], [[1, 0, 0]])
    u = np.cross(side, looks)
    u /= np.maximum(np.linalg.norm(u, axis=1, keepdims=True), 1e-9)
    v = np.cross(looks, u)
    angle = np.random.default_rng(seed).random(n) * 2 * np.pi
    c, s = np.cos(angle)[:, None], np.sin(angle)[:, None]
    u, v = u * c + v * s, v * c - u * s
    way = (RAY[None, :, 0, None] * u[:, None] + RAY[None, :, 1, None] * v[:, None] + RAY[None, :, 2, None] * looks[:, None]).reshape(-1, 3)
    start = np.repeat(at + looks * skin, RAYS, 0)
    far = SCENE.run(start.astype(np.float32), way.astype(np.float32), query="DISTANCE")
    # something close takes all of the light from there, something far away little
    seen = np.clip(far / FAR, 0, 1).reshape(n, RAYS)
    return np.sqrt(seen).mean(1)


def occlusion(at, looks):
    with mp.Pool() as pool:

        def ask(at, looks, skin):
            jobs = [(at[i : i + 4000], looks[i : i + 4000], i, skin) for i in range(0, len(at), 4000)]
            return np.concatenate([np.empty(0), *pool.map(look_around, jobs, chunksize=1)])

        seen = ask(at, looks, SKIN)
        # some surfaces of the model were made inside out: those are seen from their other side. Others lie
        # closely under a second one: a ray from further out gets away from both
        for skin in (SKIN, 0.03, 0.08, 0.16):
            lost = np.flatnonzero((seen < DARK) | ((seen < 2 * DARK) & is_covered(at, looks)))
            seen[lost] = np.maximum.reduce([seen[lost], ask(at[lost], looks[lost], skin), ask(at[lost], -looks[lost], skin)])
    return seen


def is_covered(at, looks):
    """Is there something right in front of it? A corner is dark too, but there the way ahead is free."""
    looks = looks / np.maximum(np.linalg.norm(looks, axis=1, keepdims=True), 1e-9)
    return SCENE.run((at + looks * SKIN).astype(np.float32), looks.astype(np.float32), query="DISTANCE") < 0.15


def spots(corners, looks, places, index):
    """For every pixel that a wall covers: where it is in the house."""
    at = np.zeros((SIZE, SIZE, 3), np.float32)
    way = np.zeros((SIZE, SIZE, 3), np.float32)
    best = np.full((SIZE, SIZE), -np.inf, np.float32)
    for a, b, c in index.reshape(-1, 3):
        (ax, ay), (bx, by), (cx, cy) = places[a] * SIZE - 0.5, places[b] * SIZE - 0.5, places[c] * SIZE - 0.5
        area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(area) < 1e-9:
            continue
        x0, x1 = max(int(min(ax, bx, cx)) - 1, 0), min(int(max(ax, bx, cx)) + 2, SIZE - 1)
        y0, y1 = max(int(min(ay, by, cy)) - 1, 0), min(int(max(ay, by, cy)) + 2, SIZE - 1)
        x, y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        w1 = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area
        w2 = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
        inside = np.minimum(np.minimum(w1, w2), 1 - w1 - w2)
        # the edge of a chart covers a part of its pixels: those take the closest place on it
        reach = np.sqrt(2 / abs(area)) * 1.2
        inside = np.where(inside >= 0, 1.0, inside if reach < 1e6 else -np.inf)
        w = np.clip(np.stack([1 - w1 - w2, w1, w2], -1), 0, 1)
        w /= w.sum(-1, keepdims=True)
        px = (w[..., 1] * bx + w[..., 0] * ax + w[..., 2] * cx) - x
        py = (w[..., 1] * by + w[..., 0] * ay + w[..., 2] * cy) - y
        close = np.where(inside >= 0, 1.0, -np.hypot(px, py))
        hit = (close > best[y0 : y1 + 1, x0 : x1 + 1]) & (close > -1.6)
        if not hit.any():
            continue
        best[y0 : y1 + 1, x0 : x1 + 1][hit] = close[hit]
        at[y0 : y1 + 1, x0 : x1 + 1][hit] = (w @ corners[[a, b, c]])[hit]
        way[y0 : y1 + 1, x0 : x1 + 1][hit] = (w @ looks[[a, b, c]])[hit]
    return at, way, np.isfinite(best)


RAY = directions()
SCENE = rtcore_scene.EmbreeScene()
TriangleMesh(SCENE, read("triangles").reshape(-1, 3, 3))

if __name__ == "__main__":
    points, normals = read("points").reshape(-1, 3), read("normals").reshape(-1, 3)
    parts = read("parts", np.uint32).reshape(-1, 2)
    light = occlusion(points, normals)
    print("corners", len(light), "average", light.mean().round(3), "black", (light < DARK).sum())
    with open(f"{ROOT}/public/models/occlusion.bin", "wb") as file:
        # in 64 steps: nobody sees more of them, and it is a third smaller
        light = ((light * 63).round() * 255 / 63).round().astype(np.uint8)
        file.write(zlib.compress(np.uint32(len(parts)).tobytes() + parts.tobytes() + light.tobytes(), 9))

    at, way, covered = spots(read("walls").reshape(-1, 3), read("wallNormals").reshape(-1, 3), read("wallPlaces").reshape(-1, 2), read("wallIndex", np.uint32))
    light = occlusion(at[covered], way[covered])
    print("pixels", covered.sum(), "average", light.mean().round(3), "black", (light < DARK).sum())
    picture = np.zeros((SIZE, SIZE), np.float32)
    picture[covered] = light
    # around every chart its own colour goes on, so nothing dark comes in from beside it
    for _ in range(6):
        total, count = np.zeros_like(picture), np.zeros_like(picture)
        for dy, dx in [(0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)]:
            total += np.roll(picture * covered, (dy, dx), (0, 1))
            count += np.roll(covered, (dy, dx), (0, 1))
        new = ~covered & (count > 0)
        picture[new] = total[new] / count[new]
        covered = covered | new
    picture[~covered] = light.mean()
    Image.fromarray((picture * 255).round().astype(np.uint8)).convert("RGB").save(f"{ROOT}/public/textures/occlusion.webp", quality=72, method=6)
