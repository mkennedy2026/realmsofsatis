"""
Furniture, ruins and trees.  Every builder returns a list of objects standing on
the origin, facing the camera (towards -Y).
"""
import math
import random

from mathutils import Vector

import kit
from kit import V, box, capsule, ellipsoid, lathe, material, obj, put, tube


def stone(name="stone", tone=0.17, warm=1.0, moss=False, **kw):
    c = (tone * 1.02 * warm, tone * 0.96, tone * 0.86 / warm)
    opts = dict(scale=5, bump=0.55, bump_scale=18, rough=0.88, ao=0.75, ao_dist=0.18, contrast=0.6,
                wear=(tone * 2.0, tone * 1.85, tone * 1.6), wear_amt=0.35)
    opts.update(kw)
    return material(name, c, tuple(v * 0.45 for v in c), **opts)


def wood(name="wood", base=(0.115, 0.062, 0.028), stretch=(1, 9, 9), **kw):
    opts = dict(scale=4, bump=0.35, bump_scale=14, rough=0.75, ao=0.8, ao_dist=0.12, contrast=0.75, stretch=stretch)
    opts.update(kw)
    return material(name, base, tuple(v * 0.45 for v in base), **opts)


def iron(name="iron", tone=0.07):
    return material(name, (tone, tone, tone * 1.04), (tone * 0.45, tone * 0.35, tone * 0.3), metal=0.8,
                    rough=0.55, rough2=0.35, scale=9, bump=0.2, ao=0.7, wear=(0.28, 0.27, 0.26), wear_amt=0.5)


def red_cloth(name="redcloth"):
    return material(name, (0.150, 0.010, 0.008), (0.055, 0.004, 0.004), rough=0.92, scale=3.5, bump=0.25,
                    bump_scale=60, ao=0.6, ao_dist=0.12, sheen=0.3)


def rubble_stone(r, size, mat, center, seed):
    """One irregular block: a box with jittered corners."""
    rnd = random.Random(seed)
    sx, sy, sz = size
    verts = []
    for z in (-1, 1):
        for y in (-1, 1):
            for x in (-1, 1):
                verts.append(V(x * sx / 2 * rnd.uniform(0.65, 1.1), y * sy / 2 * rnd.uniform(0.65, 1.1),
                               z * sz / 2 * rnd.uniform(0.7, 1.1)))
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    o = obj("rub", verts, faces, mat, smooth=False, bevel=min(size) * 0.18, bevel_seg=2)
    o.location = center
    o.rotation_euler = (rnd.uniform(-0.35, 0.35) * r, rnd.uniform(-0.35, 0.35) * r, rnd.uniform(0, math.tau))
    return o


def cylinder(name, r, h, mat, z=0.0, seg=18, center=(0, 0)):
    o = lathe(name, [(r, 0), (r, h)], mat, seg=seg, smooth=False)
    o.location = (center[0], center[1], z)
    return o


# ---------------------------------------------------------------- architecture
def pillar():
    s = stone("pillarstone", 0.19)
    out = [box("base", (0.98, 0.98, 0.2), s, bevel=0.035, center=(0, 0, 0.1)),
           box("plinth", (0.8, 0.8, 0.12), s, bevel=0.03, center=(0, 0, 0.25))]
    prof = [(0.33, 0.3), (0.315, 0.82), (0.29, 0.835), (0.315, 0.85), (0.305, 1.4), (0.28, 1.415),
            (0.305, 1.43), (0.295, 1.95)]
    shaft = lathe("shaft", prof, s, seg=8, smooth=False)
    shaft.rotation_euler = (0, 0, math.radians(22.5))
    out.append(shaft)
    cap = lathe("capital", [(0.30, 1.95), (0.34, 2.02), (0.43, 2.14)], s, seg=8, smooth=False)
    cap.rotation_euler = (0, 0, math.radians(22.5))
    out.append(cap)
    out.append(box("abacus", (0.9, 0.9, 0.16), s, bevel=0.03, center=(0, 0, 2.21)))
    return out


def rubble(variant=0):
    rnd = random.Random(40 + variant)
    s = stone("rubblestone", 0.16)
    out = []
    for i in range(16):
        a, d = rnd.uniform(0, math.tau), rnd.uniform(0, 0.62) ** 0.8
        sz = rnd.uniform(0.08, 0.3) * (1.1 - d)
        out.append(rubble_stone(1, (sz * 1.4, sz, sz * 0.8), s, (math.cos(a) * d, math.sin(a) * d * 0.8, sz * 0.3), i + variant * 30))
    for i in range(30):
        a, d = rnd.uniform(0, math.tau), rnd.uniform(0.1, 0.85)
        sz = rnd.uniform(0.02, 0.06)
        out.append(rubble_stone(1, (sz, sz, sz), s, (math.cos(a) * d, math.sin(a) * d * 0.8, sz * 0.3), i + 100))
    return out


