"""
Everything that can be held, one builder for each of BASES in src/sim/data/arms.ts.

`build(base, bench)` adds the bare thing to anything with an `add(bone, *objects)`,
with its grip at the origin: render_arms.py takes its picture like that.
`hold(rig, base)` puts it where a player carries it, and render_characters.py
draws it there in every pose. Keep the shapes shared, so the two always agree.
"""
import math

from mathutils import Matrix, Vector

import characters
import kit
from characters import cloth, leather, steel, sword, wood
from kit import V, box, capsule, ellipsoid, flat, lathe, material, obj, put, sheet, tube

class Stuff:
    """What things are made of. Names begin with arm_ so as not to meet the wearer's own."""

    def __init__(self):
        self.st, self.iron, self.dark = steel("arm_bright", 0.62, 0.24, 0.3), steel("arm_iron", 0.36, 0.36, 0.5), steel("arm_dark", 0.20, 0.42, 0.55)
        self.brass = material("arm_brass", (0.36, 0.23, 0.09), (0.12, 0.075, 0.03), rough=0.45, metal=1.0, ao=0.8)
        self.lt, self.dl = leather("arm_grip", (0.150, 0.086, 0.046)), leather("arm_dark_leather", (0.070, 0.044, 0.028))
        self.ash, self.oak, self.yew = wood("arm_ash", (0.26, 0.17, 0.095)), wood("arm_oak", (0.120, 0.072, 0.040)), wood("arm_yew", (0.215, 0.120, 0.055))
        self.black = wood("arm_bog_oak", (0.060, 0.042, 0.032))
        self.cord = flat("arm_cord", (0.46, 0.41, 0.31))
        self.coal = material("arm_coal", (0.50, 0.16, 0.04), (0.10, 0.03, 0.015), rough=0.8, emission=(1.0, 0.34, 0.08), emission_strength=5.0)
        self.bone = material("arm_bone", (0.42, 0.37, 0.28), (0.20, 0.165, 0.12), rough=0.7, scale=9, bump=0.12, ao=0.6)
        self.red = material("arm_red", (0.150, 0.012, 0.011), (0.055, 0.007, 0.006), rough=0.6, scale=7, bump=0.12, ao=0.5, wear=(0.18, 0.12, 0.08), wear_amt=0.35)
        self.white = material("arm_white", (0.420, 0.385, 0.310), (0.220, 0.190, 0.140), rough=0.65, scale=7, bump=0.12, ao=0.5, wear=(0.16, 0.11, 0.07), wear_amt=0.35)
        self.cross = material("arm_cross", (0.052, 0.054, 0.066), (0.030, 0.030, 0.036), rough=0.6, scale=9, bump=0.12, ao=0.5)
        self.wool = material("arm_blue_grey", (0.075, 0.090, 0.110), (0.035, 0.042, 0.052), rough=0.7, scale=7, bump=0.12, ao=0.5, wear=(0.16, 0.12, 0.08), wear_amt=0.3)
        self.pale, self.goose, self.crow = cloth("arm_pale", (0.440, 0.400, 0.320)), cloth("arm_goose", (0.56, 0.54, 0.49)), cloth("arm_crow", (0.055, 0.055, 0.065))



def flanged(b, haft, z, r, tall, n, iron, wd, lt, brass):
    b.add("", put(capsule("haft", 0.0175, 0.0165, haft, wd, seg=12), (0, 0, 0)),
          put(capsule("grip", 0.0210, 0.0200, 0.17, lt, seg=12), (0, 0, 0)),
          put(ellipsoid("butt", (0.030, 0.030, 0.028), brass, seg=14, rings=8), (0, 0, -0.015)),
          lathe("collar", [(0.020, z - tall), (0.032, z - tall + 0.015), (0.032, z - tall + 0.035), (0.020, z - tall + 0.05)], brass, seg=16, cap=False),
          put(ellipsoid("core", (r * 0.42, r * 0.42, tall), iron, seg=16, rings=10), (0, 0, z)),
          put(ellipsoid("tip", (0.017, 0.017, 0.038), brass, seg=10, rings=8), (0, 0, z + tall)))
    prof = [(0.020, z - tall), (r * 0.72, z - tall * 0.55), (r, z), (r * 0.72, z + tall * 0.6), (0.020, z + tall * 0.92)]
    for i in range(n):
        k = len(prof)
        v = [(x, 0.007, zz) for x, zz in prof] + [(x, -0.007, zz) for x, zz in prof]
        faces = [tuple(range(k)), tuple(reversed(range(k, 2 * k)))] + [(j, j + k, (j + 1) % k + k, (j + 1) % k) for j in range(k)]
        b.add("", put(obj("flange", v, faces, iron, smooth=False), rot=(0, 0, i / n * 360 + 12)))


