# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["numpy==2.3.3", "pillow==11.3.0"]
# ///
"""Where mist lies in Baguio's valleys (Part 2, Phase 5): one small picture over the city and La Trinidad, a pixel every
CELL_M. Red: the height of the mist's top, in HEIGHT_STEP_M from LOWEST_M. Green: how many metres of mist stand on the
ground there, none outside the valleys. A valley is ground well below the average around it; the mist fills it to a smooth
top a little over its floor. An illustration: no measured fog. From the terrain's own height tiles (build_terrain.py).
Writes public/models/textures/mist.<hash>.webp and lib/map/mist.json.
Run: uv run model/scripts/build_mist.py"""
import hashlib
import json
import math
from io import BytesIO

import numpy as np
from PIL import Image

from common import DATA, ROOT

N, CELL_M = 128, 150
LOWEST_M, HEIGHT_STEP_M = 300, 8
EXAG = 1.35                                       # lib/map/sources.ts TERRAIN_EXAGGERATION
ORIGIN, R = (120.596, 16.4023), 6371008.8         # lib/map/modelTransform.ts
Z = 12
OUT = ROOT / "public" / "models" / "textures"


def smooth(a, metres):
    """A Gaussian blur, edges held."""
    r = max(1, round(3 * metres / CELL_M))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) * CELL_M / metres) ** 2)
    k /= k.sum()
    for axis in (0, 1):
        a = np.apply_along_axis(lambda v: np.convolve(np.pad(v, r, mode="edge"), k, mode="valid"), axis, a)
    return a


def mist(ground):
    """(height of the top, metres of mist under it) over a square of ground heights."""
    low = ground
    for _ in range(3):                            # the floor: the lowest ground within 450 m
        p = np.pad(low, 1, mode="edge")
        low = np.min([p[1 + i:p.shape[0] - 1 + i, 1 + j:p.shape[1] - 1 + j] for i in (-1, 0, 1) for j in (-1, 0, 1)], axis=0)
    below = smooth(ground, 1500) - smooth(ground, 200)   # how far this ground lies under what surrounds it
    valley = np.clip((below - 25) / 60, 0, 1)
    top = np.maximum(smooth(low, 300) + 45 * valley, ground)
    return top, np.clip(top - ground, 0, 60) * np.minimum(valley * 2, 1)


def heights():
    """The terrain's heights at the cells' centres, as tall as the map draws them."""
    unit = 1 / (2 * math.pi * R * math.cos(math.radians(ORIGIN[1])))   # Mercator units a metre
    ox, oy = (ORIGIN[0] + 180) / 360, (1 - math.asinh(math.tan(math.radians(ORIGIN[1]))) / math.pi) / 2
    at = (np.arange(N) - (N - 1) / 2) * CELL_M * unit
    px, py = [(o + at) * 2 ** Z * 256 - 0.5 for o in (ox, oy)]
    tiles, out = {}, np.empty((N, N))
    def h(x, y):
        t = (x // 256, y // 256)
        if t not in tiles:
            rgb = np.asarray(Image.open(DATA / "terrarium" / str(Z) / str(t[0]) / f"{t[1]}.png").convert("RGB"), dtype=np.float64)
            tiles[t] = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
        return tiles[t][y % 256, x % 256]
    for j, y in enumerate(py):
        for i, x in enumerate(px):
            x0, y0 = int(x), int(y)
            fx, fy = x - x0, y - y0
            out[j, i] = (h(x0, y0) * (1 - fx) + h(x0 + 1, y0) * fx) * (1 - fy) + (h(x0, y0 + 1) * (1 - fx) + h(x0 + 1, y0 + 1) * fx) * fy
    return out * EXAG


def main():
    top, deep = mist(heights())
    deep = np.round(deep)
    deep[[0, -1]] = 0
    deep[:, [0, -1]] = 0
    top = np.where(smooth(deep, CELL_M) > 0.01, top, LOWEST_M)       # nothing to draw there: one value packs smallest
    assert top.max() < LOWEST_M + 255 * HEIGHT_STEP_M and top.min() >= LOWEST_M, (top.min(), top.max())
    rgb = np.stack([np.round((top - LOWEST_M) / HEIGHT_STEP_M), deep, np.zeros_like(deep)], -1).astype(np.uint8)
    b = BytesIO()
    Image.fromarray(rgb, "RGB").save(b, format="WEBP", lossless=True, quality=100, method=6)
    name = f"mist.{hashlib.sha256(b.getvalue()).hexdigest()[:8]}.webp"
    for old in OUT.glob("mist.*.webp"):
        old.unlink()
    (OUT / name).write_bytes(b.getvalue())
    (ROOT / "lib" / "map" / "mist.json").write_text(json.dumps({"url": f"/models/textures/{name}", "cellM": CELL_M, "lowestM": LOWEST_M, "stepM": HEIGHT_STEP_M}) + "\n")
    print(f"{name}: {len(b.getvalue()):,} bytes, mist over {(deep > 0).mean():.0%} of the square, at most {deep.max():.0f} m")


if __name__ == "__main__":
    main()
