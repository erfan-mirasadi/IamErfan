"""The nose as one calm surface. Black paint shows every tenth of a millimeter, so nothing of it is drawn
point by point: seen from the side it is straight lines with true arcs between them, seen from above every
row is one long curve that turns around the corner and arrives on the wing in the direction of the wing.

x forward from the front axle, y up, z to the side, millimeters."""
import numpy as np
from scipy.interpolate import PchipInterpolator, UnivariateSpline

SEAM = 704  # where the nose meets the wing
RIDGE, WIDE = 18.0, 44.0  # the ridge that comes down from the hood: how high, how wide

# the corners of the profile: x and y in the middle of the car, how both go on to the side
# (per millimeter, per square millimeter), and how round the corner is
PROFILE = [
    ((868.0, -0.205, 0.25e-4), (736.0, -0.033, 0.36e-4), 0),  # below the hood
    ((934.0, -0.222, 0.38e-4), (723.8, -0.0405, 0.36e-4), 420),
    ((979.0, -0.222, 0.38e-4), (713.0, -0.048, 0.36e-4), 52),  # the edge over the lights
    ((1087.0, -0.205, 0.20e-4), (446.0, -0.008, -0.15e-4), 8),  # the edge of the bumper
    ((1010.0, -0.190, 0.20e-4), (413.0, -0.004, -0.15e-4), 20),
    ((1010.0, -0.190, 0.20e-4), (192.0, 0.0, 0.0), 0),
]
STEPS = [(6, 14), (24, 26), (30, 16), (34, 14), (150, 0)]  # how many rows on every line and on the arc after it
CORNER = (0.25, 0.33)  # how far the front and the wing go on straight into the corner
LIP = dict(top=381.0, low=287.0, end=708.0, turn=20.0, edge=9.0)  # the box that stands out below the bumper


def rows():
    """(line or arc, its number, how far along it) of every row from top to bottom."""
    out = []
    for k, (line, arc) in enumerate(STEPS):
        out += [(0, k, t) for t in np.linspace(0, 1, line, endpoint=False)]
        out += [(1, k, t) for t in np.linspace(0, 1, arc, endpoint=False)]
    return np.array(out + [(0, len(STEPS) - 1, 1.0)])


def profile(z, row):
    """The point of every row at its own z."""
    z = np.asarray(z, float)
    away = np.sqrt(z**2 + 13.0**2) - 13.0  # the middle is a fold with a small arc in it
    at = np.array([[x[0] + x[1] * away + x[2] * z**2, y[0] + y[1] * away + y[2] * z**2] for x, y, _ in PROFILE]).transpose(2, 0, 1)
    way = np.diff(at, axis=1)
    long = np.linalg.norm(way, axis=2)
    way /= long[..., None]
    turn = way[:, :-1, 0] * way[:, 1:, 1] - way[:, :-1, 1] * way[:, 1:, 0]
    angle = np.arctan2(turn, (way[:, :-1] * way[:, 1:]).sum(2))
    radius = np.array([q[2] for q in PROFILE])[1:-1]
    cut = np.pad(radius * np.tan(np.abs(angle) / 2), ((0, 0), (1, 1)))
    k, i = row[:, 1].astype(int), np.arange(len(row))
    first = at[i, k] + way[i, k] * cut[i, k][:, None]
    last = at[i, k + 1] - way[i, k] * cut[i, k + 1][:, None]
    line = first + (last - first) * row[:, 2:3]
    j = np.minimum(k, angle.shape[1] - 1)
    side = np.sign(angle[i, j])[:, None] * np.c_[-way[i, k][:, 1], way[i, k][:, 0]]
    a = np.abs(angle[i, j]) * row[:, 2]
    arc = last + radius[j][:, None] * (way[i, k] * np.sin(a)[:, None] + side * (1 - np.cos(a))[:, None])
    q = np.where(row[:, :1] == 0, line, arc)
    return np.c_[q, z]


