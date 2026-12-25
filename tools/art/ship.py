"""
What came off the captain's ship, the chests, the traps, and the chest that is not one.  Like props.py: every builder returns
objects standing on the origin and facing the camera (towards -Y).  Whatever moves by itself has its own builder and its hinge at the origin.
"""
import math
import random

import bpy
from mathutils import Matrix, Vector

import crew
import kit
import props
from kit import V, box, capsule, ellipsoid, flat, lathe, material, obj, put, tube
from props import cylinder, iron, wood

TAU = math.tau


def tarred(name="tarred", tone=1.0, stretch=(1, 9, 9)):
    """Ship's timber: grey-brown, long under water."""
    return wood(name, (0.088 * tone, 0.066 * tone, 0.050 * tone), stretch=stretch, rough=0.82, bump=0.5, contrast=0.7)


def hemp():
    return material("hemp", (0.300, 0.232, 0.135), (0.125, 0.092, 0.050), rough=0.95, scale=30, bump=0.6, ao=0.85, ao_dist=0.05, contrast=0.6)


def pale_iron(name="pale_iron", tone=0.23):
    return material(name, (tone, tone, tone * 1.03), (tone * 0.42, tone * 0.40, tone * 0.39), metal=0.9, rough=0.42, rough2=0.62, scale=9, bump=0.22, ao=0.75,
                    wear=(0.55, 0.54, 0.52), wear_amt=0.45)


def gilt():
    return material("gilt", (0.50, 0.33, 0.105), (0.20, 0.13, 0.050), metal=1.0, rough=0.36, rough2=0.55, scale=10, bump=0.15, ao=0.8, wear=(0.85, 0.66, 0.30), wear_amt=0.45)


def ring(name, r, thick, mat, z=0.0, seg=26, sx=1.0, sy=1.0, turn=0.0):
    return tube(name, [(math.cos(a) * r * sx, math.sin(a) * r * sy, z) for a in (i / seg * TAU + turn for i in range(seg))], thick, mat, seg=7, closed=True)


def rope(pts, r, name="rope", twist=9.0):
    """Laid rope: three strands turning round one another."""
    m = hemp()
    pts = [Vector(p) for p in pts]
    long = [0.0]
    for a, b in zip(pts, pts[1:]):
        long.append(long[-1] + (b - a).length)
    n = max(8, int(long[-1] / (r * 1.6)))

    def at(d):
        for i in range(len(pts) - 1):
            if d <= long[i + 1] or i == len(pts) - 2:
                return pts[i].lerp(pts[i + 1], (d - long[i]) / max(long[i + 1] - long[i], 1e-6))
    out = []
    for k in range(3):
        line = []
        for i in range(n + 1):
            d = long[-1] * i / n
            p, q = at(d), at(min(long[-1], d + r)) - at(max(0, d - r))
            t = q.normalized() if q.length > 1e-6 else V(0, 0, 1)
            ref = V(0, 0, 1) if abs(t.z) < 0.9 else V(1, 0, 0)
            a = (ref - t * ref.dot(t)).normalized()
            b = t.cross(a)
            th = d / r / twist * TAU + k * TAU / 3
            line.append(p + (a * math.cos(th) + b * math.sin(th)) * r * 0.52)
        out.append(tube(name, line, r * 0.60, m, seg=5))
    return out


# ---------------------------------------------------------------- the ship
def helm():
    """The wheel on its pedestal, still on a piece of the poop deck."""
    deck, w = tarred("deck_board"), wood("wheel_wood", (0.150, 0.072, 0.032), stretch=(5, 5, 5), rough=0.5, rough2=0.7)
    brass, nail = gilt(), iron("nailhead", 0.09)
    out = [box("under", (1.60, 0.70, 0.10), tarred("deck_dark", 0.5), center=(0, 0, 0.05))]
    for i in range(5):
        y = -0.32 + i * 0.16
        out.append(box("deck", (1.70 + 0.05 * math.sin(i * 2.4), 0.152, 0.055), deck, bevel=0.010, center=(0.012 * math.sin(i * 5), y, 0.125)))
        for s in (-1, 1):
            out.append(put(ellipsoid("nail", (0.012, 0.012, 0.006), nail, seg=8, rings=4), (s * 0.74, y, 0.153)))
    out += [lathe("post", [(0.150, 0.15), (0.150, 0.20), (0.105, 0.25), (0.085, 0.50), (0.092, 0.78), (0.115, 0.86), (0.090, 0.92)], w, seg=12),
            put(cylinder("axle", 0.034, 0.24, brass, seg=14), (0, 0.055, 0.86), (90, 0, 0))]
    c = V(0, -0.15, 0.86)
    wheel = []
    for r, t in ((0.40, 0.034), (0.165, 0.026)):
        wheel.append(ring("rim", r, t, w, seg=40))
    wheel.append(ring("rim_brass", 0.40, 0.012, brass, z=0.030, seg=40))
    wheel += [put(ellipsoid("hub", (0.072, 0.072, 0.050), brass, seg=18, rings=10)), put(ellipsoid("hub_nut", (0.026, 0.026, 0.030), brass, seg=10, rings=6), (0, 0, 0.045))]
    for i in range(8):
        a = i / 8 * TAU + 0.18
        d = V(math.cos(a), math.sin(a), 0)
        wheel.append(tube("spoke", [d * 0.05, d * 0.20, d * 0.40, d * 0.45, d * 0.50, d * 0.56, d * 0.585], [0.018, 0.021, 0.018, 0.015, 0.023, 0.020, 0.008], w, seg=8))
    face = Matrix.Translation(c) @ Matrix.Rotation(math.radians(74), 4, "X")
    for o in wheel:
        o.matrix_basis = face @ o.matrix_basis
    return out + wheel