def kite(b, width, top, height, paint, trim, back, st, boss=None, flat_foot=False):
    """A curved shield in wood and paint. flat_foot: square at the bottom, like a door."""
    def fn(u, v, off=0.0):
        t = max(0.0, (v - 0.30) / 0.70)
        w = width if flat_foot else width * max(0.004, math.cos(t * math.pi / 2)) ** 0.78
        if flat_foot and (v < 0.06 or v > 0.94):
            w *= 0.96
        y = (u * 2 - 1) * w
        return V(0.085 - 0.085 * (y / width) ** 2 - off, y, top - v * height)

    def face(u, v):
        w = 1.0 if flat_foot else max(0.02, math.cos(max(0.0, (v - 0.30) / 0.70) * math.pi / 2)) ** 0.78
        if u < 0.045 / w or u > 1 - 0.045 / w or v < 0.035 or v > (0.965 if flat_foot else 0.95):
            return 2
        return trim(abs(u - 0.5) * 2 * w, v)
    b.add("", sheet("face", 48, 48, fn, paint + [st], face, solidify=0.012),
          sheet("back", 20, 20, lambda u, v: fn(0.03 + u * 0.94, 0.03 + v * 0.93, 0.016), back))
    if boss:
        b.add("", put(ellipsoid("boss", boss, st, seg=20, rings=12), (0.092, 0, top - height * 0.42)))


def bow(b, tall, thick, wd, lt, cord, curl=1.0, bands=None, strung=True):
    """strung: with its string at rest. In the archer's hands the string moves (see draw_string)."""
    half = [(0.030, 0, 0), (0.022 * curl, 0, 0.31 * tall), (-0.022 * curl, 0, 0.64 * tall), (-0.095 * curl, 0, 0.91 * tall), (-0.110 * curl, 0, tall)]
    for s in (1, -1):
        b.add("", tube("limb", [(x, y, z * s) for x, y, z in half], thick, wd, seg=10, r_end=thick * 0.5))
        for z in bands or ():
            b.add("", put(lathe("band", [(thick * 1.12, -0.018), (thick * 1.2, 0), (thick * 1.12, 0.018)], lt, seg=12, cap=False), (0.018, 0, z * s)))
    b.add("", put(capsule("grip", thick * 1.3, thick * 1.3, 0.12, lt, seg=12), (0.028, 0, -0.06)))
    if strung:
        b.add("", tube("string", [(-0.110 * curl, 0, -tall), (-0.110 * curl, 0, tall)], 0.0045, cord, seg=5))


def staff(b, foot, head, thick, wd, iron, coal, size, ribs, bands=0):
    b.add("", tube("staff", [(0, 0, -foot), (0.010, 0.006, -foot * 0.5), (-0.006, -0.004, 0), (0.008, 0.004, head * 0.5), (0, 0, head)], thick, wd, seg=11, r_end=thick * 0.86),
          lathe("shoe", [(thick, -foot - 0.02), (thick * 1.25, -foot), (thick * 1.15, -foot + 0.09)], iron, seg=14),
          lathe("socket", [(thick, head - 0.06), (thick * 1.45, head - 0.04), (thick * 1.75, head + 0.01), (thick * 1.1, head + 0.03)], iron, seg=16),
          put(ellipsoid("coal", (0.042 * size, 0.042 * size, 0.050 * size), coal, seg=16, rings=12), (0, 0, head + 0.03 + 0.07 * size)))
    for i in range(ribs):
        a = i / ribs * math.tau + 0.4
        c, s, z = math.cos(a) * size, math.sin(a) * size, head
        b.add("", tube("cage", [(c * 0.030, s * 0.030, z), (c * 0.072, s * 0.072, z + 0.065 * size), (c * 0.070, s * 0.070, z + 0.140 * size), (c * 0.030, s * 0.030, z + 0.205 * size), (0, 0, z + 0.24 * size)], 0.0085 * size ** 0.5, iron, seg=7))
    for i in range(bands):
        z = -foot * 0.75 + (head + foot * 0.6) * i / max(1, bands - 1)
        b.add("", lathe("band", [(thick * 1.05, z), (thick * 1.35, z + 0.01), (thick * 1.35, z + 0.05), (thick * 1.05, z + 0.06)], iron, seg=14, cap=False))


