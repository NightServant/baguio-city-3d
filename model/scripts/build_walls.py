# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["numpy==2.3.3", "pillow==11.3.0"]
# ///
"""The one picture of wall parts that every ordinary building wears (Part 2, Phase 4), drawn here from photos of Baguio's
streets on Wikimedia Commons: Session Road, November 2026; Upper Quezon Hill, July 2025; Magsaysay Avenue, February 2025;
Harrison Road and the roofs around it, December 2022. Illustrative: no building is a copy of a real one.

A column of 16 pictures of 256 x 256, each one bay (3.4 m) by one storey (3.2 m), for a texture array (walls.ts). Nothing is
in colour, so one picture serves every paint:
- walls.webp: red is the shade (its square x 1.25), green how much of the building's paint it takes, blue how much is glass.
  In a shop's sign band green is the lettering instead;
- relief.webp, full quality only: red and green are the surface's tilt to the right and up.
Shadows under sills, hoods and frames come from the same heights as the relief. Lossless, so the three channels stay apart.
Run: uv run model/scripts/build_walls.py"""
import hashlib
import io
import json

import numpy as np
from PIL import Image

from common import ROOT

OUT = ROOT / "public" / "models" / "textures"
SIDE, SS = 256, 4                     # pixels a layer, and how many times finer it is drawn
W, H = 3.4, 3.2                       # metres
LAYERS = []


class Cell:
    """One bay by one storey, drawn with boxes in metres from its lower left corner."""

    def __init__(self, shade=0.94, paint=1.0):
        n = SIDE * SS
        self.a = {"shade": np.full((n, n), shade), "paint": np.full((n, n), paint), "glass": np.zeros((n, n)), "up": np.zeros((n, n))}

    def box(self, x0, y0, x1, y1, shade=None, paint=None, glass=None, up=None):
        n = SIDE * SS
        at = np.s_[max(0, round(y0 / H * n)):min(n, round(y1 / H * n)), max(0, round(x0 / W * n)):min(n, round(x1 / W * n))]
        for k, v in (("shade", shade), ("paint", paint), ("glass", glass), ("up", up)):
            if v is not None:
                self.a[k][at] = v

    def frame(self, x0, y0, x1, y1, t, **k):
        for b in ((x0, y0, x1, y0 + t), (x0, y1 - t, x1, y1), (x0, y0, x0 + t, y1), (x1 - t, y0, x1, y1)):
            self.box(*b, **k)

    def window(self, x0, y0, x1, y1, panes=2, rows=1, steel=False, deep=0.1):
        """Glass set back in the wall, in white aluminium or dark steel."""
        tone = dict(shade=0.42 if steel else 0.98, paint=0.0, glass=0.0)
        self.box(x0, y0, x1, y1, shade=0.46, paint=0.0, glass=1.0, up=-deep)
        for i in range(panes):                                          # each pane its own tone, darker low down
            a, b = x0 + (x1 - x0) * i / panes, x0 + (x1 - x0) * (i + 1) / panes
            for j in range(6):
                self.box(a, y0 + (y1 - y0) * j / 6, b, y0 + (y1 - y0) * (j + 1) / 6, shade=(0.40 + 0.028 * j) * (1.0 + 0.08 * (i % 2)))
        self.frame(x0, y0, x1, y1, 0.05, up=0.5 * -deep, **tone)
        for i in range(1, panes):
            c = x0 + (x1 - x0) * i / panes
            self.box(c - 0.025, y0, c + 0.025, y1, up=0.5 * -deep, **tone)
        for j in range(1, rows):
            c = y0 + (y1 - y0) * j / rows
            self.box(x0, c - 0.02, x1, c + 0.02, up=0.5 * -deep, **tone)

    def sill(self, x0, x1, y, out=0.08):
        self.box(x0 - 0.06, y - 0.08, x1 + 0.06, y, shade=0.96, paint=0.6, glass=0.0, up=out)

    def hood(self, x0, x1, y, out=0.3):
        self.box(x0 - 0.15, y, x1 + 0.15, y + 0.1, shade=0.97, paint=0.8, glass=0.0, up=out)

    def bars(self, x0, y0, x1, y1, every=0.12, t=0.02, shade=0.3, up=0.05):
        """A grille: upright bars and two rails."""
        for x in np.arange(x0, x1 + 1e-6, every):
            self.box(x - t / 2, y0, x + t / 2, y1, shade=shade, paint=0.0, glass=0.0, up=up)
        for y in (y0, y1):
            self.box(x0, y - t, x1, y + t, shade=shade, paint=0.0, glass=0.0, up=up)

    def sign(self, words):
        """The board over a shop: its colour is the shop's own, its lettering white."""
        self.box(0.04, 2.5, W - 0.04, 3.14, shade=0.9, paint=0.0, glass=0.0, up=0.14)
        x = 0.35
        for w in words:
            self.box(x, 2.7, x + w, 2.94, paint=1.0)
            x += w + 0.08

    def done(self):
        small = lambda a: a.reshape(SIDE, SS, SIDE, SS).mean((1, 3))
        up = self.a["up"]
        m = lambda d: max(1, round(d / H * SIDE * SS))
        dark = np.zeros_like(up)
        for d, k in ((0.03, 0.5), (0.08, 0.3), (0.18, 0.2)):             # light comes from above: what stands out shades what is under it
            above = np.vstack([up[m(d):], np.repeat(up[-1:], m(d), 0)])
            dark += k * np.clip((above - up) / 0.12, 0, 1)
        lit = self.a["shade"] * (1 - 0.38 * dark)
        h = small(up)
        h = (h + np.roll(h, 1, 0) + np.roll(h, -1, 0) + np.roll(h, 1, 1) + np.roll(h, -1, 1)) / 5
        dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * SIDE / W / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * SIDE / H / 2
        dx, dy = np.clip(dx, -1.2, 1.2), np.clip(dy, -1.2, 1.2)
        k = 1 / np.sqrt(1 + dx * dx + dy * dy)
        b = lambda a: np.clip(np.round(a * 255), 0, 255).astype(np.uint8)
        q = lambda a: b(np.round(np.clip(a, 0, 1) * 63) / 63)            # 64 steps: half the bytes, no step to be seen
        return (np.dstack([q(small(lit)), q(small(self.a["paint"])), q(small(self.a["glass"]))]),
                np.dstack([b(np.round(-dx * k * 24) / 48 + 0.5), b(np.round(-dy * k * 24) / 48 + 0.5), np.full((SIDE, SIDE), 128, np.uint8)]))


