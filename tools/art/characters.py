"""The cast, modelled from primitives: equipment first, anatomy only where it shows."""
import math

import bpy
from mathutils import Matrix, Vector

import kit
from kit import (V, Rig, box, capsule, ellipsoid, flat, lathe, mail, material, obj, put, set_verts, sheet, tube)


# --------------------------------------------------------------------------
# Shared materials
# --------------------------------------------------------------------------
def steel(name="steel", tone=0.42, rough=0.40, wear=0.55, tint=(1.0, 1.0, 1.02)):
    c = tuple(tone * t for t in tint)
    return material(name, c, tuple(v * 0.38 for v in c), rough=rough, rough2=rough * 0.62, metal=1.0, scale=9,
                    bump=0.10, ao=0.8, wear=(0.80, 0.80, 0.80), wear_amt=wear, contrast=0.35)


def leather(name="leather", c=(0.090, 0.050, 0.028)):
    return material(name, c, tuple(v * 0.45 for v in c), rough=0.75, rough2=0.5, scale=11, bump=0.35, ao=0.75)


def cloth(name, c, scale=6):
    return material(name, c, tuple(v * 0.42 for v in c), rough=0.97, scale=scale, bump=0.35, ao=0.8, sheen=0.15)


def wood(name="wood", c=(0.13, 0.078, 0.042)):
    return material(name, c, tuple(v * 0.4 for v in c), rough=0.85, scale=5, bump=0.4, stretch=(1, 1, 0.15), ao=0.75)


# --------------------------------------------------------------------------
# Shared pieces
# --------------------------------------------------------------------------
def blade(name, z0, z1, w0, w1, t, mat, tip=0.10):
    """Diamond-section blade along +Z, edge along X."""
    rows = [(z0, w0), (z0 + (z1 - z0) * 0.5, (w0 + w1) / 2), (z1 - tip, w1), (z1 - tip * 0.35, w1 * 0.55), (z1, 0.0008)]
    verts, faces = [], []
    for z, w in rows:
        k = 0.35 + 0.65 * min(1, w / max(w0, 1e-5))
        verts += [(w, 0, z), (0, t * k, z), (-w, 0, z), (0, -t * k, z)]
    for j in range(len(rows) - 1):
        for i in range(4):
            faces.append((j * 4 + i, j * 4 + (i + 1) % 4, (j + 1) * 4 + (i + 1) % 4, (j + 1) * 4 + i))
    faces += [(3, 2, 1, 0)]
    return obj(name, verts, faces, mat, smooth=False)


def skirt(rig, name, mat, waist=(0.135, 0.165), hem=(0.215, 0.235), top=0.10, length=0.52, folds=9, fold=0.016,
          nu=44, nv=9, split=0.0, tatter=0.0):
    """Cloth hanging from the waist, pushed out by the thighs each frame."""
    def shape(q=None):
        inv = rig.M["pelvis"].inverted() if q else None
        legs = {}
        if q:
            for s in "LR":
                hip = inv @ rig.M["thigh" + s].translation
                knee = inv @ rig.M["shin" + s].translation
                foot = inv @ rig.M["foot" + s].translation
                legs[s] = (hip, knee, foot)
        pts = []
        for j in range(nv + 1):
            v = j / nv
            for i in range(nu + 1):
                th = math.tau * i / nu
                c, s_ = math.cos(th), math.sin(th)
                ln = length * (1 - tatter * (0.5 + 0.5 * math.sin(th * 7 + 1.3) * math.sin(th * 13)))
                z = top - v * ln
                e = v ** 0.8
                a = waist[0] + (hem[0] - waist[0]) * e
                b = waist[1] + (hem[1] - waist[1]) * e
                f = 1 + fold * folds * 0.9 * v * math.sin(folds * th + 0.6)
                x, y = c * a * f, s_ * b * f
                if legs:
                    wl = min(1, max(0, 0.5 + 0.95 * s_))
                    lx = 0.0
                    for side, w in (("L", wl), ("R", 1 - wl)):
                        hip, knee, foot = legs[side]
                        if z > knee.z:
                            k = min(1, max(0, (hip.z - z) / max(hip.z - knee.z, 0.05)))
                            px = hip.x + (knee.x - hip.x) * k
                        else:
                            k = min(1, (knee.z - z) / max(knee.z - foot.z, 0.05))
                            px = knee.x + (foot.x - knee.x) * k * 0.7
                        lx += px * w
                    push = 0.095 * min(1, v * 3)
                    front = max(0, c)
                    back = max(0, -c)
                    x += lx * 0.55 * v
                    x += max(0, (lx + push) - x) * front * 0.9 * min(1, v * 2.2)
                    x += min(0, (lx - push) - x) * back * 0.9 * min(1, v * 2.2)
                pts.append((x, y, z))
        return pts

    flat_pts = shape()
    faces = []
    for j in range(nv):
        for i in range(nu):
            if split and j > nv * 0.25 and i in (0, nu - 1):
                continue
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    o = obj(name, flat_pts, faces, mat, solidify=0.008)
    rig.add("pelvis", o)
    rig.dynamic.append(lambda r, q: set_verts(o, shape(q)))
    return o


def cloak(rig, name, mat, width=0.25, length=0.95, top=(-0.10, 0.0, 0.20), nu=18, nv=16, tatter=0.10, flare=0.16,
          collar=0.75):
    """A cloak pinned to the shoulders.  pose key `wind` trails it, `cloak_x` lifts it."""
    def shape(q):
        wind = (q or {}).get("wind", 0.0)
        flap = (q or {}).get("flap", 0.0)
        pts = []
        for j in range(nv + 1):
            v = j / nv
            for i in range(nu + 1):
                u = i / nu * 2 - 1
                w = width * (0.80 + flare * 3.2 * v ** 1.2)
                edge = 1 - tatter * abs(math.sin(u * 9.1 + 0.7) * math.sin(u * 5.3)) * (v > 0.9)
                z = top[2] - v * length * edge
                drape = math.cos(u * math.pi * 0.5) ** 0.5
                x = top[0] + (1 - drape) * 0.17 * (1 - v * 0.5) * collar
                x -= v * (0.05 + wind * 0.55) + 0.05 * v * drape
                x += 0.022 * v * math.sin(u * 11 + flap * math.tau) + 0.03 * v * v * math.sin(flap * math.tau + v * 3)
                z += v * v * wind * 0.28
                y = u * w * (1 + 0.04 * math.sin(v * 5 + flap * math.tau))
                pts.append((x, y, z))
        return pts

    faces = []
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    o = obj(name, shape(None), faces, mat, solidify=0.010)
    rig.add("chest", o)
    rig.dynamic.append(lambda r, q: set_verts(o, shape(q)))
    return o


def plate_leg(rig, st, under, k=1.0):
    for s in "LR":
        rig.add("thigh" + s,
                capsule("thigh", 0.088 * k, 0.070 * k, rig.thigh, under),
                lathe("cuisse", [(0.094 * k, 0.10), (0.098 * k, 0.20), (0.086 * k, 0.34), (0.080 * k, 0.42)], st,
                      arc=(-105, 105), solidify=0.008))
        rig.add("knee" + s, ellipsoid("poleyn", (0.080 * k, 0.074 * k, 0.074 * k), st),
                put(ellipsoid("wing", (0.03 * k, 0.05 * k, 0.045 * k), st), (0.03, (0.055 if s == "L" else -0.055) * k, 0)))
        rig.add("shin" + s, capsule("greave", 0.066 * k, 0.050 * k, rig.shin, st, bulge=0.012))
        rig.add("foot" + s, put(ellipsoid("sabaton", (0.140 * k, 0.054 * k, 0.052 * k), st), (0.055, 0, -0.03)),
                put(ellipsoid("heel", (0.06 * k, 0.05 * k, 0.05 * k), st), (-0.03, 0, -0.03)))


def plate_arm(rig, st, under, k=1.0, dome=(0.105, 0.108, 0.092), lames=3):
    for s in "LR":
        rig.add("upper" + s, capsule("arm", 0.060 * k, 0.052 * k, rig.upper, under),
                put(ellipsoid("pauldron", tuple(d * k for d in dome), st), (0.012, 0, 0.005)))
        for i in range(lames):
            z = 0.055 + i * 0.038
            r = (0.094 - i * 0.007) * k
            rig.add("upper" + s, lathe("lame", [(r + 0.004, z), (r + 0.007, z + 0.028), (r - 0.003, z + 0.048)], st,
                                       arc=(-115, 115), solidify=0.006))
        rig.add("elbow" + s, ellipsoid("couter", (0.064 * k, 0.060 * k, 0.060 * k), st))
        rig.add("fore" + s, lathe("vambrace", [(0.050 * k, 0.03), (0.057 * k, 0.09), (0.045 * k, 0.21), (0.046 * k, 0.24)],
                                  st, cap=False),
                lathe("cuff", [(0.044 * k, 0.20), (0.064 * k, 0.165)], st, solidify=0.006, cap=False))
        rig.add("hand" + s, put(ellipsoid("gauntlet", (0.050 * k, 0.046 * k, 0.058 * k), st), (0, 0, 0.035)))


def sword(rig, bone, st, grip_mat, metal, length=0.80, width=0.034, guard=0.21, z0=0.075):
    rig.add(bone,
            blade("blade", z0, z0 + length, width, width * 0.72, 0.0085, st),
            put(box("fuller", (width * 0.42, 0.0176, length * 0.55), steel("fuller", 0.16, 0.5, 0), bevel=0),
                (0, 0, z0 + length * 0.30)),
            box("guard", (guard, 0.030, 0.026), metal, bevel=0.007, center=(0, 0, z0 - 0.006)),
            put(capsule("grip", 0.0165, 0.0150, 0.14, grip_mat, seg=10), (0, 0, -0.075)),
            put(ellipsoid("pommel", (0.030, 0.018, 0.030), metal, seg=14, rings=8), (0, 0, -0.095)))