def rock(variant=0):
    rnd = random.Random(60 + variant)
    s = stone("rock", 0.13, warm=0.95, wear_amt=0.2)
    moss = material("moss", (0.028, 0.040, 0.012), (0.012, 0.018, 0.006), rough=1, scale=14, bump=0.6, ao=0.5)
    out = []
    for k, (r, c) in enumerate((((0.62, 0.52, 0.46), (0, 0, 0.2)), ((0.34, 0.3, 0.26), (0.45, -0.2, 0.08)),
                                ((0.24, 0.24, 0.18), (-0.5, -0.15, 0.04)))):
        o = ellipsoid("rk", r, s, seg=11, rings=7)
        me = o.data
        for v in me.vertices:
            v.co *= 1 + rnd.uniform(-0.2, 0.16)
        for p in me.polygons:
            p.use_smooth = False
        put(o, c, (rnd.uniform(-8, 8), rnd.uniform(-8, 8), rnd.uniform(0, 360)))
        out.append(o)
    for i in range(14):
        a = rnd.uniform(0, math.tau)
        d = rnd.uniform(0, 0.45)
        z = 0.2 + 0.45 * math.sqrt(max(0, 1 - (d / 0.6) ** 2))
        m = ellipsoid("ms", (rnd.uniform(0.05, 0.13), rnd.uniform(0.05, 0.11), 0.028), moss, seg=8, rings=4)
        m.location = (math.cos(a) * d, math.sin(a) * d * 0.8, z - 0.03)
        out.append(m)
    return out


# ---------------------------------------------------------------- furniture
def barrel(variant=0):
    w = wood("barrelwood", (0.125, 0.066, 0.028) if variant == 0 else (0.095, 0.060, 0.034), stretch=(7, 7, 1))
    hoop = iron("hoop", 0.06)
    prof = [(0.27 + 0.075 * math.sin(math.pi * i / 10), 0.94 * i / 10) for i in range(11)]
    out = [lathe("body", prof, w, seg=22)]
    for z in (0.09, 0.27, 0.69, 0.86):
        r = 0.27 + 0.075 * math.sin(math.pi * z / 0.94) + 0.008
        pts = [(math.cos(a) * r, math.sin(a) * r, z) for a in (i / 24 * math.tau for i in range(24))]
        out.append(tube("hoop", pts, 0.017, hoop, seg=6, closed=True))
    for i in range(22):
        a = i / 22 * math.tau
        pts = [(math.cos(a) * (p[0] + 0.001), math.sin(a) * (p[0] + 0.001), p[1]) for p in prof]
        out.append(tube("seam", pts, 0.0045, material("seam", (0.012, 0.008, 0.005), rough=1, ao=0, bump=0), seg=4))
    top = wood("lid", (0.14, 0.08, 0.036), stretch=(1, 8, 8))
    if variant == 0:
        out.append(cylinder("lid", 0.255, 0.012, top, z=0.93))
        out.append(box("batten", (0.44, 0.07, 0.02), w, center=(0, 0, 0.95)))
    else:
        out.append(cylinder("dark", 0.25, 0.006, material("void", (0.006, 0.004, 0.003), rough=1, ao=0, bump=0), z=0.944))
    return out


def crate(variant=0):
    w = wood("cratewood", (0.135, 0.078, 0.034))
    f = wood("crateframe", (0.095, 0.052, 0.024), stretch=(6, 6, 1))
    nail = iron("nail", 0.05)

    def one(size, at, yaw, seed):
        h = size / 2
        parts = [box("body", (size - 0.05,) * 3, w, bevel=0.008)]
        t = size * 0.13
        for a in (-1, 1):
            for b in (-1, 1):
                parts.append(box("ex", (size, t, t), f, bevel=0.007, center=(0, a * (h - t / 2), b * (h - t / 2))))
                parts.append(box("ey", (t, size, t), f, bevel=0.007, center=(a * (h - t / 2), 0, b * (h - t / 2))))
                parts.append(box("ez", (t, t, size), f, bevel=0.007, center=(a * (h - t / 2), b * (h - t / 2), 0)))
        diag = box("diag", (size * 1.2, t * 0.6, t * 0.8), f, bevel=0.005)
        put(diag, (0, -h + t * 0.15, 0), (0, -45, 0))
        parts.append(diag)
        for i in range(1, 4):
            parts.append(box("gap", (size - 0.04, 0.008, 0.006), nail, center=(0, -h + size * i / 4, h - 0.022)))
        for p in parts:
            c, s_ = math.cos(yaw), math.sin(yaw)
            x, y, z = p.location
            p.location = (at[0] + x * c - y * s_, at[1] + x * s_ + y * c, at[2] + z + h)
            p.rotation_euler.z += yaw
        return parts

    if variant == 0:
        return one(0.74, (0, 0, 0), 0.1, 1)
    return one(0.7, (-0.05, 0.02, 0), -0.14, 2) + one(0.42, (0.06, -0.02, 0.7), 0.42, 3)