def quiver(b, dl, lt, shafts, heads=None, long=0.36, wide=1.0, strap=True):
    b.add("", capsule("quiver", 0.056 * wide, 0.068 * wide, long, dl, seg=18),
          lathe("lip", [(0.070 * wide, long - 0.02), (0.078 * wide, long - 0.005), (0.074 * wide, long + 0.02)], lt, cap=False, seg=20),
          lathe("belt", [(0.063 * wide, 0.09), (0.068 * wide, 0.10), (0.068 * wide, 0.125), (0.063 * wide, 0.135)], lt, cap=False, seg=20))
    if strap:
        b.add("", tube("strap", [(0.055 * wide, 0, long - 0.03), (0.15 * wide, 0, long * 0.7), (0.15 * wide, 0, long * 0.3), (0.045 * wide, 0, 0.03)], 0.010, lt, seg=6))
    fl, wd, n = shafts
    for i in range(n):
        a = i * 2.4
        r = 0.045 * wide * math.sqrt((i + 0.5) / n)
        x, y, z = r * math.cos(a), r * math.sin(a), long + 0.10 + 0.02 * (i % 3)
        b.add("", put(capsule("shaft", 0.006, 0.006, 0.13, wd, seg=6), (x, y, long - 0.02)))
        if heads:
            b.add("", put(ellipsoid("bodkin", (0.012, 0.012, 0.055), heads, seg=6, rings=6), (x, y, z + 0.03)))
        else:
            for k in range(3):
                b.add("", put(box("vane", (0.036, 0.004, 0.085), fl, bevel=0), (x, y, z), (0, 0, i * 50 + k * 60)))


def tome(x, m):
    x.add("", box("pages", (0.25, 0.085, 0.33), m.bone, bevel=0.006, center=(0.012, 0, 0)),
          box("front", (0.28, 0.016, 0.36), m.dl, bevel=0.006, center=(0, -0.052, 0)), box("back", (0.28, 0.016, 0.36), m.dl, bevel=0.006, center=(0, 0.052, 0)),
          put(capsule("spine", 0.056, 0.056, 0.35, m.dl, seg=14, sx=0.5), (-0.135, 0, -0.175)))
    for sx in (-1, 1):
        for sz in (-1, 1):
            x.add("", box("corner", (0.055, 0.022, 0.055), m.brass, bevel=0.008, center=(sx * 0.112, -0.055, sz * 0.152)))
    x.add("", put(lathe("clasp", [(0.050, -0.006), (0.056, 0), (0.050, 0.006)], m.brass, seg=24, solidify=0.008, cap=False), (0, -0.064, 0), (90, 0, 0)))
    for i in range(17):
        t = i / 16
        x.add("", put(tube("link", [(0.017 * math.cos(a), 0, 0.012 * math.sin(a)) for a in [k / 10 * math.tau for k in range(10)]], 0.0045, m.iron, seg=5, closed=True),
                      (-0.155 + t * 0.31, -0.070, 0.115 - 0.23 * t), (i % 2 * 90, 37, 0)))


def censer(x, m, glow=1.6):
    ice = material("arm_ice", (0.30, 0.46, 0.54), (0.12, 0.20, 0.26), rough=0.4, emission=(0.35, 0.72, 0.90), emission_strength=glow)
    x.add("", lathe("bowl", [(0.03, -0.155), (0.055, -0.150), (0.030, -0.125), (0.085, -0.090), (0.118, -0.035), (0.122, 0.0)], m.iron, seg=28),
          lathe("rim", [(0.122, -0.012), (0.132, 0.0), (0.122, 0.012)], m.brass, seg=28, cap=False),
          put(ellipsoid("glow", (0.098, 0.098, 0.085), ice, seg=20, rings=12), (0, 0, 0.020)),
          lathe("cap", [(0.052, 0.112), (0.060, 0.120), (0.034, 0.150), (0.012, 0.185), (0.0006, 0.200)], m.iron, seg=24))
    for i in range(9):
        a = i / 9 * math.tau
        x.add("", tube("rib", [(math.cos(a) * r, math.sin(a) * r, z) for r, z in ((0.122, 0.0), (0.114, 0.050), (0.088, 0.090), (0.055, 0.118))], 0.0075, m.iron, seg=6))
    for i in range(3):
        a = i / 3 * math.tau + 0.5
        x.add("", tube("chain", [(math.cos(a) * 0.125, math.sin(a) * 0.125, 0.0), (math.cos(a) * 0.075, math.sin(a) * 0.075, 0.24), (0, 0, 0.42)], 0.0055, m.brass, seg=6))
    x.add("", put(lathe("ring", [(0.030, -0.006), (0.036, 0), (0.030, 0.006)], m.brass, seg=20, solidify=0.008, cap=False), (0, 0, 0.45), (90, 0, 0)))