def anchor():
    """A bower anchor lying on its stock, with a length of its chain."""
    m, w = crew.rust(), tarred("stock_wood")
    out = []
    a0 = V(0, -0.42, 0.10)                       # the ring's end of the shank
    a1 = V(0, 0.44, 0.34)                        # where the arms meet, propped higher
    d = (a1 - a0).normalized()
    out.append(tube("shank", [a0, a0.lerp(a1, 0.5), a1], [0.046, 0.055, 0.075], m, seg=10))
    arm = []
    for i in range(19):
        a = math.radians(-66 + i * 132 / 18)
        back = 0.62 * (1 - math.cos(a))
        arm.append(a1 + V(math.sin(a) * 1.02, 0, 0) - d * back * 0.95)
    out.append(tube("arms", arm, [0.030 + 0.045 * math.sin(i / 18 * math.pi) for i in range(19)], m, seg=10))
    up = V(1, 0, 0).cross(d).normalized()        # out of the plane of the arms
    for s in (-1, 1):
        a = math.radians(58 * s)
        p = a1 + V(math.sin(a) * 1.02, 0, 0) - d * 0.62 * (1 - math.cos(a)) * 0.95
        along = (V(math.cos(a) * s, 0, 0) - d * math.sin(a) * s * 0.62).normalized()
        q = [p - along * 0.16 + up * 0.11, p - along * 0.16 - up * 0.11, p + along * 0.09 - up * 0.16, p + along * 0.26, p + along * 0.09 + up * 0.16]
        inn = along.cross(up).normalized() * s
        n = len(q)
        out.append(obj("fluke", [v + inn * 0.030 for v in q] + [v - inn * 0.022 for v in q],
                       [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)], m, smooth=False, bevel=0.010))
    s0 = a0 + d * 0.17
    stock = box("stock", (1.06, 0.12, 0.12), w, bevel=0.022)
    out.append(put(stock, s0, (12, 0, 2)))
    for x in (-0.36, -0.10, 0.10, 0.36):
        out.append(put(box("stock_hoop", (0.045, 0.137, 0.137), m, bevel=0.012), s0 + V(x, 0, 0.0004), (12, 0, 2)))
    eye = ring("ring", 0.115, 0.024, m, seg=22)
    out.append(put(eye, a0 + V(0.01, -0.075, -0.035), (24, 10, 0)))
    # The chain has been let go beside it.
    path = [V(0.07, -0.60, 0.030), V(0.20, -0.69, 0.028), V(0.40, -0.70, 0.028), V(0.60, -0.62, 0.028), V(0.78, -0.62, 0.028), V(0.93, -0.70, 0.028)]
    step = 0
    for i in range(15):
        f = i / 14 * (len(path) - 1)
        j = min(int(f), len(path) - 2)
        p, q = path[j].lerp(path[j + 1], f - j), (path[j + 1] - path[j]).normalized()
        pts = []
        for k in range(12):
            a = k / 12 * TAU
            pts.append((math.cos(a) * 0.042, math.sin(a) * 0.025, 0))
        lk = tube("link", pts, 0.0095, m, seg=6, closed=True)
        out.append(put(lk, p + V(0, 0, 0.012 * (step % 2)), (70 if step % 2 else 8, 0, math.degrees(math.atan2(q.y, q.x)))))
        step += 1
    out += [put(crew.strand([(-0.03, -0.02, 0.32), (-0.13, -0.06, 0.18), (-0.17, -0.10, 0.02)], 0.030, crew.weed())),
            put(crew.strand([(0.05, 0.12, 0.36), (0.14, 0.05, 0.20), (0.15, 0.00, 0.02)], 0.026, crew.weed()))]
    return out


def mast():
    """The foot of a broken mast, still in its hoops."""
    w, tar, hoop = tarred("mast_wood", 1.15, stretch=(8, 8, 1)), material("tar", (0.022, 0.018, 0.016), (0.008, 0.007, 0.006), rough=0.45, rough2=0.75, scale=7, bump=0.35, ao=0.6), pale_iron("mast_hoop", 0.17)
    rnd = random.Random(4)
    out = [lathe("foot", [(0.345, 0), (0.335, 0.26), (0.318, 0.40)], tar, seg=18),
           lathe("shaft", [(0.310, 0.38), (0.298, 0.9), (0.280, 1.40), (0.262, 1.60)], w, seg=18, smooth=True)]
    for z, r in ((0.42, 0.325), (1.12, 0.302), (1.24, 0.300)):
        out.append(lathe("hoop", [(r - 0.004, z), (r + 0.014, z + 0.008), (r + 0.014, z + 0.052), (r - 0.004, z + 0.060)], hoop, seg=24, cap=False))
    for i in range(26):
        # Splinters where it broke: tall on one side
        a = i / 26 * TAU
        r = rnd.uniform(0.09, 0.225)
        h = 0.16 + 0.34 * (0.5 + 0.5 * math.cos(a - 0.6)) * rnd.uniform(0.7, 1.15) + (0.10 if i % 5 == 0 else 0)
        t = rnd.uniform(0.028, 0.050)
        b = obj("splinter", [V(-t, -t * 0.6, 0), V(t, -t * 0.6, 0), V(t, t * 0.6, 0), V(-t, t * 0.6, 0), V(-t * 0.5, -t * 0.4, h * 0.75), V(t * 0.55, -t * 0.4, h * 0.6), V(t * 0.4, t * 0.4, h * 0.7), V(-t * 0.1, t * 0.1, h)],
                [(3, 2, 1, 0), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], w, smooth=False, bevel=0.004)
        out.append(put(b, (math.cos(a) * r, math.sin(a) * r, 1.52), (rnd.uniform(-5, 5), rnd.uniform(-5, 5), math.degrees(a) + 90)))
    turns, coil = 7, []
    for i in range(turns * 20 + 1):
        a = i / 20 * TAU
        coil.append((math.cos(a - 1.2) * 0.333, math.sin(a - 1.2) * 0.333, 0.66 + 0.046 * i / 20 + 0.004 * math.sin(a * 3)))
    out += rope(coil, 0.024)
    out += rope([(0.120, -0.318, 0.69), (0.20, -0.36, 0.42), (0.28, -0.40, 0.10), (0.36, -0.47, 0.028), (0.52, -0.50, 0.024), (0.60, -0.42, 0.024)], 0.022)
    return out


