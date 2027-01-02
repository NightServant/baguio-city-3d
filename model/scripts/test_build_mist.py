"""The valley mist (build_mist.py). Run: uv run --python 3.13 --with pytest --with numpy==2.3.3 --with pillow==11.3.0 pytest model/scripts/test_build_mist.py -q"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import build_mist as M

N = M.N
x = np.arange(N) - N / 2


def test_mist_lies_in_a_valley_and_not_on_the_ridges():
    ground = np.broadcast_to(1400 + 200 * np.minimum(np.abs(x) * M.CELL_M / 1000, 1), (N, N)).copy()   # a valley 2 km wide, 200 m deep
    top, deep = M.mist(ground)
    assert deep[N // 2, N // 2] > 15
    assert deep[N // 2, N // 2 + int(1000 / M.CELL_M)] == 0
    assert (top >= ground - 1e-6)[deep > 0].all()


def test_level_ground_has_none():
    assert (M.mist(np.full((N, N), 1450.0))[1] == 0).all()


def test_it_thins_out_to_nothing_at_its_edges():
    ground = np.broadcast_to(1400 + 200 * np.minimum(np.abs(x) * M.CELL_M / 1000, 1), (N, N)).copy()
    _, deep = M.mist(ground)
    row = deep[N // 2]
    assert np.abs(np.diff(row)).max() < 0.6 * row.max()
