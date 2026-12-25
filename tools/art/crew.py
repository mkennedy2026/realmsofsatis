"""The dead captain and his drowned crew."""
import math
import random

import bpy
from mathutils import Matrix, Vector

from kit import V, Rig, box, capsule, ellipsoid, flat, lathe, material, obj, put, sheet, tube
from characters import CAST, blade, cloak, cloth, leather, skirt, steel, wood


def weed(name="weed"):
    return material(name, (0.036, 0.056, 0.026), (0.012, 0.022, 0.012), rough=0.55, scale=12, bump=0.4, ao=0.5)


def strand(pts, r, mat, name="weed"):
    """Seaweed: a flat, wavering ribbon hung along a few points."""
    pts = [Vector(p) for p in pts]
    n = 10

    def at(t):
        f = t * (len(pts) - 1)
        i = min(int(f), len(pts) - 2)
        return pts[i].lerp(pts[i + 1], f - i)

    def fn(u, v):
        p = at(v)
        d = (at(min(1, v + 0.05)) - at(max(0, v - 0.05))).normalized()
        side = d.cross(Vector((p.x, p.y, 0.15)).normalized()).normalized()
        return p + side * (u - 0.5) * 2 * r * (1.15 - v * 0.8) * (1 + 0.35 * math.sin(v * 23 + r * 900))
    return sheet(name, 2, n, fn, mat, solidify=0.004)


def bony_hand(rig, s, bone, k=1.0):
    rig.add("hand" + s, put(ellipsoid("palm", (0.026 * k, 0.036 * k, 0.040 * k), bone, seg=10, rings=7), (0, 0, 0.03)))
    for i in range(4):
        y = (i - 1.5) * 0.018 * k
        rig.add("hand" + s, tube("finger", [(0.004, y, 0.05), (0.026, y * 1.1, 0.082), (0.044, y, 0.070), (0.040, y * 0.9, 0.050)], 0.0085 * k, bone, seg=6))
    rig.add("hand" + s, tube("finger", [(0.010, 0.030 * k, 0.02), (0.034, 0.034 * k, 0.045), (0.044, 0.016 * k, 0.058)], 0.009 * k, bone, seg=6))