def ribs():
    """Three of the ship's ribs still standing out of the keel, with two strakes of her planking."""
    w, p = tarred("rib_wood", 0.95, stretch=(7, 7, 1.3)), tarred("strake", 1.1)
    nail = iron("nailhead", 0.09)
    out = [put(box("keel", (2.16, 0.24, 0.24), tarred("keel", 0.85), bevel=0.030), (0, -0.05, 0.12), (0, 0, 1.5))]
    for x, tall, lean in ((-0.80, 1.55, 0.03), (0.0, 1.95, -0.03), (0.82, 1.30, 0.05)):
        pts, rad = [], []
        for i in range(12):
            t = i / 11
            pts.append((x + lean * t + 0.015 * math.sin(t * 9 + x * 5), 0.02 + 0.34 * t ** 1.7, 0.10 + tall * t))
            rad.append(0.082 - 0.030 * t + 0.006 * math.sin(t * 17 + x))
        rad[-1] *= 0.55
        out.append(tube("rib", pts, rad, w, seg=8))
        out.append(put(box("knee", (0.19, 0.34, 0.12), w, bevel=0.025), (x, -0.06, 0.255), (0, 0, 3 * x)))
    at = lambda z: 0.02 + 0.34 * ((z - 0.10) / 1.75) ** 1.7
    for z, x0, x1, tilt in ((0.62, -1.00, 0.98, 1.0), (0.95, -0.96, 0.92, -1.2)):
        out.append(put(box("strake", (x1 - x0, 0.045, 0.21), p, bevel=0.012), ((x0 + x1) / 2, at(z) - 0.105, z), (-14, tilt, 0)))
        for x in (-0.80, 0.0, 0.82):
            for dz in (-0.05, 0.05):
                out.append(put(ellipsoid("nail", (0.013, 0.008, 0.013), nail, seg=8, rings=4), (x, at(z) - 0.133 + dz * 0.25, z + dz)))
    out.append(put(crew.strand([(0.0, 0.18, 1.55), (0.10, 0.02, 1.25), (0.09, -0.02, 0.95)], 0.028, crew.weed())))
    out.append(put(crew.strand([(-0.80, 0.02, 0.92), (-0.72, -0.10, 0.62), (-0.74, -0.12, 0.40)], 0.024, crew.weed())))
    return out


def ropecoil():
    out, pts = [], []
    for i in range(3 * 26 + 1):
        a = i / 26 * TAU
        lay = i / 26
        pts.append((math.cos(a) * (0.300 + 0.020 * math.sin(lay * 5)), math.sin(a) * (0.300 + 0.020 * math.sin(lay * 5)), 0.034 + 0.050 * lay + 0.008 * math.sin(a * 2 + lay)))
    out += rope(pts, 0.032)
    inner = [(math.cos(a) * 0.225, math.sin(a) * 0.225, 0.034 + 0.046 * a / TAU) for a in (i / 24 * TAU for i in range(2 * 24 + 1))]
    out += rope(inner, 0.032)
    out += rope([(0.300, 0.0, 0.185), (0.345, -0.13, 0.12), (0.38, -0.26, 0.034), (0.47, -0.33, 0.032), (0.50, -0.46, 0.032)], 0.031)
    return out


def cannon():
    m, w = iron("cannon_iron", 0.050), tarred("carriage", 1.0)
    band = iron("nailhead", 0.09)
    prof = [(0.0006, -0.110), (0.030, -0.106), (0.046, -0.080), (0.030, -0.052), (0.070, -0.034), (0.136, -0.010), (0.150, 0.010), (0.150, 0.045), (0.138, 0.055), (0.134, 0.34), (0.143, 0.350),
            (0.143, 0.385), (0.126, 0.395), (0.116, 0.72), (0.124, 0.730), (0.124, 0.755), (0.110, 0.765), (0.100, 1.00), (0.120, 1.050), (0.128, 1.085), (0.116, 1.115), (0.078, 1.117), (0.076, 0.92), (0.0006, 0.915)]
    barrel = lathe("barrel", prof, m, seg=26, cap=False)
    out = [put(barrel, (0.44, 0, 0.475), (0, -88, 0))]
    out += [put(cylinder("trunnion", 0.036, 0.46, m, seg=12), (0.02, 0.23, 0.455), (90, 0, 0)),
            put(cylinder("bore", 0.074, 0.004, flat("void", (0.004, 0.003, 0.003)), seg=20), (-0.555, 0, 0.510), (0, -88, 0))]
    for s in (-1, 1):
        y = s * 0.185
        cheek = [(-0.46, 0.13), (0.50, 0.13), (0.50, 0.24), (0.36, 0.245), (0.355, 0.315), (0.20, 0.320), (0.195, 0.390), (-0.10, 0.440), (-0.46, 0.440)]
        n = len(cheek)
        out.append(obj("cheek", [V(x, y - 0.042, z) for x, z in cheek] + [V(x, y + 0.042, z) for x, z in cheek],
                       [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)], w, smooth=False, bevel=0.010))
        out.append(put(box("trunnion_strap", (0.15, 0.10, 0.020), band, bevel=0.006), (0.02, y, 0.452)))
        for x in (-0.33, 0.36):
            wheel = lathe("wheel", [(0.0006, 0), (0.118, 0), (0.128, 0.012), (0.128, 0.062), (0.118, 0.074), (0.0006, 0.074)], w, seg=18, smooth=False, cap=False)
            out.append(put(wheel, (x, y + s * (0.052 if s > 0 else 0.052) + (0.074 if s < 0 else 0) * -1 + (0 if s < 0 else 0), 0.128), (-90, 0, 0)))
            out.append(put(ellipsoid("axle_pin", (0.030, 0.022, 0.030), band, seg=10, rings=6), (x, y + s * 0.130, 0.128)))
    out += [box("bed", (0.96, 0.30, 0.055), w, center=(0.02, 0, 0.165), bevel=0.010), put(box("quoin", (0.24, 0.15, 0.10), w, bevel=0.010), (0.36, 0, 0.275), (0, 6, 0))]
    out += rope([(0.50, -0.02, 0.50), (0.58, -0.13, 0.38), (0.55, -0.20, 0.20), (0.62, -0.26, 0.030), (0.76, -0.20, 0.026)], 0.018)
    return out


