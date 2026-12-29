"""The Furnace Guard: a man-shaped harness of hammered iron with a banked fire where the man was."""
import math
import sys

import lab
import bpy
import numpy as np
from mathutils import Matrix, Vector

import kit
from forge import *


def lathed(prof, arc=(-180, 180), sx=1.0, sy=1.0, off=(0, 0, 0), tip=None, nu=72, nv=16, **kw):
    """A lame: a strip of (radius, z) pairs bent round z over an arc of degrees. tip(a, v) -> dz shapes its lower edge."""
    r, z = np.array(prof, float).T
    s = np.linspace(0, 1, len(r))
    a0, a1 = math.radians(arc[0]), math.radians(arc[1])
    from scipy.interpolate import PchipInterpolator
    R, Z = PchipInterpolator(s, r), PchipInterpolator(s, z)

    def fn(u, v):
        a = a0 + (a1 - a0) * u
        q = np.clip(v, 0, 1)
        dz = tip(a, q) if tip else 0
        return np.cos(a) * R(q) * sx + off[0], np.sin(a) * R(q) * sy + off[1], Z(q) + dz + off[2]
    return Plate(fn, nu, nv, flip=z[-1] < z[0], **kw)


class Figure(kit.Rig):
    """A rig that remembers what it wears, so that cloth can fall over it."""

    def __init__(self, name):
        super().__init__(name)
        self.parts = []
        self.made = []           # (bone, name, object), for finish.py

    def wear(self, bone, name, mat, *ms, hit=True):
        m = join(*ms)
        self.made.append((bone, name, self.add(bone, m.obj(name, mat))))
        self.parts.append((bone, name, m, hit))
        return m

    def pair(self, bone, name, mat, *ms, hit=True):
        m = join(*ms)
        self.wear(bone + "L", name, mat, m, hit=hit)
        self.wear(bone + "R", name, mat, m.mirror(), hit=hit)

    def joint(self, name, fn):
        """A bone the kit does not know: fn(rig, pose) -> where it is."""
        e = bpy.data.objects.new(f"{self.name}.{name}", None)
        self.col.objects.link(e)
        self.bones[name] = e
        self.dynamic.append(lambda rig, q: rig.set(name, fn(rig, q)))

    def grips(self, left=True):
        """Fists that close on what they hold, however the forearm comes to it: the same rule as in rig.ts."""
        self.joint("fistR", lambda r, q: kit.basis(r.M["weapon"].translation, r.M["weapon"].to_3x3().col[2], r.M["foreR"].to_3x3().col[2]))
        if left:
            self.joint("fistL", lambda r, q: kit.basis(r.M["handL"].translation, r.M["handL"].to_3x3().col[0].lerp(r.M["weapon"].to_3x3().col[2], q["two_handed"]), r.M["foreL"].to_3x3().col[2]))

    def solid(self, *names):
        """World-space copies of parts for the cloth to land on."""
        out = []
        for bone, name, m, hit in self.parts:
            if name in names:
                out.append(m.copy().by(self.M[bone]))
        return out


def fist(scale=1.0, plated=True):
    """A hand closed on a haft that runs along z; the forearm comes in along +x and stops at x = -0.1."""
    k, out = scale, []
    at = lambda deg, r, z: (math.cos(math.radians(deg)) * r * k, math.sin(math.radians(deg)) * r * k, z * k)
    for i, z in enumerate((0.037, 0.0125, -0.0125, -0.036)):
        s = (1.0, 1.05, 1.0, 0.9)[i]
        R = 0.041
        P = [(-0.052 * k, 0.040 * k, z * 0.86 * k), at(96, R + 0.006, z), at(30, R + 0.003, z), at(-38, R, z), at(-100, R - 0.004, z)]
        if plated:
            for a, b, ra, rb in zip(P[1:], P[2:], (0.0165, 0.0150, 0.0135), (0.0128, 0.0122, 0.0105)):
                out.append(rod(a, b, ra * s * k, rb * s * k))
            out.append(ball(P[1], 0.0185 * s * k))
            out.append(ball(P[2], 0.0165 * s * k))
        else:
            out.append(fuse(0.008, rod(P[0], P[1], 0.013 * s * k, 0.0145 * s * k), rod(P[1], P[2], 0.0135 * s * k, 0.0125 * s * k), ball(P[1], 0.0158 * s * k), ball(P[2], 0.0138 * s * k),
                            rod(P[2], P[3], 0.0125 * s * k, 0.0115 * s * k), rod(P[3], P[4], 0.0115 * s * k, 0.0095 * s * k)))
    back = fuse(0.03 * k, egg((-0.045 * k, 0.026 * k, 0), (0.050 * k, 0.026 * k, 0.050 * k), (0, 0, 22), 2.4), rod((-0.105 * k, 0, 0), (-0.06 * k, 0.012 * k, 0), 0.030 * k, 0.032 * k))
    palm = egg((-0.045 * k, -0.006 * k, 0), (0.042 * k, 0.030 * k, 0.046 * k))
    th = [(-0.075 * k, -0.012 * k, 0.026 * k), (-0.040 * k, -0.036 * k, 0.042 * k), (-0.004 * k, -0.047 * k, 0.046 * k), (0.026 * k, -0.038 * k, 0.040 * k)]
    thumb = fuse(0.01 * k, rod(th[0], th[1], 0.020 * k, 0.0165 * k), rod(th[1], th[2], 0.0165 * k, 0.0145 * k), rod(th[2], th[3], 0.0145 * k, 0.011 * k))
    f = fuse(0.012 * k, back, palm, thumb)
    f = fuse(0.004 * k if plated else 0.011 * k, f, *out)
    return sculpt(f, (-0.14 * k, -0.08 * k, -0.075 * k), (0.075 * k, 0.08 * k, 0.08 * k), 0.0017 * k)