# --------------------------------------------------------------------------
# The captain: a long coat the sea has had for years, a tricorne, a cutlass, and his ship's kedge on a chain
# --------------------------------------------------------------------------
class Captain(Rig):
    shoulder = (0.0, 0.212, 0.165)

    def __init__(self):
        super().__init__("dutchman")
        coat = cloth("captains_coat", (0.064, 0.098, 0.124), scale=5)
        cape = cloth("captains_cape", (0.044, 0.068, 0.088), scale=5)
        vest = cloth("waistcoat", (0.040, 0.036, 0.034), scale=9)
        red = cloth("cuff_red", (0.185, 0.032, 0.024), scale=7)
        trou = cloth("breeches", (0.060, 0.052, 0.044))
        lt, dl = leather("baldric", (0.120, 0.042, 0.028)), leather("sea_boot", (0.070, 0.042, 0.027))
        gold = material("tarnished_gold", (0.44, 0.30, 0.11), (0.15, 0.11, 0.05), rough=0.42, metal=1.0, scale=12, bump=0.15, ao=0.8, wear=(0.80, 0.62, 0.30), wear_amt=0.4)
        skin = material("dead_skin", (0.300, 0.345, 0.330), (0.150, 0.185, 0.185), rough=0.55, scale=9, bump=0.25, ao=0.75, ao_dist=0.05)
        white = cloth("white_beard", (0.560, 0.560, 0.530), scale=30)
        blk = flat("void", (0.003, 0.003, 0.004))
        glow = material("dead_light", (0.5, 0.8, 0.9), rough=1, ao=0, bump=0, emission=(0.62, 0.95, 1.0), emission_strength=7)
        kelp, shell = weed(), material("barnacle", (0.36, 0.34, 0.29), (0.14, 0.13, 0.11), rough=0.9, scale=30, bump=0.6, ao=0.6)
        rnd = random.Random(4)

        for s, sg in (("L", 1), ("R", -1)):
            self.add("thigh" + s, capsule("thigh", 0.086, 0.066, self.thigh, trou))
            self.add("knee" + s, ellipsoid("knee", (0.066, 0.064, 0.062), trou))
            self.add("shin" + s, capsule("boot", 0.062, 0.050, self.shin, dl, bulge=0.012),
                     lathe("boot_top", [(0.068, 0.140), (0.080, 0.100), (0.094, 0.045), (0.096, 0.025)], dl, solidify=0.009, cap=False),
                     lathe("boot_fold", [(0.099, 0.030), (0.101, 0.050), (0.092, 0.085)], leather("boot_lining", (0.120, 0.082, 0.052)), solidify=0.007, cap=False))
            self.add("foot" + s, put(ellipsoid("boot", (0.140, 0.053, 0.053), dl), (0.055, 0, -0.03)), put(box("heel", (0.05, 0.075, 0.045), dl, bevel=0.01), (-0.045, 0, -0.058)))
            self.add("upper" + s, capsule("sleeve", 0.070, 0.062, self.upper, coat), put(ellipsoid("shoulder", (0.086, 0.086, 0.080), coat), (0, 0, 0)))
            self.add("elbow" + s, ellipsoid("elbow", (0.064, 0.062, 0.062), coat))
            self.add("fore" + s, capsule("sleeve", 0.060, 0.054, self.fore * 0.75, coat),
                     lathe("cuff", [(0.066, 0.085), (0.092, 0.105), (0.100, 0.180), (0.097, 0.215), (0.080, 0.218)], red, solidify=0.010, cap=False),
                     lathe("cuff_trim", [(0.098, 0.196), (0.104, 0.207), (0.099, 0.219)], gold, cap=False),
                     lathe("lace", [(0.055, 0.205), (0.066, 0.240), (0.060, 0.262)], cloth("lace", (0.42, 0.40, 0.34), scale=24), solidify=0.006, cap=False))
            for i in range(3):
                a = math.radians(-50 + i * 50)
                self.add("fore" + s, put(ellipsoid("button", (0.011,) * 3, gold, seg=8, rings=6), (math.cos(a) * 0.105, math.sin(a) * 0.105, 0.150)))
            bony_hand(self, s, skin)
            # Epaulettes with their fringe, and what grows on them
            self.add("upper" + s, put(ellipsoid("epaulette", (0.098, 0.088, 0.034), gold, seg=18, rings=8), (0.004, sg * 0.030, -0.058), (sg * 22, 0, 0)))
            for i in range(13):
                a = math.radians(-120 + i * 20) + (0 if sg > 0 else math.pi)
                a = math.radians(90 * sg) + math.radians(-120 + i * 20)
                x, y = math.cos(a) * 0.092, math.sin(a) * 0.082 + sg * 0.030
                self.add("upper" + s, put(capsule("fringe", 0.0080, 0.0060, 0.062, gold, seg=5), (x, y, -0.052)))

        # Waistcoat under an open coat
        self.add("pelvis", lathe("hips", [(0.10, -0.14), (0.145, -0.05), (0.150, 0.08), (0.138, 0.14)], trou, sx=0.88, sy=1.08))
        skirt(self, "coat_skirt", coat, waist=(0.150, 0.180), hem=(0.270, 0.300), top=0.105, length=0.86, folds=8, fold=0.015, nv=13, split=1, tatter=0.40)
        self.add("chest",
                 lathe("waistcoat", [(0.136, -0.22), (0.142, -0.12), (0.166, 0.03), (0.172, 0.11), (0.150, 0.18), (0.08, 0.215)], vest, sx=0.80, sy=1.06, seg=26),
                 lathe("coat_body", [(0.156, -0.230), (0.158, -0.12), (0.182, 0.03), (0.188, 0.11), (0.166, 0.185), (0.118, 0.225)], coat, sx=0.84, sy=1.09, seg=34, arc=(30, 330), solidify=0.012),
                 lathe("collar", [(0.128, 0.190), (0.142, 0.235), (0.150, 0.290)], coat, sx=0.92, sy=1.02, arc=(52, 308), solidify=0.012, cap=False),
                 lathe("collar_trim", [(0.151, 0.284), (0.157, 0.292), (0.150, 0.300)], gold, sx=0.92, sy=1.02, arc=(52, 308), cap=False),
                 lathe("belt", [(0.158, -0.222), (0.170, -0.205), (0.170, -0.155), (0.160, -0.140)], dl, sx=0.88, sy=1.08, cap=False),
                 put(box("buckle", (0.018, 0.085, 0.072), gold, bevel=0.008), (0.150, 0, -0.180)),
                 put(box("buckle_in", (0.020, 0.048, 0.038), dl, bevel=0.004), (0.152, 0, -0.180)))
        for sg in (-1, 1):
            # Lapels turned back, their edges trimmed
            def lapel(u, v, sg=sg):
                a = math.radians(30 + 16 * u + 6 * math.sin(v * math.pi))
                z = 0.175 - v * 0.37
                r = 0.160 + 0.034 * math.sin(min(1, (z + 0.22) / 0.40) * math.pi * 0.62) + 0.010 * u
                return V(math.cos(a) * r * 0.86 + 0.012, sg * math.sin(a) * r * 1.09, z)
            self.add("chest", sheet("lapel", 4, 12, lapel, red, solidify=0.008), tube("lapel_trim", [lapel(1.0, i / 12) + V(0.004, 0, 0) for i in range(13)], 0.0065, gold, seg=5))
            for i in range(5):
                a, z = math.radians(38), 0.13 - i * 0.075
                p = lapel(0.5, (0.175 - z) / 0.37)
                self.add("chest", put(ellipsoid("button", (0.011,) * 3, gold, seg=8, rings=6), p + V(0.010, sg * 0.003, 0)))
            self.add("chest", tube("baldric", [(0.010 + 0.176 * math.cos(a) * 0.90, 0.196 * math.sin(a), 0.015 + sg * 0.165 * math.sin(a + 0.10 * sg)) for a in [i / 26 * math.tau for i in range(26)]],
                                   0.0165, lt, seg=6, closed=True))
        # Head: gaunt, long-bearded, with a cold light where the eyes were
        self.add("head",
                 put(ellipsoid("cranium", (0.104, 0.086, 0.104), skin, seg=20, rings=14), (-0.004, 0, 0.150)),
                 put(ellipsoid("face", (0.070, 0.066, 0.078), skin, seg=18, rings=12), (0.044, 0, 0.108)),
                 put(ellipsoid("nose", (0.026, 0.013, 0.024), skin, seg=10, rings=7), (0.116, 0, 0.118), (0, 24, 0)),
                 put(ellipsoid("brow", (0.030, 0.066, 0.013), skin, seg=14, rings=7), (0.082, 0, 0.158)),
                 put(ellipsoid("neck", (0.058, 0.056, 0.080), skin, seg=14, rings=8), (-0.010, 0, 0.02)))
        for s in (-1, 1):
            self.add("head", put(ellipsoid("socket", (0.020, 0.021, 0.016), blk, seg=12, rings=8), (0.094, s * 0.032, 0.138)),
                     put(ellipsoid("dead_eye", (0.0115,) * 3, glow, seg=10, rings=7), (0.106, s * 0.032, 0.138)),
                     put(ellipsoid("cheek", (0.024, 0.016, 0.014), skin, seg=10, rings=6), (0.078, s * 0.054, 0.108)))
        for i in range(17):
            a = math.radians(-74 + i * 148 / 16)
            mid = 1 - abs(i - 8) / 8
            ln = 0.075 + 0.205 * mid ** 0.8 * rnd.uniform(0.82, 1.1)
            x, y = 0.030 + math.cos(a) * 0.070, math.sin(a) * 0.066
            z = 0.082 + 0.020 * (1 - mid)
            tip = V(x + 0.030 + 0.012 * mid, y * 0.62, z - ln)
            self.add("head", tube("whisker", [(x - 0.006, y, z), (x + 0.018, y * 1.04, z - ln * 0.42), tip], [0.020, 0.018, 0.004], white, seg=6))
        for s in (-1, 1):
            self.add("head", tube("moustache", [(0.112, s * 0.006, 0.094), (0.110, s * 0.036, 0.082), (0.092, s * 0.064, 0.050)], [0.012, 0.011, 0.003], white, seg=6))
        for i in range(13):
            a = math.radians(82 + i * 196 / 12)
            x, y = math.cos(a) * 0.098 - 0.006, math.sin(a) * 0.090
            self.add("head", tube("lock", [(x * 0.92, y * 0.92, 0.170), (x * 1.10, y * 1.12, 0.085), (x * 1.16 - 0.012, y * 1.20, -0.010 - rnd.uniform(0, 0.05))], [0.022, 0.020, 0.005], white, seg=6))
        # Tricorne: the brim turned up on three sides
        def brim(u, v):
            a = u * math.tau
            p = (0.5 + 0.5 * math.cos(3 * a)) ** 1.25
            r = 0.112 + (0.066 + 0.120 * p) * v
            z = 0.196 + (0.018 + 0.118 * (1 - p)) * v ** 1.35 + 0.006 * math.sin(a * 7 + 1) * v
            r -= 0.020 * (1 - p) * v ** 2
            return V(math.cos(a) * r * 1.08 - 0.004, math.sin(a) * r * 1.06, z)
        self.add("head", sheet("brim", 60, 7, brim, coat, solidify=0.010), tube("brim_trim", [brim(i / 60, 1) for i in range(60)], 0.0085, gold, seg=6, closed=True),
                 lathe("crown", [(0.120, 0.190), (0.119, 0.225), (0.108, 0.268), (0.076, 0.298), (0.0006, 0.308)], coat, sx=1.05, sy=0.98, seg=28, cap=False),
                 lathe("hatband", [(0.121, 0.196), (0.126, 0.202), (0.125, 0.222), (0.119, 0.228)], dl, sx=1.05, sy=0.98, seg=28, cap=False),
                 put(ellipsoid("cockade", (0.010, 0.030, 0.030), red, seg=14, rings=7), brim(0.18, 0.86) + V(0.010, 0.012, 0), (0, 0, 62)),
                 put(ellipsoid("cockade_pin", (0.010, 0.012, 0.012), gold, seg=10, rings=6), brim(0.18, 0.86) + V(0.016, 0.020, 0), (0, 0, 62)))
        cloak(self, "cape", cape, width=0.27, length=1.06, top=(-0.155, 0, 0.205), tatter=0.34, flare=0.15)
        # What the sea left on him
        for bone, pts, r in (("chest", [(0.06, 0.19, 0.19), (0.155, 0.13, 0.08), (0.168, 0.07, -0.08), (0.180, 0.085, -0.26)], 0.013),
                             ("chest", [(-0.02, 0.21, 0.20), (0.05, 0.225, 0.06), (0.075, 0.215, -0.13)], 0.012),
                             ("chest", [(0.05, -0.20, 0.19), (0.13, -0.18, 0.05), (0.125, -0.175, -0.12)], 0.012),
                             ("head", [(0.10, 0.12, 0.245), (0.07, 0.165, 0.17), (0.03, 0.150, 0.05)], 0.009),
                             ("head", [(-0.12, -0.08, 0.25), (-0.155, -0.11, 0.13), (-0.150, -0.10, 0.00)], 0.010)):
            self.add(bone, strand(pts, r, kelp))
        for bone, n, fn in (("upperL", 7, lambda: (rnd.uniform(-0.05, 0.05), 0.075, rnd.uniform(0.02, 0.10))), ("head", 5, lambda: (rnd.uniform(-0.10, -0.02), rnd.uniform(-0.05, 0.05), 0.287)),
                            ("chest", 6, lambda: (-0.145, rnd.uniform(-0.12, 0.12), rnd.uniform(-0.02, 0.14)))):
            for _ in range(n):
                k = rnd.uniform(0.7, 1.3)
                self.add(bone, put(lathe("shell", [(0.017 * k, 0), (0.012 * k, 0.012 * k), (0.006 * k, 0.013 * k), (0.004 * k, 0.006 * k)], shell, seg=8, cap=False), fn(), (rnd.uniform(-60, 60), rnd.uniform(-60, 60), 0)))
        self.cutlass(gold, dl)

    def cutlass(self, gold, dl):
        st = steel("cutlass", 0.40, 0.32, 0.45, tint=(0.96, 1.0, 1.03))
        z0, ln, n = 0.07, 0.86, 16
        verts, faces = [], []
        for i in range(n + 1):
            t = i / n
            bow = 0.105 * t ** 1.9 - 0.012 * math.sin(t * math.pi)
            w = (0.026 + 0.016 * math.sin(min(1, t * 1.18) * math.pi * 0.72)) * (1 if t < 0.84 else max(0.03, (1 - t) / 0.16) ** 0.7)
            z = z0 + ln * t
            back, edge = -w * 0.8 - bow, w * 1.2 - bow
            mid = (back * 0.62 + edge * 0.38)
            verts += [(edge, 0, z), (mid, 0.0066, z), (back, 0.0040, z), (back, -0.0040, z), (mid, -0.0066, z)]
        for i in range(n):
            for k in range(5):
                faces.append((i * 5 + k, i * 5 + (k + 1) % 5, (i + 1) * 5 + (k + 1) % 5, (i + 1) * 5 + k))
        faces += [(4, 3, 2, 1, 0), tuple(n * 5 + k for k in range(5))]
        self.add("weapon", obj("cutlass", verts, faces, st, smooth=False),
                 put(capsule("grip", 0.0175, 0.0155, 0.13, dl, seg=10), (0, 0, -0.070)),
                 put(ellipsoid("pommel", (0.026, 0.024, 0.026), gold, seg=12, rings=8), (0, 0, -0.088)),
                 lathe("shell_guard", [(0.012, 0.058), (0.055, 0.052), (0.072, 0.028), (0.074, 0.006)], gold, seg=22, sx=1.0, sy=0.86, cap=False, solidify=0.005),
                 tube("knuckle_bow", [(0.066, 0, 0.018), (0.074, 0, -0.025), (0.056, 0, -0.070), (0.012, 0, -0.092)], [0.011, 0.0095, 0.009, 0.008], gold, seg=7),
                 tube("quillon", [(-0.060, 0, 0.022), (-0.086, 0, 0.030), (-0.096, 0, 0.014)], [0.010, 0.009, 0.013], gold, seg=7))


