"""The parts kit's rules (kit.py). Run: Blender -b --factory-startup --python model/blender/test_kit.py"""
import collections
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from kit import CAPS, parts

made = parts()
assert list(made) == list(CAPS), (list(made), list(CAPS))
for name, (pos, col, idx) in made.items():
    lo, size = pos.min(0), pos.max(0) - pos.min(0)
    assert np.allclose(lo, 0, atol=1e-4), f"{name}: its lowest corner is at {lo}, not at 0,0,0"
    assert np.allclose(size * 10, np.round(size * 10), atol=1e-3), f"{name}: {size} is off the 0.1 m grid"
    assert len(idx) <= CAPS[name], f"{name}: {len(idx)} triangles, more than {CAPS[name]}"
    sides = collections.Counter((int(a), int(b)) for t in idx for a, b in zip(t, np.roll(t, -1)))
    open_ = [e for e in sides if sides[e] != 1 or sides[e[::-1]] != 1]
    assert not open_, f"{name}: {len(open_)} open or doubled edges"
    a, b, c = (pos[idx[:, i]] for i in range(3))
    assert np.einsum("ij,ij->", a, np.cross(b, c)) > 0, f"{name} is inside out"
    print(f"ok {name}: {len(idx)} triangles, {np.round(size, 1).tolist()} m")