def charm(x, m):
    x.add("", tube("cord", [(0.13 * math.cos(a), 0, 0.17 + 0.16 * math.sin(a)) for a in [k / 24 * math.tau for k in range(24)]], 0.008, m.dl, seg=6, closed=True),
          put(ellipsoid("skull", (0.062, 0.056, 0.060), m.bone, seg=20, rings=14), (0, 0, -0.045)),
          put(ellipsoid("beak", (0.026, 0.030, 0.095), m.bone, seg=14, rings=10), (0, -0.028, -0.125)))
    blk = flat("arm_void", (0.006, 0.005, 0.005))
    for s in (-1, 1):
        x.add("", put(ellipsoid("socket", (0.019, 0.014, 0.021), blk, seg=12, rings=8), (s * 0.027, -0.046, -0.052)),
              put(capsule("tooth", 0.014, 0.004, 0.09, m.bone, seg=8), (s * 0.085, 0, 0.012), (0, 180 - s * 14, 0)),
              put(ellipsoid("bead", (0.017,) * 3, m.brass, seg=12, rings=8), (s * 0.052, 0, 0.020)))


def maul(x, m):
    x.add("", capsule("haft", 0.021, 0.020, 0.98, m.oak, seg=12), put(capsule("grip", 0.025, 0.025, 0.24, m.lt, seg=12), (0, 0, 0.02)),
          put(ellipsoid("butt", (0.034, 0.034, 0.036), m.dark, seg=12, rings=8), (0, 0, -0.01)),
          box("head", (0.34, 0.150, 0.160), m.dark, bevel=0.018, center=(0, 0, 0.94)), box("socket", (0.10, 0.172, 0.19), m.iron, bevel=0.012, center=(0, 0, 0.94)))
    for s in (-1, 1):
        x.add("", box("face", (0.036, 0.176, 0.186), m.iron, bevel=0.012, center=(s * 0.175, 0, 0.94)))


def cudgel(x, m):
    x.add("", lathe("club", [(0.020, 0.0), (0.021, 0.14), (0.026, 0.28), (0.040, 0.44), (0.050, 0.56), (0.046, 0.63), (0.026, 0.665), (0.0006, 0.67)], m.oak, seg=18),
          put(capsule("grip", 0.0235, 0.0245, 0.16, m.lt, seg=12), (0, 0, 0.0)))
    for ring, z in enumerate((0.42, 0.50, 0.58)):
        x.add("", lathe("band", [(0.040 + ring * 0.004, z - 0.010), (0.046 + ring * 0.004, z), (0.040 + ring * 0.004, z + 0.010)], m.iron, seg=18, cap=False) if ring == 1 else
              put(ellipsoid("knot", (0.012,) * 3, m.oak, seg=8, rings=6), (0.040, -0.012, z)))
        for i in range(7):
            a = (i + ring * 0.5) / 7 * math.tau
            r = 0.040 + ring * 0.005
            x.add("", put(ellipsoid("nail", (0.009, 0.009, 0.009), m.iron, seg=8, rings=6), (math.cos(a) * r, math.sin(a) * r, z + 0.02)))


def buckler(x, m):
    x.add("", put(lathe("plate", [(0.20, 0.0), (0.205, 0.008), (0.185, 0.020), (0.10, 0.034), (0.078, 0.036), (0.070, 0.060), (0.045, 0.088), (0.0006, 0.096)], m.iron, seg=40), rot=(0, 90, 0)),
          put(lathe("rim", [(0.196, -0.004), (0.210, 0.004), (0.196, 0.014)], m.brass, seg=40, cap=False), rot=(0, 90, 0)))
    for i in range(10):
        a = i / 10 * math.tau
        x.add("", put(ellipsoid("rivet", (0.010,) * 3, m.brass, seg=10, rings=6), (0.026, math.cos(a) * 0.150, math.sin(a) * 0.150)))


def door(y, v):
    return 1 if y < 0.10 or abs(v - 0.30) < 0.05 else 0


def chevron(y, v):
    return 1 if abs(v - (0.26 + y * 0.36)) < 0.075 else 0


def crossed(b, m):
    """The paladin's own: white, round at the shoulders, with a dark cross."""
    def fn(u, v, back=0.0):
        t = max(0.0, (v - 0.22) / 0.78)
        top = math.sqrt(max(0.0, 1 - ((0.16 - v) / 0.17) ** 2)) if v < 0.16 else 1.0
        y = (u * 2 - 1) * 0.245 * max(0.004, top * math.cos(t * math.pi / 2) ** 0.70)
        return V(0.090 - 0.085 * (y / 0.245) ** 2 - back, y, 0.34 - v * 0.86)

    def face(u, v):
        if u < 0.055 or u > 0.945 or v < 0.035 or v > 0.965:
            return 2
        return 1 if abs(fn(u, v).y) < 0.028 or abs(v - 0.30) < 0.036 else 0
    b.add("", sheet("shield", 40, 44, fn, [m.white, m.cross, m.st], face, solidify=0.010),
          sheet("shield_back", 20, 22, lambda u, v: fn(0.03 + u * 0.94, 0.03 + v * 0.93, 0.014), m.oak),
          put(ellipsoid("boss", (0.030, 0.046, 0.046), m.st, seg=16, rings=9), (0.094, 0, 0.082)))