def mug(at, tipped=False):
    pewter = material("pewter", (0.16, 0.15, 0.14), metal=0.85, rough=0.45, ao=0.6)
    o = lathe("mug", [(0.045, 0), (0.05, 0.11), (0.042, 0.115), (0.04, 0.03)], pewter, seg=12, cap=False)
    o.location = at
    if tipped:
        o.rotation_euler = (math.radians(92), 0, math.radians(35))
        o.location = (at[0], at[1], at[2] + 0.045)
    return o


def table(variant=0):
    top = wood("tabletop", (0.125, 0.069, 0.031))
    leg = wood("tableleg", (0.08, 0.045, 0.022), stretch=(6, 6, 1))
    out = []
    for i in range(4):
        out.append(box("plank", (1.66, 0.215, 0.075), top, bevel=0.012, center=(0, -0.33 + i * 0.22, 0.76)))
    for x in (-0.66, 0.66):
        for y in (-0.3, 0.3):
            out.append(box("leg", (0.11, 0.11, 0.72), leg, bevel=0.012, center=(x, y, 0.36)))
        out.append(box("stretch", (0.08, 0.6, 0.08), leg, bevel=0.01, center=(x, 0, 0.2)))
    out.append(box("spar", (1.32, 0.07, 0.07), leg, bevel=0.01, center=(0, 0, 0.2)))
    bread = material("bread", (0.20, 0.10, 0.03), (0.08, 0.035, 0.012), rough=0.85, scale=20, bump=0.5)
    wax = material("wax", (0.45, 0.38, 0.26), rough=0.6, ao=0.4)
    plate = material("plate", (0.09, 0.05, 0.028), rough=0.6, ao=0.5)
    if variant == 0:
        out += [mug((-0.55, -0.15, 0.8)), mug((0.35, 0.2, 0.8)), mug((0.62, -0.18, 0.8), tipped=True)]
        for x, y in ((-0.25, 0.05), (0.2, -0.17)):
            out.append(put(lathe("plate", [(0.13, 0), (0.15, 0.022), (0.12, 0.012)], plate, seg=16), (x, y, 0.8)))
        out.append(put(ellipsoid("loaf", (0.13, 0.085, 0.06), bread), (-0.25, 0.05, 0.855), (0, 0, 30)))
        out.append(cylinder("candle", 0.028, 0.13, wax, z=0.8, center=(0.02, 0.18)))
    else:
        parch = material("parchment", (0.38, 0.29, 0.16), (0.2, 0.14, 0.07), rough=0.95, scale=6, bump=0.1, ao=0.2)
        out.append(put(box("map", (0.6, 0.45, 0.006), parch, bevel=0), (-0.2, 0.02, 0.805), (0, 0, -12)))
        out += [mug((0.45, 0.12, 0.8)), mug((0.6, -0.1, 0.8))]
        steel = iron("blade", 0.2)
        out.append(put(box("knife", (0.3, 0.035, 0.012), steel, bevel=0.004), (0.2, -0.2, 0.81), (0, 0, 24)))
        out.append(cylinder("candle", 0.03, 0.08, wax, z=0.8, center=(-0.65, -0.2)))
    return out


def bench():
    top = wood("benchtop", (0.11, 0.062, 0.028))
    out = [box("seat", (1.36, 0.3, 0.075), top, bevel=0.014, center=(0, 0, 0.46))]
    for x in (-0.52, 0.52):
        out.append(box("leg", (0.09, 0.26, 0.43), top, bevel=0.01, center=(x, 0, 0.215)))
    return out


def sarcophagus(variant=0):
    s = stone("tombstone", 0.20, warm=0.97)
    dark = stone("tombdark", 0.11)
    fig = stone("effigy", 0.24, warm=0.98, wear_amt=0.5)
    out = [box("foot", (2.12, 1.08, 0.12), dark, bevel=0.025, center=(0, 0, 0.06)),
           box("body", (1.94, 0.9, 0.46), s, bevel=0.02, center=(0, 0, 0.35))]
    for x in (-0.62, 0.0, 0.62):
        out.append(box("panel", (0.46, 0.03, 0.3), dark, bevel=0.012, center=(x, -0.455, 0.35)))
        out.append(box("cross_v", (0.05, 0.02, 0.22), s, bevel=0.006, center=(x, -0.475, 0.35)))
        out.append(box("cross_h", (0.16, 0.02, 0.05), s, bevel=0.006, center=(x, -0.475, 0.39)))
    shift = 0.0 if variant == 0 else 0.3
    yaw = 0.0 if variant == 0 else 0.13
    lid = [box("lid", (2.08, 1.04, 0.13), s, bevel=0.035, center=(0, 0, 0))]
    lid[0].location = (0, 0, 0)
    body = capsule("torso", 0.19, 0.13, 0.9, fig, sy=1.3)
    put(body, (-0.42, 0, 0.09), (0, 90, 0))
    head = ellipsoid("head", (0.14, 0.13, 0.11), fig)
    head.location = (-0.66, 0, 0.13)
    pillow = box("pillow", (0.3, 0.46, 0.07), fig, bevel=0.025, center=(0, 0, 0))
    pillow.location = (-0.68, 0, 0.08)
    blade = box("sword", (0.85, 0.055, 0.03), dark, bevel=0.008, center=(0, 0, 0))
    blade.location = (0.2, 0, 0.25)
    guard = box("guard", (0.05, 0.3, 0.03), dark, bevel=0.008, center=(0, 0, 0))
    guard.location = (-0.24, 0, 0.25)
    feet = [put(ellipsoid("ft", (0.08, 0.07, 0.11), fig), (0.66, y, 0.14)) for y in (-0.09, 0.09)]
    lid += [body, head, pillow, blade, guard] + feet
    for o in lid:
        x, y, z = o.location
        c, sn = math.cos(yaw), math.sin(yaw)
        o.location = (x * c - y * sn + shift * 0.3, x * sn + y * c + shift * 0.55, z + 0.645)
        o.rotation_euler.z += yaw
    if variant:
        out.append(box("hollow", (1.75, 0.72, 0.02), material("void", (0.004, 0.003, 0.002), rough=1, ao=0, bump=0), bevel=0, center=(0, 0, 0.585)))
    return out + lid