def chain(length, link, r, mat, name="link"):
    """Links hanging down from the origin."""
    out, z, i = [], 0.0, 0
    while z < length - link * 0.4:
        pts = []
        for k in range(12):
            a = k / 12 * math.tau
            x, y = math.sin(a) * link * 0.40, math.cos(a) * link * 0.62
            pts.append((x if i % 2 else 0, 0 if i % 2 else x, -z - link * 0.5 + y))
        out.append(tube(name, pts, r, mat, seg=6, closed=True))
        z += link * 0.92
        i += 1
    return out, z


def rust():
    return material("sea_rust", (0.130, 0.068, 0.042), (0.040, 0.026, 0.022), rough=0.85, rough2=0.6, metal=0.55, scale=10, bump=0.5, ao=0.75, contrast=0.65, wear=(0.24, 0.17, 0.13), wear_amt=0.3)


def anchor(k=1.0, stock=True, z=0.0):
    """Hung by its ring, the arms below. About 0.8 m long at k = 1."""
    m = rust()
    out = [tube("ring", [(0, math.cos(a) * 0.052 * k, z - 0.052 * k + math.sin(a) * 0.052 * k) for a in [i / 14 * math.tau for i in range(14)]], 0.012 * k, m, seg=7, closed=True),
           tube("shank", [(0, 0, z - 0.095 * k), (0, 0, z - 0.45 * k), (0, 0, z - 0.80 * k)], [0.027 * k, 0.031 * k, 0.042 * k], m, seg=9)]
    arm = []
    for i in range(15):
        a = math.radians(-68 + i * 136 / 14)
        arm.append((0, math.sin(a) * 0.345 * k, z - 0.80 * k + 0.345 * k * (1 - math.cos(a))))
    out.append(tube("arms", arm, [0.018 * k + 0.024 * k * math.sin(i / 14 * math.pi) for i in range(15)], m, seg=9))
    for s in (-1, 1):
        a = math.radians(62 * s)
        p = Vector((0, math.sin(a) * 0.345 * k, z - 0.80 * k + 0.345 * k * (1 - math.cos(a))))
        up = Vector((0, math.cos(a) * s, math.sin(a) * s))           # along the arm, towards its bill
        inn = Vector((0, -math.sin(a), math.cos(a)))
        w = 0.082 * k
        v = [p - up * 0.085 * k + V(w * 0.62, 0, 0), p - up * 0.085 * k - V(w * 0.62, 0, 0), p + up * 0.045 * k - V(w, 0, 0), p + up * 0.135 * k, p + up * 0.045 * k + V(w, 0, 0)]
        t = inn * 0.016 * k
        verts = [q + inn * 0.030 * k + t for q in v] + [q + inn * 0.030 * k - t for q in v]
        n = len(v)
        out.append(obj("fluke", verts, [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)], m, smooth=False, bevel=0.004 * k))
    if stock:
        out.append(tube("stock", [(-0.25 * k, 0, z - 0.150 * k), (-0.10 * k, 0, z - 0.140 * k), (0.10 * k, 0, z - 0.140 * k), (0.25 * k, 0, z - 0.150 * k)], [0.018 * k, 0.026 * k, 0.026 * k, 0.018 * k], m, seg=8))
        for s in (-1, 1):
            out.append(put(ellipsoid("knob", (0.028 * k,) * 3, m, seg=10, rings=7), (s * 0.255 * k, 0, z - 0.150 * k)))
    return out