def staves(b, m, base, foot=0.62):
    if base == "wand":
        staff(b, 0.20, 0.24, 0.014, m.ash, m.brass, m.coal, 0.55, 3)
    elif base == "staff":
        staff(b, foot, foot * 0.8 if foot < 0.7 else 0.66, 0.021, m.oak, m.iron, m.coal, 1.0, 5)
    else:
        staff(b, foot, foot * 0.77 if foot < 0.7 else 0.60, 0.032 if foot < 0.7 else 0.030, m.black, m.dark, m.coal, 1.55, 6, bands=5)


BOWS = {"shortbow": dict(tall=0.44, thick=0.017, curl=1.35), "longbow": dict(tall=0.74, thick=0.0185), "warbow": dict(tall=0.80, thick=0.030, curl=1.25, bands=(0.22, 0.42))}


def bows(b, m, base, **more):
    wd, lt = {"shortbow": (m.ash, m.lt), "longbow": (m.yew, m.dl), "warbow": (m.black, m.dl)}[base]
    bow(b, wd=wd, lt=lt, cord=m.cord, **BOWS[base], **more)


def quivers(b, m, base, **more):
    if base == "lightquiver":
        quiver(b, m.lt, m.dl, (m.goose, m.ash, 6), long=0.32, wide=0.86, **more)
    elif base == "quiver":
        quiver(b, m.dl, m.lt, (m.pale, m.ash, 10), **more)
    else:
        quiver(b, leather("arm_black_leather", (0.040, 0.030, 0.026)), m.dl, (m.crow, m.ash, 12), heads=m.st, long=0.36, wide=1.12, **more)


def bonerod(x, m):
    """A thigh bone with a jaw lashed to the top of it, and a cold violet stone in the jaw."""
    glow = material("arm_hex", (0.16, 0.04, 0.24), rough=0.4, emission=(0.50, 0.16, 0.90), emission_strength=4.5)
    x.add("", tube("shaft", [(0, 0, -0.20), (0.006, 0.004, -0.04), (-0.004, 0, 0.12), (0, 0, 0.27)], 0.015, m.bone, seg=10),
          put(capsule("grip", 0.020, 0.020, 0.13, m.dl, seg=12), (0, 0, -0.065)),
          put(ellipsoid("knuckle", (0.026, 0.022, 0.028), m.bone, seg=12, rings=8), (0, 0, -0.205)),
          put(ellipsoid("stone", (0.028, 0.028, 0.034), glow, seg=14, rings=10), (0, 0, 0.335)))
    for s in (-1, 1):
        x.add("", tube("horn", [(0, s * 0.012, 0.265), (0, s * 0.052, 0.305), (0, s * 0.048, 0.365), (0, s * 0.018, 0.400)], 0.011, m.bone, seg=8, r_end=0.003))


def skull_top(x, m, z, k, glow):
    blk = flat("arm_void", (0.006, 0.005, 0.005))
    x.add("", put(ellipsoid("skull", (0.062 * k, 0.056 * k, 0.060 * k), m.bone, seg=20, rings=14), (0, 0, z)),
          put(ellipsoid("jaw", (0.040 * k, 0.036 * k, 0.024 * k), m.bone, seg=14, rings=8), (0.026 * k, 0, z - 0.054 * k)))
    for s in (-1, 1):
        x.add("", put(ellipsoid("socket", (0.014 * k, 0.018 * k, 0.018 * k), blk, seg=12, rings=8), (0.052 * k, s * 0.022 * k, z - 0.004 * k)),
              put(ellipsoid("ember", (0.006 * k, 0.008 * k, 0.008 * k), glow, seg=8, rings=6), (0.064 * k, s * 0.022 * k, z - 0.004 * k)))


def violet(strength=5.0):
    return material("arm_hex", (0.16, 0.04, 0.24), rough=0.4, emission=(0.50, 0.16, 0.90), emission_strength=strength)


def skullcrook(x, m, foot=0.62, head=0.55):
    """A crooked black staff with a skull hung in the crook."""
    x.add("", tube("staff", [(0, 0, -foot), (0.012, 0.008, -foot * 0.5), (-0.008, -0.004, 0), (0.006, 0.004, head * 0.6), (-0.010, 0, head), (0.018, 0, head + 0.13),
                             (0.085, 0, head + 0.17), (0.130, 0, head + 0.115)], 0.022, m.black, seg=11, r_end=0.012),
          lathe("shoe", [(0.022, -foot - 0.02), (0.028, -foot), (0.025, -foot + 0.09)], m.dark, seg=14),
          put(capsule("grip", 0.027, 0.027, 0.22, m.dl, seg=12), (0, 0, -0.05)),
          tube("cord", [(0.128, 0, head + 0.115), (0.118, 0, head + 0.055)], 0.0050, m.iron, seg=6))
    skull_top(x, m, head - 0.005, 1.0, violet())