class Guard(Figure):
    hip_h, hip_w, thigh, shin, ankle, spine = 1.02, 0.130, 0.48, 0.46, 0.09, 0.32
    shoulder, neck, upper, fore = (0.0, 0.318, 0.215), (0.045, 0.0, 0.262), 0.335, 0.315

    def __init__(self):
        super().__init__("guard")
        self.st = st = iron("g_plate", tone=0.125, rust=0.36, wear=0.85, ash=0.45, hammer=0.75)
        self.rim = rim = iron("g_rim", tone=0.17, rust=0.46, wear=0.95, ash=0.25, hammer=0.25, rough=0.36)
        dark = iron("g_dark", tone=0.060, rust=0.42, wear=0.55, ash=0.5, hammer=0.4, rough=0.52)
        ml = iron("g_mail", tone=0.12, rust=0.50, wear=0.5, ash=0.15, hammer=0, rough=0.42)
        hose = weave("g_hose", color=(0.035, 0.030, 0.027))
        lt = hide("g_strap", (0.060, 0.032, 0.018))
        blk = pitch("g_void")
        coal = ember("g_coal", 4.5, 0.92)
        self.head_(st, rim, dark, blk)
        self.trunk(st, rim, dark, lt, coal, blk)
        self.arms_(st, rim, ml, hose, lt)
        self.legs_(st, rim, ml, hose, lt)
        self.hips_(st, rim, ml, lt, dark)
        self.maul(rim, lt)

    # -------------------------------------------------------------- the helm
    def head_(self, st, rim, dark, blk, horns=True):
        def keel(f):
            def fn(p):
                q = p.copy()
                q[:, 0] -= 0.030 * np.exp(-(p[:, 1] / 0.034) ** 2) * np.clip(p[:, 0] / 0.08, 0, 1) * np.clip(1.25 - np.abs(p[:, 2] - 0.09) / 0.16, 0, 1)
                return f(q)
            return fn
        skull = egg((-0.005, 0, 0.130), (0.142, 0.124, 0.176), power=2.35)
        jaw = egg((0.040, 0, 0.040), (0.112, 0.100, 0.115), (0, 12, 0), power=2.3)
        body = keel(fuse(0.05, skull, jaw))
        hollow = keel(fuse(0.05, egg((-0.005, 0, 0.130), (0.133, 0.115, 0.167), power=2.35), egg((0.040, 0, 0.040), (0.103, 0.091, 0.106), (0, 12, 0), power=2.3)))
        brow = []
        for s in (-1, 1):
            brow.append(path([(0.172, 0.0, 0.142), (0.150, s * 0.045, 0.158), (0.105, s * 0.093, 0.176), (0.030, s * 0.124, 0.183), (-0.050, s * 0.118, 0.180)], [0.013, 0.0125, 0.0115, 0.009, 0.005]))
        comb = path([(0.128, 0, 0.215), (0.085, 0, 0.272), (0.015, 0, 0.308), (-0.065, 0, 0.300), (-0.125, 0, 0.240), (-0.146, 0, 0.165)], [0.007, 0.012, 0.015, 0.014, 0.011, 0.007])
        cuts = []
        for s in (-1, 1):
            cuts.append(block((0.135, s * 0.052, 0.1325), (0.075, 0.041, 0.0075), 0.0055, (s * 13, 0, 0)))
            for y, h in ((0.021, 0.034), (0.043, 0.030), (0.064, 0.022)):
                cuts.append(block((0.150, s * y, 0.040), (0.090, 0.0058, h), 0.005, (0, 0, s * 4)))
        f = carve(0.004, fuse(0.010, body, *brow, comb), hollow, *cuts)
        f = meet(0.004, f, half((0.10, 0, -1), 0.052))
        m = sculpt(f, (-0.17, -0.15, -0.07), (0.22, 0.15, 0.34), 0.0022)
        m.push(lambda p, n: 0.0016 * (planish(p, 0.030, 4) - 0.4) + 0.0012 * fbm(p, 9, 3))
        self.wear("head", "helm", st, m)
        rivs = []
        d = lambda p: f(np.array([p], F4))[0]
        for s in (-1, 1):                 # rivets along the brow, found by walking in to the surface
            for a in (32, 58, 84, 110, 136):
                q = np.array((math.cos(math.radians(a)), s * math.sin(math.radians(a)), 0.0))
                p = np.array((0.0, 0.0, 0.208)) + q * 0.2
                for _ in range(40):
                    p = p - q * max(d(p), 0) * 0.8
                rivs.append((p, q))
        self.wear("head", "helm_rivets", rim, studs(rivs, 0.0065))
        self.wear("head", "helm_dark", blk, sculpt(egg((-0.02, 0, 0.12), (0.098, 0.090, 0.150)), (-0.14, -0.12, -0.05), (0.10, 0.12, 0.29), 0.006))
        self.wear("head", "helm_fire", ember("g_eyes", 5.0, 0.0), sculpt(egg((0.035, 0, 0.085), (0.075, 0.074, 0.085)), (-0.05, -0.1, -0.02), (0.13, 0.1, 0.2), 0.004))
        if not horns:
            return
        # horns drawn out of the same iron and swept back; the right one has been snapped off
        P = resample([(0.014, 0.096, 0.186), (0.016, 0.158, 0.204), (-0.010, 0.222, 0.240), (-0.078, 0.254, 0.296), (-0.150, 0.240, 0.372), (-0.190, 0.196, 0.462)], 90)
        s_ = np.linspace(0, 1, 90)
        r = (0.047 * (1 - s_ ** 1.35) + 0.0040) * (1 + 0.045 * np.sin(s_ ** 0.8 * 62))
        h = cord(P, r, seg=22).push(lambda p, n: 0.0030 * fbm(p, 20, 4))
        stump = cord(P[:27] * (1, -1, 1), r[:27], seg=22).push(lambda p, n: 0.0030 * fbm(p, 20, 4, 3))
        end, way = P[26] * (1, -1, 1), (P[26] - P[24]) * (1, -1, 1) / np.linalg.norm(P[26] - P[24])
        jag = (stump.v - end) @ way > -0.004
        stump.v[jag] += np.random.default_rng(2).normal(size=(jag.sum(), 3)) * 0.004
        # splintered to the pale quick
        g_ = np.random.default_rng(4)
        F_ = frame(way)
        core = []
        for k in range(9):
            a_, q_ = k / 9 * math.tau, g_.uniform(0.3, 1.0) if k else 0.1
            foot = end + (F_[:, 0] * math.cos(a_) + F_[:, 1] * math.sin(a_)) * r[26] * 0.66 * (0.35 + 0.65 * (k % 3) / 2) - way * 0.012
            core.append(rod(foot, foot + way * (0.022 + 0.034 * q_), r[26] * 0.36, 0.0022))
        self.wear("head", "horn_break", iron("g_break", tone=0.34, rust=0.12, wear=1.0, ash=0.0, hammer=0.1, rough=0.34, polish=0.75), sculpt(either(*core), end - 0.10, end + 0.10, 0.0022))
        so = cord(resample(P[4:15], 14), np.array([.049, .054, .055, .054, .053, .0535, .054, .054, .053, .052, .053, .0535, .053, .047]), seg=22)
        self.wear("head", "horns", dark, h, stump)
        self.wear("head", "horn_socket", rim, so, so.mirror())

    # -------------------------------------------------------------- the trunk and its fire
    def trunk(self, st, rim, dark, lt, coal, blk):
        Z = 0.000                        # height of the furnace mouth
        K = 1.20                         # and its size: it has to be read from above
        wide = lambda m: m.warp(lambda v: np.stack([v[:, 0], v[:, 1] * K, (v[:, 2] - Z) * K + Z], 1))
        self.hinge = (0.215, 0.134 * K, Z)
        self.joint("door", lambda r, q: r.M["chest"] @ Matrix.Translation(self.hinge) @ Matrix.Rotation(math.radians(q.get("door", 0)), 4, "Z"))
        hung = lambda m: wide(m).at(tuple(-x for x in self.hinge))
        solid = fuse(0.09, egg((0.0, 0, 0.075), (0.205, 0.262, 0.205), power=2.5), egg((0.022, 0, -0.06), (0.192, 0.222, 0.190), power=2.2), egg((0, 0, -0.19), (0.150, 0.186, 0.10)))
        arm = [rod((0, s * 0.235, 0.20), (0, s * 0.45, 0.20), 0.112) for s in (-1, 1)]
        body = carve(0.012, solid, drum((0.0, 0, 0.36), (0, 0, 1), 0.128, 0.14), *arm)
        f = carve(0.004, body, lambda p: solid(p) + 0.009, drum((0.2, 0, Z), (1, 0, 0), 0.094 * K, 0.14))
        f = meet(0.004, f, half((0, 0, -1), 0.262))
        m = sculpt(f, (-0.23, -0.29, -0.28), (0.24, 0.29, 0.30), 0.0032)
        m.push(lambda p, n: 0.0030 * (planish(p, 0.036, 9) - 0.4) + 0.0030 * fbm(p, 6, 3, 2))
        self.wear("chest", "cuirass", st, m)
        self.wear("chest", "lining", blk, sculpt(lambda p: solid(p) + 0.030, (-0.2, -0.25, -0.25), (0.12, 0.25, 0.24), 0.008))
        # Raised edges at the neck and arms
        nk = [(math.cos(a) * 0.131, math.sin(a) * 0.131) for a in np.linspace(0, math.tau, 60, endpoint=False)]

        def onto(x, y):
            """Height of the shoulder line under a point."""
            z = np.linspace(0.30, 0.0, 200)
            d = solid(np.stack([np.full(200, x), np.full(200, y), z], 1).astype(F4))
            return z[np.argmax(d < 0)]
        self.wear("chest", "neck_rim", rim, cord([(x, y, onto(x, y) + 0.001) for x, y in nk], 0.0085, seg=10, closed=True))
        # The mouth: a cast collar, bolted on, with a barred door
        c = (0.185, 0, Z)
        collar = carve(0.006, fuse(0.008, drum(c, (1, 0, 0), 0.128, 0.044, 0.010), ring((0.226, 0, Z), (1, 0, 0), 0.103, 0.0125)), drum(c, (1, 0, 0), 0.090, 0.2))
        self.wear("chest", "mouth", iron("g_mouth", tone=0.10, rust=0.55, wear=0.9, ash=0.2, heat=((0.180, 0, Z), 0.090, 0.138)),
                  wide(sculpt(collar, (0.12, -0.15, Z - 0.15), (0.26, 0.15, Z + 0.15), 0.0024).push(lambda p, n: 0.0016 * fbm(p, 16, 3))))
        self.wear("chest", "mouth_bolts", rim, studs([((0.226, math.cos(a) * 0.118 * K, Z + math.sin(a) * 0.118 * K), (1, 0, 0)) for a in np.arange(10) / 10 * math.tau + 0.31], 0.0085, 0.75))
        bars = []
        for y in (-0.060, -0.030, 0.0, 0.030, 0.060):
            h = math.sqrt(0.096 ** 2 - y * y)
            t = np.linspace(-1, 1, 15)
            bars.append(cord(np.stack([0.222 + 0.022 * (1 - t ** 2), y * (1 + 0.10 * (1 - t ** 2)), Z + t * h], 1), 0.0074, seg=10))
        for z in (-0.034, 0.038):
            h = math.sqrt(0.096 ** 2 - z * z)
            t = np.linspace(-1, 1, 19)
            bars.append(cord(np.stack([0.215 + 0.022 * (1 - t ** 2), t * h, np.full(19, Z + z)], 1), 1.0, flat=(0.013, 0.006), normals=np.tile((1.0, 0, 0), (19, 1))))
        t = np.linspace(0, math.tau, 48, endpoint=False)
        bars.append(cord(np.stack([np.full(48, 0.219), np.cos(t) * 0.0945, Z + np.sin(t) * 0.0945], 1), 1.0, flat=(0.017, 0.010), closed=True, normals=np.tile((1.0, 0, 0), (48, 1))))
        self.wear("door", "grate", iron("g_grate", tone=0.07, rust=0.6, wear=0.7, ash=0.1, heat=((-0.095, -0.134 * K, 0), 0.030, 0.085)), hung(join(*bars).push(lambda p, n: 0.0011 * fbm(p, 40, 2))))
        hinge = either(rod((0.215, 0.134, Z + 0.028), (0.215, 0.134, Z + 0.070), 0.0125), rod((0.215, 0.134, Z - 0.070), (0.215, 0.134, Z - 0.028), 0.0125),
                       block((0.205, 0.155, Z + 0.049), (0.010, 0.034, 0.014), 0.004, (0, 0, 32)), block((0.205, 0.155, Z - 0.049), (0.010, 0.034, 0.014), 0.004, (0, 0, 32)),
                       block((0.226, -0.128, Z), (0.012, 0.024, 0.016), 0.005), rod((0.236, -0.135, Z - 0.030), (0.236, -0.135, Z + 0.024), 0.007))
        self.wear("chest", "hinges", rim, wide(sculpt(hinge, (0.16, -0.18, Z - 0.1), (0.26, 0.21, Z + 0.1), 0.0025)))
        g = np.random.default_rng(3)
        pts = [(0.115 + 0.052 * g.random() - 0.05 * max(0, z / 0.09), y, Z + z) for y, z in ((g.uniform(-0.09, 0.09), g.uniform(-0.095, 0.05)) for _ in range(90)) if y * y + z * z < 0.0088]
        self.wear("chest", "coals", coal, wide(lumps(pts, 0.024, 5)))
        t = np.linspace(0, math.tau, 40, endpoint=False)
        disc = M(np.concatenate([[(0.105, 0, Z)], np.stack([np.full(40, 0.105), np.cos(t) * 0.12, Z + np.sin(t) * 0.12], 1)]), [np.array([(0, i + 1, (i + 1) % 40 + 1) for i in range(40)])])
        self.wear("chest", "blaze", fire("g_blaze", (1.0, 0.20, 0.02), 3.2), wide(disc))
        # Gorget, deep enough to sink the helm in
        gor = lathed([(0.215, 0.150), (0.196, 0.190), (0.160, 0.225), (0.142, 0.262), (0.146, 0.318), (0.156, 0.338)], sx=0.98, sy=1.02, off=(0.012, 0, 0.0), nu=120, nv=34, t=0.007, seed=5, tip=lambda a, v: -0.030 * np.cos(a) * v ** 2)
        self.wear("chest", "gorget", st, gor.mesh)
        self.wear("chest", "gorget_rim", rim, gor.roll(0.0085, ("v1",)))
        # The boiler on his back, and two flues
        boil = fuse(0.02, egg((-0.165, 0, 0.0), (0.110, 0.180, 0.215), power=2.6), ring((-0.17, 0, 0.0), (0, 0, 1), 0.150, 0.016))
        self.wear("chest", "boiler", dark, sculpt(boil, (-0.36, -0.2, -0.23), (-0.05, 0.2, 0.23), 0.0045).push(lambda p, n: 0.002 * planish(p, 0.03, 2) + 0.002 * fbm(p, 8, 3)))
        for s, top in ((1, 0.0), (-1, -0.075)):
            P = resample([(-0.215, s * 0.085, 0.08), (-0.232, s * 0.110, 0.20), (-0.235, s * 0.150, 0.33), (-0.262, s * 0.168, 0.44 + top), (-0.300, s * 0.170, 0.525 + top)], 60)
            pipe = cord(P, 0.040, seg=26).push(lambda p, n: 0.0022 * fbm(p, 12, 3, s))
            bands = [cord(resample(P[i:i + 5], 7), np.array([.041, .0475, .049, .0485, .049, .0475, .041]), seg=26) for i in (4, 24, 42)]
            d = P[-1] - P[-2]
            d /= np.linalg.norm(d)
            R = frame(d)
            a = np.linspace(0, math.tau, 30, endpoint=False)
            lip = P[-1] + np.outer(np.cos(a), R[:, 0]) * 0.041 + np.outer(np.sin(a), R[:, 1]) * 0.041
            self.wear("chest", "flue", dark, pipe)
            self.wear("chest", "flue_bands", rim, *bands, cord(lip, 0.0075, seg=8, closed=True))
            self.wear("chest", "flue_fire", ember("g_flue", 5.0, 0.2), lumps([P[-1] + d * 0.002], 0.034, 8, squash=(1, 1, 0.5)))
        # Straps over the sides
        for z in (-0.14, -0.05):
            for s in (-1, 1):
                a = np.linspace(math.radians(62), math.radians(125), 18)
                pts = []
                for x in a:
                    q = np.array((math.cos(x), s * math.sin(x), 0.0))
                    p = np.array((0.0, 0, z)) + q * 0.32
                    for _ in range(50):
                        p = p - q * max(solid(np.array([p], F4))[0], 0) * 0.8
                    pts.append((p + q * 0.006, q))
                self.wear("chest", "side_strap", lt, cord([p for p, _ in pts], 1.0, flat=(0.030, 0.006), normals=[q for _, q in pts]))
                p, q = pts[4]
                self.wear("chest", "side_buckle", rim, buckle(p + q * 0.004, q, 0.044, 0.036))

    # -------------------------------------------------------------- arms.  x: outwards, y: forwards (left), z: down the limb
    def arms_(self, st, rim, ml, hose, lt, *, mirror_fist='L'):
        dome = [(0.022, -0.176), (0.098, -0.166), (0.162, -0.122), (0.196, -0.050), (0.203, 0.036)]
        for side, s in (("L", 1), ("R", -1)):
            fl = (lambda m: m) if s > 0 else (lambda m: m.mirror())
            big = 1.0 if s > 0 else 0.93
            pr = [(r * big, z * big) for r, z in dome]
            top = lathed(pr, (-128, 128), sx=0.93, sy=1.10, off=(-0.030, 0, 0.0), nu=120, nv=60, t=0.008, dents=0.0042, cell=0.040, warp=0.004, seed=3 + s,
                         tip=lambda a, v: 0.030 * v ** 3 * np.cos(a) - 0.014 * v ** 2 * np.abs(np.sin(a)))
            self.wear("upper" + side, "pauldron", st, fl(top.mesh))
            self.wear("upper" + side, "pauldron_rim", rim, fl(top.roll(0.0092, ("v1", "u0", "u1"))), fl(top.studs([(k / 12, 0.86) for k in range(1, 12)], 0.0085)))
            # a raised spine over the top
            ridge = [top.on(0.5, v, 0.002) for v in np.linspace(0.22, 0.90, 24)]
            self.wear("upper" + side, "pauldron_spine", rim, fl(cord([p for p, _ in ridge], np.interp(np.linspace(0, 1, 24), [0, .15, .8, 1], [.004, .011, .010, .004]), seg=10)))
            for i in range(4):
                r = (0.188 - 0.016 * i) * big
                z = 0.020 + i * 0.043
                lame = lathed([(r - 0.004, z), (r + 0.004, z + 0.030), (r + 0.001, z + 0.064)], (-112 + i * 4, 112 - i * 4), sx=0.88, sy=1.0, off=(-0.030 + 0.006 * i, 0, 0), nu=90, nv=12, t=0.006,
                              dents=0.003, seed=10 + i + s, nicks=0.10 if i > 1 else 0.0, tip=lambda a, v: 0.020 * v * np.cos(a))
                self.wear("upper" + side, "lame", st, fl(lame.mesh))
                self.wear("upper" + side, "lame_rim", rim, fl(lame.roll(0.0046, ("v1",))), fl(lame.studs([(0.07, 0.5), (0.93, 0.5), (0.5, 0.42)], 0.0068)))
            self.wear("upper" + side, "sleeve", hose, sculpt(rod((0, 0, -0.02), (0, 0, 0.33), 0.078, 0.064), (-0.1, -0.1, -0.12), (0.1, 0.1, 0.42), 0.006))
            self.wear("upper" + side, "sleeve_mail", ml, ringmail(lambda u, v: (np.cos(-u * math.tau) * (0.084 - 0.012 * v), np.sin(-u * math.tau) * (0.084 - 0.012 * v), 0.13 + 0.20 * v), 48, 24, 0.0110, 0.0018))
        # A flange on the left shoulder, to turn a blade from the neck
        def haute(u, v):
            a = (u - 0.5) * math.radians(150)
            return -0.070 - 0.022 * np.cos(a) + 0.018 * v, 0.178 * np.sin(a), -0.144 - (0.098 * np.cos(a * 1.02) ** 0.7 + 0.006) * v + 0.048 * np.abs(np.sin(a)) ** 2
        h = Plate(haute, 70, 18, t=0.008, dents=0.0035, seed=21)
        self.wear("upperL", "haute", st, h.mesh)
        self.wear("upperL", "haute_rim", rim, h.roll(0.0085, ("v1",)), h.studs([(k / 8, 0.16) for k in range(1, 8)], 0.007))

        # Elbow.  z: up, x: outwards
        cup = shell(egg((0.0, 0, 0), (0.090, 0.086, 0.090)), 0.007)
        fan = meet(0.006, egg((0.060, 0, 0), (0.017, 0.100, 0.080)), either(half((0, 1, 0.55), 0.075), half((0, 1, -0.55), 0.075)))
        ridge = path([(0.040, -0.082, 0), (0.092, -0.03, 0), (0.096, 0.03, 0), (0.085, 0.085, 0)], [0.005, 0.010, 0.010, 0.005])
        el = meet(0.004, fuse(0.018, cup, fan, ridge), half((-1, 0, 0), 0.022))
        self.pair("elbow", "couter", st, sculpt(el, (-0.04, -0.12, -0.1), (0.12, 0.12, 0.1), 0.0026).push(lambda p, n: 0.0018 * planish(p, 0.026, 3) + 0.0015 * fbm(p, 14, 3) + 0.0028 * np.cos(np.arctan2(p[:, 2], p[:, 1]) * 11) * np.clip(np.hypot(p[:, 1], p[:, 2]) / 0.05 - 0.7, 0, 1)))
        self.pair("elbow", "couter_rivet", rim, studs([((0.080, 0.080, 0), (1, 0.2, 0)), ((0.080, -0.080, 0), (1, -0.2, 0))], 0.009))
        self.pair("elbow", "elbow_pad", hose, sculpt(egg((0, 0, 0), (0.072, 0.074, 0.076)), (-0.1, -0.1, -0.1), (0.1, 0.1, 0.1), 0.006))

        # Forearm; the wrist is at z = fore - 0.1
        W = self.fore - 0.095
        vam = carve(0.003, turned([(0.056, 0.030), (0.073, 0.036), (0.082, 0.080), (0.079, 0.130), (0.063, W - 0.015), (0.060, W + 0.005), (0.050, W + 0.012)], sy=0.92),
                    *[block((0, s * 0.10, 0.12), (0.0022, 0.04, 0.2), 0.001) for s in (-1, 1)])
        self.pair("fore", "vambrace", st, sculpt(vam, (-0.1, -0.1, 0.02), (0.1, 0.1, W + 0.03), 0.0028).push(lambda p, n: 0.0022 * planish(p, 0.028, 6) + 0.0016 * fbm(p, 11, 3)))
        cuff = lathed([(0.058, W + 0.020), (0.064, W - 0.012), (0.083, W - 0.060), (0.104, W - 0.112)], sx=1.0, sy=0.96, nu=90, nv=30, t=0.006, dents=0.0028, seed=31, tip=lambda a, v: -0.040 * v ** 1.5 * np.cos(a))
        self.pair("fore", "cuff", st, cuff.mesh)
        self.pair("fore", "cuff_rim", rim, cuff.roll(0.0068, ("v1",)), cuff.roll(0.0055, ("v0",)), cuff.studs([(k / 12, 0.84) for k in range(12)], 0.0062))
        for z in (0.062, ):
            a = np.linspace(0, math.tau, 40, endpoint=False)
            self.pair("fore", "fore_strap", lt, cord(np.stack([np.cos(a) * 0.084, np.sin(a) * 0.0775, np.full(40, z)], 1), 1.0, flat=(0.024, 0.006), closed=True, normals=np.stack([np.cos(a), np.sin(a), a * 0], 1)))
        # The hands: closed, the right on the haft of the maul
        F = fist(1.22)
        F.push(lambda p, n: 0.0008 * fbm(p, 40, 2))
        self.grips()
        for side in 'LR':
            self.wear('fist' + side, 'gauntlet', rim, F.copy().mirror(1) if side == mirror_fist else F)

    # -------------------------------------------------------------- legs.  x: forwards, z: down
    def legs_(self, st, rim, ml, hose, lt):
        self.pair("thigh", "hose", hose, sculpt(rod((-0.006, 0, 0.0), (0, 0, 0.47), 0.106, 0.080), (-0.13, -0.13, -0.12), (0.13, 0.13, 0.57), 0.008).push(lambda p, n: 0.004 * fbm(p * A(1, 1, 3), 7, 3)))
        cu = lathed([(0.116, 0.10), (0.119, 0.20), (0.108, 0.33), (0.094, 0.425)], (-122, 122), sx=1.0, sy=1.0, nu=90, nv=50, t=0.007, dents=0.003, seed=41)
        self.pair("thigh", "cuisse", st, cu.mesh)
        self.pair("thigh", "cuisse_rim", rim, cu.roll(0.0062, ("v1", "u0", "u1")), cu.studs([(u, 0.93) for u in (0.12, 0.3, 0.7, 0.88)], 0.0068))
        for z in (0.17, 0.33):
            a = np.linspace(math.radians(118), math.radians(242), 24)
            R = np.interp(z, (0.1, 0.33), (0.114, 0.102))
            self.pair("thigh", "thigh_strap", lt, cord(np.stack([np.cos(a) * R, np.sin(a) * R, np.full(24, z)], 1), 1.0, flat=(0.028, 0.006), normals=np.stack([np.cos(a), np.sin(a), a * 0], 1)))
        # Knee.  z: up
        cup = shell(egg((0.004, 0, 0), (0.106, 0.094, 0.100), power=2.2), 0.008)
        fan = meet(0.006, egg((-0.004, 0.086, 0), (0.082, 0.018, 0.092)), either(half((-1, 0, 0.6), 0.035), half((-1, 0, -0.6), 0.035)))
        spine = path([(0.070, 0, 0.082), (0.112, 0, 0.034), (0.122, 0, 0.0), (0.108, 0, -0.040), (0.066, 0, -0.082)], [0.005, 0.010, 0.013, 0.010, 0.005])
        kn = meet(0.004, fuse(0.02, cup, fan, spine), half((-1, 0, 0), 0.040))
        self.pair("knee", "poleyn", st, sculpt(kn, (-0.06, -0.11, -0.11), (0.15, 0.12, 0.11), 0.0028).push(lambda p, n: 0.0020 * planish(p, 0.030, 8) + 0.0015 * fbm(p, 12, 3)))
        self.pair("knee", "knee_pad", hose, sculpt(egg((0, 0, 0), (0.084, 0.080, 0.092)), (-0.1, -0.1, -0.1), (0.1, 0.1, 0.1), 0.007))
        lam = [lathed([(0.100, z0), (0.109, z0 + d * 0.028), (0.108, z0 + d * 0.054)], (-100, 100), nu=70, nv=10, t=0.006, seed=50) for z0, d in ((0.052, 1), (-0.052, -1))]
        self.pair("knee", "knee_lames", st, *[x.mesh for x in lam])
        self.pair("knee", "knee_lame_rims", rim, *[x.roll(0.0045) for x in lam], studs([((0.010, 0.106, 0), (0, 1, 0))], 0.012))
        # Greave: shin in front, calf behind
        def shin(f):
            def fn(p):
                q = p.copy()
                q[:, 0] -= 0.013 * np.exp(-(p[:, 1] / 0.022) ** 2) * (p[:, 0] > 0)
                return f(q)
            return fn
        gr = shin(fuse(0.05, rod((0.006, 0, 0.05), (-0.004, 0, 0.37), 0.074, 0.056), egg((-0.030, 0, 0.155), (0.062, 0.072, 0.135))))
        gr = fuse(0.012, gr, ring((0.0, 0, 0.375), (0, 0, 1), 0.056, 0.009))
        gr = carve(0.003, gr, *[block((-0.008, s * 0.10, 0.2), (0.0024, 0.045, 0.3), 0.001) for s in (-1, 1)])
        gr = meet(0.004, gr, half((0, 0, 1), 0.392), half((0, 0, -1), -0.030))
        self.pair("shin", "greave", st, sculpt(gr, (-0.11, -0.1, 0.02), (0.12, 0.1, 0.41), 0.003).push(lambda p, n: 0.0024 * planish(p, 0.032, 12) + 0.0020 * fbm(p, 9, 3)))
        for z, rx, ry, cx in ((0.115, 0.089, 0.0795, -0.008), (0.285, 0.073, 0.069, -0.004)):
            a = np.linspace(math.radians(48), math.radians(312), 44)
            q = np.stack([np.cos(a) * rx + cx, np.sin(a) * ry, np.full(44, z)], 1)
            self.pair("shin", "greave_strap", lt, cord(q, 1.0, flat=(0.026, 0.006), normals=np.stack([np.cos(a), np.sin(a), a * 0], 1)))
            i = 34
            self.pair("shin", "greave_buckle", rim, buckle(q[i], (math.cos(a[i]), math.sin(a[i]), 0), 0.040, 0.030))
        big = lambda v: np.stack([v[:, 0] * 1.14, v[:, 1] * 1.16, (v[:, 2] + 0.09) * 1.10 - 0.09], 1)
        big_ = lambda f: lambda *a: f(*a).warp(big)
        # Sabaton.  x: to the toe, z: up, sole at -0.09
        ft = fuse(0.04, rod((-0.050, 0, -0.050), (0.060, 0, -0.046), 0.054, 0.053), egg((0.112, 0, -0.058), (0.092, 0.066, 0.040), power=2.3), rod((-0.006, 0, -0.03), (-0.004, 0, 0.055), 0.060, 0.066))
        ft = meet(0.008, ft, half((0, 0, -1), 0.088), half((0, 0, 1), 0.060))
        m = sculpt(ft, (-0.13, -0.09, -0.1), (0.22, 0.09, 0.08), 0.0028)

        def lames(p, n):
            x = p[:, 0] + 0.35 * np.abs(p[:, 1]) ** 1.2
            w = (x / 0.030) % 1.0
            on = np.clip((x - 0.0) / 0.02, 0, 1) * np.clip((0.165 - x) / 0.02, 0, 1) * np.clip((p[:, 2] + 0.078) / 0.01, 0, 1)
            return on * 0.0055 * (1 - w) * np.clip(w / 0.08, 0, 1) + 0.0012 * fbm(p, 14, 3)
        self.pair("foot", "sabaton", st, m.push(lames).warp(big))
        self.pair("foot", "sole", lt, big_(sculpt)(meet(0.004, fuse(0.03, egg((0.10, 0, -0.08), (0.108, 0.072, 0.03)), egg((-0.045, 0, -0.08), (0.066, 0.060, 0.03))), half((0, 0, -1), 0.090), half((0, 0, 1), -0.074)), (-0.13, -0.09, -0.1), (0.22, 0.09, -0.06), 0.003))

    # -------------------------------------------------------------- hips
    def hips_(self, st, rim, ml, lt, dark):
        for i in range(4):
            r, z = 0.171 + 0.0135 * i, 0.120 - 0.046 * i
            la = lathed([(r, z), (r + 0.012, z - 0.034), (r + 0.017, z - 0.068)], (-178, 178), sx=0.93, sy=1.13, nu=150, nv=12, t=0.006, dents=0.0032, seed=60 + i, nicks=0.08,
                        tip=lambda a, v, i=i: -0.010 * v * np.cos(a) * (i + 1) * 0.6)
            self.wear("pelvis", "fauld", st, la.mesh)
            self.wear("pelvis", "fauld_rim", rim, la.roll(0.005), la.studs([(0.5 + s * u, 0.4) for u in (0.06, 0.2, 0.31) for s in (-1, 1)], 0.0072))
        self.wear("pelvis", "mail_skirt", ml, ringmail(lambda u, v: (np.cos(-u * math.tau) * (0.190 + 0.045 * v) * 0.97, np.sin(-u * math.tau) * (0.190 + 0.045 * v) * 1.16 , -0.06 - 0.20 * v), 122, 25, 0.0112, 0.0018))
        self.wear("pelvis", "seat", pitch("g_seat", (0.010, 0.009, 0.008)), sculpt(turned([(0.10, -0.20), (0.15, -0.14), (0.165, 0.0), (0.15, 0.14)], sx=0.92, sy=1.12), (-0.2, -0.22, -0.22), (0.2, 0.22, 0.16), 0.007))
        a = np.linspace(0, math.tau, 90, endpoint=False)
        bx, by = 0.186 * 0.95, 0.186 * 1.12
        zb = 0.118 - 0.018 * np.cos(a)
        nb = np.stack([np.cos(a), np.sin(a), a * 0], 1)
        B = np.stack([np.cos(a) * bx, np.sin(a) * by, zb], 1)
        self.wear("pelvis", "belt", lt, cord(B, 1.0, flat=(0.052, 0.010), closed=True, normals=nb))
        self.wear("pelvis", "belt_buckle", rim, buckle((bx + 0.010, 0, 0.100), (1, 0, 0), 0.074, 0.074, 0.0066), studs([(B[k] + nb[k] * 0.005 + (0, 0, dz), nb[k]) for k in range(6, 86, 5) for dz in (-0.016, 0.016)], 0.0052))
        for s in (-1, 1):       # chains from belt to hip
            k = 9 if s > 0 else 81
            p0, p1 = B[k] + nb[k] * 0.012, B[(k + s * 14) % 90] + nb[(k + s * 14) % 90] * 0.014
            t = np.linspace(0, 1, 30)[:, None]
            sag = p0 * (1 - t) + p1 * t
            sag = sag + np.array([0.040, s * 0.018, -0.10]) * (4 * t * (1 - t))
            self.wear("pelvis", "belt_chain", rim, chain(sag, 0.0165, 0.0032), hit=False)
        # Tassets, hung from the fauld on the thighs. y runs to the inside of the left leg.
        def tas(z0, z1, r, wide, point):
            return lathed([(r, z0), (r + 0.010, (z0 + z1) / 2), (r + 0.004, z1)], (-wide - 26, wide - 26), sx=1.03, sy=1.05, nu=70, nv=40, t=0.008, dents=0.0036, seed=int(z0 * 100) + 70,
                          tip=lambda a, v: point * v ** 3 * np.cos((a + math.radians(26)) * 1.5))
        t2, t1 = tas(0.115, 0.265, 0.128, 58, 0.050), tas(-0.030, 0.150, 0.138, 62, 0.016)
        for x in (t2, t1):
            self.pair("thigh", "tasset", st, x.mesh)
            self.pair("thigh", "tasset_rim", rim, x.roll(0.0075, ("v1", "u0", "u1")), x.studs([(0.12, 0.14), (0.5, 0.14), (0.88, 0.14)], 0.0085))
            sp = [x.on(0.5, v, 0.001) for v in np.linspace(0.20, 0.97, 20)]
            self.pair("thigh", "tasset_spine", rim, cord([p for p, _ in sp], np.linspace(0.004, 0.008, 20), seg=8))

    # -------------------------------------------------------------- what he hits with
    def maul(self, rim, lt):
        H = 1.04
        w = timber("g_haft", (0.060, 0.036, 0.022))
        g = np.linspace(-0.20, H + 0.02, 80)
        P = np.stack([0.004 * np.sin(g * 5), 0.003 * np.cos(g * 7), g], 1)
        self.wear("weapon", "haft", w, cord(P, 0.0215, seg=18).push(lambda p, n: 0.0016 * fbm(p * A(1, 1, 0.2), 40, 2)))
        z = np.linspace(-0.13, 0.27, 520)
        a = z / 0.022 * math.tau
        self.wear("weapon", "wrap", lt, cord(np.stack([np.cos(a) * 0.0235, np.sin(a) * 0.0235, z], 1), 1.0, flat=(0.019, 0.004), normals=np.stack([np.cos(a), np.sin(a), a * 0], 1)))
        butt = fuse(0.01, egg((0, 0, -0.215), (0.034, 0.034, 0.040)), rod((0, 0, -0.20), (0, 0, -0.14), 0.029, 0.026), ring((0, 0, -0.16), (0, 0, 1), 0.026, 0.007))
        self.wear("weapon", "butt", rim, sculpt(butt, (-0.05, -0.05, -0.27), (0.05, 0.05, -0.12), 0.0025))
        # A cast drum with flared faces and a fire shut up inside it, showing through the slots
        def barrel(p):
            q = p - A(0, 0, H)
            x = np.abs(q[:, 0])
            r = np.interp(x, [0, 0.060, 0.095, 0.135, 0.165, 0.205, 0.217], [0.092, 0.090, 0.082, 0.088, 0.108, 0.113, 0.100])
            w = ((np.abs(q[:, 1]) / 0.96) ** 3.2 + np.abs(q[:, 2]) ** 3.2) ** (1 / 3.2)
            return np.maximum((w - r) * 0.8, x - 0.217)
        bands = [lambda p, x0=x0: np.maximum(barrel(p) - 0.0085, np.abs(np.abs(p[:, 0]) - x0) - 0.011) for x0 in (0.078, 0.150)]
        slots = []
        for x in (-0.042, -0.014, 0.014, 0.042):
            slots += [block((x, s * 0.09, H), (0.0062, 0.05, 0.052), 0.0055) for s in (-1, 1)]
            slots += [block((x, 0, H + 0.09), (0.0062, 0.050, 0.05), 0.0055)]
        core = lambda p: np.maximum(barrel(p) + 0.018, np.abs(p[:, 0]) - 0.066)
        head = carve(0.004, fuse(0.006, barrel, *bands, block((0, 0, H - 0.115), (0.034, 0.036, 0.05), 0.010)), core, *slots)
        m = sculpt(head, (-0.24, -0.14, H - 0.19), (0.24, 0.14, H + 0.14), 0.0027)

        def beaten(p, n):
            end = np.clip((np.abs(p[:, 0]) - 0.185) / 0.03, 0, 1)
            return 0.0050 * (planish(p, 0.040, 13) - 0.45) * (0.5 + 0.8 * end) + 0.0045 * fbm(p, 8, 4, 4) * (0.5 + end) - 0.005 * np.clip(noise(p, 26, 3) - 0.30, 0, 1) * 3 * (0.3 + end)
        self.wear("weapon", "maul", iron("g_maul", tone=0.095, rust=0.42, wear=1.0, ash=0.4, hammer=0.6, rough=0.45), m.push(beaten))
        self.wear("weapon", "maul_fire", ember("g_maul_fire", 7.0, 0.25), sculpt(lambda p: np.maximum(barrel(p) + 0.030, np.abs(p[:, 0]) - 0.062), (-0.1, -0.1, H - 0.1), (0.1, 0.1, H + 0.1), 0.004).push(lambda p, n: 0.012 * fbm(p, 22, 3)))
        st_ = []
        for s in (-1, 1):
            for k in range(8):
                a_ = k / 8 * math.tau + 0.39
                q = np.array((0, math.cos(a_), math.sin(a_)))
                w = (abs(q[1] / 0.96) ** 3.2 + abs(q[2]) ** 3.2) ** (1 / 3.2)
                st_.append((np.array((s * 0.150, 0, H)) + q * (0.106 / w), q))
        self.wear("weapon", "maul_studs", rim, studs(st_, 0.0085))
        lang = [block((s * 0.0, t * 0.024, H - 0.24), (0.013, 0.0045, 0.14), 0.003) for s in (1,) for t in (-1, 1)] + [ring((0, 0, zz), (0, 0, 1), 0.0235, 0.007) for zz in (H - 0.36, H - 0.26)]
        self.wear("weapon", "langets", rim, sculpt(either(*lang), (-0.05, -0.05, H - 0.4), (0.05, 0.05, H - 0.08), 0.0025))
        self.wear("weapon", "langet_rivets", rim, studs([((0, t * 0.028, H - z), (0, t, 0)) for z in (0.17, 0.22, 0.31, 0.345) for t in (-1, 1)], 0.0065))

    # -------------------------------------------------------------- burnt leather, front and back
    def apron(self):
        """Hung from the belt and let fall over the harness as he stands."""
        hit = []            # smooth stand-ins, a little proud of the plates
        for sd in "LR":
            hit.append(sculpt(rod((0, 0, 0.0), (0, 0, 0.47), 0.150, 0.122), (-0.2, -0.2, -0.2), (0.2, 0.2, 0.62), 0.016).by(self.M["thigh" + sd]))
            hit.append(sculpt(rod((0, 0, 0.0), (0, 0, 0.42), 0.128, 0.088), (-0.2, -0.2, -0.2), (0.2, 0.2, 0.55), 0.016).by(self.M["shin" + sd]))
        hit.append(sculpt(turned([(0.200, -0.25), (0.215, -0.10), (0.205, 0.02), (0.190, 0.12)], sx=0.98, sy=1.12), (-0.26, -0.28, -0.27), (0.26, 0.28, 0.14), 0.016).by(self.M["pelvis"]))
        nu, nv = 40, 74
        for name, front, wide, long, seed in (("apron", 1, 0.150, 0.70, 1), ("apron_back", -1, 0.185, 0.84, 2)):
            V = []
            for i in range(nu + 1):
                for j in range(nv + 1):
                    u, v = i / nu * 2 - 1, j / nv
                    y = u * wide * (1 + 0.22 * v) * front
                    c = math.sqrt(max(0, 1 - (y / 0.30) ** 2))
                    V.append((front * (0.206 + 0.110 * min(1, v * 2.6)) * (0.45 + 0.55 * c) + front * 0.013 * min(1, v * 4) * math.sin(u * 8.5 + seed * 2 + v), y, 0.090 - 0.02 * front - v * long))
            V = np.array(V)
            F = grid_faces(nu, nv)
            m = np.array(self.M["pelvis"])
            W = V @ m[:3, :3].T + m[:3, 3]
            pin = np.array([1.0 if j <= 1 else 0.0 for i in range(nu + 1) for j in range(nv + 1)])
            P = drape(W, F, pin, hit, frames=45, stiff=9.0, mass=0.6, wind=(9.0, (0.35 * front, 0.5, 0.05)))
            P, F, uv = finer(P, nu, nv)
            e = np.stack([uv[:, 0] * 5, uv[:, 1] * 6, np.full(len(uv), seed * 7.0)], 1)
            torn = uv[:, 1] > 0.88 + 0.17 * fbm(e, 1.0, 6, seed, 0.55) - 0.10 * np.abs(uv[:, 0] - 0.45)
            torn |= (np.abs(uv[:, 0] - 0.62 + 0.04 * noise(e, 1.5)) < 0.013) & (uv[:, 1] > 0.70) if front > 0 else np.zeros(len(uv), bool)
            sheet = fabric(P, F, 0.0055, torn)
            inv = self.M["pelvis"].inverted()
            self.wear("pelvis", name, hide("g_apron", (0.066, 0.034, 0.020), rough=0.70, worn=0.8, ash=0.2, scorch=(-0.62, -0.30)), sheet.by(inv))