def lantern():
    """A lantern post: the lantern itself hangs clear, so that it can swing."""
    w, i = tarred("post_wood", 1.1, stretch=(8, 8, 1.2)), iron("lamp_iron", 0.045)
    out = [box("post", (0.115, 0.115, 1.46), w, bevel=0.014, center=(-0.20, 0, 0.75)), box("cap", (0.150, 0.150, 0.045), w, bevel=0.012, center=(-0.20, 0, 1.50)),
           put(box("arm", (0.62, 0.080, 0.085), w, bevel=0.012), (0.08, 0, 1.40), (0, -2, 0)), put(box("brace", (0.40, 0.055, 0.060), w, bevel=0.010), (-0.02, 0, 1.23), (0, -44, 0)),
           put(box("foot", (0.62, 0.105, 0.085), w, bevel=0.012), (-0.20, 0, 0.043), (0, 0, 28)), put(box("foot", (0.62, 0.105, 0.080), w, bevel=0.012), (-0.20, 0, 0.044), (0, 0, -62)),
           tube("hook", [(0.32, 0, 1.44), (0.35, 0, 1.40), (0.34, 0, 1.345), (0.305, 0, 1.335), (0.300, 0, 1.36)], 0.010, i, seg=6)]
    return out


def lamp():
    """The lantern alone, hung from the origin."""
    i = iron("lamp_iron", 0.045)
    glass = material("lamp_glass", (0.9, 0.55, 0.25), rough=0.3, ao=0, bump=0, emission=(1.0, 0.56, 0.22), emission_strength=5.0)
    out = [ring("bail", 0.034, 0.008, i, seg=14)]
    out[0].matrix_basis = Matrix.Translation((0, 0, -0.034)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    out += [lathe("roof", [(0.012, -0.060), (0.030, -0.075), (0.045, -0.100), (0.105, -0.150), (0.112, -0.162), (0.090, -0.168)], i, seg=14, cap=False),
            lathe("glass", [(0.072, -0.170), (0.084, -0.215), (0.084, -0.300), (0.070, -0.345)], glass, seg=18, cap=True),
            lathe("base", [(0.092, -0.345), (0.100, -0.355), (0.100, -0.378), (0.060, -0.392), (0.0006, -0.394)], i, seg=16, cap=False)]
    for k in range(6):
        a = k / 6 * TAU
        c, s = math.cos(a), math.sin(a)
        out.append(tube("cage", [(c * 0.086, s * 0.086, -0.160), (c * 0.098, s * 0.098, -0.215), (c * 0.098, s * 0.098, -0.300), (c * 0.088, s * 0.088, -0.352)], 0.0062, i, seg=5))
    out.append(ring("cage", 0.099, 0.0060, i, z=-0.258, seg=20))
    return out


def wreckage():
    p, rnd = [tarred(f"wreck{i}", t) for i, t in enumerate((1.0, 0.8, 1.25))], random.Random(12)
    nail = iron("nailhead", 0.09)
    out = []
    for i, (x, y, z, yaw, pitch, roll, ln, w) in enumerate(((-0.10, -0.14, 0.04, 24, 0, 0, 1.25, 0.17), (0.28, -0.28, 0.035, -21, 0, 3, 1.05, 0.15), (-0.42, 0.10, 0.045, 68, 2, 0, 0.90, 0.16), (0.20, 0.24, 0.05, 155, 1, 0, 1.30, 0.17),
                                                           (0.00, 0.02, 0.13, -33, 6, 4, 1.45, 0.16), (0.12, 0.05, 0.20, 31, -9, -5, 1.50, 0.17), (-0.22, 0.16, 0.20, 88, -13, 6, 1.10, 0.15), (0.42, 0.10, 0.17, 52, 11, 0, 1.20, 0.14), (-0.15, -0.02, 0.29, 12, 13, 5, 1.15, 0.13),
                                                           (0.52, -0.05, 0.05, 97, 0, 0, 0.62, 0.15))):
        # Broken across at one end
        t, h = 0.024, ln / 2
        cut = [rnd.uniform(-0.10, 0.02) for _ in range(5)]
        front = [(-h, -w / 2), (h + cut[0], -w / 2), (h + cut[1] - 0.05, -w / 4), (h + cut[2] + 0.05, 0), (h + cut[3] - 0.07, w / 4), (h + cut[4], w / 2), (-h, w / 2)]
        n = len(front)
        o = obj("board", [V(a, b, -t) for a, b in front] + [V(a, b, t) for a, b in front], [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(k, (k + 1) % n, (k + 1) % n + n, k + n) for k in range(n)],
                p[i % 3], smooth=False, bevel=0.005)
        M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(yaw), 4, "Z") @ Matrix.Rotation(math.radians(pitch), 4, "Y") @ Matrix.Rotation(math.radians(roll), 4, "X")
        o.matrix_basis = M
        out.append(o)
        for dy in (-w * 0.25, w * 0.25):
            q = ellipsoid("nail", (0.012, 0.012, 0.012), nail, seg=8, rings=4)
            q.matrix_basis = M @ Matrix.Translation((-h + 0.06, dy, t + 0.002))
            out.append(q)
    return out


# ---------------------------------------------------------------- the captain's gate, and the way down
def gate():
    """Four metres of ship's planking with the lock that takes the three pieces of the key."""
    mats = [tarred(f"gate{i}", t, stretch=(9, 9, 1)) for i, t in enumerate((1.05, 0.88, 1.2))]
    m, dark = iron("gate_iron", 0.075), iron("nailhead", 0.09)
    rnd = random.Random(3)
    out = []
    n = 16
    for i in range(n):
        x = -2 + (i + 0.5) * 4 / n
        h = 1.62 + rnd.uniform(-0.07, 0.07)
        out.append(box("plank", (4 / n - 0.012, 0.115 + rnd.uniform(-0.008, 0.008), h), mats[i % 3], bevel=0.014, center=(x, rnd.uniform(-0.006, 0.006), h / 2)))
    for z in (0.26, 1.36):
        for y in (-0.066, 0.066):
            out.append(box("strap", (3.98, 0.022, 0.105), m, bevel=0.007, center=(0, y, z)))
        for i in range(n):
            out.append(put(ellipsoid("rivet", (0.022, 0.014, 0.022), dark, seg=10, rings=5), (-2 + (i + 0.5) * 4 / n, -0.080, z)))
    out += lock()
    return out