def reaper(x, m, foot=0.62, head=0.60):
    """A heavy staff with a sickle of black iron."""
    x.add("", tube("staff", [(0, 0, -foot), (0.006, 0.004, -foot * 0.4), (-0.004, 0, head * 0.3), (0, 0, head)], 0.028, m.black, seg=11, r_end=0.024),
          lathe("shoe", [(0.028, -foot - 0.02), (0.036, -foot), (0.031, -foot + 0.10)], m.dark, seg=14),
          put(capsule("grip", 0.032, 0.032, 0.24, m.dl, seg=12), (0, 0, -0.06)),
          lathe("socket", [(0.028, head - 0.10), (0.042, head - 0.07), (0.046, head + 0.02), (0.020, head + 0.05)], m.dark, seg=16))
    spine = [(0.0, head), (0.09, head + 0.085), (0.20, head + 0.095), (0.29, head + 0.035), (0.34, head - 0.075)]
    edge = [(0.0, head - 0.045), (0.09, head + 0.015), (0.18, head + 0.022), (0.27, head - 0.02), (0.34, head - 0.075)]
    k = len(spine)
    v = [(px, 0.008, pz) for px, pz in spine + edge] + [(px, -0.008, pz) for px, pz in spine + edge]
    faces = []
    for j in range(k - 1):
        faces += [(j, j + 1, k + j + 1, k + j), (2 * k + j, 3 * k + j, 3 * k + j + 1, 2 * k + j + 1),
                  (j, 2 * k + j, 2 * k + j + 1, j + 1), (k + j, k + j + 1, 3 * k + j + 1, 3 * k + j)]
    faces.append((0, k, 3 * k, 2 * k))
    x.add("", obj("sickle", v, faces, m.iron, smooth=False),
          put(ellipsoid("stone", (0.034, 0.040, 0.034), violet(3.5), seg=14, rings=10), (0, 0, head - 0.02)))


def deathshead(x, m, glow=4.0):
    """A skull on a short chain, something burning inside it."""
    x.add("", tube("chain", [(0, 0, 0.07), (0, 0, 0.26)], 0.0065, m.iron, seg=6),
          put(lathe("ring", [(0.028, -0.006), (0.034, 0), (0.028, 0.006)], m.iron, seg=20, solidify=0.008, cap=False), (0, 0, 0.29), (90, 0, 0)))
    skull_top(x, m, 0.0, 1.35, violet(glow))


def grimoire(x, m):
    hide = leather("arm_grimoire", (0.026, 0.018, 0.030))
    x.add("", box("pages", (0.23, 0.080, 0.31), m.bone, bevel=0.006, center=(0.012, 0, 0)),
          box("front", (0.26, 0.018, 0.34), hide, bevel=0.006, center=(0, -0.050, 0)), box("back", (0.26, 0.018, 0.34), hide, bevel=0.006, center=(0, 0.050, 0)),
          put(capsule("spine", 0.054, 0.054, 0.33, hide, seg=14, sx=0.5), (-0.125, 0, -0.165)),
          put(ellipsoid("face", (0.048, 0.022, 0.052), m.bone, seg=16, rings=10), (0.005, -0.062, 0.012)),
          put(ellipsoid("jaw", (0.028, 0.016, 0.022), m.bone, seg=12, rings=8), (0.005, -0.064, -0.040)))
    for s in (-1, 1):
        x.add("", put(ellipsoid("eye", (0.010, 0.008, 0.010), violet(3.0), seg=10, rings=8), (0.005 + s * 0.018, -0.082, 0.014)),
              put(tube("band", [(-0.12, -0.062, s * 0.115), (0.12, -0.062, s * 0.115)], 0.008, m.iron, seg=6)))


def soullantern(x, m, glow=4.0):
    """An iron lantern with a caged light that is not fire."""
    soul = violet(glow)
    x.add("", lathe("base", [(0.0006, -0.150), (0.075, -0.140), (0.090, -0.115), (0.070, -0.100)], m.dark, seg=24),
          lathe("roof", [(0.092, 0.075), (0.070, 0.095), (0.030, 0.140), (0.0006, 0.165)], m.dark, seg=24),
          put(ellipsoid("soul", (0.044, 0.044, 0.062), soul, seg=16, rings=12), (0, 0, -0.015)))
    for i in range(6):
        a = i / 6 * math.tau + 0.3
        x.add("", tube("bar", [(math.cos(a) * r, math.sin(a) * r, z) for r, z in ((0.072, -0.105), (0.086, -0.015), (0.076, 0.080))], 0.0070, m.iron, seg=6))
    x.add("", tube("handle", [(-0.050, 0, 0.125), (-0.030, 0, 0.225), (0.030, 0, 0.225), (0.050, 0, 0.125)], 0.0065, m.iron, seg=6))