def kedge():
    """What the captain drags about: a short chain with a kedge anchor at the end, hanging down from his fist."""
    links, z = chain(0.50, 0.078, 0.0105, rust())
    return links + anchor(0.86, z=-z)


# --------------------------------------------------------------------------
# A drowned sailor: striped shirt, headscarf, a boathook, and eyes that still catch the light
# --------------------------------------------------------------------------
class Sailor(Rig):
    shoulder = (0.0, 0.195, 0.155)

    def __init__(self):
        super().__init__("sailor")
        skin = material("drowned_skin", (0.250, 0.325, 0.305), (0.115, 0.165, 0.160), rough=0.42, rough2=0.6, scale=8, bump=0.25, ao=0.75, ao_dist=0.05)
        pale, blue = cloth("shirt_pale", (0.330, 0.320, 0.275), scale=8), cloth("shirt_blue", (0.050, 0.078, 0.110), scale=8)
        trou = cloth("sailcloth", (0.135, 0.112, 0.082), scale=6)
        red = cloth("headscarf", (0.230, 0.034, 0.026), scale=8)
        rope = cloth("rope", (0.225, 0.175, 0.105), scale=34)
        blk = flat("void", (0.004, 0.004, 0.005))
        eye = material("drowned_eye", (0.7, 0.78, 0.76), rough=0.3, ao=0, bump=0, emission=(0.75, 0.95, 0.92), emission_strength=1.6)
        kelp, shell = weed(), material("barnacle", (0.36, 0.34, 0.29), (0.14, 0.13, 0.11), rough=0.9, scale=30, bump=0.6, ao=0.6)
        rnd = random.Random(9)
        ragged = lambda n, k: lambda p: p + V(0, 0, k * math.sin(math.atan2(p.y, p.x) * n))

        for s in "LR":
            # Wide breeches, tied under the knee, and nothing below them
            self.add("thigh" + s, capsule("breech", 0.098, 0.090, self.thigh, trou, bulge=0.010))
            self.add("knee" + s, ellipsoid("breech_knee", (0.094, 0.092, 0.090), trou))
            self.add("shin" + s, capsule("calf", 0.050, 0.034, self.shin, skin, bulge=0.014),
                     lathe("breech_end", [(0.088, 0.0), (0.094, 0.060), (0.078, 0.120), (0.062, 0.150)], trou, solidify=0.008, cap=False, bend=ragged(6, 0.012)),
                     lathe("tie", [(0.062, 0.128), (0.069, 0.136), (0.062, 0.146)], rope, cap=False, seg=14))
            self.add("foot" + s, put(ellipsoid("foot", (0.105, 0.045, 0.036), skin), (0.050, 0, -0.045)), put(ellipsoid("ankle", (0.042, 0.038, 0.046), skin), (-0.012, 0, -0.018)))
            for i in range(5):
                self.add("foot" + s, put(ellipsoid("toes", (0.024, 0.0105, 0.012), skin, seg=8, rings=5), (0.143 - abs(i - 1) * 0.007, (i - 2) * 0.0185, -0.060)))
            # A torn sleeve to the elbow, a bare arm after it
            self.add("upper" + s, capsule("arm", 0.047, 0.041, self.upper, skin), put(ellipsoid("shoulder", (0.082, 0.082, 0.078), pale), (0, 0, 0.004)))
            for i, m in enumerate((blue, pale, blue)):
                z = 0.045 + i * 0.040
                self.add("upper" + s, lathe("sleeve", [(0.074 - i * 0.002, z), (0.078 - i * 0.002, z + 0.020), (0.073 - i * 0.002, z + 0.043)], m, solidify=0.007, cap=False,
                                            bend=ragged(5, 0.012) if i == 2 else None))
            self.add("elbow" + s, ellipsoid("elbow", (0.043,) * 3, skin))
            self.add("fore" + s, capsule("arm", 0.043, 0.030, self.fore, skin, bulge=0.004))
            bony_hand(self, s, skin, 1.12)

        self.add("pelvis", lathe("seat", [(0.10, -0.15), (0.150, -0.07), (0.158, 0.05), (0.146, 0.13)], trou, sx=0.90, sy=1.10),
                 tube("rope_belt", [(math.cos(a) * 0.140, math.sin(a) * 0.172, 0.118 + 0.006 * math.sin(a * 3)) for a in [i / 26 * math.tau for i in range(26)]], 0.0145, rope, seg=7, closed=True),
                 put(ellipsoid("knot", (0.024, 0.034, 0.026), rope, seg=10, rings=7), (0.150, 0.028, 0.116)),
                 tube("rope_end", [(0.152, 0.030, 0.105), (0.172, 0.040, 0.01), (0.170, 0.036, -0.09)], [0.0115, 0.0105, 0.012], rope, seg=6),
                 tube("rope_end", [(0.152, 0.020, 0.105), (0.168, 0.006, 0.03), (0.172, 0.010, -0.04)], [0.0115, 0.0105, 0.012], rope, seg=6))

        # The shirt, hoop by hoop; it hangs open at the side where something bit him
        prof = [(0.142, -0.235), (0.145, -0.12), (0.166, 0.03), (0.170, 0.11), (0.148, 0.175), (0.092, 0.212)]
        def shirt(u, v):
            f = v * (len(prof) - 1)
            i = min(int(f), len(prof) - 2)
            r = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * (f - i)
            z = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * (f - i)
            a = u * math.tau
            w = 1 + 0.018 * math.sin(a * 7 + v * 6) + 0.012 * math.sin(a * 3 - v * 11)
            return V(math.cos(a) * r * 0.84 * w, math.sin(a) * r * 1.08 * w, z - 0.018 * math.sin(a * 4) * (v < 0.02))
        hoop = lambda u, v: int(((v * 11.5 + 0.10 * math.sin(u * math.tau * 2)) % 1) < 0.46)
        self.add("chest", sheet("shirt", 44, 46, shirt, [pale, blue], hoop, solidify=0.006), put(ellipsoid("neck", (0.050, 0.052, 0.085), skin), (0.004, 0, 0.235)),
                 lathe("neckcloth", [(0.110, 0.180), (0.108, 0.205), (0.078, 0.228)], blue, sx=0.86, sy=1.02, cap=False, solidify=0.010, seg=26))
        # Head: slack-jawed, the scarf knotted behind
        self.add("head",
                 put(ellipsoid("cranium", (0.100, 0.084, 0.098), skin, seg=20, rings=14), (-0.004, 0, 0.150)),
                 put(ellipsoid("face", (0.064, 0.062, 0.070), skin, seg=18, rings=12), (0.044, 0, 0.108)),
                 put(ellipsoid("nose", (0.022, 0.014, 0.016), skin, seg=10, rings=6), (0.108, 0, 0.112)),
                 put(ellipsoid("mouth", (0.022, 0.030, 0.024), blk, seg=12, rings=8), (0.094, 0, 0.062)),
                 put(ellipsoid("jaw", (0.046, 0.044, 0.022), skin, seg=14, rings=8), (0.058, 0, 0.028), (0, 16, 0)),
                 lathe("scarf", [(0.112, 0.148), (0.115, 0.160), (0.113, 0.200), (0.094, 0.240), (0.056, 0.262), (0.0006, 0.268)], red, sx=1.02, sy=0.88, seg=28, cap=False, bend=lambda p: p + V(-0.012 * (p.z > 0.2), 0, 0.012 * p.x / 0.11)),
                 put(ellipsoid("scarf_knot", (0.026, 0.032, 0.024), red, seg=10, rings=7), (-0.122, 0, 0.142)))
        for i, (y, z) in enumerate(((0.020, 0.010), (-0.026, -0.020))):
            self.add("head", sheet("scarf_tail", 3, 8, lambda u, v, y=y, z=z: V(-0.128 - 0.055 * v - 0.012 * math.sin(v * 5), y * (1 + v) + (u - 0.5) * (0.030 + 0.022 * v), 0.140 - v * (0.120 - z)), red, solidify=0.006))
        for s in (-1, 1):
            self.add("head", put(ellipsoid("socket", (0.017, 0.020, 0.017), blk, seg=12, rings=8), (0.090, s * 0.032, 0.132)), put(ellipsoid("drowned_eye", (0.0105,) * 3, eye, seg=10, rings=7), (0.099, s * 0.032, 0.133)),
                     put(ellipsoid("ear", (0.016, 0.009, 0.024), skin, seg=8, rings=6), (-0.004, s * 0.088, 0.122)))
        for bone, pts, r in (("chest", [(0.02, -0.18, 0.185), (0.140, -0.07, 0.10), (0.152, 0.05, -0.05), (0.125, 0.150, -0.18)], 0.015), ("chest", [(0.03, -0.17, 0.190), (0.150, -0.05, 0.05), (0.150, 0.02, -0.20)], 0.012),
                             ("chest", [(-0.02, -0.19, 0.18), (-0.135, -0.08, 0.08), (-0.140, 0.05, -0.10)], 0.014), ("foreL", [(0.040, 0.0, 0.03), (0.055, 0.015, 0.12), (0.045, 0.030, 0.24)], 0.010),
                             ("head", [(0.02, -0.088, 0.205), (0.045, -0.092, 0.12), (0.040, -0.085, 0.02)], 0.009)):
            self.add(bone, strand(pts, r, kelp))
        for bone, n, fn in (("upperR", 6, lambda: (rnd.uniform(-0.05, 0.05), -0.070, rnd.uniform(-0.03, 0.05))), ("chest", 6, lambda: (rnd.uniform(-0.145, -0.135), rnd.uniform(-0.09, 0.03), rnd.uniform(0.02, 0.14)))):
            for _ in range(n):
                k = rnd.uniform(0.7, 1.3)
                self.add(bone, put(lathe("shell", [(0.017 * k, 0), (0.012 * k, 0.012 * k), (0.006 * k, 0.013 * k), (0.004 * k, 0.006 * k)], shell, seg=8, cap=False), fn(), (rnd.uniform(-60, 60), rnd.uniform(-60, 60), 0)))
        # A boathook, taller than he is
        ash, iron = wood("boathook", (0.170, 0.110, 0.062)), steel("hook_iron", 0.30, 0.42, 0.5)
        hook = [(0.004, 1.155), (0.050, 1.175), (0.092, 1.145), (0.096, 1.095), (0.068, 1.060)]
        self.add("weapon", put(capsule("pole", 0.0175, 0.0150, 1.66, ash, seg=9), (0, 0, -0.62)),
                 lathe("ferrule", [(0.019, 0.985), (0.023, 0.995), (0.021, 1.090), (0.012, 1.130)], iron, seg=12, cap=False),
                 put(blade("spike", 0.0, 0.215, 0.015, 0.010, 0.010, iron, tip=0.12), (0, 0, 1.110)),
                 tube("hook", [(x, 0, z) for x, z in hook], [0.0125, 0.0120, 0.0105, 0.0085, 0.0030], iron, seg=7))


CAST.update(dutchman=Captain, sailor=Sailor)