def lock():
    """A bronze roundel as wide as a shield, with three beds for the pieces."""
    brass, bed = gilt(), material("lock_bed", (0.040, 0.026, 0.014), (0.018, 0.012, 0.008), metal=0.6, rough=0.7, scale=20, bump=0.3, ao=0.7)
    face = Matrix.Translation((0, -0.082, 0.81)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    out = [lathe("lock_plate", [(0.0006, 0.012), (0.330, 0.012), (0.350, 0.030), (0.385, 0.036), (0.402, 0.020), (0.405, -0.020)], brass, seg=40, cap=False), ring("lock_rim", 0.362, 0.014, brass, z=0.034, seg=44)]
    for i in range(3):
        a = math.radians(90 + i * 120)
        c = V(math.cos(a) * 0.182, math.sin(a) * 0.182, 0)
        out.append(put(lathe("lock_bed", [(0.0006, 0.0135), (0.098, 0.0135)], bed, seg=26, cap=False), c))
        out.append(put(ring("bed_rim", 0.104, 0.011, brass, z=0.015, seg=26), c))
    for i in range(12):
        a = i / 12 * TAU
        out.append(put(ellipsoid("lock_stud", (0.014, 0.014, 0.010), brass, seg=8, rings=5), (math.cos(a) * 0.384, math.sin(a) * 0.384, 0.034)))
    for o in out:
        o.matrix_basis = face @ o.matrix_basis
    return out


def hatch_frame():
    """The coaming of the hatch, and steps that go down into a cold light."""
    w, dark = tarred("coaming", 1.05), tarred("hatch_dark", 0.35)
    glow = material("below", (0.10, 0.28, 0.30), rough=1, ao=0, bump=0, emission=(0.16, 0.52, 0.55), emission_strength=1.6)
    out = [box("side", (2.16, 0.18, 0.24), w, bevel=0.022, center=(0, s * 0.99, 0.12)) for s in (-1, 1)]
    out += [box("side", (0.18, 1.80, 0.235), w, bevel=0.022, center=(s * 0.99, 0, 0.1175)) for s in (-1, 1)]
    # A well: its walls lean in, since nothing here is really below the floor. Seen from above it reads as depth.
    for i in range(7):
        t = i / 6
        out.append(box("step", (1.80 - 0.50 * t, 0.17, 0.030), w if i < 5 else dark, bevel=0.008, center=(0, 0.80 - 1.16 * t, 0.115 - 0.092 * t)))
    out.append(box("floor", (1.82, 1.82, 0.012), dark, bevel=0, center=(0, 0, 0.012)))
    out.append(box("glow", (1.22, 0.24, 0.010), glow, bevel=0, center=(0, -0.55, 0.022)))
    return out


def hatch_lid():
    """The lid, hinged at the origin along its far edge and lying towards the viewer."""
    mats, m, dark = [tarred(f"hatch{i}", t, stretch=(9, 1, 9)) for i, t in enumerate((1.1, 0.95))], pale_iron("hatch_bar", 0.20), iron("nailhead", 0.09)
    out = []
    n = 7
    for i in range(n):
        x = -0.93 + (i + 0.5) * 1.86 / n
        out.append(box("board", (1.86 / n - 0.012, 1.84, 0.060), mats[i % 2], bevel=0.010, center=(x, -0.93, 0.03)))
    for y in (-0.40, -1.46):
        out.append(box("bar", (1.70, 0.105, 0.026), m, bevel=0.007, center=(0, y, 0.071)))
        for x in (-0.72, -0.24, 0.24, 0.72):
            out.append(put(ellipsoid("rivet", (0.019, 0.019, 0.012), dark, seg=9, rings=5), (x, y, 0.086)))
        out.append(box("bar_under", (1.70, 0.10, 0.030), mats[1], bevel=0.007, center=(0, y, -0.012)))
    grip = ring("grip", 0.085, 0.015, dark, seg=20)
    out += [put(grip, (0, -0.95, 0.082), (6, 0, 0)), put(box("staple", (0.050, 0.060, 0.030), dark, bevel=0.006), (0, -0.86, 0.075))]
    return out


# ---------------------------------------------------------------- chests
CHEST_W, CHEST_D, CHEST_H, LID_H = 1.10, 0.70, 0.43, 0.285


def chest_mats(kind):
    if kind == 0:
        return (wood("chest_blue", (0.070, 0.098, 0.116), rough=0.7, bump=0.45), wood("chest_blue_in", (0.030, 0.040, 0.047)), gilt(), iron("nailhead", 0.09))
    return (wood("chest_wood", (0.205, 0.112, 0.058), rough=0.72, bump=0.45), wood("chest_wood_in", (0.080, 0.044, 0.024)), pale_iron("chest_iron"), iron("nailhead", 0.09))


def chest_box(kind=1):
    w, inner, band, nail = chest_mats(kind)
    W, D, H, t = CHEST_W, CHEST_D, CHEST_H, 0.034
    out = [box("chest_floor", (W - 0.05, D - 0.05, 0.03), inner, bevel=0, center=(0, 0, 0.050))]
    for i in range(3):
        z = 0.03 + (i + 0.5) * (H - 0.03) / 3
        h = (H - 0.03) / 3 - 0.007
        for s in (-1, 1):
            out.append(box("board", (W, t, h), w, bevel=0.007, center=(0, s * (D / 2 - t / 2), z)))
            out.append(box("board", (t, D - 2 * t - 0.004, h), w, bevel=0.007, center=(s * (W / 2 - t / 2 - 0.004), 0, z)))
    out.append(box("lining", (W - 2 * t - 0.01, D - 2 * t - 0.01, 0.002), inner, bevel=0, center=(0, 0, 0.068)))
    for x in (-W / 2 + 0.115, W / 2 - 0.115):
        for s in (-1, 1):
            out.append(box("band", (0.090, 0.014, H - 0.004), band, bevel=0.004, center=(x, s * (D / 2 + 0.005), H / 2)))
            for z in (0.08, 0.35):
                out.append(put(ellipsoid("stud", (0.013, 0.009, 0.013), nail, seg=8, rings=5), (x, s * (D / 2 + 0.014), z)))
    for sx in (-1, 1):
        for sy in (-1, 1):
            out.append(box("corner", (0.052, 0.014, H + 0.004), band, bevel=0.004, center=(sx * (W / 2 - 0.022), sy * (D / 2 + 0.004), H / 2)))
            out.append(box("corner", (0.014, 0.052, H + 0.004), band, bevel=0.004, center=(sx * (W / 2 + 0.002), sy * (D / 2 - 0.022), H / 2)))
            out.append(box("foot", (0.090, 0.090, 0.036), band, bevel=0.008, center=(sx * (W / 2 - 0.050), sy * (D / 2 - 0.050), 0.014)))
        # A drop handle on each side
        x = sx * (W / 2 + 0.010)
        out.append(tube("handle", [(x, -0.115, 0.285), (x + sx * 0.040, -0.110, 0.250), (x + sx * 0.055, -0.060, 0.225), (x + sx * 0.055, 0.060, 0.225), (x + sx * 0.040, 0.110, 0.250), (x, 0.115, 0.285)], 0.0125, band, seg=7))
        for y in (-0.115, 0.115):
            out.append(put(box("boss", (0.020, 0.060, 0.060), band, bevel=0.006), (x - sx * 0.002, y, 0.290)))
    # The lock
    y = -D / 2 - 0.022
    out += [box("lock", (0.150, 0.036, 0.170), band if kind == 0 else nail, bevel=0.010, center=(0, y, H - 0.120)), put(ellipsoid("keyhole", (0.013, 0.005, 0.013), flat("void", (0.004, 0.003, 0.003)), seg=10, rings=5), (0, y - 0.019, H - 0.110)),
            box("keyslot", (0.009, 0.004, 0.034), flat("void", (0.004, 0.003, 0.003)), bevel=0, center=(0, y - 0.0185, H - 0.130))]
    return out


def arch(a, out=0.0):
    """A point of the lid's back, by the angle from the hinge (0) over the top (90) to the front edge (180). The hinge is the origin."""
    r = CHEST_D / 2
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    return (-r + (r + out) * math.copysign(abs(c) ** 0.86, c), 0.045 + (LID_H - 0.045 + out) * s ** 0.92)


def chest_lid(kind=1):
    w, inner, band, nail = chest_mats(kind)
    W, D = CHEST_W, CHEST_D
    out = []
    n = 8
    for i in range(n):
        # One stave of the lid's back
        a0, a1 = 180 * i / n + 0.6, 180 * (i + 1) / n - 0.6
        (y0, z0), (y1, z1), (y2, z2), (y3, z3) = arch(a0), arch(a1), arch(a1, -0.030), arch(a0, -0.030)
        v = [V(s * W / 2, y, z) for s in (-1, 1) for y, z in ((y0, z0), (y1, z1), (y2, z2), (y3, z3))]
        out.append(obj("stave", v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], w, smooth=False, bevel=0.006))
    for y in (-0.018, -D + 0.018):
        out.append(box("lip", (W, 0.036, 0.050), w, bevel=0.006, center=(0, y, 0.025)))
    for s in (-1, 1):
        # The half-round ends
        rim = [arch(180 * k / 14, -0.026) for k in range(15)]
        p = [(-0.030, 0.0)] + rim + [(-D + 0.030, 0.0)]
        m = len(p)
        x = s * (W / 2 - 0.022)
        v = [V(x - 0.016, y, z) for y, z in p] + [V(x + 0.016, y, z) for y, z in p]
        out.append(obj("end", v, [tuple(range(m)), tuple(reversed(range(m, 2 * m)))] + [(k, k + m, (k + 1) % m + m, (k + 1) % m) for k in range(m)], w, smooth=False, bevel=0.004))
        edge = [arch(180 * k / 14, 0.004) for k in range(15)]
        v = [V(s * (W / 2 + dx), y, z) for k in range(15) for dx, (y, z) in ((0.006, edge[k]), (-0.034, edge[k]), (-0.034, arch(180 * k / 14, -0.012)), (0.006, arch(180 * k / 14, -0.044)))]
        f = [(k * 4 + j, k * 4 + (j + 1) % 4, k * 4 + 4 + (j + 1) % 4, k * 4 + 4 + j) for k in range(14) for j in range(4)]
        out.append(obj("end_band", v, f + [(0, 1, 2, 3), (59, 58, 57, 56)], band, smooth=False, bevel=0.003))
    for x, wide in ((-W / 2 + 0.115, 0.090), (0, 0.100), (W / 2 - 0.115, 0.090)):
        k = 18
        rows = [(arch(180 * j / k, 0.013), arch(180 * j / k, -0.004)) for j in range(k + 1)]
        rows = [((0.010, 0.0), (-0.006, 0.0))] + rows + [((-D - 0.010, 0.0), (-D + 0.006, 0.0))]
        v = [V(x + sx * wide / 2, y, z) for o_, i_ in rows for sx, (y, z) in ((-1, o_), (1, o_), (1, i_), (-1, i_))]
        f = [(j * 4 + q, j * 4 + (q + 1) % 4, j * 4 + 4 + (q + 1) % 4, j * 4 + 4 + q) for j in range(len(rows) - 1) for q in range(4)]
        L = (len(rows) - 1) * 4
        out.append(obj("band", v, f + [(0, 1, 2, 3), (L + 3, L + 2, L + 1, L)], band, smooth=False, bevel=0.003))
        for a in (28, 62, 118, 152):
            y, z = arch(a, 0.015)
            d = V(0, y - (-D / 2), z)
            o = ellipsoid("stud", (0.013, 0.013, 0.008), nail, seg=8, rings=5)
            o.matrix_basis = Matrix.Translation((x, y, z)) @ d.to_track_quat("Z", "X").to_matrix().to_4x4()
            out.append(o)
    # The hasp that comes down over the lock
    out += [box("hasp", (0.072, 0.016, 0.115), band, bevel=0.005, center=(0, -D - 0.022, -0.005)), put(ellipsoid("hasp_knob", (0.020, 0.018, 0.020), band, seg=10, rings=6), (0, -D - 0.034, 0.030))]
    if kind == 0:
        a = crew.anchor(0.27, stock=True)
        gold = gilt()
        for o in a:
            o.data.materials.clear(); o.data.materials.append(gold)
            o.matrix_basis = Matrix.Translation((0, -D - 0.034, 0.215)) @ Matrix.Rotation(math.radians(90), 4, "Z") @ o.matrix_basis
        out += a
    return out