def throne():
    s = stone("thronestone", 0.14)
    w = wood("thronewood", (0.07, 0.035, 0.018), stretch=(6, 6, 1))
    cloth = red_cloth()
    gold = material("brass", (0.26, 0.17, 0.05), metal=0.85, rough=0.42, ao=0.7)
    out = [box("dais1", (2.2, 1.5, 0.12), s, bevel=0.02, center=(0, 0, 0.06)),
           box("dais2", (1.7, 1.1, 0.12), s, bevel=0.02, center=(0, 0.1, 0.18))]
    out.append(box("carpet", (0.62, 1.3, 0.015), cloth, bevel=0, center=(0, -0.1, 0.248)))
    out.append(box("seatbox", (0.84, 0.62, 0.42), w, bevel=0.03, center=(0, 0.22, 0.45)))
    out.append(box("cushion", (0.66, 0.5, 0.09), cloth, bevel=0.035, bevel_seg=3, center=(0, 0.18, 0.69)))
    for x in (-0.47, 0.47):
        out.append(box("arm", (0.13, 0.66, 0.11), w, bevel=0.025, center=(x, 0.2, 0.93)))
        out.append(box("armpost", (0.12, 0.12, 0.64), w, bevel=0.02, center=(x, -0.08, 0.6)))
        out.append(put(ellipsoid("knob", (0.07, 0.07, 0.07), gold), (x, -0.11, 1.01)))
        out.append(box("backpost", (0.14, 0.14, 1.55), w, bevel=0.02, center=(x, 0.52, 1.0)))
        tip = lathe("spike", [(0.085, 0), (0.001, 0.24)], gold, seg=4, smooth=False)
        tip.location = (x, 0.52, 1.77)
        out.append(tip)
    out.append(box("back", (0.84, 0.09, 1.25), w, bevel=0.02, center=(0, 0.54, 1.1)))
    out.append(box("backcloth", (0.56, 0.03, 0.92), cloth, bevel=0.008, center=(0, 0.48, 1.18)))
    gable = obj("gable", [V(-0.42, 0.5, 1.72), V(0.42, 0.5, 1.72), V(0, 0.5, 2.18), V(-0.42, 0.58, 1.72),
                          V(0.42, 0.58, 1.72), V(0, 0.58, 2.18)],
                [(0, 1, 2), (3, 5, 4), (0, 2, 5, 3), (1, 4, 5, 2), (0, 3, 4, 1)], w, smooth=False, bevel=0.015)
    out.append(gable)
    out.append(put(ellipsoid("boss", (0.09, 0.03, 0.09), gold), (0, 0.48, 1.86)))
    return out