def layer(f):
    LAYERS.append(f)
    return f


# 0 to 5: houses
@layer
def sliding():
    c = Cell()
    c.window(0.95, 0.95, 2.45, 2.25)
    c.bars(0.95, 0.95, 2.45, 2.25)
    c.sill(0.95, 2.45, 0.95)
    return c


@layer
def jalousie():
    c = Cell()
    c.window(0.75, 1.0, 2.65, 2.15, panes=3)
    for y in np.arange(1.1, 2.1, 0.115):
        c.box(0.8, y, 2.6, y + 0.02, shade=0.72, paint=0.0)
    c.sill(0.75, 2.65, 1.0)
    c.hood(0.75, 2.65, 2.28, 0.35)
    return c


@layer
def block():
    """Hollow concrete blocks, never plastered, and a wooden window."""
    c = Cell(0.86)
    for r in range(16):
        for k in range(-1, 9):
            x = k * 0.425 + (0.2125 if r % 2 else 0.0)
            c.box(x + 0.012, r * 0.2 + 0.012, x + 0.413, r * 0.2 + 0.188, shade=0.83 + 0.07 * ((k % 8 * 7 + r * 5) % 9) / 8, up=0.012)
    c.box(0, 0, W, 0.24, shade=0.9, up=0.03)                             # the floor beam
    c.window(1.15, 1.0, 2.25, 2.1, steel=True)
    c.sill(1.15, 2.25, 1.0, 0.04)
    return c


@layer
def blank():
    c = Cell()
    c.window(2.2, 1.75, 2.75, 2.15, panes=1)
    c.box(0.28, 0, 0.37, H, shade=0.8, paint=0.3, up=0.08)               # a downpipe
    return c


@layer
def sheet():
    """Corrugated sheet on a frame."""
    c = Cell(0.82)
    for k in range(20):
        c.box(k * 0.17, 0, k * 0.17 + 0.085, H, shade=0.95, up=0.02)
    c.box(0, 1.56, W, 1.6, shade=0.7)
    c.window(1.1, 1.05, 2.3, 1.95)
    return c


@layer
def balcony():
    c = Cell()
    c.window(0.8, 0.12, 2.6, 2.3)
    c.box(0, 0, W, 0.14, shade=0.97, paint=0.8, glass=0.0, up=0.3)
    c.bars(0.1, 0.14, 3.3, 1.05, 0.13, 0.025, 0.35, 0.28)
    return c


# 6 to 9: shops
def posts(c):
    for x in (0.0, W - 0.14):
        c.box(x, 0, x + 0.14, 2.5, shade=0.9, paint=0.8, glass=0.0, up=0.12)
    return c


@layer
def shutter():
    c = Cell(0.72, 0.0)
    for y in np.arange(0.06, 2.5, 0.1):
        c.box(0.14, y, W - 0.14, y + 0.055, shade=0.84, up=0.02)
    c.sign((0.3, 0.5, 0.22, 0.6))
    return posts(c)


@layer
def display():
    c = Cell(0.6, 0.0)
    c.window(0.14, 0.35, 2.1, 2.45, panes=2, deep=0.05)
    c.window(2.15, 0.05, W - 0.14, 2.45, panes=1, steel=True, deep=0.12)
    c.sign((0.7, 0.35, 0.5))
    return posts(c)


