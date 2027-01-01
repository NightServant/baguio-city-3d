# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["pillow==11.3.0"]
# ///
"""Textures for the district models (district_osm.py, model/blender/landmarks/district.py), deterministic:
- model/data/district/facade.png: a plain swatch. The map dresses these walls with the city's wall parts (build_walls.py);
  the picture only makes the packer keep their bay and storey coordinates;
- model/data/district/shopfront.png: one bay of a ground-floor shop, 3.4 by 3.6 m: glazing, mullions, a door, the
  shutter box and the kick plate;
- model/data/landmarks/<slug>/signs.png and signs.json: every sign of a district in a 1024 x 1024 atlas of 256 x 64
  cells (512 x 128 for 16 signs or fewer, 1024 x 256 for 4 or fewer), its name in its colours (district.json: plain lettering, no logos).
Run: uv run model/scripts/district_textures.py [slug ...] (default: every district in model/landmarks.json)"""
import json
import sys

from PIL import Image, ImageDraw, ImageFont

from common import DATA, LANDMARKS, LM_DATA

OUT = DATA / "district"
S = 256
CELL_W, CELL_H, COLS, ROWS = 256, 64, 4, 16             # the smallest cells


def glass(d, box, tone=(46, 56, 70)):
    x0, y0, x1, y1 = box
    for y in range(y0, y1):
        k = (y - y0) / max(1, y1 - y0)
        c = tuple(int(v * (1.25 - 0.45 * k)) for v in tone)           # sky reflection fading down the pane
        d.line([(x0, y), (x1 - 1, y)], fill=c)


def shopfront():
    img = Image.new("RGB", (S, S), (210, 212, 214))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, S, 36], fill=(170, 172, 176))                  # the shutter box
    for y in range(4, 34, 6):
        d.line([(0, y), (S, y)], fill=(150, 152, 156))
    glass(d, (8, 44, S - 8, S - 26), (40, 50, 62))                     # glazing, lit inside
    for x in (8, 92, 164, S - 8):
        d.line([(x, 44), (x, S - 26)], fill=(196, 200, 204), width=6)
    d.rectangle([100, 70, 156, S - 26], fill=(30, 36, 44))            # the door
    d.rectangle([0, S - 26, S, S], fill=(120, 116, 110))               # kick plate
    img.save(OUT / "shopfront.png", optimize=True)


def fit(d, text, w, h, k):
    size = h - 18 * k
    while size > 10:
        f = ImageFont.load_default(size=size)
        if d.textlength(text, font=f) <= w - 20 * k:
            return f
        size -= 2
    return ImageFont.load_default(size=10)


def signs(slug):
    dist = json.loads((LM_DATA / slug / "district.json").read_text())
    n = sum(len(b["signs"]) for b in dist["buildings"])
    z = 4 if n <= 4 else 2 if n <= 16 else 1                           # how many times larger than the smallest
    cw, ch, cols, rows = CELL_W * z, CELL_H * z, COLS // z, ROWS // z
    atlas = Image.new("RGB", (cols * cw, rows * ch), (240, 240, 236))
    d = ImageDraw.Draw(atlas)
    cells, k = {}, 0
    for b in dist["buildings"]:
        for j, s in enumerate(b["signs"]):
            if k >= cols * rows:
                break
            x, y = (k % cols) * cw, (k // cols) * ch
            d.rectangle([x, y, x + cw - 1, y + ch - 1], fill=tuple(s["bg"]))
            d.rectangle([x + 3 * z, y + 3 * z, x + cw - 3 * z - 1, y + ch - 3 * z - 1], outline=tuple(s["fg"]), width=2 * z)
            text = s["text"].upper() if len(s["text"]) <= 14 else s["text"]
            d.text((x + cw / 2, y + ch / 2), text, fill=tuple(s["fg"]), font=fit(d, text, cw, ch, z), anchor="mm")
            cells[f"{b['id']}#{j}"] = k
            k += 1
    atlas.save(LM_DATA / slug / "signs.png", optimize=True)
    (LM_DATA / slug / "signs.json").write_text(json.dumps({"cols": cols, "rows": rows, "cells": cells}) + "\n")
    return k


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (4, 4), (255, 255, 255)).save(OUT / "facade.png", optimize=True)
    shopfront()
    slugs = sys.argv[1:] or [s for s, e in json.loads(LANDMARKS.read_text()).items() if e.get("district")]
    for slug in slugs:
        print(f"{slug}: {signs(slug)} signs")


if __name__ == "__main__":
    main()