def weaponrack():
    w = wood("rackwood", (0.10, 0.056, 0.026), stretch=(6, 6, 1))
    steel = iron("rackiron", 0.16)
    out = []
    for x in (-0.68, 0.68):
        out.append(box("post", (0.11, 0.11, 1.15), w, bevel=0.014, center=(x, 0, 0.575)))
        out.append(box("foot", (0.14, 0.5, 0.09), w, bevel=0.014, center=(x, 0, 0.045)))
    for z in (0.3, 0.98):
        out.append(box("rail", (1.48, 0.07, 0.09), w, bevel=0.012, center=(0, 0, z)))
    for i, x in enumerate((-0.46, -0.22)):
        out.append(tube("shaft", [(x, -0.2, 0.02), (x + 0.04, -0.03, 1.62 + i * 0.08)], 0.02, w, seg=7))
        tip = lathe("tip", [(0.03, 0), (0.052, 0.07), (0.001, 0.27)], steel, seg=4, smooth=False)
        put(tip, (x + 0.04, -0.03, 1.6 + i * 0.08), (-5, 0, 0))
        out.append(tip)
    out.append(tube("axehaft", [(0.14, -0.22, 0.03), (0.16, -0.05, 1.2)], 0.024, w, seg=7))
    head = obj("axehead", [V(0.16, -0.05, 1.0), V(0.42, -0.07, 0.9), V(0.45, -0.07, 1.25), V(0.16, -0.05, 1.18)],
               [(0, 1, 2, 3)], steel, smooth=False, solidify=0.035)
    out.append(head)
    blade = box("swordblade", (0.065, 0.02, 0.8), steel, bevel=0.006, center=(0, 0, 0))
    put(blade, (0.5, -0.16, 0.55), (-8, 0, 0))
    out.append(blade)
    out.append(put(box("swordguard", (0.24, 0.04, 0.04), steel, bevel=0.008), (0.5, -0.11, 0.96), (-8, 0, 0)))
    out.append(put(cylinder("grip", 0.022, 0.18, wood("grip", (0.04, 0.02, 0.012))), (0.5, -0.11, 0.97), (-8, 0, 0)))
    shield = lathe("shield", [(0.001, 0.07), (0.16, 0.045), (0.31, 0.0)], red_cloth("shieldred"), seg=20)
    put(shield, (-0.02, -0.28, 0.31), (80, 0, 0))
    out.append(shield)
    boss = ellipsoid("boss", (0.075, 0.05, 0.075), steel)
    boss.location = (-0.02, -0.35, 0.325)
    out.append(boss)
    rim = [(-0.02 + math.cos(a) * 0.31, -0.28 + math.sin(a) * 0.31 * 0.17, 0.31 + math.sin(a) * 0.31 * 0.985)
           for a in (i / 28 * math.tau for i in range(28))]
    out.append(tube("rim", rim, 0.022, steel, seg=6, closed=True))
    return out


def brazier():
    i = iron("braz", 0.055)
    coal = material("coal", (0.01, 0.008, 0.007), rough=1, scale=30, bump=0.8, ao=0.4)
    ember = material("ember", (0.3, 0.05, 0.005), rough=1, ao=0, bump=0, emission=(1.0, 0.25, 0.02), emission_strength=7)
    out = []
    for k in range(3):
        a = math.tau * k / 3 + math.pi / 2
        out.append(tube("leg", [(math.cos(a) * 0.34, math.sin(a) * 0.34, 0.0), (math.cos(a) * 0.14, math.sin(a) * 0.14, 0.45),
                                (math.cos(a) * 0.24, math.sin(a) * 0.24, 0.78)], 0.026, i, seg=7))
    out.append(lathe("bowl", [(0.06, 0.66), (0.24, 0.72), (0.34, 0.9), (0.365, 0.92), (0.33, 0.93), (0.22, 0.8)], i, seg=18, cap=False))
    ring = [(math.cos(a) * 0.15, math.sin(a) * 0.15, 0.42) for a in (k / 16 * math.tau for k in range(16))]
    out.append(tube("ring", ring, 0.018, i, seg=6, closed=True))
    rnd = random.Random(3)
    for k in range(34):
        a, d = rnd.uniform(0, math.tau), math.sqrt(rnd.random()) * 0.26
        m = ember if rnd.random() < 0.32 and d < 0.18 else coal
        o = ellipsoid("c", (0.05, 0.045, 0.035), m, seg=7, rings=4)
        o.location = (math.cos(a) * d, math.sin(a) * d, 0.855 + rnd.uniform(0, 0.05) * (1 - d * 3))
        out.append(o)
    return out


def campfire():
    s = stone("firestone", 0.13)
    w = wood("log", (0.05, 0.028, 0.016), stretch=(8, 8, 1), bump=0.7)
    ash = material("ash", (0.09, 0.085, 0.08), (0.02, 0.018, 0.016), rough=1, scale=14, bump=0.6, ao=0.3)
    ember = material("ember", (0.3, 0.05, 0.005), rough=1, ao=0, bump=0, emission=(1.0, 0.22, 0.02), emission_strength=6)
    rnd = random.Random(12)
    out = [lathe("ashbed", [(0.46, 0), (0.3, 0.035), (0.001, 0.05)], ash, seg=18)]
    for k in range(10):
        a = math.tau * k / 10 + rnd.uniform(-0.1, 0.1)
        out.append(rubble_stone(0.5, (0.22, 0.17, 0.14), s, (math.cos(a) * 0.48, math.sin(a) * 0.48, 0.055), k))
    for k in range(5):
        a = math.tau * k / 5 + 0.3
        log = capsule("lg", 0.055, 0.045, 0.56, w)
        d = V(-math.cos(a), -math.sin(a), 0.55).normalized()
        log.location = (math.cos(a) * 0.36, math.sin(a) * 0.36, 0.05)
        log.rotation_mode = "QUATERNION"
        log.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d)
        out.append(log)
    for k in range(20):
        a, d = rnd.uniform(0, math.tau), math.sqrt(rnd.random()) * 0.24
        o = ellipsoid("e", (0.035, 0.03, 0.02), ember, seg=6, rings=4)
        o.location = (math.cos(a) * d, math.sin(a) * d, 0.06)
        out.append(o)
    return out