@layer
def open_front():
    """Open to the street: goods on shelves under a half-raised shutter."""
    c = Cell(0.3, 0.0)
    c.box(0.14, 0, W - 0.14, 2.2, shade=0.34, glass=0.6, up=-0.3)
    for j, y in enumerate((0.25, 0.75, 1.25, 1.75)):
        c.box(0.25, y, W - 0.25, y + 0.05, shade=0.6, glass=0.2, up=-0.15)
        for i in range(11):
            c.box(0.3 + i * 0.26, y + 0.05, 0.5 + i * 0.26, y + 0.2 + 0.1 * ((i * 7 + j * 5) % 3), shade=0.4 + 0.1 * ((i * 5 + j * 3) % 5), glass=0.3)
    for y in (2.2, 2.3, 2.4):
        c.box(0.14, y, W - 0.14, y + 0.06, shade=0.84, glass=0.0, up=0.0)
    c.sign((0.4, 0.4, 0.4, 0.3))
    return posts(c)


@layer
def tiled():
    c = Cell(0.9, 0.5)
    for i in range(11):
        for j in range(3):
            c.box(i * 0.31 + 0.01, j * 0.28 + 0.01, i * 0.31 + 0.3, j * 0.28 + 0.27, shade=0.74, paint=0.2)
    c.window(0.3, 0.9, 1.85, 2.3)
    c.window(2.1, 0.05, 3.1, 2.3, panes=1)
    c.sign((0.55, 0.3, 0.65))
    return posts(c)


# 10 to 13: blocks of several storeys, a concrete frame with panels
def frame():
    c = Cell(0.9)
    c.box(0, 0, 0.3, H, shade=0.96, up=0.1)
    c.box(0, 0, W, 0.36, shade=0.96, up=0.1)
    return c


@layer
def wide():
    c = frame()
    c.window(0.65, 1.0, 3.05, 2.4, panes=3)
    c.sill(0.65, 3.05, 1.0)
    return c


@layer
def steel_grid():
    """Session Road's older fronts: dark steel grids under a thin hood, a darker panel beside each."""
    c = frame()
    c.box(0.3, 0.36, 0.8, H, shade=0.8)
    c.window(0.95, 1.0, 2.95, 2.45, panes=5, rows=4, steel=True, deep=0.14)
    c.sill(0.95, 2.95, 1.0)
    c.hood(0.95, 2.95, 2.55)
    return c


@layer
def cooled():
    c = frame()
    c.window(0.6, 1.0, 1.95, 2.35)
    c.sill(0.6, 1.95, 1.0)
    c.box(2.2, 0.95, 3.0, 1.45, shade=0.92, paint=0.0, up=0.3)          # an air conditioner
    for y in np.arange(1.02, 1.4, 0.07):
        c.box(2.27, y, 2.8, y + 0.03, shade=0.6, paint=0.0)
    return c


@layer
def loggia():
    c = frame()
    c.box(0.3, 0.36, W, 2.9, shade=0.62, up=-0.3)
    c.window(0.8, 0.36, 2.9, 2.45, panes=3, deep=0.35)
    c.box(0.0, 0.0, W, 1.05, shade=0.95, paint=1.0, glass=0.0, up=0.15)
    c.box(0.0, 1.0, W, 1.08, shade=1.0, paint=0.6, up=0.2)
    return c


# 14 and 15: glass fronts
@layer
def curtain():
    c = Cell(0.4, 0.0)
    c.window(0, 0.95, W, H, panes=4, steel=True, deep=0.03)
    c.box(0, 0, W, 0.9, shade=0.44, glass=0.55, up=-0.02)
    for x in np.arange(0, W, 0.85):
        c.box(x, 0, x + 0.05, H, shade=0.8, glass=0.0, up=0.05)
    c.box(0, 0.9, W, 0.97, shade=0.8, glass=0.0, up=0.05)
    return c


@layer
def ribbon():
    c = Cell(0.9, 0.3)
    c.window(0, 1.1, W, 2.75, panes=3, deep=0.1)
    for y in (0.35, 0.72, 2.95):
        c.box(0, y, W, y + 0.02, shade=0.7)
    return c


def pictures():
    """Both pictures' files, as bytes: the first layer at the top, each with its own lowest row first."""
    cells = [f().done() for f in LAYERS]
    out = {}
    for name, i in (("walls", 0), ("relief", 1)):
        buf = io.BytesIO()
        Image.fromarray(np.vstack([c[i] for c in cells])).save(buf, "WEBP", lossless=True, quality=100, method=6)
        out[name] = buf.getvalue()
    return out


def main():
    for name, data in pictures().items():
        for old in OUT.glob(f"{name}.*.webp"):
            old.unlink()
        file = f"{name}.{hashlib.sha256(data).hexdigest()[:8]}.webp"
        (OUT / file).write_bytes(data)
        index = json.loads((OUT / "index.json").read_text())
        index[name] = {"url": f"/models/textures/{file}"}
        (OUT / "index.json").write_text(json.dumps(index, indent=1) + "\n")
        print(f"{file}: {len(data):,} bytes")


if __name__ == "__main__":
    main()