# ---------------------------------------------------------------- traps
def spike_plate():
    m, hole = iron("trap_iron", 0.052), flat("void", (0.003, 0.003, 0.003))
    out = [box("plate", (0.96, 0.96, 0.030), m, bevel=0.008, center=(0, 0, 0.012))]
    for i in range(4):
        for j in range(4):
            x, y = -0.345 + i * 0.23, -0.345 + j * 0.23
            out.append(put(cylinder("hole", 0.044, 0.002, hole, seg=14), (x, y, 0.0275)))
            out.append(put(ring("hole_rim", 0.047, 0.0065, m, seg=16), (x, y, 0.028)))
    for sx in (-1, 1):
        for sy in (-1, 1):
            out.append(put(ellipsoid("bolt", (0.022, 0.022, 0.010), pale_iron("trap_bolt", 0.14), seg=6, rings=4), (sx * 0.448, sy * 0.448, 0.028)))
    return out


def spikes():
    """Sixteen spikes as they stand when out. The machine keeps them below the floor until then."""
    m = pale_iron("spike_iron", 0.16)
    rnd = random.Random(6)
    out = []
    for i in range(4):
        for j in range(4):
            x, y = -0.345 + i * 0.23, -0.345 + j * 0.23
            h = 0.60 + rnd.uniform(-0.03, 0.03)
            out.append(put(lathe("spike", [(0.034, -0.10), (0.034, 0.10), (0.029, 0.30), (0.017, h - 0.08), (0.0006, h)], m, seg=8, cap=False), (x, y, 0), (rnd.uniform(-1.5, 1.5), rnd.uniform(-1.5, 1.5), 0)))
    return out