def section(wing, x):
    """The outline of the wing at x, from the hood over its edge down to the wheel: points and normals."""
    v, n, f = wing
    v, n = v * [1, 1, -1], n * [1, 1, -1]
    d = v[:, 0] - x
    found = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        p, q = f[:, a], f[:, b]
        on = (d[p] < 0) != (d[q] < 0)
        t = (d[p] / (d[p] - d[q] + 1e-12))[on][:, None]
        found.append(np.c_[v[p][on] * (1 - t) + v[q][on] * t, n[p][on] * (1 - t) + n[q][on] * t])
    q = np.vstack(found)
    q = q[(q[:, 2] > 680) & (q[:, 1] > 322) & ((q[:, 5] > 0.3) | (q[:, 4] > 0.6))]
    q = q[np.argsort(-np.arctan2(q[:, 1] - 500, q[:, 2] - 600))]
    q = q[np.r_[True, np.linalg.norm(np.diff(q[:, :3], axis=0), axis=1) > 1.5]]
    far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q[:, 1:3], axis=0), axis=1))]
    far, first = np.unique(far, return_index=True)
    q = q[first]
    return far[-1], [UnivariateSpline(far, q[:, k], k=3, s=len(far) * e**2) for k, e in ((1, 0.12), (2, 0.12), (3, 0.012), (4, 0.012), (5, 0.012))]


def smooth(t):
    t = np.clip(t, 0, 1)
    return t**3 * (10 - 15 * t + 6 * t**2)