def bedroll(variant=0):
    tone = (0.085, 0.066, 0.045) if variant == 0 else (0.062, 0.058, 0.048)
    c = material(f"roll{variant}", tone, tuple(v * 0.5 for v in tone), rough=0.96, scale=6, bump=0.45, bump_scale=36, ao=0.7, sheen=0.2)
    fur = material("fur", (0.13, 0.09, 0.055), (0.04, 0.025, 0.015), rough=1, scale=28, bump=0.9, bump_scale=70, ao=0.6)
    out = [box("mat", (0.72, 1.55, 0.06), c, bevel=0.028, bevel_seg=3, center=(0, 0, 0.03)),
           box("blanket", (0.78, 0.82, 0.075), fur, bevel=0.035, bevel_seg=3, center=(0.02, -0.3, 0.065))]
    pillow = capsule("pillow", 0.11, 0.11, 0.44, fur)
    put(pillow, (-0.22, 0.57, 0.12), (0, 90, 0))
    out.append(pillow)
    out.append(box("fold", (0.8, 0.14, 0.07), c, bevel=0.03, bevel_seg=3, center=(0.01, 0.1, 0.1)))
    yaw = 0.14 if variant == 0 else -0.2
    for o in out:
        x, y, z = o.location
        o.location = (x * math.cos(yaw) - y * math.sin(yaw), x * math.sin(yaw) + y * math.cos(yaw), z)
        o.rotation_mode = "XYZ"
        o.rotation_euler.z += yaw
    return out


# ---------------------------------------------------------------- remains
def bone_mat():
    return material("oldbone", (0.33, 0.27, 0.18), (0.13, 0.095, 0.055), rough=0.8, scale=16, bump=0.3, ao=0.85, ao_dist=0.05)


def skull(at, yaw, roll=0):
    b = bone_mat()
    black = material("socket", (0.004, 0.003, 0.002), rough=1, ao=0, bump=0)
    parts = [ellipsoid("cran", (0.095, 0.085, 0.08), b)]
    parts.append(put(box("jaw", (0.07, 0.09, 0.035), b, bevel=0.012), (0.058, 0, -0.058)))
    for y in (-0.033, 0.033):
        parts.append(put(ellipsoid("eye", (0.018, 0.022, 0.022), black, seg=8, rings=5), (0.083, y, 0.002)))
    c, s_ = math.cos(yaw), math.sin(yaw)
    for p in parts:
        x, y, z = p.location
        p.location = (at[0] + x * c - y * s_, at[1] + x * s_ + y * c, at[2] + z)
        p.rotation_euler.z += yaw
        p.rotation_euler.x += roll
    return parts


def bones(variant=0):
    rnd = random.Random(80 + variant)
    b = bone_mat()
    out = []
    out += skull((0.18 - variant * 0.3, -0.05, 0.075), -1.2 + variant * 0.9, 0.2)
    if variant == 1:
        out += skull((0.3, 0.18, 0.075), -2.3)
    for i in range(9):
        a, d = rnd.uniform(0, math.tau), rnd.uniform(0.05, 0.5)
        ang = rnd.uniform(0, math.tau)
        ln = rnd.uniform(0.18, 0.4)
        p = V(math.cos(a) * d, math.sin(a) * d * 0.8, 0.025)
        q = p + V(math.cos(ang), math.sin(ang), 0) * ln
        out.append(tube("bone", [p, p.lerp(q, 0.5), q], [0.028, 0.017, 0.028], b, seg=7))
    for i in range(4):
        x = -0.3 + i * 0.08
        out.append(tube("rib", [(x, -0.14, 0.01), (x - 0.02, -0.06, 0.09), (x - 0.03, 0.04, 0.095), (x - 0.02, 0.13, 0.015)], 0.011, b, seg=5))
    return out


# ---------------------------------------------------------------- walls
def banner():
    w = wood("rod", (0.06, 0.032, 0.016), stretch=(1, 8, 8))
    cloth = red_cloth("banner")
    black = material("sigil", (0.012, 0.010, 0.010), rough=0.95, ao=0.4)
    rod = tube("rod", [(-0.42, -0.09, 1.76), (0.42, -0.09, 1.76)], 0.028, w)
    out = [rod]
    for x in (-0.42, 0.42):
        out.append(put(ellipsoid("end", (0.045, 0.045, 0.045), iron()), (x, -0.09, 1.76)))

    def cloth_point(u, v):
        x = (u - 0.5) * 0.7
        notch = 0.24 * (1 - abs(u - 0.5) * 2) if v > 0.999 else 0.0
        z = 1.75 - v * 1.3 + notch * 1.0
        y = -0.095 - math.sin(u * math.pi * 3.0) * 0.028 * (0.3 + v)
        return V(x, y, z)

    nu, nv = 24, 20

    def sigil(u, v):
        x, z = (u - 0.5) * 0.7, v
        tower = abs(x) < 0.11 and 0.32 < z < 0.66
        merlons = 0.25 < z <= 0.32 and (abs(x) < 0.035 or 0.075 < abs(x) < 0.145)
        base = 0.66 <= z < 0.72 and abs(x) < 0.16
        door = abs(x) < 0.033 and z > 0.52 and z < 0.66
        border = abs(x) > 0.305
        return 1 if (tower and not door) or merlons or base or border else 0

    out.append(kit.sheet("cloth", nu * 2, nv * 2, cloth_point, [cloth, black], mat_fn=sigil, solidify=0.008))
    return out


