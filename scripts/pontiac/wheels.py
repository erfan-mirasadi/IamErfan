"""Only the wheels, to put other ones on the finished car without the model of 1970.

Usage: python wheels.py <work dir>
       node pack.mjs <work dir> <repo root> --wheels
"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.append(str(Path(__file__).parent.parent / "bicycle"))
import solid
from parts import REAR, STEER, wheel

parts = {}


def add(material, v, n, f, mirror=False):
    parts.setdefault(material, []).append((v, n, f))


wheel(add, 0, 9, STEER)
wheel(add, REAR, 24, near=False)
out, plan, at = [], {}, 0
for material, pieces in parts.items():
    v, n, f = solid.joined(pieces)
    plan[material] = {"points": len(v), "triangles": len(f), "at": at}
    out += [np.asarray(v, "<f4").tobytes(), np.asarray(n, "<f4").tobytes(), np.asarray(f, "<u4").tobytes()]
    at += sum(map(len, out[-3:]))
    print(f"{material:8s} {len(v):6d} points {len(f):6d} triangles")
work = Path(sys.argv[1])
work.mkdir(parents=True, exist_ok=True)
(work / "pontiac.bin").write_bytes(b"".join(out))
(work / "pontiac.json").write_text(json.dumps(plan))