BUILD = {
    "shortsword": lambda x, m: sword(x, "", m.st, m.lt, m.brass, length=0.52, width=0.038, guard=0.16),
    "armingsword": lambda x, m: sword(x, "", m.st, m.lt, m.brass, length=0.80, width=0.034, guard=0.21),
    "broadsword": lambda x, m: sword(x, "", steel("arm_broad", 0.46, 0.30, 0.5), m.dl, m.dark, length=0.92, width=0.062, guard=0.30),
    "cudgel": cudgel,
    "mace": lambda x, m: flanged(x, 0.58, 0.60, 0.092, 0.085, 7, m.iron, m.oak, m.lt, m.brass),
    "maul": maul,
    "wand": lambda x, m: staves(x, m, "wand"),
    "staff": lambda x, m: staves(x, m, "staff"),
    "stave": lambda x, m: staves(x, m, "stave"),
    "shortbow": lambda x, m: bows(x, m, "shortbow"),
    "longbow": lambda x, m: bows(x, m, "longbow"),
    "warbow": lambda x, m: bows(x, m, "warbow"),
    "buckler": buckler,
    "heater": lambda x, m: kite(x, 0.255, 0.29, 0.66, [m.red, m.bone], chevron, m.oak, m.st),
    "tower": lambda x, m: kite(x, 0.30, 0.50, 1.02, [m.wool, m.iron], door, m.oak, m.dark, boss=(0.05, 0.085, 0.085), flat_foot=True),
    "charm": charm,
    "tome": tome,
    "censer": censer,
    "lightquiver": lambda x, m: quivers(x, m, "lightquiver"),
    "quiver": lambda x, m: quivers(x, m, "quiver"),
    "bodkins": lambda x, m: quivers(x, m, "bodkins"),
    "bonerod": bonerod,
    "skullcrook": skullcrook,
    "reaper": reaper,
    "deathshead": deathshead,
    "grimoire": grimoire,
    "soullantern": soullantern,
}


def build(base, bench):
    BUILD[base](bench, Stuff())


# --------------------------------------------------------------------------
# In the hands of those who can be played
# --------------------------------------------------------------------------
SHIELDS = ("heater", "buckler", "tower")
CARRIES = {
    "knight": (("armingsword", "shortsword", "broadsword"), SHIELDS),
    "paladin": (("mace", "cudgel", "maul"), SHIELDS),
    "mage": (("staff", "wand", "stave"), ("tome", "charm", "censer")),
    "archer": (("longbow", "shortbow", "warbow"), ("quiver", "lightquiver", "bodkins")),
    "warlock": (("skullcrook", "bonerod", "reaper"), ("grimoire", "deathshead", "soullantern")),
}