def hooded_head(rig, hood, skin, blk):
    """A deep hood pulled low over the brow, and what can be seen of the face."""
    prof = [(0.218, -0.060), (0.176, 0.000), (0.136, 0.050), (0.134, 0.100), (0.137, 0.145), (0.131, 0.190), (0.108, 0.238),
            (0.064, 0.272), (0.0006, 0.288)]
    nu, nv = 48, 32

    def hood_fn(u, v):
        a = (u - 0.5) * math.tau
        f = v * (len(prof) - 1)
        i = min(int(f), len(prof) - 2)
        k = f - i
        r = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * k
        z = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * k
        back = max(0.0, (z - 0.12) / 0.16)
        front = max(0.0, math.cos(a)) ** 3
        wr = 1 + 0.030 * math.sin(a * 6 + v * 5) * (1 - v)
        brow = 0.042 * front * math.exp(-((z - 0.185) / 0.040) ** 2)
        return V(math.cos(a) * r * 1.06 * wr - 0.050 * back ** 2 + brow + 0.010, math.sin(a) * r * 0.98 * wr, z)

    pts = [hood_fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    faces = []
    for j in range(nv):
        for i in range(nu):
            q = [j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i]
            c = sum((pts[k] for k in q), Vector()) / 4
            ang = abs((i + 0.5) / nu - 0.5) * 360
            if ang < 50 - 16 * abs(c.z - 0.10) / 0.07 and 0.035 < c.z < 0.172:
                continue
            faces.append(tuple(q))
    rig.add("head", obj("hood", pts, faces, hood, solidify=0.014),
             put(ellipsoid("face", (0.090, 0.082, 0.105), skin), (0.020, 0, 0.115)),
             put(ellipsoid("shade", (0.022, 0.066, 0.016), blk), (0.096, 0, 0.128)))


def flask(rig, brass, hand="handR"):
    """A flask, in hand only while they drink. In the sword hand, the sword is put up meanwhile."""
    glass = material("flask", (0.105, 0.052, 0.030), (0.04, 0.02, 0.012), rough=0.5, scale=9, bump=0.2, ao=0.6)
    parts = [put(ellipsoid("flask", (0.062, 0.040, 0.075), glass, seg=16, rings=10), (0.055, 0, 0.055)),
             put(capsule("flask_neck", 0.020, 0.017, 0.07, brass, seg=10), (0.055, 0, 0.115))]
    rig.add(hand, *parts)
    for part in parts:
        part.scale = (0, 0, 0)

    def swap(rig, q):
        drinking = q.get("flask", 0)
        for part in parts:
            part.scale = (1.25,) * 3 if drinking else (0, 0, 0)
        if drinking and hand == "handR":
            rig.bones["weapon"].matrix_basis = rig.M["weapon"] @ Matrix.Scale(0.0001, 4)
    rig.dynamic.append(swap)


# --------------------------------------------------------------------------
# The player's knight: plate and mail under a blood-red surcoat
# --------------------------------------------------------------------------
class Knight(Rig):
    surcoat = (0.150, 0.012, 0.011)

    def __init__(self):
        super().__init__("knight")
        st = steel("steel", 0.46, 0.36)
        ml = mail("mail", (0.17, 0.17, 0.185), 84)
        red = cloth("surcoat", self.surcoat)
        grey = cloth("ash", (0.20, 0.19, 0.175))
        lt = leather()
        brass = material("brass", (0.36, 0.23, 0.09), (0.12, 0.075, 0.03), rough=0.45, metal=1.0, ao=0.8)
        blk = flat("void", (0.004, 0.004, 0.005))

        plate_leg(self, st, ml)
        plate_arm(self, st, ml)
        skirt(self, "surcoat_skirt", red, split=1)

        self.add("pelvis", lathe("hips", [(0.10, -0.14), (0.15, -0.05), (0.155, 0.08), (0.14, 0.14)], ml, sx=0.86, sy=1.08))
        self.add("chest",
                 lathe("torso", [(0.142, -0.22), (0.150, -0.12), (0.182, 0.03), (0.186, 0.11), (0.155, 0.185), (0.09, 0.225)],
                       red, sx=0.80, sy=1.10, seg=28),
                 lathe("belt", [(0.150, -0.215), (0.160, -0.200), (0.160, -0.165), (0.152, -0.150)], lt, sx=0.86, sy=1.08, cap=False),
                 put(box("buckle", (0.014, 0.05, 0.045), brass, bevel=0.006), (0.136, 0, -0.183)),
                 lathe("collar", [(0.232, 0.118), (0.205, 0.165), (0.150, 0.225), (0.112, 0.275), (0.104, 0.30)], ml,
                       sx=0.82, sy=1.06, cap=False, seg=28))

        self.helm(st, ml, blk, brass, red, grey)
        flask(self, brass)

    def helm(self, st, ml, blk, brass, red, grey):
        # Bascinet: tall skull, rounded visor with a single sight
        tip = lambda p: p + V(-0.030 * max(0, (p.z - 0.10) / 0.2) ** 2, 0, 0)
        self.add("head",
                 lathe("skull", [(0.116, 0.005), (0.126, 0.06), (0.126, 0.13), (0.114, 0.195), (0.083, 0.250),
                                 (0.042, 0.288), (0.0005, 0.302)], st, sx=1.07, sy=0.95, seg=28, bend=tip),
                 lathe("visor", [(0.124, 0.010), (0.147, 0.050), (0.153, 0.095), (0.143, 0.133), (0.139, 0.139)], st,
                       sx=1.13, sy=0.98, arc=(-78, 78), solidify=0.007, seg=26),
                 lathe("brow", [(0.139, 0.158), (0.141, 0.164), (0.128, 0.196)], st, sx=1.13, sy=0.98, arc=(-78, 78),
                       solidify=0.007, seg=26),
                 lathe("sight", [(0.132, 0.136), (0.132, 0.162)], blk, sx=1.13, sy=0.98, arc=(-70, 70), seg=20),
                 put(box("ridge", (0.012, 0.014, 0.085), st, bevel=0.004), (0.169, 0, 0.092)))
        for s in (-1, 1):
            for i in range(3):
                for j in range(2):
                    a = math.radians(s * (16 + i * 13))
                    self.add("head", put(ellipsoid("breath", (0.0075,) * 3, blk, seg=8, rings=5),
                                         (math.cos(a) * 0.150 * 1.13, math.sin(a) * 0.150 * 0.98, 0.066 + j * 0.026)))
            self.add("head", put(ellipsoid("pivot", (0.022, 0.012, 0.022), brass, seg=10, rings=6), (0.012, s * 0.124, 0.118)))

        def torse(u, v):
            a, b = u * math.tau, v * math.tau
            r = 0.129 + 0.019 * math.cos(b) + 0.004 * math.sin(a * 11 + b)
            return V(math.cos(a) * r * 1.07 - 0.006, math.sin(a) * r * 0.97, 0.212 + 0.017 * math.sin(b))
        self.add("head", sheet("torse", 66, 8, torse, [red, grey], lambda u, v: int(((u * 11 + v) % 1) < 0.36)))


# --------------------------------------------------------------------------
# Skeleton: stained bone, a scrap of mail, a rusted sword
# --------------------------------------------------------------------------
class Skeleton(Rig):
    hip_w = 0.085
    shoulder = (0.0, 0.185, 0.15)

    def __init__(self):
        super().__init__("skeleton")
        bn = material("bone", (0.46, 0.39, 0.28), (0.17, 0.125, 0.075), rough=0.75, scale=8, bump=0.25, ao=0.9, ao_dist=0.05,
                      contrast=0.4)
        rust = material("rust", (0.120, 0.072, 0.048), (0.040, 0.029, 0.025), rough=0.8, rough2=0.5, metal=0.75, scale=14,
                        bump=0.35, ao=0.7, contrast=0.6)
        ml = mail("mail_rust", (0.13, 0.085, 0.060))
        rag = cloth("rag", (0.075, 0.062, 0.050))
        blk = flat("void", (0.003, 0.002, 0.002))

        def long_bone(bone, length, r, knob, off=(0, 0)):
            self.add(bone, put(capsule("bone", r, r * 0.92, length, bn, seg=8), (off[0], off[1], 0)),
                     put(ellipsoid("knob", (knob, knob * 1.15, knob * 0.9), bn, seg=10, rings=7), (off[0], off[1], 0.005)),
                     put(ellipsoid("knob", (knob * 0.85, knob, knob * 0.8), bn, seg=10, rings=7), (off[0], off[1], length)))

        for s in "LR":
            long_bone("thigh" + s, self.thigh, 0.021, 0.040)
            long_bone("shin" + s, self.shin, 0.018, 0.034)
            self.add("shin" + s, put(capsule("fibula", 0.010, 0.010, self.shin * 0.9, bn, seg=6), (-0.012, 0.026, 0.02)))
            self.add("knee" + s, put(ellipsoid("patella", (0.022, 0.030, 0.030), bn, seg=10, rings=6), (0.030, 0, 0)))
            for i in range(4):
                y = (i - 1.5) * 0.019
                self.add("foot" + s, tube("toe", [(-0.05, y * 0.4, -0.045), (0.04, y * 0.8, -0.030), (0.12, y * 1.25, -0.060),
                                                  (0.165, y * 1.35, -0.068)], 0.0105, bn, seg=6))
            self.add("foot" + s, put(ellipsoid("heel", (0.035, 0.025, 0.030), bn, seg=10, rings=6), (-0.04, 0, -0.045)))
            long_bone("upper" + s, self.upper, 0.018, 0.034)
            self.add("fore" + s, put(capsule("radius", 0.012, 0.013, self.fore, bn, seg=7), (0.014, 0, 0)),
                     put(capsule("ulna", 0.013, 0.010, self.fore, bn, seg=7), (-0.014, 0, 0)))
            self.add("elbow" + s, ellipsoid("elbow", (0.026, 0.030, 0.026), bn, seg=10, rings=6))
            self.add("hand" + s, put(ellipsoid("palm", (0.024, 0.034, 0.036), bn, seg=10, rings=7), (0, 0, 0.03)))
            for i in range(4):
                y = (i - 1.5) * 0.017
                self.add("hand" + s, tube("finger", [(0.0, y, 0.05), (0.020, y * 1.1, 0.080), (0.038, y, 0.070)], 0.0075, bn, seg=5))

        # Pelvis and spine
        for s in (-1, 1):
            self.add("pelvis", put(ellipsoid("ilium", (0.052, 0.075, 0.075), bn, seg=14, rings=8), (-0.015, s * 0.072, 0.035), (0, 20, s * 28)))
        self.add("pelvis", put(ellipsoid("sacrum", (0.045, 0.055, 0.075), bn, seg=12, rings=8), (-0.055, 0, 0.03)),
                 tube("pubis", [(0.03, -0.07, -0.02), (0.065, 0, -0.045), (0.03, 0.07, -0.02)], 0.016, bn))
        for i in range(5):
            self.add("pelvis", put(ellipsoid("lumbar", (0.030, 0.036, 0.019), bn, seg=10, rings=6), (-0.050 + i * 0.004, 0, 0.09 + i * 0.044)))
        for i in range(7):
            self.add("chest", put(ellipsoid("thoracic", (0.028, 0.032, 0.018), bn, seg=10, rings=6), (-0.075 - 0.010 * math.sin(i / 6 * math.pi), 0, -0.05 + i * 0.042)))
        for i in range(3):
            self.add("chest", put(ellipsoid("cervical", (0.024, 0.026, 0.016), bn, seg=10, rings=6), (-0.050 + i * 0.022, 0, 0.225 + i * 0.030)))
        for i in range(8):
            t = i / 7
            z = 0.185 - i * 0.038
            rx = 0.080 + 0.050 * math.sin(min(1, t * 1.25) * math.pi * 0.62)
            ry = 0.078 + 0.066 * math.sin(min(1, 0.15 + t * 0.95) * math.pi * 0.68)
            for s in (-1, 1):
                pts = []
                end = 1.0 if i < 6 else 0.72
                for k in range(11):
                    a = math.pi - (k / 10) * end * (math.pi - 0.28)
                    pts.append((-0.010 + math.cos(a) * rx, s * math.sin(a) * ry, z - 0.055 * (k / 10) - 0.012 * math.sin(k / 10 * math.pi)))
                self.add("chest", tube("rib", pts, 0.0125, bn, seg=6, r_end=0.0095))
        self.add("chest", put(box("sternum", (0.018, 0.036, 0.20), bn, bevel=0.008, smooth=True), (0.100, 0, 0.03), (0, -14, 0)))
        for s in (-1, 1):
            self.add("chest", tube("clavicle", [(0.065, s * 0.015, 0.165), (0.050, s * 0.10, 0.185), (0.0, s * 0.185, 0.165)], 0.0125, bn),
                     put(ellipsoid("scapula", (0.016, 0.050, 0.070), bn, seg=12, rings=8), (-0.095, s * 0.105, 0.09), (0, 8, s * 12)))

        # Skull (slightly oversized so that it reads from above)
        self.add("head",
                 put(ellipsoid("cranium", (0.108, 0.088, 0.096), bn, seg=22, rings=14), (-0.008, 0, 0.165)),
                 put(ellipsoid("face", (0.060, 0.062, 0.062), bn, seg=16, rings=10), (0.055, 0, 0.115)),
                 put(ellipsoid("jaw", (0.050, 0.050, 0.028), bn, seg=14, rings=8), (0.062, 0, 0.050), (0, 10, 0)),
                 put(box("teeth", (0.020, 0.052, 0.020), material("teeth", (0.50, 0.44, 0.33), rough=0.6), bevel=0.004), (0.100, 0, 0.076)),
                 put(ellipsoid("nose", (0.014, 0.012, 0.017), blk, seg=8, rings=6), (0.110, 0, 0.112)))
        for s in (-1, 1):
            self.add("head", put(ellipsoid("socket", (0.024, 0.024, 0.022), blk, seg=12, rings=8), (0.088, s * 0.034, 0.148)),
                     put(ellipsoid("cheek", (0.022, 0.015, 0.014), bn, seg=10, rings=6), (0.070, s * 0.060, 0.112)))

        # What is left of his harness
        skirt(self, "rags", rag, waist=(0.095, 0.125), hem=(0.135, 0.165), top=0.075, length=0.36, folds=7, fold=0.020, tatter=0.55)
        self.add("pelvis", lathe("belt", [(0.100, 0.045), (0.108, 0.060), (0.102, 0.085)], leather("old_leather", (0.055, 0.034, 0.022)),
                                 sx=0.96, sy=1.24, cap=False))
        self.add("upperL", put(ellipsoid("spaulder", (0.082, 0.086, 0.066), rust, zmin=-0.2), (0.012, 0, 0.0), (180, 0, 0)))
        self.add("chest", lathe("mail_scrap", [(0.185, 0.115), (0.160, 0.165), (0.105, 0.215)], ml, sx=0.75, sy=1.14, cap=False,
                                arc=(20, 215), solidify=0.007))
        rig_sword = material("rust_blade", (0.20, 0.155, 0.125), (0.060, 0.038, 0.028), rough=0.6, rough2=0.42, metal=0.9, scale=13, bump=0.2, ao=0.6, contrast=0.55)
        sword(self, "weapon", rig_sword, leather("old_leather"), rust, length=0.72, width=0.036, guard=0.17)

    def collapse(self, t, seed=3):
        """Fall apart: every bone drops to the floor and rolls to rest."""
        import random
        self.pose(**{**self.base, "drop": 0.05 + 0.2 * t, "chest_pitch": 10 + 25 * t, "head_pitch": 10 * t})
        r = random.Random(seed)
        for b in sorted(self.bones):
            if b == "root":
                continue
            m = self.M[b]
            p = m.translation
            a, d = r.uniform(0, math.tau), r.uniform(0.05, 0.42)
            delay = max(0.0, min(0.35, 0.40 - p.z * 0.25))
            k = max(0.0, min(1.0, (t - delay) / (1 - delay)))
            fall = k * k
            rest = Vector((p.x * 0.5 + math.cos(a) * d, p.y * 0.8 + math.sin(a) * d * 0.9, 0.045 + r.uniform(0, 0.06)))
            q0 = m.to_quaternion()
            lying = (Matrix.Rotation(r.uniform(0, math.tau), 3, "Z") @ Matrix.Rotation(math.radians(r.uniform(75, 105)), 3, "Y")
                     @ Matrix.Rotation(r.uniform(-0.8, 0.8), 3, "Z")).to_quaternion()
            if b == "head":
                rest = Vector((0.30, 0.16, 0.0))
                lying = (Matrix.Rotation(0.7, 3, "Z") @ Matrix.Rotation(math.radians(38), 3, "Y") @ Matrix.Rotation(0.5, 3, "X")).to_quaternion()
            pos = p.lerp(rest, k ** 0.8)
            pos.z = p.z + (rest.z - p.z) * fall
            out = q0.slerp(lying, k).to_matrix().to_4x4()
            out.translation = pos
            self.set(b, out)
        return self


# --------------------------------------------------------------------------
# Bandit: hood, gambeson and leather, a bearded axe and a long knife
# --------------------------------------------------------------------------
class Bandit(Rig):
    shoulder = (0.0, 0.195, 0.16)
    hood_colour = (0.098, 0.094, 0.062)
    gambeson_colour = (0.165, 0.134, 0.090)
    jerkin_colour = (0.135, 0.070, 0.037)

    def __init__(self):
        super().__init__("bandit")
        hood = cloth("hood", self.hood_colour, scale=5)
        gamb = cloth("gambeson", self.gambeson_colour, scale=9)
        trou = cloth("trousers", (0.075, 0.068, 0.060))
        wrap = cloth("wrap", (0.190, 0.160, 0.120))
        lt, dl = leather("jerkin", self.jerkin_colour), leather("boot", (0.062, 0.040, 0.028))
        skin = material("skin", (0.33, 0.19, 0.125), (0.20, 0.105, 0.07), rough=0.6, bump=0.05, ao=0.6)
        iron = steel("iron", 0.27, 0.45, 0.5)
        blk = flat("void", (0.004, 0.003, 0.003))

        for s in "LR":
            self.add("thigh" + s, capsule("thigh", 0.086, 0.064, self.thigh, trou))
            self.add("knee" + s, ellipsoid("knee", (0.066, 0.064, 0.062), trou))
            self.add("shin" + s, capsule("boot", 0.062, 0.048, self.shin, dl, bulge=0.010),
                     lathe("boot_top", [(0.066, 0.10), (0.074, 0.075), (0.070, 0.055)], dl, solidify=0.008, cap=False))
            self.add("foot" + s, put(ellipsoid("boot", (0.130, 0.050, 0.050), dl), (0.05, 0, -0.03)))
            self.add("upper" + s, capsule("sleeve", 0.066, 0.056, self.upper, gamb),
                     put(ellipsoid("shoulder", (0.080, 0.080, 0.076), gamb), (0, 0, 0.0)))
            self.add("elbow" + s, ellipsoid("elbow", (0.056,) * 3, gamb))
            self.add("fore" + s, capsule("bracer", 0.052, 0.041, self.fore, lt),
                     lathe("strap", [(0.052, 0.07), (0.053, 0.09)], dl, solidify=0.008, cap=False),
                     lathe("strap", [(0.047, 0.16), (0.048, 0.18)], dl, solidify=0.008, cap=False))
            self.add("hand" + s, put(ellipsoid("glove", (0.042, 0.042, 0.052), dl), (0, 0, 0.03)))

        skirt(self, "gambeson_skirt", gamb, waist=(0.130, 0.155), hem=(0.170, 0.205), top=0.10, length=0.34, folds=8, fold=0.010)
        self.add("chest",
                 lathe("jerkin", [(0.138, -0.22), (0.142, -0.12), (0.166, 0.03), (0.172, 0.11), (0.150, 0.18), (0.08, 0.215)],
                       lt, sx=0.82, sy=1.08, seg=26),
                 lathe("belt", [(0.146, -0.215), (0.156, -0.200), (0.156, -0.165), (0.148, -0.150)], dl, sx=0.88, sy=1.08, cap=False),
                 put(box("pouch", (0.055, 0.085, 0.085), dl, bevel=0.018), (0.085, 0.135, -0.215), (0, 0, 40)),
                 put(box("buckle", (0.014, 0.045, 0.040), iron, bevel=0.006), (0.140, 0, -0.183)))
        self.add("chest", tube("baldric", [(0.02 + 0.142 * math.cos(a) * 0.98, 0.182 * math.sin(a) * 0.98, 0.02 + 0.15 * math.sin(a + 0.2))
                                           for a in [i / 24 * math.tau for i in range(24)]], 0.017, dl, seg=6, closed=True))

        # Hood pulled low over the brow, face wrapped to the eyes
        hooded_head(self, hood, skin, blk)
        self.add("head", lathe("wrap", [(0.092, 0.005), (0.105, 0.050), (0.102, 0.090), (0.092, 0.108)], wrap, sx=1.10, sy=0.92,
                               arc=(-95, 95), solidify=0.010))
        cloak(self, "cape", hood, width=0.24, length=0.66, top=(-0.135, 0, 0.20), tatter=0.22, flare=0.12)

        self.arm(iron, dl)

    def arm(self, iron, dl):
        # Bearded axe
        wd = wood("haft", (0.120, 0.070, 0.038))
        self.add("weapon", put(capsule("haft", 0.0175, 0.0165, 0.66, wd, seg=9), (0, 0, -0.14)))
        prof = [(0.018, 0.375), (0.060, 0.400), (0.150, 0.445), (0.172, 0.365), (0.165, 0.275), (0.120, 0.300), (0.075, 0.325), (0.018, 0.325)]
        v = [(x, 0.016 if x < 0.03 else (0.002 if x > 0.14 else 0.010), z) for x, z in prof]
        n = len(prof)
        v += [(x, -y, z) for x, y, z in v]
        faces = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
        self.add("weapon", obj("axe", v, faces, steel("axe_steel", 0.40, 0.34, 0.4), smooth=False),
                 put(box("socket", (0.050, 0.044, 0.070), iron, bevel=0.010), (-0.002, 0, 0.350)))
        # Long knife in the off hand
        along = Matrix.Rotation(math.radians(84), 4, "Y") @ Matrix.Rotation(math.radians(55), 4, "Z")
        for part in (blade("knife", 0.055, 0.40, 0.027, 0.021, 0.008, steel("knife", 0.42, 0.3, 0.3)),
                     box("knife_guard", (0.075, 0.022, 0.018), iron, bevel=0.005, center=(0, 0, 0.050)),
                     put(capsule("knife_grip", 0.015, 0.014, 0.10, dl, seg=8), (0, 0, -0.055))):
            part.matrix_basis = along @ part.matrix_basis
            self.add("off", part)


# --------------------------------------------------------------------------
# Crossbowman: a poacher in a rust-red hood
# --------------------------------------------------------------------------
class Crossbowman(Bandit):
    hood_colour = (0.150, 0.052, 0.034)
    gambeson_colour = (0.110, 0.105, 0.088)
    jerkin_colour = (0.070, 0.050, 0.034)

    def arm(self, iron, dl):
        wd = wood("stock", (0.150, 0.085, 0.045))
        st = steel("prod", 0.34, 0.4, 0.4)
        cord = flat("cord", (0.42, 0.36, 0.26))
        self.add("weapon",
                 box("tiller", (0.040, 0.050, 0.62), wd, bevel=0.010, center=(0, 0, 0.13)),
                 box("butt", (0.050, 0.075, 0.16), wd, bevel=0.016, center=(0, -0.012, -0.24)),
                 box("nut", (0.034, 0.030, 0.045), iron, bevel=0.006, center=(0, 0.030, 0.10)),
                 tube("prod", [(-0.30, 0.012, 0.300), (-0.21, 0.014, 0.372), (-0.10, 0.016, 0.408), (0.0, 0.016, 0.418), (0.10, 0.016, 0.408),
                               (0.21, 0.014, 0.372), (0.30, 0.012, 0.300)], 0.017, st, seg=8),
                 tube("string", [(-0.30, 0.022, 0.300), (0.0, 0.040, 0.115), (0.30, 0.022, 0.300)], 0.0055, cord, seg=5),
                 tube("stirrup", [(-0.045, 0.0, 0.43), (-0.050, 0.0, 0.50), (0.0, 0.0, 0.525), (0.050, 0.0, 0.50), (0.045, 0.0, 0.43)], 0.009, iron, seg=6),
                 put(capsule("bolt", 0.0085, 0.0085, 0.36, wood("bolt", (0.26, 0.19, 0.11)), seg=6), (0, 0.040, 0.12)),
                 put(ellipsoid("bolt_head", (0.014, 0.014, 0.034), st, seg=8, rings=6), (0, 0.040, 0.49)))
        # Quiver at the hip
        self.add("pelvis", put(capsule("quiver", 0.046, 0.054, 0.26, dl, seg=12), (-0.05, -0.185, -0.20), (0, -18, 0)))
        fl = cloth("fletching", (0.36, 0.32, 0.25))
        for i in range(5):
            self.add("pelvis", put(box("fletch", (0.012, 0.020, 0.07), fl, bevel=0.002), (-0.135 + 0.016 * (i % 3), -0.205 + 0.018 * (i // 2), 0.085), (0, -18, i * 40)))


# --------------------------------------------------------------------------
# Armoured knight: blackened harness, great helm, two-handed sword
# --------------------------------------------------------------------------
class ArmoredKnight(Rig):
    shoulder = (0.0, 0.235, 0.17)
    hip_w = 0.115
    cloak_colour = (0.034, 0.030, 0.031)
    tint = (0.98, 1.0, 1.07)
    trim = 0.20

    def __init__(self):
        super().__init__("armored")
        bk = steel("black_steel", 0.062, 0.36, 0.32, tint=self.tint)
        ed = steel("edge_steel", self.trim, 0.38, 0.5)
        ml = mail("mail_black", (0.075, 0.075, 0.085))
        cl = cloth("black_cloth", self.cloak_colour)
        rd = cloth("dried_blood", (0.095, 0.012, 0.012))
        lt = leather("dark_leather", (0.040, 0.026, 0.019))
        blk = flat("void", (0.002, 0.002, 0.002))

        plate_leg(self, bk, ml, 1.12)
        plate_arm(self, bk, ml, 1.12, dome=(0.120, 0.122, 0.100), lames=3)
        for s, sg in (("L", 1), ("R", -1)):
            self.add("chest", put(lathe("haute", [(0.115, 0.0), (0.122, 0.055), (0.118, 0.090)], bk, arc=(-62, 62), solidify=0.009),
                                  (-0.005, sg * 0.105, 0.185), (0, 0, sg * 70)))
            self.add("upper" + s, lathe("rim", [(0.126, 0.040), (0.131, 0.050)], ed, arc=(-125, 125), solidify=0.008))
        # Breastplate with a medial ridge, fauld and tassets
        ridge = lambda p: p + V(0.020 * max(0, 1 - abs(p.y) / 0.07) * (p.x > 0), 0, 0)
        self.add("chest",
                 lathe("cuirass", [(0.140, -0.20), (0.152, -0.13), (0.196, 0.01), (0.202, 0.09), (0.172, 0.175), (0.10, 0.225)],
                       bk, sx=0.86, sy=1.12, seg=36, bend=ridge),
                 lathe("neck_rim", [(0.140, 0.205), (0.148, 0.225), (0.132, 0.240)], ed, sx=0.9, sy=1.1, cap=False),
                 lathe("gorget", [(0.150, 0.195), (0.120, 0.245), (0.108, 0.300)], bk, sx=0.95, sy=1.02, cap=False),
                 lathe("belt", [(0.150, -0.215), (0.162, -0.200), (0.162, -0.165), (0.152, -0.150)], lt, sx=0.9, sy=1.10, cap=False))
        for i in range(4):
            z = 0.080 - i * 0.048
            r = 0.150 + i * 0.013
            self.add("pelvis", lathe("fauld", [(r, z), (r + 0.016, z - 0.050)], bk, sx=0.94, sy=1.12, solidify=0.009, cap=False, seg=28))
        for s, sg in (("L", 1), ("R", -1)):
            self.add("thigh" + s, put(lathe("tasset", [(0.118, 0.02), (0.128, 0.12), (0.116, 0.225), (0.060, 0.262)], bk, arc=(-62, 62),
                                            solidify=0.010), (0, 0, 0), (0, 0, sg * 18)))
        self.add("pelvis", lathe("hips", [(0.10, -0.12), (0.150, -0.05), (0.150, 0.09)], ml, sx=0.9, sy=1.1))

        # A strip of a dead lord's tabard
        def strip(side):
            def fn(u, v):
                y = (u - 0.5) * (0.22 - 0.03 * v)
                x = side * (0.170 + 0.060 * v) - 0.02 * abs(u - 0.5)
                return V(x, y, 0.07 - v * (0.58 + 0.05 * math.sin(u * 17)))
            return fn
        for side in (1,):
            o = sheet("tabard", 10, 14, strip(side), rd, solidify=0.008)
            self.add("pelvis", o)

            def move(rig, q, o=o, side=side, fn=strip(side)):
                inv = rig.M["pelvis"].inverted()
                k = [inv @ rig.M["shin" + s].translation for s in "LR"]
                f = [inv @ rig.M["foot" + s].translation for s in "LR"]
                kx = max(p.x for p in k) if side > 0 else min(p.x for p in k)
                fx = max(p.x for p in f) if side > 0 else min(p.x for p in f)
                pts = []
                for j in range(15):
                    v = j / 14
                    for i in range(11):
                        p = fn(i / 10, v)
                        lim = kx * min(1, v * 1.35) + (fx - kx) * max(0, v - 0.75) + side * 0.125
                        p.x = max(p.x, lim) if side > 0 else min(p.x, lim)
                        pts.append(p)
                set_verts(o, pts)
            self.dynamic.append(move)

        # Great helm
        self.add("head",
                 lathe("helm", [(0.128, -0.005), (0.137, 0.06), (0.139, 0.13), (0.134, 0.185), (0.112, 0.232), (0.060, 0.252), (0.0005, 0.256)],
                       bk, sx=1.10, sy=0.96, seg=32),
                 lathe("sight", [(0.1395, 0.128), (0.1395, 0.147)], blk, sx=1.13, sy=0.985, arc=(-62, 62), seg=24),
                 put(box("bar_v", (0.014, 0.022, 0.215), ed, bevel=0.004), (0.152, 0, 0.108), (0, -2, 0)),
                 lathe("bar_h", [(0.1405, 0.106), (0.1425, 0.112), (0.1405, 0.122)], ed, sx=1.12, sy=0.985, arc=(-70, 70), seg=24, solidify=0.005),
                 lathe("bar_t", [(0.1405, 0.152), (0.1425, 0.160), (0.1395, 0.170)], ed, sx=1.12, sy=0.985, arc=(-70, 70), seg=24, solidify=0.005),
                 lathe("crown_rim", [(0.1365, 0.182), (0.1380, 0.190), (0.1300, 0.200)], ed, sx=1.10, sy=0.965, cap=False, seg=32))
        for s in (-1, 1):
            for i in range(4):
                for j in range(3):
                    a = math.radians(s * (14 + i * 11))
                    self.add("head", put(ellipsoid("breath", (0.0070,) * 3, blk, seg=8, rings=5),
                                         (math.cos(a) * 0.1385 * 1.10, math.sin(a) * 0.1385 * 0.96, 0.035 + j * 0.024)))
        cloak(self, "cloak", cl, width=0.29, length=1.12, top=(-0.175, 0, 0.215), tatter=0.16, flare=0.15)
        self.arm(lt, ed)

    def arm(self, lt, ed):
        sword(self, "weapon", steel("great_blade", 0.44, 0.30, 0.5), lt, ed, length=1.14, width=0.040, guard=0.33, z0=0.10)
        self.add("weapon", put(capsule("long_grip", 0.0175, 0.0165, 0.30, lt, seg=10), (0, 0, -0.23)),
                 put(ellipsoid("big_pommel", (0.036, 0.022, 0.036), ed, seg=14, rings=8), (0, 0, -0.255)))


# --------------------------------------------------------------------------
# The Warlord: lord of the keep.  Iron crown, wolf mantle, blood-red cloak, war hammer
# --------------------------------------------------------------------------
class Warlord(ArmoredKnight):
    cloak_colour = (0.120, 0.012, 0.012)
    tint = (1.10, 1.0, 0.90)
    trim = 0.26

    def __init__(self):
        super().__init__()
        import random
        rnd = random.Random(7)
        gold = material("crown", (0.40, 0.27, 0.10), (0.12, 0.075, 0.03), rough=0.42, metal=1.0, ao=0.8)
        fur = [cloth("wolf_dark", (0.075, 0.066, 0.058), scale=16), cloth("wolf", (0.150, 0.132, 0.112), scale=16),
               cloth("wolf_pale", (0.235, 0.212, 0.182), scale=16)]
        # A crown forged onto the helm
        self.add("head", lathe("band", [(0.146, 0.176), (0.152, 0.186), (0.150, 0.212), (0.142, 0.220)], gold, sx=1.10, sy=0.97, cap=False, seg=32))
        for i in range(9):
            a = i / 9 * math.tau
            h = 0.105 if i % 3 == 0 else 0.070
            self.add("head", put(box("spike", (0.012, 0.034, h), gold, bevel=0.004),
                                 (math.cos(a) * 0.147 * 1.10, math.sin(a) * 0.147 * 0.97, 0.212 + h / 2), (0, 9, math.degrees(a))))
        # Wolf pelt over the shoulders: overlapping tufts
        for ring in range(4):
            n = 22 + ring * 4
            for i in range(n):
                a = i / n * math.tau + ring * 0.13
                front = max(0.0, math.cos(a))
                if front > 0.93:
                    continue
                r = 0.135 + ring * 0.050
                x, y = math.cos(a) * r * 0.98 - 0.02, math.sin(a) * r * 1.42
                z = 0.262 - ring * 0.036 - 0.03 * front
                k = rnd.uniform(0.85, 1.25)
                self.add("chest", put(ellipsoid("tuft", (0.030 * k, 0.026 * k, 0.072 * k), rnd.choice(fur), seg=8, rings=6), (x, y, z),
                                      (0, 118 + rnd.uniform(-14, 14), math.degrees(a) + rnd.uniform(-16, 16))))

    def arm(self, lt, ed):
        iron = steel("hammer", 0.20, 0.42, 0.55)
        wd = wood("haft", (0.105, 0.062, 0.034))
        self.add("weapon",
                 put(capsule("haft", 0.022, 0.021, 1.42, wd, seg=10), (0, 0, -0.42)),
                 put(ellipsoid("butt", (0.034, 0.034, 0.040), ed, seg=12, rings=8), (0, 0, -0.44)),
                 box("socket", (0.095, 0.095, 0.150), ed, bevel=0.012, center=(0, 0, 0.95)),
                 box("poll", (0.150, 0.135, 0.135), iron, bevel=0.018, center=(0.125, 0, 0.95)),
                 box("face", (0.030, 0.158, 0.158), ed, bevel=0.010, center=(0.212, 0, 0.95)),
                 put(ellipsoid("spike", (0.170, 0.030, 0.034), iron, seg=12, rings=8), (-0.090, 0, 0.95)),
                 put(ellipsoid("top", (0.026, 0.026, 0.095), iron, seg=10, rings=8), (0, 0, 1.06)))
        for z in (0.10, 0.42, 0.74):
            self.add("weapon", lathe("ring", [(0.024, z), (0.029, z + 0.006), (0.029, z + 0.030), (0.024, z + 0.036)], ed, seg=12, cap=False))
        for i in range(7):
            self.add("weapon", put(capsule("wrap", 0.0265, 0.0265, 0.022, lt, seg=10), (0, 0, -0.10 + i * 0.030)))


# --------------------------------------------------------------------------
# The paladin: the knight's harness under undyed wool, a kite shield, a flanged mace
# --------------------------------------------------------------------------
class Paladin(Knight):
    surcoat = (0.330, 0.300, 0.240)

    def __init__(self):
        super().__init__()
        dark = cloth("cross", (0.050, 0.052, 0.062))
        # A dark cross on the breast
        for w, h, z in ((0.040, 0.210, 0.020), (0.135, 0.040, 0.060)):
            self.add("chest", sheet("cross", 8, 8, lambda u, v, w=w, h=h, z=z: V(
                0.158 * math.cos(math.asin(min(1, abs(u - 0.5) * w / 0.20))) + 0.006 - 0.10 * max(0, 0.03 - (z + (0.5 - v) * h)) * 0.9,
                (u - 0.5) * w, z + (0.5 - v) * h), dark, solidify=0.004))
        cloak(self, "mantle", cloth("mantle", (0.215, 0.195, 0.155)), width=0.25, length=0.92, top=(-0.150, 0, 0.215), tatter=0.10, flare=0.13)

    def helm(self, st, ml, blk, brass, red, grey):
        # An open sallet over a mail coif: he lets people see his face.
        skin = material("skin", (0.33, 0.19, 0.125), (0.20, 0.105, 0.07), rough=0.6, bump=0.05, ao=0.6)
        beard = cloth("beard", (0.100, 0.066, 0.040), scale=18)
        self.add("head",
                 lathe("coif", [(0.150, -0.050), (0.118, 0.000), (0.112, 0.060), (0.118, 0.130), (0.105, 0.200)], ml, sx=1.0, sy=0.95,
                       arc=(48, 312), solidify=0.008, cap=False),
                 put(ellipsoid("face", (0.098, 0.084, 0.110), skin), (0.014, 0, 0.110)),
                 put(ellipsoid("beard", (0.052, 0.062, 0.050), beard, seg=14, rings=9), (0.066, 0, 0.045)),
                 put(ellipsoid("nose", (0.020, 0.013, 0.022), skin, seg=8, rings=6), (0.112, 0, 0.112)),
                 lathe("skull", [(0.146, 0.128), (0.131, 0.150), (0.128, 0.190), (0.106, 0.242), (0.060, 0.274), (0.0005, 0.284)], st,
                       sx=1.05, sy=0.96, seg=30),
                 lathe("band", [(0.133, 0.156), (0.138, 0.162), (0.137, 0.180), (0.131, 0.187)], brass, sx=1.05, sy=0.96, seg=30, cap=False),
                 put(box("ridge", (0.200, 0.012, 0.018), st, bevel=0.004), (0, 0, 0.280)),
                 put(box("nasal", (0.012, 0.022, 0.075), st, bevel=0.004), (0.139, 0, 0.122)))
        for s in (-1, 1):
            self.add("head", put(ellipsoid("eye", (0.012, 0.015, 0.009), blk, seg=8, rings=5), (0.096, s * 0.034, 0.126)))


# --------------------------------------------------------------------------
# The mage: a scholar's long robe, a hood, a staff with a coal burning in its cage
# --------------------------------------------------------------------------
class Mage(Rig):
    shoulder = (0.0, 0.185, 0.155)

    def __init__(self):
        super().__init__("mage")
        robe = cloth("robe", (0.072, 0.076, 0.098), scale=7)
        lining = cloth("lining", (0.150, 0.128, 0.092), scale=8)
        hood = cloth("cowl", (0.054, 0.057, 0.075), scale=6)
        lt = leather("belt", (0.105, 0.060, 0.034))
        skin = material("skin", (0.33, 0.20, 0.140), (0.21, 0.115, 0.08), rough=0.6, bump=0.05, ao=0.6)
        beard = cloth("beard", (0.300, 0.280, 0.250), scale=20)
        brass = material("brass", (0.36, 0.23, 0.09), (0.12, 0.075, 0.03), rough=0.45, metal=1.0, ao=0.8)
        blk = flat("void", (0.004, 0.003, 0.003))

        for s in "LR":
            self.add("thigh" + s, capsule("thigh", 0.080, 0.062, self.thigh, robe))
            self.add("shin" + s, capsule("boot", 0.056, 0.046, self.shin, lt, bulge=0.008))
            self.add("foot" + s, put(ellipsoid("boot", (0.125, 0.048, 0.046), lt), (0.05, 0, -0.03)))
            self.add("upper" + s, capsule("sleeve", 0.070, 0.066, self.upper, robe),
                     put(ellipsoid("shoulder", (0.080, 0.080, 0.074), robe), (0, 0, 0)))
            self.add("elbow" + s, ellipsoid("elbow", (0.068,) * 3, robe))
            # Sleeves that hang open at the wrist
            self.add("fore" + s, lathe("cuff", [(0.066, 0.0), (0.072, 0.09), (0.098, 0.215), (0.103, 0.235)], robe, solidify=0.010, cap=False,
                                       bend=lambda p: p + V(-0.045 * max(0, p.z / 0.235) ** 2, 0, 0)),
                     lathe("hem", [(0.104, 0.222), (0.108, 0.240)], lining, solidify=0.008, cap=False, bend=lambda p: p + V(-0.045, 0, 0)),
                     capsule("wrist", 0.036, 0.030, self.fore, skin))
            self.add("hand" + s, put(ellipsoid("hand", (0.036, 0.038, 0.050), skin), (0, 0, 0.03)))

        skirt(self, "robe_skirt", robe, waist=(0.125, 0.150), hem=(0.235, 0.262), top=0.10, length=0.86, folds=10, fold=0.013, nv=12, tatter=0.05)
        self.add("chest",
                 lathe("robe", [(0.132, -0.22), (0.136, -0.12), (0.158, 0.03), (0.164, 0.11), (0.145, 0.18), (0.08, 0.215)], robe, sx=0.82,
                       sy=1.08, seg=26),
                 lathe("belt", [(0.138, -0.215), (0.148, -0.200), (0.148, -0.170), (0.140, -0.155)], lt, sx=0.88, sy=1.08, cap=False),
                 lathe("mantle", [(0.262, 0.045), (0.240, 0.105), (0.180, 0.185), (0.118, 0.250)], hood, sx=0.80, sy=1.02, cap=False, seg=30,
                       solidify=0.012),
                 put(box("book", (0.050, 0.125, 0.155), leather("book", (0.120, 0.038, 0.028)), bevel=0.008), (0.085, 0.150, -0.255), (0, 0, 42)),
                 put(box("pages", (0.036, 0.128, 0.140), lining, bevel=0.003), (0.088, 0.153, -0.255), (0, 0, 42)),
                 put(capsule("vial", 0.018, 0.018, 0.075, material("vial", (0.10, 0.12, 0.11), rough=0.2), seg=10), (0.120, -0.085, -0.255)))
        # A strip of undyed linen down the front
        def stole(u, v):
            y = (u - 0.5) * 0.085
            return V(0.142 + 0.012 * math.sin(v * 3.1), y, 0.15 - v * 0.30)
        self.add("chest", sheet("stole", 4, 10, stole, lining, solidify=0.006))
        hooded_head(self, hood, skin, blk)
        self.add("head", put(ellipsoid("beard", (0.040, 0.050, 0.085), beard, seg=14, rings=10), (0.088, 0, 0.022), (0, -12, 0)))
        flask(self, brass, "handL")


# --------------------------------------------------------------------------
# The warlock: a dark wizard in grave-clothes, hung with what is left of those who served him
# --------------------------------------------------------------------------
class Warlock(Rig):
    shoulder = (0.0, 0.188, 0.155)

    def __init__(self):
        super().__init__("warlock")
        robe = cloth("warlock_robe", (0.040, 0.030, 0.046), scale=7)
        rag = cloth("warlock_cloak", (0.022, 0.018, 0.028), scale=5)
        hood = cloth("warlock_cowl", (0.028, 0.022, 0.035), scale=6)
        trim = cloth("warlock_trim", (0.105, 0.028, 0.135), scale=9)
        wrap = cloth("warlock_wraps", (0.135, 0.115, 0.095), scale=14)
        lt = leather("warlock_belt", (0.060, 0.036, 0.026))
        skin = material("warlock_skin", (0.27, 0.235, 0.205), (0.16, 0.13, 0.125), rough=0.6, bump=0.08, ao=0.7)
        bone = material("warlock_bone", (0.40, 0.35, 0.26), (0.18, 0.145, 0.10), rough=0.7, scale=9, bump=0.14, ao=0.6)
        iron = steel("warlock_iron", 0.17, 0.45, 0.6)
        brass = material("warlock_brass", (0.24, 0.16, 0.07), (0.08, 0.05, 0.02), rough=0.5, metal=1.0, ao=0.8)
        blk = flat("warlock_void", (0.003, 0.002, 0.003))
        eye = material("warlock_eye", (0.20, 0.05, 0.28), rough=0.4, emission=(0.55, 0.18, 0.95), emission_strength=5.0)

        for s in "LR":
            self.add("thigh" + s, capsule("thigh", 0.078, 0.060, self.thigh, robe))
            self.add("shin" + s, capsule("boot", 0.056, 0.046, self.shin, lt, bulge=0.008))
            self.add("foot" + s, put(ellipsoid("boot", (0.125, 0.048, 0.046), lt), (0.05, 0, -0.03)))
            self.add("upper" + s, capsule("sleeve", 0.066, 0.058, self.upper, robe),
                     put(ellipsoid("shoulder", (0.080, 0.080, 0.072), robe), (0, 0, 0)))
            self.add("elbow" + s, ellipsoid("elbow", (0.060,) * 3, robe))
            # Torn sleeves, and the forearm bound in grave linen
            self.add("fore" + s, lathe("cuff", [(0.058, 0.0), (0.064, 0.06), (0.092, 0.135), (0.096, 0.150)], robe, solidify=0.010, cap=False,
                                       bend=lambda p: p + V(-0.040 * max(0, p.z / 0.150) ** 2, 0, 0)),
                     capsule("wrist", 0.038, 0.029, self.fore, wrap),
                     *[lathe("wrap", [(0.040 - i * 0.002, 0.135 + i * 0.030), (0.043 - i * 0.002, 0.147 + i * 0.030), (0.039 - i * 0.002, 0.158 + i * 0.030)], wrap, cap=False, seg=14) for i in range(3)])
            self.add("hand" + s, put(ellipsoid("hand", (0.033, 0.036, 0.048), skin), (0, 0, 0.03)),
                     *[put(capsule("claw", 0.0085, 0.0030, 0.055, skin, seg=6), (0.012, (i - 1) * 0.018, 0.062), (0, 14, 0)) for i in range(3)])

        skirt(self, "warlock_skirt", robe, waist=(0.125, 0.150), hem=(0.240, 0.268), top=0.10, length=0.90, folds=11, fold=0.015, nv=12, tatter=0.16)
        cloak(self, "warlock_back", rag, width=0.235, length=1.12, top=(-0.105, 0.0, 0.20), tatter=0.24, flare=0.13)
        self.add("chest",
                 lathe("robe", [(0.130, -0.22), (0.132, -0.12), (0.156, 0.03), (0.164, 0.11), (0.145, 0.18), (0.08, 0.215)], robe, sx=0.80,
                       sy=1.08, seg=26),
                 lathe("belt", [(0.136, -0.215), (0.147, -0.200), (0.147, -0.168), (0.138, -0.152)], lt, sx=0.86, sy=1.08, cap=False),
                 lathe("mantle", [(0.270, 0.040), (0.244, 0.108), (0.180, 0.190), (0.118, 0.255)], hood, sx=0.78, sy=1.02, cap=False, seg=30,
                       solidify=0.012),
                 lathe("mantle_edge", [(0.274, 0.026), (0.268, 0.052)], trim, sx=0.78, sy=1.02, cap=False, seg=30, solidify=0.008),
                 # A high ragged collar standing behind the head
                 lathe("collar", [(0.118, 0.215), (0.150, 0.300), (0.178, 0.370)], hood, sx=0.85, sy=1.05, cap=False, seg=24, arc=(80, 280), solidify=0.010))
        # A long stole of dead violet, and ribs of bone laced over the breast
        def stole(u, v):
            y = (u - 0.5) * 0.072
            return V(0.140 + 0.012 * math.sin(v * 3.1), y, 0.14 - v * 0.34)
        self.add("chest", sheet("stole", 4, 10, stole, trim, solidify=0.006))
        for i in range(3):
            z = 0.085 - i * 0.058
            for sy in (-1, 1):
                self.add("chest", tube("rib", [(0.150, sy * 0.010, z), (0.146, sy * 0.075, z + 0.012), (0.105, sy * 0.140, z - 0.012)], 0.0095, bone, seg=7, r_end=0.004))

        def skull(at, k, turn=0.0):
            parts = [put(ellipsoid("skull", (0.055 * k, 0.050 * k, 0.052 * k), bone, seg=18, rings=12), at, (0, 0, turn)),
                     put(ellipsoid("jaw", (0.032 * k, 0.030 * k, 0.022 * k), bone, seg=12, rings=8), (at[0] + 0.022 * k, at[1], at[2] - 0.048 * k))]
            for sy in (-1, 1):
                parts.append(put(ellipsoid("socket", (0.012 * k, 0.015 * k, 0.015 * k), blk, seg=10, rings=8), (at[0] + 0.047 * k, at[1] + sy * 0.018 * k, at[2] - 0.004 * k)))
            return parts
        # One on the left shoulder, two strung at the hip
        self.add("chest", *skull((0.015, 0.215, 0.185), 1.15, 25))
        self.add("chest", *skull((0.070, -0.205, 0.150), 0.70, -30),
                 put(ellipsoid("pauldron", (0.090, 0.085, 0.050), iron, seg=18, rings=10), (0.0, -0.215, 0.160), (18, 0, 0)))
        self.add("chest", *skull((0.110, -0.110, -0.262), 0.78, -20), *skull((0.075, -0.155, -0.300), 0.62, -45))
        self.add("chest", tube("chain", [(0.135, -0.040, -0.190), (0.120, -0.110, -0.215), (0.085, -0.158, -0.262)], 0.006, iron, seg=6))
        for i in range(5):
            a = i / 5 * 2.2 - 1.1
            self.add("chest", put(capsule("tooth", 0.010, 0.002, 0.052, bone, seg=8), (0.150 * math.cos(a * 0.5), 0.105 * a, 0.168 - 0.030 * math.cos(a)), (0, 165, 0)))

        hooded_head(self, hood, skin, blk)
        for sy in (-1, 1):
            self.add("head", put(ellipsoid("socket", (0.016, 0.022, 0.016), blk, seg=10, rings=8), (0.104, sy * 0.030, 0.126)),
                     put(ellipsoid("eye", (0.008, 0.009, 0.007), eye, seg=10, rings=8), (0.119, sy * 0.030, 0.126)))
        flask(self, brass, "handL")


# --------------------------------------------------------------------------
# The archer: a forester in green wool and leather, with a yew longbow
# --------------------------------------------------------------------------
class Archer(Rig):
    shoulder = (0.0, 0.190, 0.16)

    def __init__(self):
        super().__init__("archer")
        green = cloth("green", (0.064, 0.076, 0.046), scale=6)
        linen = cloth("linen", (0.300, 0.265, 0.200), scale=9)
        trou = cloth("hose", (0.080, 0.070, 0.056))
        lt, dl = leather("jerkin", (0.150, 0.086, 0.046)), leather("boot", (0.070, 0.044, 0.028))
        skin = material("skin", (0.33, 0.19, 0.125), (0.20, 0.105, 0.07), rough=0.6, bump=0.05, ao=0.6)
        brass = material("brass", (0.36, 0.23, 0.09), (0.12, 0.075, 0.03), rough=0.45, metal=1.0, ao=0.8)
        blk = flat("void", (0.004, 0.003, 0.003))

        for s in "LR":
            self.add("thigh" + s, capsule("thigh", 0.082, 0.062, self.thigh, trou))
            self.add("knee" + s, ellipsoid("knee", (0.064, 0.062, 0.060), trou))
            self.add("shin" + s, capsule("boot", 0.060, 0.047, self.shin, dl, bulge=0.010),
                     lathe("boot_top", [(0.066, 0.05), (0.076, 0.025), (0.070, 0.000)], lt, solidify=0.008, cap=False))
            self.add("foot" + s, put(ellipsoid("boot", (0.130, 0.049, 0.048), dl), (0.05, 0, -0.03)))
            self.add("upper" + s, capsule("sleeve", 0.062, 0.052, self.upper, linen),
                     put(ellipsoid("shoulder", (0.076, 0.076, 0.072), linen), (0, 0, 0)))
            self.add("elbow" + s, ellipsoid("elbow", (0.053,) * 3, linen))
            self.add("fore" + s, capsule("bracer", 0.050, 0.039, self.fore, lt if s == "L" else linen))
            self.add("hand" + s, put(ellipsoid("glove", (0.040, 0.040, 0.050), dl), (0, 0, 0.03)))

        skirt(self, "tunic", green, waist=(0.128, 0.152), hem=(0.172, 0.205), top=0.10, length=0.36, folds=8, fold=0.012, split=1)
        self.add("chest",
                 lathe("jerkin", [(0.136, -0.22), (0.140, -0.12), (0.162, 0.03), (0.168, 0.11), (0.148, 0.18), (0.08, 0.215)], lt, sx=0.82,
                       sy=1.08, seg=26),
                 lathe("belt", [(0.144, -0.215), (0.154, -0.200), (0.154, -0.168), (0.146, -0.153)], dl, sx=0.88, sy=1.08, cap=False),
                 put(box("buckle", (0.014, 0.045, 0.040), brass, bevel=0.006), (0.138, 0, -0.183)),
                 tube("baldric", [(0.02 + 0.142 * math.cos(a) * 0.98, 0.182 * math.sin(a) * 0.98, 0.02 - 0.15 * math.sin(a + 0.2))
                                  for a in [i / 24 * math.tau for i in range(24)]], 0.015, dl, seg=6, closed=True))
        hooded_head(self, green, skin, blk)
        cloak(self, "cape", green, width=0.22, length=0.52, top=(-0.130, 0, 0.20), tatter=0.12, flare=0.10)
        flask(self, brass)


# --------------------------------------------------------------------------
# The Bonecaller: old bones under a rotting robe, a ram's horns, a mantle of skulls and a sickle on a long bone
# --------------------------------------------------------------------------
class Bonecaller(Skeleton):
    def __init__(self):
        super().__init__()
        bn = material("bone", (0.46, 0.39, 0.28))
        horn = material("horn", (0.150, 0.115, 0.080), (0.050, 0.036, 0.024), rough=0.6, scale=22, bump=0.6, ao=0.7, contrast=0.6)
        robe = cloth("grave_robe", (0.052, 0.066, 0.058), scale=5)
        cord = leather("old_leather")
        blk = flat("void", (0.003, 0.002, 0.002))
        glow = material("grave_light", (0.10, 0.30, 0.20), rough=1, ao=0, bump=0, emission=(0.25, 1.0, 0.60), emission_strength=5)

        # Horns, curling back and round beside the jaw
        for s in (-1, 1):
            pts, rad = [], []
            for i in range(15):
                t = i / 14
                a = math.radians(70 + 330 * t)
                r = 0.105 - 0.045 * t
                pts.append((-0.045 + math.cos(a) * r, s * (0.070 + 0.105 * t), 0.165 + math.sin(a) * r))
                rad.append(0.034 * (1 - t) ** 0.8 + 0.004)
            self.add("head", tube("horn", pts, rad, horn, seg=9))
            self.add("head", put(ellipsoid("ember", (0.011, 0.011, 0.011), glow, seg=8, rings=6), (0.106, s * 0.034, 0.148)))
        # What is left of a robe: a long torn skirt, a cowl round the neck and a cloak that drags
        skirt(self, "robe", robe, waist=(0.120, 0.150), hem=(0.205, 0.235), top=0.10, length=0.80, folds=9, fold=0.026, tatter=0.42)
        self.add("chest", lathe("cowl", [(0.205, 0.070), (0.200, 0.130), (0.165, 0.195), (0.118, 0.235), (0.100, 0.250)], robe, sx=0.86, sy=1.18, cap=False, solidify=0.012, seg=28))
        cloak(self, "shroud", robe, width=0.30, length=1.18, top=(-0.150, 0, 0.205), tatter=0.34, flare=0.18)
        for s in "LR":
            self.add("upper" + s, put(lathe("rag_sleeve", [(0.052, 0.0), (0.066, 0.10), (0.082, 0.23)], robe, cap=False, solidify=0.008), (0, 0, 0)))
        # Skulls strung over the shoulders
        for i, a in enumerate((-105, -62, -22, 22, 62, 105)):
            r = math.radians(a)
            x, y, z = 0.170 * math.cos(r) + 0.005, 0.255 * math.sin(r), 0.120 - 0.050 * math.cos(r)
            k = 0.62 if i % 2 else 0.70
            turn = (0, 14, a)
            self.add("chest", put(ellipsoid("small_skull", (0.088 * k, 0.074 * k, 0.080 * k), bn, seg=14, rings=9), (x, y, z), turn))
            self.add("chest", put(ellipsoid("small_jaw", (0.045 * k, 0.045 * k, 0.040 * k), bn, seg=10, rings=6), (x + 0.040 * math.cos(r), y + 0.040 * math.sin(r), z - 0.050 * k), turn))
            for e in (-1, 1):
                ex, ey = 0.070 * k * math.cos(r) - e * 0.030 * k * math.sin(r), 0.070 * k * math.sin(r) + e * 0.030 * k * math.cos(r)
                self.add("chest", put(ellipsoid("small_eye", (0.018 * k, 0.018 * k, 0.018 * k), blk, seg=8, rings=5), (x + ex, y + ey, z + 0.004)))
        self.add("chest", tube("string", [(0.165 * math.cos(math.radians(a)), 0.250 * math.sin(math.radians(a)), 0.165 - 0.050 * math.cos(math.radians(a))) for a in range(-115, 116, 10)], 0.007, cord, seg=5))

        # A sickle bound to a thigh bone longer than any man's, in place of the sword
        for o in [o for o in self.col.objects if o.parent == self.bones["weapon"]]:
            bpy.data.objects.remove(o)
        self.add("weapon", put(capsule("haft", 0.020, 0.017, 1.34, bn, seg=9), (0, 0, -0.42)),
                 put(ellipsoid("knuckle", (0.040, 0.048, 0.034), bn, seg=12, rings=8), (0, 0, -0.43)),
                 put(ellipsoid("knuckle", (0.036, 0.044, 0.032), bn, seg=12, rings=8), (0, 0, 0.92)))
        edge = material("rust_blade", (0.20, 0.155, 0.125))
        n = 16
        rim, verts = [], []
        for i in range(n + 1):
            t = i / n
            a = math.radians(172 - 176 * t)
            wide = 0.062 * math.sin(math.pi * min(1, 0.16 + t * 0.84)) ** 0.7 + 0.002
            c, s_ = math.cos(a), math.sin(a)
            rim.append(((0.215 + c * 0.215, 0.80 + s_ * 0.235), (0.215 + c * (0.215 - wide), 0.80 + s_ * (0.235 - wide))))
        for y in (0.007, -0.007):
            for (ox, oz), (ix, iz) in rim:
                verts += [(ox, y, oz), (ix, y * 0.15, iz)]
        m = 2 * (n + 1)
        faces = []
        for i in range(n):
            a = 2 * i
            faces += [(a, a + 1, a + 3, a + 2), (m + a, m + a + 2, m + a + 3, m + a + 1), (a, a + 2, m + a + 2, m + a), (a + 1, m + a + 1, m + a + 3, a + 3)]
        self.add("weapon", obj("sickle", verts, faces, edge, smooth=False))
        for i in range(5):
            self.add("weapon", lathe("binding", [(0.023, 0.78 + i * 0.022), (0.027, 0.788 + i * 0.022), (0.023, 0.796 + i * 0.022)], cord, seg=10, cap=False))


# --------------------------------------------------------------------------
# The Iron Twins: two brothers in one harness, bronze-trimmed, with a crest of horsehair and a long axe each
# --------------------------------------------------------------------------
class Twin(ArmoredKnight):
    cloak_colour = (0.070, 0.058, 0.038)
    tint = (1.12, 1.0, 0.84)

    def __init__(self):
        super().__init__()
        bronze = material("bronze", (0.26, 0.155, 0.060), (0.085, 0.048, 0.022), rough=0.45, metal=0.95, scale=11, bump=0.2, ao=0.8, wear=(0.50, 0.34, 0.16), wear_amt=0.4)
        hair = cloth("crest", (0.130, 0.020, 0.016), scale=26)
        # A crest from brow to nape
        for i in range(15):
            up = math.radians(30 + i * 9.5)
            x, z = math.cos(up) * 0.142, 0.130 + math.sin(up) * 0.128
            self.add("head", put(ellipsoid("tuft", (0.030, 0.019, 0.070), hair, seg=8, rings=6), (x + math.cos(up) * 0.045, 0, z + math.sin(up) * 0.045), (0, 90 - math.degrees(up), 0)))
        self.add("head", tube("comb", [(math.cos(math.radians(d)) * 0.150, 0, 0.130 + math.sin(math.radians(d)) * 0.132) for d in range(26, 172, 8)], 0.012, bronze, seg=6))
        # Bronze over the black: gorget, belt and the edges of the shoulders
        self.add("chest", lathe("collar", [(0.156, 0.186), (0.164, 0.200), (0.150, 0.222)], bronze, sx=0.95, sy=1.06, cap=False),
                 lathe("girdle", [(0.158, -0.222), (0.170, -0.205), (0.170, -0.160), (0.158, -0.146)], bronze, sx=0.90, sy=1.10, cap=False),
                 put(ellipsoid("boss", (0.018, 0.048, 0.048), bronze, seg=16, rings=8), (0.182, 0, 0.055)))
        for s in "LR":
            self.add("upper" + s, lathe("bronze_rim", [(0.130, 0.036), (0.137, 0.050), (0.130, 0.062)], bronze, arc=(-130, 130), solidify=0.008))

    def arm(self, lt, ed):
        wd = wood("haft", (0.085, 0.050, 0.030))
        st = steel("axe_steel", 0.34, 0.34, 0.5)
        self.add("weapon", put(capsule("haft", 0.0205, 0.0190, 1.62, wd, seg=9), (0, 0, -0.44)),
                 put(ellipsoid("butt", (0.028, 0.028, 0.040), ed, seg=10, rings=7), (0, 0, -0.45)),
                 box("socket", (0.062, 0.056, 0.200), ed, bevel=0.010, center=(0, 0, 0.98)),
                 put(blade("spike", 0.0, 0.26, 0.022, 0.014, 0.010, st), (0, 0, 1.08)),
                 put(ellipsoid("beak", (0.120, 0.018, 0.026), ed, seg=10, rings=7), (-0.090, 0, 1.00)))
        prof = [(0.020, 0.905), (0.105, 0.850), (0.196, 0.775), (0.236, 0.880), (0.246, 0.985), (0.232, 1.090), (0.190, 1.190), (0.105, 1.110), (0.020, 1.055)]
        v = [(x, 0.018 if x < 0.03 else 0.012 if x < 0.12 else 0.002, z) for x, z in prof]
        n = len(prof)
        v += [(x, -y, z) for x, y, z in v]
        faces = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
        self.add("weapon", obj("axe", v, faces, st, smooth=False))


# --------------------------------------------------------------------------
# The thief: light on his feet, with somebody else's money on his back
# --------------------------------------------------------------------------
class Thief(Bandit):
    hood_colour = (0.052, 0.050, 0.062)
    gambeson_colour = (0.088, 0.080, 0.078)
    jerkin_colour = (0.060, 0.044, 0.036)

    def arm(self, iron, dl):
        sack = cloth("sack", (0.215, 0.165, 0.095), scale=10)
        gold = material("coin", (0.50, 0.34, 0.10), (0.20, 0.12, 0.035), rough=0.4, metal=1.0, ao=0.5)
        rope = cloth("rope", (0.180, 0.140, 0.085), scale=30)

        def lump(p):
            return p * (1 + 0.055 * math.sin(p.x * 31 + p.z * 17) + 0.045 * math.sin(p.y * 27 + p.z * 23))
        prof = [(0.0006, -0.215), (0.110, -0.200), (0.182, -0.120), (0.198, -0.010), (0.160, 0.105), (0.085, 0.175), (0.046, 0.200), (0.070, 0.235), (0.062, 0.262)]
        self.add("chest", put(lathe("sack", prof, sack, seg=26, cap=False, bend=lump), (-0.265, 0.03, 0.03), (0, -18, 0)),
                 put(lathe("neck", [(0.050, 0.186), (0.057, 0.196), (0.050, 0.208)], rope, seg=14, cap=False), (-0.265, 0.03, 0.03), (0, -18, 0)),
                 tube("rope", [(-0.215, 0.03, 0.225), (-0.08, 0.085, 0.265), (0.085, 0.120, 0.150), (0.165, 0.095, 0.0)], 0.010, rope, seg=6))
        # It has a hole in it
        for x, y, z in ((-0.345, 0.115, 0.095), (-0.325, 0.140, 0.060), (-0.360, 0.090, 0.050)):
            self.add("chest", put(lathe("coin", [(0.020, -0.003), (0.020, 0.003)], gold, seg=12, smooth=False), (x, y, z), (60, 20, 30)))
        self.add("weapon", blade("knife", 0.055, 0.30, 0.022, 0.016, 0.007, steel("knife", 0.42, 0.3, 0.3)), box("knife_guard", (0.060, 0.020, 0.016), iron, bevel=0.005, center=(0, 0, 0.050)),
                 put(capsule("knife_grip", 0.014, 0.013, 0.09, dl, seg=8), (0, 0, -0.050)))


# --------------------------------------------------------------------------
# The trader: a broad man in a patched coat, who stands still
# --------------------------------------------------------------------------
class Trader(Bandit):
    hood_colour = (0.150, 0.088, 0.036)
    gambeson_colour = (0.120, 0.060, 0.032)
    jerkin_colour = (0.080, 0.050, 0.032)

    def arm(self, iron, dl):
        gold = material("coin", (0.50, 0.34, 0.10), (0.20, 0.12, 0.035), rough=0.4, metal=1.0, ao=0.5)
        self.add("chest", ellipsoid("belly", (0.165, 0.185, 0.165), leather("apron", (0.150, 0.088, 0.048)), seg=22, rings=14, zmin=-0.95, zmax=0.7))
        self.add("chest", tube("chain", [(0.150 * math.cos(math.radians(a)), 0.175 * math.sin(math.radians(a)), 0.150 - 0.10 * math.cos(math.radians(a))) for a in range(-80, 81, 10)], 0.008, gold, seg=6),
                 put(lathe("medal", [(0.030, -0.004), (0.030, 0.004)], gold, seg=16, smooth=False), (0.170, 0, 0.040), (0, 80, 0)))


# --------------------------------------------------------------------------
# Those who keep the camp: the smith by the weapon rack, the old sergeant by the armour, the hermit by the lectern
# --------------------------------------------------------------------------
class Smith(Bandit):
    hood_colour = (0.050, 0.046, 0.042)
    gambeson_colour = (0.105, 0.085, 0.066)
    jerkin_colour = (0.052, 0.032, 0.022)

    def arm(self, iron, dl):
        hide = leather("smith_apron", (0.105, 0.052, 0.028))
        self.add("chest", ellipsoid("girth", (0.160, 0.195, 0.175), hide, seg=22, rings=14, zmin=-0.95, zmax=0.7))
        skirt(self, "apron_skirt", hide, waist=(0.150, 0.175), hem=(0.185, 0.215), top=-0.05, length=0.42, folds=5, fold=0.006)
        wd = wood("smith_haft", (0.120, 0.070, 0.038))
        self.add("weapon", put(capsule("haft", 0.019, 0.018, 0.40, wd, seg=9), (0, 0, -0.08)),
                 put(box("hammer", (0.150, 0.075, 0.080), steel("hammer_iron", 0.20, 0.55, 0.6), bevel=0.014), (0.012, 0, 0.330)))


class Sergeant(Bandit):
    hood_colour = (0.085, 0.082, 0.078)
    gambeson_colour = (0.150, 0.040, 0.030)
    jerkin_colour = (0.070, 0.045, 0.030)

    def arm(self, iron, dl):
        helm = steel("kettle", 0.30, 0.42, 0.7)
        self.add("head", lathe("kettle_hat", [(0.168, 0.078), (0.158, 0.090), (0.112, 0.100), (0.106, 0.140), (0.078, 0.176), (0.040, 0.192), (0.003, 0.197)], helm, seg=28, sx=1.08))
        wd = wood("spear_haft", (0.085, 0.052, 0.030))
        self.add("weapon", put(capsule("haft", 0.0165, 0.0155, 1.55, wd, seg=8), (0, 0, -0.78)),
                 put(blade("spearhead", 0.0, 0.17, 0.040, 0.026, 0.010, helm, tip=0.45), (0, 0, 0.77)))


class Hermit(Bandit):
    hood_colour = (0.030, 0.036, 0.050)
    gambeson_colour = (0.048, 0.050, 0.064)
    jerkin_colour = (0.040, 0.034, 0.030)

    def arm(self, iron, dl):
        robe = cloth("robe", self.gambeson_colour, scale=6)
        skirt(self, "robe_skirt", robe, waist=(0.138, 0.162), hem=(0.235, 0.260), top=0.08, length=0.80, folds=11, fold=0.022)
        wd = wood("crook", (0.070, 0.046, 0.028))
        self.add("weapon", put(capsule("stick", 0.019, 0.016, 1.45, wd, seg=8), (0, 0, -0.78)),
                 put(ellipsoid("knot", (0.036, 0.034, 0.048), wd, seg=12, rings=8), (0, 0, 0.69)))


# The four that can be played (knight, paladin, mage, archer) come with empty hands: see arms.py.
CAST = {"knight": Knight, "paladin": Paladin, "mage": Mage, "warlock": Warlock, "archer": Archer, "skeleton": Skeleton, "bandit": Bandit, "armored": ArmoredKnight, "crossbow": Crossbowman, "warlord": Warlord,
        "bonecaller": Bonecaller, "twin": Twin, "thief": Thief, "trader": Trader, "smith": Smith, "sergeant": Sergeant, "hermit": Hermit}