class Nose:
    def __init__(self, wing):
        self.row = row = rows()
        kind, number, t = row.T
        k = np.arange(len(row))
        place = number + kind * 0.5 + t * 0.5  # grows from 0 on
        # where every row begins to turn, and where on the wing it arrives
        self.turns = np.interp(place, [0, 1.6, 2.4, 5], [606, 664, 670, 670])
        front = profile(self.turns, row)
        long, wing = section(wing, SEAM - 0.1)
        far = np.linspace(0, long, 1500)
        y, z = wing[0](far), wing[1](far)
        crown = far[np.argmax(z > 763)]  # the wing begins to bend there
        low = np.flatnonzero((kind == 0) & (number == 2))[0]  # the first row of the face
        top = np.flatnonzero((kind == 1) & (number == 1))[0]  # the first one of the edge
        down = far > crown
        height = lambda q: np.interp(-np.asarray(q), -y[down], far[down])
        at = np.empty(len(row))
        at[: top + 1] = np.interp(place[: top + 1], [0, place[top]], [np.interp(686, z[~down], far[~down]) if z[0] < 686 else 0.0, crown])
        # around the edge: from one to the other without a kink in the pace
        at[low:] = height(front[low:, 1])
        paces = PchipInterpolator(np.r_[k[top - 1 : top + 1], k[low : low + 2]], np.r_[at[top - 1 : top + 1], at[low : low + 2]])
        at[top:low] = paces(k[top:low])
        side = np.c_[np.full(len(row), SEAM), wing[0](at), wing[1](at)]
        n = np.stack([wing[q](at) for q in (2, 3, 4)], 1)
        below = front[:, 1] < 330  # the wing ends there, the nose goes on straight down
        edge = np.flatnonzero(~below)[-1]
        side[below, 1], side[below, 2], n[below] = front[below, 1], side[edge, 2] - 0.02 * (330 - front[below, 1]), n[edge]
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        ahead = np.array([1.0, 0, 0]) - n * n[:, :1]
        ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
        # the columns
        z = np.r_[np.arange(-9, 100, 1.5), np.arange(100, 560, 5.0)]
        straight = np.linspace(0, 1, 40)[1:]
        across = [profile(np.full(len(row), q), row) for q in z]
        across += [profile(z[-1] + (self.turns - z[-1]) * q, row) for q in straight]
        way = profile(self.turns + 0.5, row) - profile(self.turns - 0.5, row)
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        size = np.linalg.norm(side - front, axis=1, keepdims=True)
        a, b = CORNER[0] * size, CORNER[1] * size
        Q = [front, front + a * way, front + 2 * a * way, side + 2 * b * ahead, side + b * ahead, side]
        for q in np.linspace(0, 1, 110)[1:]:
            w = [(1 - q) ** 5, 5 * q * (1 - q) ** 4, 10 * q**2 * (1 - q) ** 3, 10 * q**3 * (1 - q) ** 2, 5 * q**4 * (1 - q), q**5]
            across.append(sum(p * c for p, c in zip(Q, w)))
        for q in np.linspace(0, 70, 15)[1:]:
            across.append(side - ahead * q)
        self.points = np.stack(across, 1)
        self.s = np.linspace(0, 1, self.points.shape[1])
        self.t = np.linspace(0, 1, len(row))
        self.place = place
        self.corner = len(z) + len(straight)  # the first column of it
        self.finish()
        # lines that other parts follow: the edge of the bumper, and one near the bottom
        self.edge = float(np.interp(2.90, place, self.t))
        self.bottom = lambda height: float(np.interp(-height, -self.points[:, 9, 1], self.t))

    def finish(self):
        """The normals, from the points as they are."""
        # a column more on both sides would be the same: the first ones are the mirror of the next
        d = [np.gradient(self.points, axis=k) for k in (1, 0)]
        n = np.cross(*d)
        self.normals = n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)

    def lift(self, heights, near):
        """Meets the hood: the base first, the ridge comes on top of both afterwards."""
        p, n = self.points, self.normals
        much = smooth((n[..., 1] - 0.62) / 0.2) * near * smooth((700 - p[..., 2]) / 30)
        p[..., 1] += (heights(p[..., 0], np.abs(p[..., 2])) - p[..., 1]) * much
        self.finish()

    def ridge(self):
        # as high as on the hood at first, over the edge it sinks into the fold of the front
        high = RIDGE * PchipInterpolator([0, 0.7, 1.5, 2.0, 2.45, 3.0, 5], [1, 1, 0.80, 0.52, 0.20, 0, 0])(self.place)[:, None]
        wide = PchipInterpolator([0, 1, 2, 2.5, 5], [WIDE, WIDE, 36, 28, 28])(self.place)[:, None]
        z = self.points[..., 2]
        self.points = self.points + self.normals * (high * np.exp(-((z / wide) ** 2)))[..., None]
        self.points[:, :, 2] = np.where(np.abs(z) < 1e-9, 0, self.points[:, :, 2])
        self.finish()

    def box(self):
        """The lip under the bumper: a flat box with round corners. Its face leans back, below it is one
        more fine edge."""
        y, z = self.points[..., 1], np.abs(self.points[..., 2])
        q = LIP
        middle = (q["top"] + q["low"]) / 2
        dy, dz = np.abs(y - middle) - (q["top"] - q["low"]) / 2 + q["turn"], z - q["end"] + q["turn"]
        deep = q["turn"] - np.hypot(np.maximum(dy, 0), np.maximum(dz, 0)) - np.minimum(np.maximum(dy, dz), 0)
        round1 = lambda d, r: np.sqrt(np.clip(1 - (1 - np.clip(d / r, 0, 1)) ** 2, 0, 1))
        shelf = 11.0 * round1(deep, q["edge"])
        # the big plane begins a finger below the upper edge
        plane = np.clip((358 - y) / 5, 0, 1)
        plane = np.sqrt(np.clip(1 - (1 - plane) ** 2, 0, 1)) * round1(deep - 1.5, 10)
        face = plane * (6.0 + 0.42 * np.clip(352 - y, 0, 61))
        end = smooth((q["end"] - 8 - z) / 26)
        fine = 5.0 * np.exp(-(np.abs((y - 253.5) / 5.2) ** 3)) * end
        # and the last plane comes forward again, down to the gold line
        skirt = 0.25 * 6 * np.logaddexp(0, (247 - y) / 6) * smooth((720 - z) / 260)
        out = np.where(y < 405, shelf + face + fine + skirt, 0)
        n = self.normals * [1, 0, 1]
        n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
        self.points = self.points + n * out[..., None]
        # the last edge folds in below the gold line
        self.points = self.points - n * (24 * smooth((201 - y) / 9))[..., None]
        self.finish()

    def half(self):
        """Only the right half, from the middle on."""
        k = int(np.argmin(np.abs(self.points[0, :20, 2])))
        self.points, self.normals, self.s = self.points[:, k:].copy(), self.normals[:, k:].copy(), self.s[k:]
        self.corner -= k
        self.points[:, 0, 2] = 0
        self.normals[:, 0, 2] = 0
        self.normals /= np.linalg.norm(self.normals, axis=2, keepdims=True)
        self.s = (self.s - self.s[0]) / (self.s[-1] - self.s[0])

    def mesh(self):
        nv, nu = self.points.shape[:2]
        i, j = np.meshgrid(np.arange(nv - 1), np.arange(nu - 1), indexing="ij")
        a = (i * nu + j).ravel()
        f = np.concatenate([np.stack([a, a + 1, a + nu + 1], 1), np.stack([a, a + nu + 1, a + nu], 1)])
        return self.points.reshape(-1, 3).copy(), self.normals.reshape(-1, 3).copy(), f