def pendulum():
    """The great blade: hung from the origin, it swings across X."""
    m, edge = iron("blade_iron", 0.060), pale_iron("blade_edge", 0.36)
    out = [tube("rod", [(0, 0, 0.05), (0, 0, -1.0), (0, 0, -1.74)], [0.034, 0.036, 0.040], m, seg=10), box("socket", (0.20, 0.13, 0.20), m, bevel=0.018, center=(0, 0, -1.78)),
           put(ring("eye", 0.060, 0.020, m, seg=18), (0, 0, 0.0), (90, 0, 0))]
    # A half moon: thick at the back, thin along the curve
    n, R, top = 26, 0.66, -1.86
    back, low = [], []
    for i in range(n + 1):
        a = math.pi * (i / n)
        x = -math.cos(a) * R
        back.append((x, top - 0.030 * (1 - abs(x) / R)))
        low.append((x * 1.0, top - 0.030 - math.sin(a) ** 0.9 * 0.42))
    def moon(name, f0, f1, t0, t1, mat):
        v, f = [], []
        for i in range(n + 1):
            (x0, z0), (x1, z1) = back[i], low[i]
            p, q = (x0 + (x1 - x0) * f0, z0 + (z1 - z0) * f0), (x0 + (x1 - x0) * f1, z0 + (z1 - z0) * f1)
            v += [V(p[0], -t0, p[1]), V(p[0], t0, p[1]), V(q[0], t1, q[1]), V(q[0], -t1, q[1])]
        for i in range(n):
            for k in range(4):
                f.append((i * 4 + k, i * 4 + 4 + k, i * 4 + 4 + (k + 1) % 4, i * 4 + (k + 1) % 4))
        f += [(3, 2, 1, 0), (n * 4, n * 4 + 1, n * 4 + 2, n * 4 + 3)]
        return obj(name, v, f, mat, smooth=False)
    out += [moon("moon", 0.0, 0.72, 0.026, 0.020, m), moon("moon_edge", 0.72, 1.0, 0.020, 0.0015, edge)]
    for s in (-1, 1):
        out.append(put(ellipsoid("rivet", (0.022, 0.012, 0.022), edge, seg=9, rings=5), (0.055 * s, -0.068, -1.78)))
    return out


