# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["numpy==2.3.3", "pillow==11.3.0"]
# ///
"""The site's own copy of the map's terrain: the same AWS Terrain Tiles (Terrarium encoding), as lossless WebP with heights
rounded to STEP_M, so a visit downloads a third as much. TILES: at zoom 14 the padded city box, below it every tile the map
asked for with its camera at the corners of its bounds, looking all ways to the horizon (watched in a browser,
2027-01-01). lib/map/sources.ts sends whatever lies outside to AWS as before, so no edge can go flat.
Zoom 14 is what the models are fitted to (fetch_terrarium.py), hence its finer step: on the map, 1.35 times as tall, its
ground moves by at most 0.08 m.
Writes public/terrain/<z>/<x>/<y>.webp and lib/map/terrainTiles.json. The raw tiles are kept in model/data/terrarium/.
Changed tiles need a new folder name (VERSION), as browsers keep these for a year.
Run: uv run model/scripts/build_terrain.py"""
import json
import shutil
import subprocess
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from io import BytesIO

import numpy as np
from PIL import Image

from common import DATA, ROOT

VERSION = "1"
OUT, RAW = ROOT / "public" / "terrain" / VERSION, DATA / "terrarium"
URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
STEP_M = {14: 1 / 8}   # a power of two, so a height is exact in the encoding; 1/2 at the other zooms, whose ground is rough
# zoom: first x, first y, last x, last y
TILES = {5: (26, 14, 26, 14), 6: (53, 28, 53, 29), 7: (106, 57, 107, 58), 8: (212, 114, 215, 117), 9: (426, 230, 429, 233),
         10: (853, 462, 856, 465), 11: (1708, 927, 1711, 931), 12: (3417, 1856, 3423, 1861), 13: (6836, 3712, 6844, 3722),
         14: (13674, 7429, 13686, 7441)}


def fetch(t):
    png = RAW.joinpath(*map(str, t)).with_suffix(".png")
    if not png.exists():
        png.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["curl", "-fsSL", "--retry", "5", "--retry-all-errors", "-A", "baguio-city-3d/1.0", "-o", str(png),
                        URL.format(z=t[0], x=t[1], y=t[2])], check=True)


def pack(t):
    rgb = np.asarray(Image.open(RAW.joinpath(*map(str, t)).with_suffix(".png")).convert("RGB"), dtype=np.float64)
    v, step = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256, STEP_M.get(t[0], 1 / 2)
    v = np.round(v / step) * step
    b = BytesIO()
    Image.fromarray(np.stack([v // 256, v % 256, v * 256 % 256], -1).astype(np.uint8), "RGB").save(b, format="WEBP", lossless=True, quality=100, method=6)
    out = OUT.joinpath(*map(str, t)).with_suffix(".webp")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(b.getvalue())
    return len(b.getvalue())


def main():
    tiles = [(z, x, y) for z, (x0, y0, x1, y1) in TILES.items() for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(fetch, tiles))
    shutil.rmtree(OUT, ignore_errors=True)
    with ProcessPoolExecutor() as pool:
        sizes = list(pool.map(pack, tiles))
    (ROOT / "lib" / "map" / "terrainTiles.json").write_text(json.dumps({"path": f"/terrain/{VERSION}", "tiles": TILES}) + "\n")
    raw = sum(RAW.joinpath(*map(str, t)).with_suffix(".png").stat().st_size for t in tiles)
    print(f"{len(tiles)} terrain tiles, {sum(sizes):,} bytes (AWS's: {raw:,}), largest {max(sizes):,}")


if __name__ == "__main__":
    main()