def chains():
    i = iron("chain", 0.085)
    out = []
    for x, length in ((-0.22, 14), (0.2, 11)):
        out.append(put(ellipsoid("plate", (0.055, 0.03, 0.055), i), (x, -0.03, 1.55)))
        z = 1.52
        for k in range(length):
            flat_ = k % 2 == 0
            pts = []
            for n in range(10):
                a = math.tau * n / 10
                if flat_:
                    pts.append((x + math.cos(a) * 0.028, -0.07, z + math.sin(a) * 0.045))
                else:
                    pts.append((x, -0.07 + math.cos(a) * 0.028, z + math.sin(a) * 0.045))
            out.append(tube("link", pts, 0.009, i, seg=5, closed=True))
            z -= 0.066
        cuff = [(x + math.cos(a) * 0.065, -0.08 + math.sin(a) * 0.05, z - 0.02) for a in (n / 14 * math.tau for n in range(14))]
        out.append(tube("cuff", cuff, 0.018, i, seg=6, closed=True))
    return out


def sconce():
    i = iron("sconce", 0.06)
    w = wood("torchwood", (0.08, 0.045, 0.022), stretch=(8, 8, 1))
    rag = material("rag", (0.04, 0.025, 0.014), (0.012, 0.008, 0.005), rough=1, scale=30, bump=0.8, ao=0.5)
    glow = material("charred", (0.25, 0.06, 0.01), rough=1, ao=0, bump=0, emission=(1.0, 0.3, 0.03), emission_strength=4)
    out = [put(box("plate", (0.13, 0.04, 0.34), i, bevel=0.012), (0, -0.02, 1.22))]
    out.append(tube("arm", [(0, -0.03, 1.12), (0, -0.16, 1.2), (0, -0.17, 1.32)], 0.022, i))
    ring = [(math.cos(a) * 0.048, -0.17 + math.sin(a) * 0.048, 1.36) for a in (n / 12 * math.tau for n in range(12))]
    out.append(tube("ring", ring, 0.016, i, seg=6, closed=True))
    out.append(tube("shaft", [(0, -0.12, 1.02), (0, -0.21, 1.58)], [0.027, 0.036], w, seg=8))
    out.append(tube("wrap", [(0, -0.205, 1.55), (0, -0.228, 1.7)], [0.052, 0.062], rag, seg=10))
    out.append(put(ellipsoid("coal", (0.045, 0.045, 0.02), glow), (0, -0.228, 1.705)))
    return out


# ---------------------------------------------------------------- trees
def bark():
    return material("bark", (0.055, 0.040, 0.029), (0.016, 0.012, 0.009), rough=0.95, scale=10, bump=1.0,
                    bump_scale=26, ao=0.8, ao_dist=0.15, stretch=(3, 3, 0.6))


def pine(variant=0):
    rnd = random.Random(200 + variant)
    needles = [material(f"needle{k}", c, tuple(v * 0.45 for v in c), rough=0.9, scale=30, bump=0.5, ao=0.65, ao_dist=0.25)
               for k, c in enumerate(((0.016, 0.034, 0.022), (0.024, 0.042, 0.022), (0.012, 0.027, 0.022)))]
    height = 3.9 + variant * 0.45
    out = [lathe("trunk", [(0.19, 0), (0.14, 0.4), (0.09, height * 0.6), (0.02, height * 0.96)], bark(), seg=9)]
    layers = 13
    for li in range(layers):
        t = li / (layers - 1)
        z = 0.85 + (height - 0.95) * t
        radius = (1.2 - variant * 0.08) * (1 - t) ** 0.85 + 0.17
        count = int(11 - 5 * t)
        for k in range(count):
            a = math.tau * k / count + li * 1.7 + rnd.uniform(-0.2, 0.2)
            ln = radius * rnd.uniform(0.75, 1.1)
            fwd = V(math.cos(a), math.sin(a), 0)
            side = V(-math.sin(a), math.cos(a), 0)
            verts, faces = [], []
            n = 9
            for j in range(n):
                u = j / (n - 1)
                mid = fwd * (ln * u) + V(0, 0, z + 0.2 * (1 - u) - 0.34 * u * u * ln + rnd.uniform(-0.03, 0.03))
                half = ln * 0.3 * math.sin(math.pi * min(u * 0.9 + 0.08, 1)) * (1.0 if j % 2 == 0 else 0.45)
                droop = V(0, 0, -half * 0.45)
                verts += [mid + side * half + droop, mid + V(0, 0, 0.035), mid - side * half + droop]
            for j in range(n - 1):
                b0, b1 = j * 3, (j + 1) * 3
                faces += [(b0, b0 + 1, b1 + 1, b1), (b0 + 1, b0 + 2, b1 + 2, b1 + 1)]
            out.append(obj("br", verts, faces, needles[rnd.randrange(3)], smooth=False))
    out.append(lathe("tip", [(0.14, height - 0.3), (0.001, height + 0.15)], needles[0], seg=7, smooth=False))
    return out


