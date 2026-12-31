"""The city's trees as real ones are built (owner 2026-12-31: "Trees overall still feels unrealistic and cartoonish, add
realistic structure"): a tapering, bending trunk, limbs, and clumps of leaves or needles at the limbs' ends with gaps
between them. Forms after photographs (model/flora.json S6): the Benguet pine's bare trunk under an open, irregular
crown; the African tulip's dark dome with flowers scattered over it; the weeping bottlebrush's hanging curtains.

A clump is a card: a square the app turns to the camera and cuts to a leaf picture (components/map/layers/leaves.ts).
Every vertex has a position (metres, x east, y north, z up), a colour (sRGB, its alpha 255 where the species' colour
tints it), a normal, a place in the leaf picture (0, 0 on wood) and its corner's offset from the card's middle in metres
(0, 0 where nothing turns). A card's position holds it lying flat at FLAT of its size, as the shadow picture draws it.
Each tree has three levels: close, _mid and _lod (far), the lesser ones the same tree with fewer, larger clumps."""
import math

import numpy as np

BARK, PALE_BARK, LEAF = (96, 84, 72), (188, 178, 162), (70, 94, 46)   # sRGB; a flowering tree's leaves stay LEAF
COLS, ROWS, INSET, FLAT = 3, 2, 0.02, 0.7
NEEDLES, LEAVES, FLOWERS, STRANDS, FROND, PLUME = range(6)            # the leaf picture's cells, row by row


def cell(k):
    c, r = k % COLS, k // COLS
    return (c + INSET) / COLS, (c + 1 - INSET) / COLS, 1 - (r + 1 - INSET) / ROWS, 1 - (r + INSET) / ROWS