def buckle(at, n, w, h, r=0.0045):
    R = frame(n)
    # x across the strap's run, z up
    up = np.array((0, 0, 1.0))
    n = np.asarray(n, float) / np.linalg.norm(n)
    x = np.cross(up, n)
    x /= np.linalg.norm(x)
    a = np.linspace(0, math.tau, 28, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    q = np.asarray(at) + np.outer(np.sign(c) * np.abs(c) ** 0.5 * w / 2, x) + np.outer(np.sign(s) * np.abs(s) ** 0.5 * h / 2, up) + n * 0.004
    pin = np.asarray(at) + np.outer(np.linspace(-0.5, 0.55, 6) * w, x) + n * 0.007
    return join(cord(q, r, seg=8, closed=True), cord(pin, r * 0.75, seg=6))


STAND = dict(drop=0.045, footL=(0.12, 0.20, 0.0), footR=(-0.10, -0.21, 0.0), splayL=20, splayR=-34, pelvis_yaw=-6, chest_yaw=10, chest_pitch=9, chest_roll=-2, head_yaw=-4, head_pitch=2,
             handR=(0.26, -0.44, -0.245), handL=(0.20, 0.47, -0.30), elbowL=(-0.6, 0.75, -0.2), elbowR=(-0.7, -0.7, 0.0), weapon_yaw=-28, weapon_pitch=-71, weapon_roll=-38)

if __name__ == "__main__":
    import time
    t0 = time.time()
    q = "final" in sys.argv
    lab.start(384 if q else 72)
    lab.stage(scale=1.12)
    rig = Guard()
    print(f"built in {time.time() - t0:.0f} s", flush=True)
    rig.pose(**STAND)
    bpy.context.view_layer.update()
    if "bare" not in sys.argv:
        rig.apron()
    print(f"dressed at {time.time() - t0:.0f} s", flush=True)
    bpy.context.view_layer.update()
    print("sculpt tris", lab.tris(rig.col.objects), flush=True)
    model = lab.face_lens(rig, 22)
    model.scale = (1.12,) * 3
    d = bpy.data.lights.new("furnace", "POINT")          # what the fire throws on the ground and his own legs
    d.energy, d.color, d.shadow_soft_size = 16, (1.0, 0.36, 0.08), 0.03
    o = bpy.data.objects.new("furnace", d)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    o.location = model.matrix_world @ (rig.M["chest"] @ Vector((0.196, 0, -0.015)))
    v = next((a[2:] for a in sys.argv if a.startswith("v=")), "hero")
    if v == "hero":
        lab.lens((-0.02, 0, 1.10), 7.0, elev=8, res=(1650, 2100) if q else (900, 1145))
    elif v == "bust":
        lab.lens((-0.02, 0, 1.58), 3.7, elev=6, azim=-8, res=(1500, 1500) if q else (900, 900))
    elif v == "back":
        lab.lens((0, 0, 1.10), 8.2, elev=12, azim=165, res=(900, 1145))
    elif v == "game":
        lab.lens((0, 0, 0.95), 20, elev=45, ortho=2.9, res=(700, 700))
    lab.shoot("guard_" + v + ("" if q else "_draft"))
    print(f"done at {time.time() - t0:.0f} s", flush=True)