# ---------------------------------------------------------------- the chest that bites
class Mimic:
    """A figure of its own: a box, a lid, a tongue of three pieces and four legs. The browser poses it; here it only stands to be measured and painted."""
    BONES = ("body", "lid", "t0", "t1", "t2", "u0", "u1", "u2", "u3", "l0", "l1", "l2", "l3")
    HIPS = ((0.50, -0.24, 0.10), (-0.50, -0.24, 0.10), (0.50, 0.24, 0.10), (-0.50, 0.24, 0.10))
    UPPER, LOWER = 0.27, 0.40

    def __init__(self):
        self.col = bpy.data.collections.new("mimic")
        bpy.context.scene.collection.children.link(self.col)
        self.bones, self.M = {}, {}
        for b in self.BONES:
            e = bpy.data.objects.new("mimic_" + b, None)
            self.col.objects.link(e)
            self.bones[b], self.M[b] = e, Matrix()
        skin = material("mimic_skin", (0.165, 0.078, 0.086), (0.070, 0.032, 0.042), rough=0.42, rough2=0.62, scale=9, bump=0.4, ao=0.75, ao_dist=0.06)
        flesh = material("mimic_flesh", (0.190, 0.026, 0.024), (0.080, 0.010, 0.011), rough=0.22, rough2=0.42, scale=11, bump=0.6, ao=0.7, ao_dist=0.07)
        tongue = material("mimic_tongue", (0.260, 0.036, 0.042), (0.130, 0.015, 0.021), rough=0.20, rough2=0.38, scale=15, bump=0.45, ao=0.5)
        ivory = material("mimic_teeth", (0.560, 0.500, 0.360), (0.270, 0.200, 0.110), rough=0.35, scale=16, bump=0.15, ao=0.7, ao_dist=0.04)
        eye = material("mimic_eye", (0.9, 0.7, 0.35), rough=0.3, ao=0, bump=0, emission=(1.0, 0.72, 0.30), emission_strength=4.0)
        W, D, H = CHEST_W, CHEST_D, CHEST_H
        rnd = random.Random(2)
        self.add("body", *chest_box(1), box("maw", (W - 0.080, D - 0.080, 0.02), flesh, bevel=0, center=(0, 0, H - 0.120)))
        for i in range(34):
            self.add("body", put(ellipsoid("lump", (rnd.uniform(0.03, 0.075), rnd.uniform(0.03, 0.065), 0.022), flesh, seg=9, rings=5), (rnd.uniform(-0.44, 0.44), rnd.uniform(-0.26, 0.26), H - 0.112)))
        for s in (-1, 1):
            self.add("body", tube("gum", [(-W / 2 + 0.055, s * (D / 2 - 0.055), H - 0.018), (0, s * (D / 2 - 0.058), H - 0.012), (W / 2 - 0.055, s * (D / 2 - 0.055), H - 0.018)], 0.024, flesh, seg=7),
                     tube("gum", [(s * (W / 2 - 0.058), -D / 2 + 0.055, H - 0.018), (s * (W / 2 - 0.058), D / 2 - 0.055, H - 0.018)], 0.024, flesh, seg=7))
        fang = lambda h, r: lathe("tooth", [(r, -0.020), (r * 0.92, h * 0.25), (r * 0.60, h * 0.65), (0.0006, h)], ivory, seg=7, cap=False)
        for i in range(12):
            x = -0.455 + i * 0.91 / 11
            self.add("body", put(fang(rnd.uniform(0.070, 0.125), rnd.uniform(0.017, 0.025)), (x + rnd.uniform(-0.012, 0.012), -D / 2 + 0.055, H - 0.010), (rnd.uniform(-4, 14), rnd.uniform(-12, 12), 0)))
            self.add("lid", put(fang(rnd.uniform(0.075, 0.135), rnd.uniform(0.017, 0.026)), (x + 0.038 + rnd.uniform(-0.012, 0.012), -D + 0.055, 0.026), (180 + rnd.uniform(-12, 6), rnd.uniform(-12, 12), 0)))
        for s in (-1, 1):
            for i in range(5):
                y = -0.21 + i * 0.105
                self.add("body", put(fang(rnd.uniform(0.045, 0.080), 0.016), (s * (W / 2 - 0.055), y, H - 0.010), (0, -s * 6, 0)))
                self.add("lid", put(fang(rnd.uniform(0.045, 0.080), 0.016), (s * (W / 2 - 0.055), y - D / 2 + 0.05, 0.026), (180, -s * 6, 0)))
        roof = [arch(180 * k / 12, -0.060) for k in range(13)]
        v = [V(x, y, z) for x in (-W / 2 + 0.050, W / 2 - 0.050) for y, z in roof]
        self.add("lid", *chest_lid(1), obj("palate", v, [(k, k + 13, k + 14, k + 1) for k in range(12)], flesh))
        for s in (-1, 1):
            y, z = arch(140, -0.085)
            self.add("lid", put(ellipsoid("eye", (0.044, 0.036, 0.040), eye, seg=16, rings=10), (s * 0.175, y, z)), put(ellipsoid("lid_flesh", (0.066, 0.046, 0.058), flesh, seg=14, rings=8), (s * 0.175, y + 0.022, z + 0.012)))
        # The tongue, z running along it
        for b, r0, r1, ln in (("t0", 0.082, 0.078, 0.22), ("t1", 0.078, 0.064, 0.22), ("t2", 0.064, 0.030, 0.25)):
            self.add(b, capsule("tongue", r0, r1, ln, tongue, seg=14, sx=0.45, sy=1.0))
            self.add(b, tube("groove", [(-r0 * 0.43, 0, 0.0), (-(r0 + r1) / 2 * 0.45, 0, ln / 2), (-r1 * 0.43, 0, ln)], 0.008, flesh, seg=5))
        for i in range(4):
            self.add(f"u{i}", capsule("leg", 0.058, 0.046, self.UPPER, skin, seg=12, bulge=0.012), ellipsoid("haunch", (0.072, 0.070, 0.066), skin, seg=14, rings=9))
            self.add(f"l{i}", ellipsoid("knee", (0.052, 0.050, 0.054), skin, seg=12, rings=8), capsule("leg", 0.045, 0.034, self.LOWER - 0.045, skin, seg=12, bulge=0.008),
                     put(ellipsoid("pad", (0.056, 0.050, 0.030), skin, seg=12, rings=7), (0.012, 0, self.LOWER - 0.030)))
            for k in range(4):
                a = math.radians(-54 + k * 36)
                d = V(math.cos(a), math.sin(a), 0)
                self.add(f"l{i}", tube("claw", [V(0.012, 0, self.LOWER - 0.036) + d * 0.030, V(0.012, 0, self.LOWER - 0.030) + d * 0.078, V(0.012, 0, self.LOWER - 0.004) + d * 0.112], [0.017, 0.014, 0.002], ivory, seg=6))
        self.pose()

    def add(self, bone, *objs):
        for o in objs:
            for c in list(o.users_collection):
                c.objects.unlink(o)
            self.col.objects.link(o)
            o.parent = self.bones[bone]
        return objs

    def pose(self, **_):
        """Spread well apart, so that no piece darkens another for good."""
        lift = 0.30
        body = Matrix.Translation((0, 0, lift))
        self.M["body"] = body
        self.M["lid"] = body @ Matrix.Translation((0, CHEST_D / 2, CHEST_H)) @ Matrix.Rotation(math.radians(-52), 4, "X")
        at = body @ Matrix.Translation((0, -CHEST_D / 2 - 0.12, CHEST_H + 0.12)) @ Matrix.Rotation(math.radians(90), 4, "X") @ Matrix.Rotation(math.radians(90), 4, "Z")
        for i, ln in enumerate((0.22, 0.22, 0.25)):
            self.M[f"t{i}"] = at.copy()
            at = at @ Matrix.Translation((0, 0, ln))
        for i, h in enumerate(self.HIPS):
            s = 1 if h[0] > 0 else -1
            hip = body @ Vector(h)
            knee = hip + V(s * 0.245, math.copysign(0.05, h[1]), 0.10)
            foot = knee + V(s * 0.05, 0, -0.395)
            self.M[f"u{i}"] = kit.basis(hip, knee - hip, V(0, 0, 1))
            self.M[f"l{i}"] = kit.basis(knee, foot - knee, V(s, 0, 0))
        for b, e in self.bones.items():
            e.matrix_basis = self.M[b]


# What stands about, by the names the game gives it
PROPS = dict(anchor=anchor, cannon=cannon, helm=helm, lantern=lantern, mast=mast, ribs=ribs, ropecoil=ropecoil, wreckage=wreckage)