class Shape:
    def __init__(self):
        self.pos, self.col, self.nrm, self.uv, self.off, self.idx = [], [], [], [], [], []

    def add(self, pos, col, nrm, uv, off, faces):
        n = sum(len(p) for p in self.pos)
        for to, v in ((self.pos, pos), (self.col, col), (self.nrm, nrm), (self.uv, uv), (self.off, off)):
            to.append(np.asarray(v, float))
        self.idx.append(np.asarray(faces) + n)

    def limb(self, path, radii, rgb, sides):
        """A round limb along a path, open at both ends (the ground and the leaves hide them)."""
        path = np.asarray(path, float)
        pos, nrm = [], []
        for i, r in enumerate(radii):
            d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            d /= np.linalg.norm(d)
            a = np.cross(d, (0.0, 1.0, 0.0) if abs(d[1]) < 0.9 else (1.0, 0.0, 0.0))
            a /= np.linalg.norm(a)
            b = np.cross(d, a)
            for t in np.arange(sides) * 2 * math.pi / sides:
                n = a * math.cos(t) + b * math.sin(t)
                pos.append(path[i] + n * r)
                nrm.append(n)
        faces = [q for i in range(len(radii) - 1) for j in range(sides) for q in
                 ((i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides), (i * sides + j, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j))]
        k = len(pos)
        self.add(pos, np.tile((*rgb, 0), (k, 1)), nrm, np.zeros((k, 2)), np.zeros((k, 2)), faces)

    def clump(self, at, size, kind, rgba, normal, roll=0.0, tall=1.0):
        """A card `size` m wide about `at`, turned `roll` in its own plane."""
        u0, u1, v0, v1 = cell(kind)
        c, s = math.cos(roll), math.sin(roll)
        off = [((x * c - y * tall * s) * size / 2, (x * s + y * tall * c) * size / 2) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        self.add([(at[0] + FLAT * x, at[1] + FLAT * y, at[2]) for x, y in off], np.tile(rgba, (4, 1)), np.tile(normal, (4, 1)),
                 [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], off, [(0, 1, 2), (0, 2, 3)])

    def leaf(self, corners, kind, rgba, normal):
        """A fixed card: corners at the picture's bottom left, bottom right, top right and top left."""
        u0, u1, v0, v1 = cell(kind)
        self.add(corners, np.tile(rgba, (4, 1)), np.tile(normal, (4, 1)), [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], np.zeros((4, 2)), [(0, 1, 2), (0, 2, 3)])

    def arrays(self):
        nrm = np.vstack(self.nrm)
        return {"pos": np.vstack(self.pos).astype(np.float32), "col": np.clip(np.round(np.vstack(self.col)), 0, 255).astype(np.uint8),
                "nrm": (nrm / np.linalg.norm(nrm, axis=1, keepdims=True)).astype(np.float32), "uv": np.vstack(self.uv).astype(np.float32),
                "off": np.vstack(self.off).astype(np.float32), "idx": np.vstack(self.idx).astype(np.uint32)}


def spread(points, n):
    """The n of the points that lie farthest from one another, the first the highest."""
    p = np.asarray(points, float)
    pick = [int(np.argmax(p[:, 2]))]
    d = np.linalg.norm(p - p[pick[0]], axis=1)
    while len(pick) < min(n, len(p)):
        pick.append(int(np.argmax(d)))
        d = np.minimum(d, np.linalg.norm(p - p[pick[-1]], axis=1))
    return pick


class Tree:
    """Limbs (path, radii, colour) and clumps (middle, size, kind, tinted), turned into its three levels by levels()."""

    def __init__(self, seed, bark=BARK, tinted=True):
        self.rng, self.bark, self.tinted = np.random.default_rng(seed), bark, tinted
        self.limbs, self.clumps, self.fixed = [], [], []

    def limb(self, path, r0, r1):
        self.limbs.append((np.asarray(path, float), np.linspace(r0, r1, len(path))))

    def clump(self, at, size, kind, tall=1.0, upright=False):
        self.clumps.append((np.asarray(at, float), size, kind, tall, upright))

    def branch(self, start, azimuth, rise, length, r, bend=0.25, steps=3):
        """A limb leaving `start`, rising at `rise` radians and curving up by `bend`; returns its points."""
        p, out = np.asarray(start, float), []
        for i in range(steps):
            out.append(p.copy())
            e, a = rise + bend * i, azimuth + self.rng.uniform(-0.2, 0.2)
            p = p + length / (steps - 1) * np.array((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
        self.limb(out, r, r * 0.35)
        return np.array(out)

    def shade(self, at, core, radii):
        """How much daylight reaches a clump: dark inside and underneath, full at the crown's top and outside."""
        q = (at - core) / radii
        return 0.5 + 0.34 * min(1.0, float(np.linalg.norm(q))) + 0.16 * float(np.clip(q[2], -1, 1))

    def shape(self, picks, grow, limbs, sides, fixed=()):
        s, pts = Shape(), np.array([c[0] for c in self.clumps] + [np.mean(f[0], axis=0) for f in self.fixed])
        core, radii = (pts.min(0) + pts.max(0)) / 2, np.maximum((pts.max(0) - pts.min(0)) / 2, 0.5)
        core[2] -= radii[2] * 0.25                             # the light comes from above
        rng = np.random.default_rng(7)
        for path, r in self.limbs[:limbs]:
            ends = slice(None, None, len(path) - 1) if sides == 3 else slice(None)     # far off, a straight trunk
            s.limb(path[ends], r[ends], self.bark, sides if r[0] > 0.12 else 3)
        base = np.array((255, 255, 255) if self.tinted else LEAF, float)
        colour = lambda at: (*(base * self.shade(at, core, radii) * rng.uniform(0.9, 1.08) * (rng.uniform(0.94, 1.04), 1.0, rng.uniform(0.86, 1.02))), 255 if self.tinted else 0)
        normal = lambda at: (at - core) / radii + (0, 0, 0.35)
        for i in picks:
            at, size, kind, tall, upright = self.clumps[i]
            s.clump(at, size * grow, kind, colour(at), normal(at), rng.uniform(-0.25, 0.25) if upright else rng.uniform(0, 2 * math.pi), tall)
        for corners, kind in fixed:
            mid = np.mean(corners, axis=0)
            s.leaf(corners, kind, colour(mid), normal(mid))
        return s.arrays()

    def levels(self, mid, far, far_grow, mid_limbs=1, mid_fixed=(), far_fixed=()):
        n, pts = len(self.clumps), [c[0] for c in self.clumps]
        return {"": self.shape(range(n), 1.0, len(self.limbs), 6, self.fixed),
                "_mid": self.shape(spread(pts, mid) if n else (), max(1.0, 0.92 * (n / mid) ** 0.5), mid_limbs, 4, mid_fixed),
                "_lod": self.shape(spread(pts, far) if n else (), far_grow, 1, 3, far_fixed)}


def pine():
    """Benguet pine: a tall, slightly bent bare trunk, the crown in its upper half as separate clouds of needles."""
    t = Tree(1909)
    trunk = [(0, 0, -0.6), (0.12, -0.05, 5.0), (0.02, 0.12, 10.0), (0.2, 0.05, 15.0)]
    t.limb(trunk, 0.3, 0.07)
    along = lambda z: np.array([np.interp(z, [p[2] for p in trunk], [p[k] for p in trunk]) for k in range(3)])
    for i in range(13):
        f = i / 12
        z, length = 7.0 + 7.2 * f ** 0.9, (3.3 - 1.9 * f ** 1.5) * t.rng.uniform(0.75, 1.15)
        a = i * 2.4 + t.rng.uniform(-0.4, 0.4)
        root, tip = t.branch(along(z), a, 0.12 + 0.35 * f, length, 0.075 - 0.03 * f, steps=2)
        side = np.array((-math.sin(a), math.cos(a), 0.1)) * t.rng.choice((-0.9, 0.9))
        for at, size in ((tip, 2.1), (root * 0.4 + tip * 0.6, 1.8), (root * 0.2 + tip * 0.8 + side * (0.4 + 0.6 * (1 - f)), 1.6)):
            t.clump(at + t.rng.uniform(-0.3, 0.3, 3) + (0, 0, 0.35), size * t.rng.uniform(0.85, 1.15), NEEDLES)
    for at, size in (((0.2, 0.1, 15.3), 1.7), ((0.7, -0.3, 14.6), 1.8), ((-0.5, 0.4, 14.3), 1.8)):
        t.clump(at, size, NEEDLES)
    return t.levels(30, 5, 2.3)


def cypress():
    """Cypress: a dense, narrow flame of upright plumes."""
    t = Tree(1910)
    t.limb([(0, 0, -0.6), (0, 0, 1.4), (0, 0, 6.0)], 0.2, 0.05)
    for i in range(54):
        f = i / 53
        z = 0.9 + 8.3 * f
        r = np.interp(z, (0.8, 3.6, 7.0, 9.4), (0.55, 0.85, 0.5, 0.05)) * t.rng.uniform(0.75, 1.1)
        t.clump((r * math.cos(i * 2.4), r * math.sin(i * 2.4), z), 1.15 - 0.45 * f, PLUME, 1.5, True)
    return t.levels(20, 5, 1.9)


def araucaria():
    """Norfolk Island pine: a straight trunk to the tip, level whorls of flat fronds narrowing upward."""
    t = Tree(1911)
    t.limb([(0, 0, -0.6), (0, 0, 9.0), (0, 0, 17.6)], 0.26, 0.04)
    whorls = []
    for i, z in enumerate(np.linspace(3.6, 16.8, 10)):
        reach, row = float(np.interp(z, (3.6, 6.0, 17.0), (2.9, 3.4, 0.7))), []
        for j in range(5):
            a = i * 0.63 + j * 2 * math.pi / 5 + t.rng.uniform(-0.1, 0.1)
            out, side, w = np.array((math.cos(a), math.sin(a), 0.0)), np.array((-math.sin(a), math.cos(a), 0.0)), reach * 0.3
            r = reach * t.rng.uniform(0.88, 1.08)
            for s in (-1, 1):                                  # two halves folded down from the branch, so it shows from the side too
                spine, tip = np.array((0, 0, z)), out * r + (0, 0, z + 0.16 * r)
                edge = side * w * s - (0, 0, w * 0.55)
                row.append(([spine, tip, tip + edge, spine + edge], FROND, s))
        whorls.append(row)
    half = lambda c, s: (c, FROND)
    t.fixed = [half(c, s) for row in whorls for c, _, s in row]
    wide = lambda row: [([c[0] + (c[0] - c[3]), c[1] + (c[1] - c[2]), c[2], c[3]], FROND) for c, _, s in row if s > 0]
    mid = [f for row in whorls[::2] for f in wide(row)]
    for z, size in ((4.6, 6.2), (8.0, 5.6), (11.4, 4.4), (14.4, 3.0), (16.8, 1.7)):
        t.clumps.append((np.array((0.0, 0.0, z)), size, NEEDLES, 0.62, True))
    out = t.levels(1, 5, 1.0, 1, mid)
    out[""] = t.shape((), 1.0, 1, 6, t.fixed)
    out["_mid"] = t.shape((4,), 1.0, 1, 4, mid)
    return out


def dome(seed, trunk_z, centre, radii, kind, size, n, tinted, limbs=6, inner=8):
    """A broadleaf: a short trunk forking into limbs, and a lumpy dome of clumps, some of them dark ones inside."""
    t = Tree(seed, tinted=tinted)
    fork = np.array((0.08, -0.05, trunk_z))
    t.limb([(0, 0, -0.6), (0.0, 0.05, trunk_z * 0.5), fork, fork + (0.15, 0.1, radii[2] * 0.8)], 0.27, 0.09)
    lobes = []
    for i in range(limbs):
        a = i * 2 * math.pi / limbs + t.rng.uniform(-0.3, 0.3)
        b = t.branch(fork - (0, 0, 0.15 * i / limbs), a, t.rng.uniform(0.45, 0.85), radii[0] * t.rng.uniform(0.75, 1.0), 0.1)
        lobes.append(b[-1])
    centre, radii = np.asarray(centre, float), np.asarray(radii, float)
    for i in range(n):
        f = (i + 0.5) / n                                      # an even spiral over the dome, the underside thinner
        z = 1 - 1.55 * f
        d = np.array((math.sqrt(max(0.0, 1 - z * z)) * math.cos(i * 2.39996), math.sqrt(max(0.0, 1 - z * z)) * math.sin(i * 2.39996), z))
        near = min(np.linalg.norm((centre + d * radii) - q) for q in lobes)
        lump = 1.08 - 0.13 * near / radii[0] + t.rng.uniform(-0.1, 0.08)
        t.clump(centre + d * radii * lump, size * t.rng.uniform(0.8, 1.2), kind)
    for i in range(inner):
        d = t.rng.normal(size=3)
        t.clump(centre + d / np.linalg.norm(d) * radii * 0.45, size * 1.25, LEAVES)
    return t


def tall():
    """Eucalyptus and agoho: a pale, leaning trunk, a few steep limbs, hanging foliage in separate masses, sky between."""
    t = Tree(1914, PALE_BARK)
    t.limb([(0, 0, -0.6), (0.15, 0.0, 5.0), (0.5, 0.2, 10.0), (0.75, 0.25, 14.6)], 0.3, 0.07)
    for i, (z, a, rise, length) in enumerate(((7.2, 2.6, 0.75, 4.2), (8.8, 0.3, 0.8, 3.9), (10.2, 4.4, 0.85, 3.6), (11.6, 1.5, 0.9, 3.0))):
        b = t.branch((0.5 * z / 10, 0.02 * z, z), a, rise, length, 0.11)
        for j in range(9):
            d = t.rng.normal(size=3)
            t.clump(b[-1] + d / np.linalg.norm(d) * (1.15, 1.15, 0.8) * t.rng.uniform(0.6, 1.0), t.rng.uniform(1.4, 1.9), STRANDS, 1.15, True)
        t.clump(b[1] + (0, 0, 0.3), 1.3, STRANDS, 1.1, True)
    for i in range(12):
        d = t.rng.normal(size=3)
        t.clump(np.array((0.75, 0.25, 14.7)) + d / np.linalg.norm(d) * (1.3, 1.3, 1.1) * t.rng.uniform(0.6, 1.0), t.rng.uniform(1.4, 1.9), STRANDS, 1.15, True)
    return t.levels(21, 6, 2.0, 3)


def weeping():
    """Weeping bottlebrush, round Burnham Lake: limbs arching over, and curtains of thin leaves hanging from them."""
    t = Tree(1915)
    t.limb([(0, 0, -0.6), (0.1, 0.0, 1.4), (0.0, 0.1, 3.0), (0.1, 0.0, 5.6)], 0.24, 0.08)
    for i in range(6):
        t.branch((0.02, 0.06, 2.2 + 0.25 * i), i * 2.4, 0.95, 3.2, 0.09, -0.35)
    for i in range(20):                                        # the crown's top
        f = (i + 0.5) / 20
        r, a = 2.5 * math.sqrt(f), i * 2.39996
        t.clump((r * math.cos(a), r * math.sin(a), 6.7 - 1.5 * f ** 1.6 + t.rng.uniform(-0.2, 0.2)), t.rng.uniform(1.5, 2.0), STRANDS, 1.1, True)
    curtains = lambda n, wide: [(lambda a, r, w, top, low: [
        np.array((r * math.cos(a) + w * math.sin(a), r * math.sin(a) - w * math.cos(a), low)), np.array((r * math.cos(a) - w * math.sin(a), r * math.sin(a) + w * math.cos(a), low)),
        np.array((r * 0.8 * math.cos(a) - w * math.sin(a), r * 0.8 * math.sin(a) + w * math.cos(a), top)), np.array((r * 0.8 * math.cos(a) + w * math.sin(a), r * 0.8 * math.sin(a) - w * math.cos(a), top))])(
        i * 2.39996, (3.0, 2.3, 2.7)[i % 3] * t.rng.uniform(0.92, 1.08), wide, 5.9 - 0.5 * (i % 3 == 0), (1.5, 2.1, 1.0, 2.6)[i % 4]) for i in range(n)]
    t.fixed = [(c, STRANDS) for c in curtains(26, 0.75)]
    return t.levels(9, 4, 2.2, 1, [(c, STRANDS) for c in curtains(11, 1.2)], [(c, STRANDS) for c in curtains(3, 2.0)])


def shrub():
    t = Tree(1916)
    t.limb([(0, 0, -0.2), (0, 0, 0.5)], 0.04, 0.02)
    for i in range(9):
        a, r = i * 2.4, 0.55 * math.sqrt((i + 0.5) / 9)
        t.clump((r * math.cos(a), r * math.sin(a), 0.62 - 0.35 * r / 0.55), t.rng.uniform(0.6, 0.8), LEAVES)
    return t.levels(9, 3, 1.5)


def trees():
    broad = dome(1912, 2.9, (0.1, 0.0, 5.3), (3.0, 2.9, 2.1), LEAVES, 1.75, 58, True)
    flowering = dome(1913, 2.5, (0.0, 0.1, 4.9), (2.9, 2.8, 1.9), FLOWERS, 1.7, 58, False, 5)
    return {"pine": pine(), "cypress": cypress(), "araucaria": araucaria(), "round": broad.levels(31, 5, 2.3), "bloom": flowering.levels(31, 5, 2.3),
            "tall": tall(), "weeping": weeping(), "shrub": {"": shrub()[""]}}