def deadtree():
    rnd = random.Random(9)
    b = bark()
    out = []

    def limb(start, direction, length, radius, depth):
        d = Vector(direction).normalized()
        pts = [Vector(start)]
        for i in range(1, 5):
            jitter = V(rnd.uniform(-0.16, 0.16), rnd.uniform(-0.16, 0.16), rnd.uniform(-0.06, 0.14))
            pts.append(pts[-1] + (d + jitter * 1.6).normalized() * (length / 4))
        out.append(tube("limb", pts, radius, b, seg=7, r_end=radius * 0.55))
        if depth <= 0:
            return
        for i in (2, 3, 4):
            if rnd.random() < 0.85:
                side = V(rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.1, 0.9)).normalized()
                limb(pts[i], d * 0.35 + side, length * rnd.uniform(0.45, 0.66), radius * (1 - i * 0.12) * 0.75, depth - 1)

    limb((0, 0, 0), (0.06, 0, 1), 2.1, 0.2, 3)
    for k in range(5):
        a = math.tau * k / 5
        out.append(tube("root", [(0, 0, 0.3), (math.cos(a) * 0.22, math.sin(a) * 0.22, 0.08), (math.cos(a) * 0.5, math.sin(a) * 0.45, -0.02)], 0.09, b, r_end=0.02))
    return out


def parchment():
    return kit.material("parchment", (0.52, 0.42, 0.26), (0.30, 0.215, 0.115), rough=0.9, scale=7, bump=0.12, ao=0.6)


def written(name, w, h, bend, at, yaw):
    """A sheet lying on the floor with lines of writing on it. bend(u, v) lifts it."""
    ink = kit.flat("ink", (0.050, 0.030, 0.018))

    def lines(u, v):
        row = v * 13
        return int(0.12 < u < 0.60 + 0.27 * abs(math.sin(int(row) * 2.3)) and 1 < row < 12 and row % 1 > 0.55)
    o = kit.sheet(name, 40, 52, lambda u, v: Vector(((u - 0.5) * w, (0.5 - v) * h, 0.012 + bend(u, v))), [parchment(), ink], lines, solidify=0.004)
    return kit.put(o, at, (0, 0, yaw))


def scroll():
    """Half unrolled, one end still wound up, with a broken seal."""
    out = [written("scroll", 0.36, 0.44, lambda u, v: 0.030 * max(0, v - 0.75) ** 2 * 16, (0, 0, 0), 24)]
    turn = math.radians(24)
    along = Vector((math.cos(turn), math.sin(turn), 0))
    across = Vector((-math.sin(turn), math.cos(turn), 0))
    for side, r in ((1, 0.048), (-1, 0.030)):
        c = across * (0.225 * side) + Vector((0, 0, r))
        out.append(kit.tube("roll", [c - along * 0.185, c + along * 0.185], r, parchment(), seg=14))
        out.append(kit.tube("rod", [c - along * 0.225, c + along * 0.225], 0.013, wood(), seg=8))
    wax = kit.material("wax", (0.30, 0.022, 0.016), (0.14, 0.012, 0.010), rough=0.45, ao=0.5)
    out.append(kit.put(kit.ellipsoid("wax", (0.036, 0.034, 0.012), wax, seg=14, rings=7), (0.10, -0.145, 0.022)))
    return out


def note():
    """A loose page held down by a knife."""
    out = [written("page", 0.32, 0.40, lambda u, v: 0.10 * max(0, u + v - 1.45) ** 2 * 3 + 0.05 * max(0, 0.25 - u) * v, (0, 0, 0), -16)]
    blade = kit.material("knife", (0.45, 0.45, 0.46), (0.18, 0.18, 0.19), rough=0.35, metal=1.0, ao=0.5)
    tilt = Vector((0.16, 0.05, 1)).normalized()
    foot = Vector((-0.02, 0.09, 0.0))
    out.append(kit.tube("blade", [foot, foot + tilt * 0.17], 0.017, blade, seg=4))
    out.append(kit.tube("guard", [foot + tilt * 0.17 + Vector((-0.050, 0, 0.008)), foot + tilt * 0.17 + Vector((0.050, 0, -0.008))], 0.012, iron(), seg=8))
    out.append(kit.tube("grip", [foot + tilt * 0.18, foot + tilt * 0.29], 0.019, wood(), seg=10))
    return out