class Grip:
    """Stands between a builder and a rig: moves what is built to where it is held, and remembers its parts."""

    def __init__(self, rig, bone, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
        self.rig, self.bone, self.parts = rig, bone, []
        turn = Matrix.Rotation(math.radians(rot[2]), 4, "Z") @ Matrix.Rotation(math.radians(rot[1]), 4, "Y") @ Matrix.Rotation(math.radians(rot[0]), 4, "X")
        self.at = Matrix.Translation(loc) @ turn @ Matrix.Scale(scale, 4)

    def add(self, _bone, *objects):
        for o in objects:
            o.matrix_basis = self.at @ o.matrix_basis
            self.rig.add(self.bone, o)
            self.parts.append(o)


def draw_string(rig, m, tall, curl=1.0, **_):
    """The string follows the right hand while the pose's `draw` is up; `nock` shows the arrow."""
    x = -0.110 * curl
    strings = [capsule("string", 0.0050, 0.0050, 1.0, m.cord, seg=5) for _ in range(2)]
    arrow = [put(capsule("shaft", 0.0075, 0.0075, 0.74, wood("arm_shaft", (0.30, 0.22, 0.13)), seg=6), (0, 0, 0)),
             put(ellipsoid("head", (0.016, 0.007, 0.036), steel("arm_arrowhead", 0.42, 0.3, 0.3), seg=8, rings=6), (0, 0, 0.765))]
    for i in range(3):
        arrow.append(put(box("vane", (0.030, 0.003, 0.085), m.pale, bevel=0), (0, 0, 0.075), (0, 0, i * 120)))
    rest = [part.matrix_basis.copy() for part in arrow]
    rig.add("off", *strings, *arrow)

    def pull(rig, q):
        inv = rig.M["off"].inverted()
        hand = inv @ (rig.M["handR"] @ Vector((0, 0, 0.05)))
        nock = Vector((x, 0, 0)).lerp(hand, q.get("draw", 0.0))
        for part, z in zip(strings, (tall, -tall)):
            tip = Vector((x, 0, z))
            part.matrix_basis = kit.basis(nock, tip - nock, Vector((0, 1, 0))) @ Matrix.Diagonal((1, 1, (tip - nock).length, 1))
        shown = q.get("nock", 0) > 0.5
        along = kit.basis(nock, Vector((0.02, 0.022, 0)) - nock, Vector((0, 0, 1)))
        for part, r in zip(arrow, rest):
            part.matrix_basis = along @ r if shown else Matrix.Scale(0, 4)
    rig.dynamic.append(pull)
    return [*strings, *arrow]


def dangle(rig, grip, length):
    """Hangs from the left hand whichever way the arm turns, lies down where there is no room to hang, and is put away for a drink."""
    rest = [o.matrix_basis.copy() for o in grip.parts]

    def hang(rig, q):
        hand = rig.M["handL"] @ Vector((0, 0, 0.05))
        down = min(1.0, max(0.0, (hand.z - 0.05) / length))
        lean = Matrix.Rotation(math.acos(down), 4, "X")          # towards their left, along the floor
        world = Matrix.Translation(hand) @ Matrix.Rotation(math.radians(q.get("chest_yaw", 0)), 4, "Z") @ lean
        inv = rig.M["handL"].inverted()
        for part, r in zip(grip.parts, rest):
            part.matrix_basis = Matrix.Scale(0, 4) if q.get("flask", 0) else inv @ world @ r
    rig.dynamic.append(hang)


def hold(rig, base):
    """Gives one of the players something to carry. Returns its parts."""
    m = Stuff()
    if base in ("shortsword", "armingsword", "broadsword"):
        g = Grip(rig, "weapon")
    elif base == "maul":
        # No wear: it is found at corners, and a plain block is nothing but corners.
        m.iron, m.dark = steel("arm_maul", 0.24, 0.46, 0), steel("arm_maul_dark", 0.14, 0.50, 0)
        g = Grip(rig, "weapon", loc=(0, 0, -0.24), scale=0.94)
    elif base in ("cudgel", "mace"):
        g = Grip(rig, "weapon", loc=(0, 0, -0.09))
    elif base == "wand":
        g = Grip(rig, "weapon", loc=(0, 0, 0.12), scale=1.35)
    elif base in ("staff", "stave"):
        g = Grip(rig, "weapon")
        staves(g, m, base, foot=0.98)
        return g.parts
    elif base == "bonerod":
        g = Grip(rig, "weapon", loc=(0, 0, 0.08), scale=1.3)
    elif base in ("skullcrook", "reaper"):
        g = Grip(rig, "weapon")
        BUILD[base](g, m, foot=0.98)
        return g.parts
    elif base in ("deathshead", "soullantern"):
        k = 0.95 if base == "deathshead" else 1.0
        g = Grip(rig, "handL", loc=(0, 0, -0.29 if base == "deathshead" else -0.225), scale=k)
        BUILD[base](g, m, glow=1.8)
        dangle(rig, g, 0.42)
        return g.parts
    elif base in BOWS:
        g = Grip(rig, "off")
        bows(g, m, base, strung=False)
        return g.parts + draw_string(rig, m, **BOWS[base])
    elif base == "buckler":
        g = Grip(rig, "off", loc=(0.050, 0, 0.02))
    elif base == "heater" and isinstance(rig, characters.Paladin):
        g = Grip(rig, "off")
        crossed(g, m)
        return g.parts
    elif base in ("heater", "tower"):
        g = Grip(rig, "off")
    elif base in ("tome", "grimoire"):
        # On a strap at the left hip.
        g = Grip(rig, "pelvis", loc=(0.02, 0.262, -0.13), rot=(-8, 0, 180), scale=0.95)
    elif base == "charm":
        g = Grip(rig, "handL", loc=(0, 0, -0.42), scale=1.3)
        charm(g, m)
        dangle(rig, g, 0.60)
        return g.parts
    elif base == "censer":
        g = Grip(rig, "handL", loc=(0, 0, -0.43), scale=0.92)
        censer(g, m, glow=0.55)
        dangle(rig, g, 0.56)
        return g.parts
    else:
        # Across the back, over the right shoulder.
        g = Grip(rig, "chest", loc=(-0.215, -0.035, -0.10), rot=(24, 0, 0))
        quivers(g, m, base, strap=False)
        return g.parts
    BUILD[base](g, m)
    if base in ("tome", "grimoire"):
        strap = tube("strap", [(0.02, 0.262, 0.03), (0.02, 0.235, 0.10), (0.0, 0.175, 0.13)], 0.012, m.dl, seg=6)
        rig.add("pelvis", strap)
        g.parts.append(strap)
    return g.parts
