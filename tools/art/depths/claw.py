"""The claw: two cast jaws with hooked teeth, driven together across a passage by furnace-fed rams."""
import math
import sys
import time

import lab
import bpy
import numpy as np
from mathutils import Vector

import kit
from forge import *

GAP = 0.58            # from the middle of the passage to the face of each jaw, standing open
rig = {}


def add(name, mat, *ms, side=1):
    m = join(*ms)
    if side < 0:
        m = m.mirror(0)
    o = m.obj(name, mat)
    bpy.context.scene.collection.objects.link(o)
    rig.setdefault("jaw" if name.startswith("jaw") else "frame", []).append(o)
    return o


def half_(side):
    cast = iron("c_cast", tone=0.105, rust=0.36, wear=0.9, ash=0.35, hammer=0.45, rough=0.5, scale=1.7)
    rim = iron("c_rim", tone=0.14, rust=0.38, wear=1.0, ash=0.18, hammer=0.4, rough=0.42, scale=1.4)
    tooth = iron("c_tooth", tone=0.21, rust=0.36, wear=1.0, ash=0.1, hammer=0.35, rough=0.34, polish=0.62, scale=1.2)
    bright = iron("c_rod", tone=0.30, rust=0.24, wear=0.6, ash=0.1, hammer=0.0, rough=0.26, polish=0.65)
    seed = 3 if side > 0 else 8
    X = -GAP                                   # the biting face; everything is built for the left jaw and mirrored
    # -------------------------------------------------- the jaw: one heavy casting, humped along the top
    outline = lambda p, g=0.0: (((np.abs(p[:, 1]) / (0.74 - g)) ** 3.4 + (np.abs(p[:, 2] - 0.46) / np.where(p[:, 2] > 0.46, 0.47 - g + 0.05 * np.cos(p[:, 1] * 2.1), 0.40 - g)) ** 3.4) ** (1 / 3.4) - 1) * 0.42

    def slab(x0, x1, g=0.0, e=0.03):
        def fn(p):
            a, b = outline(p, g) + e, np.abs(p[:, 0] - (x0 + x1) / 2) - (x1 - x0) / 2 + e
            return np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) + np.minimum(np.maximum(a, b), 0) - e
        return fn
    body = fuse(0.05, slab(X - 0.23, X - 0.03, 0.0, 0.05), egg((X - 0.20, 0, 0.46), (0.15, 0.60, 0.33), power=2.6))
    lip = lambda p: np.maximum(slab(X - 0.10, X + 0.012, 0.0, 0.022)(p), -(outline(p, 0.085)))
    ribs = [path([(X - 0.045, y, 0.16), (X - 0.020, y, 0.46), (X - 0.045, y, 0.80)], [0.026, 0.032, 0.026]) for y in (-0.42, -0.14, 0.14, 0.42)]
    vents = [block((X - 0.04, y, 0.47), (0.060, 0.026, 0.135), 0.024) for y in (-0.28, 0.0, 0.28)]
    inner = lambda p: np.maximum(np.maximum(outline(p, 0.17), np.abs(p[:, 0] - (X - 0.115)) - 0.050), np.abs(p[:, 1]) - 0.42)
    jaw = carve(0.012, fuse(0.022, body, lip, *ribs), inner, *vents)
    m = sculpt(jaw, (X - 0.40, -0.80, 0.02), (X + 0.06, 0.80, 1.05), 0.0068)
    m.push(lambda p, n: 0.0075 * (planish(p, 0.070, seed) - 0.45) + 0.0085 * fbm(p, 4.5, 5, seed) - 0.007 * np.clip(noise(p, 13, seed) - 0.42, 0, 1) * 3)
    add("jaw_cast", cast, m, side=side)
    g = np.random.default_rng(seed)
    pts = [(X - 0.135 + 0.045 * g.random(), y, z) for y0 in (-0.28, 0.0, 0.28) for y, z in ((y0 + g.uniform(-0.05, 0.05), 0.34 + 0.27 * g.random() ** 1.3) for _ in range(20))]
    add("jaw_coals", ember("c_coal", 6.0, 0.72), lumps(pts, 0.034, seed), side=side)
    # -------------------------------------------------- the teeth: hooked, each let into a bolted socket
    T, S, R_ = [], [], []
    shift = 0.0 if side > 0 else 0.105
    ys = [y for y in np.arange(-0.63, 0.64, 0.21) + shift - 0.0525 if abs(y) < 0.66]
    for i, y in enumerate(ys):
        k = g.uniform(0.90, 1.08)
        dz = 0.05 * math.cos(y * 2.1) - 0.10 * abs(y) ** 2.2
        up = [(X - 0.05, y, 0.800 + dz), (X + 0.055, y, 0.830 + dz), (X + 0.155 * k, y + 0.006, 0.782 + dz), (X + 0.222 * k, y + 0.010, 0.672 + dz), (X + 0.236 * k, y + 0.010, 0.560 + dz)]
        C = resample(up, 22)
        r = np.interp(np.linspace(0, 1, 22), [0, 0.22, 0.5, 0.8, 1], [0.062, 0.062, 0.050, 0.026, 0.0045])
        if (i + (side > 0)) % 5 == 3:                       # one has broken short
            C, r = C[:14], r[:14]
        T.append(path([tuple(c) for c in C], list(r), 0.01))
        S.append(fuse(0.008, drum((X + 0.012, y, 0.815 + dz), (1, 0, 0.12), 0.083, 0.030, 0.010), ring((X + 0.040, y, 0.820 + dz), (1, 0, 0.12), 0.070, 0.0125)))
        R_ += [((X + 0.040, y + math.cos(a) * 0.082, 0.815 + dz + math.sin(a) * 0.082), (1, 0, 0.1)) for a in (0.9, 2.24, 4.04, 5.38)]
    for i, y in enumerate([y for y in np.arange(-0.525, 0.54, 0.21) + shift - 0.0525 if abs(y) < 0.60]):
        k = g.uniform(0.88, 1.08)
        lo = [(X - 0.05, y, 0.150), (X + 0.050, y, 0.132), (X + 0.140 * k, y, 0.172), (X + 0.198 * k, y - 0.006, 0.262), (X + 0.206 * k, y - 0.006, 0.352)]
        C = resample(lo, 20)
        r = np.interp(np.linspace(0, 1, 20), [0, 0.22, 0.5, 0.8, 1], [0.054, 0.054, 0.043, 0.022, 0.0045])
        T.append(path([tuple(c) for c in C], list(r), 0.01))
        S.append(fuse(0.008, drum((X + 0.012, y, 0.142), (1, 0, -0.1), 0.072, 0.028, 0.010), ring((X + 0.036, y, 0.140), (1, 0, -0.1), 0.060, 0.011)))
        R_ += [((X + 0.038, y + math.cos(a) * 0.071, 0.142 + math.sin(a) * 0.071), (1, 0, -0.1)) for a in (0.9, 2.24)]

    def hooked(p):                                         # a ridge along the back of each hook, a flat along its sides
        return either(*T)(p)
    m = sculpt(hooked, (X - 0.02, -0.80, 0.05), (X + 0.30, 0.80, 1.0), 0.0050)
    m.push(lambda p, n: 0.0045 * (planish(p, 0.032, seed + 1) - 0.45) + 0.0040 * fbm(p, 13, 4, seed) - 0.004 * np.clip(noise(p, 30, seed) - 0.35, 0, 1) * 3)
    add("jaw_teeth", tooth, m, side=side)
    add("jaw_sockets", rim, sculpt(either(*S), (X - 0.05, -0.80, 0.03), (X + 0.08, 0.80, 0.98), 0.0050).push(lambda p, n: 0.0022 * fbm(p, 16, 4)), studs(R_, 0.0135, 0.7), side=side)
    # straps over the casting, front to back
    st, sr = [], []
    for y in (-0.60, -0.20, 0.20, 0.60):
        z = np.linspace(0.10, 0.90, 40)
        top = [(X - 0.02, y, 0.90), (X - 0.12, y, 0.99), (X - 0.24, y, 0.93), (X - 0.36, y, 0.74), (X - 0.38, y, 0.46), (X - 0.34, y, 0.2)]
        c = resample(top, 60).astype(F4)
        for _ in range(50):
            e = 3e-3
            gr = np.stack([body(c + A(e, 0, 0)) - body(c - A(e, 0, 0)), body(c + A(0, e, 0)) - body(c - A(0, e, 0)), body(c + A(0, 0, e)) - body(c - A(0, 0, e))], 1)
            gr /= np.maximum(np.linalg.norm(gr, axis=1, keepdims=True), 1e-9)
            c = (c - gr * np.clip(body(c) - 0.012, -0.03, 0.03)[:, None] * 0.7).astype(F4)
        st.append(cord(c, 1.0, flat=(0.078, 0.020), normals=gr))
        sr += [(c[i] + gr[i] * 0.010, gr[i]) for i in range(4, 58, 7)]
    add("jaw_straps", rim, join(*st).push(lambda p, n: 0.0030 * fbm(p, 12, 4)), studs(sr, 0.0165, 0.7), side=side)
    # -------------------------------------------------- the rams
    P0 = X - 0.80                                          # the face of the pier
    rods, cyl, cb = [], [], []
    for y in (-0.40, 0.40):
        rods.append(cord([(X - 0.24, y, 0.47), (X - 0.40, y, 0.47), (X - 0.62, y, 0.47)], 0.058, seg=40))
        cyl += [turned_x([(0.090, -0.36), (0.112, -0.35), (0.112, -0.30), (0.092, -0.29), (0.092, -0.12), (0.108, -0.11), (0.108, -0.055), (0.118, -0.045), (0.118, 0.0), (0.072, 0.012)], (X - 0.445, y, 0.47)),
                turned_x([(0.120, -0.03), (0.128, -0.02), (0.128, 0.02), (0.090, 0.045), (0.070, 0.05)], (X - 0.285, y, 0.47), flip=True)]
        cb += [((X - 0.444 + 0.002, y + math.cos(a) * 0.096, 0.47 + math.sin(a) * 0.096), (1, 0, 0)) for a in np.arange(8) / 8 * math.tau + 0.2]
    add("jaw_rods", bright, *rods, side=side)
    add("ram_cylinders", cast, sculpt(either(*cyl), (P0 - 0.05, -0.56, 0.32), (X - 0.2, 0.56, 0.62), 0.0055).push(lambda p, n: 0.0035 * fbm(p, 9, 4) + 0.002 * planish(p, 0.04, 2)), side=side)
    add("ram_bolts", rim, studs(cb, 0.0125, 0.7), side=side)
    # -------------------------------------------------- the pier: a furnace built into the wall
    pier = block((P0 - 0.17, 0, 0.60), (0.185, 0.80, 0.62), 0.05)
    courses = [(0.0, 0.25), (0.25, 0.49), (0.49, 0.74), (0.74, 0.98), (0.98, 1.24)]
    stones = []
    gg = np.random.default_rng(seed + 20)
    for k, (z0, z1) in enumerate(courses):
        y = -0.82
        while y < 0.80:
            w = gg.uniform(0.24, 0.42)
            y1 = min(0.82, y + w)
            if 0.82 - y1 < 0.14:
                y1 = 0.82
            dx = gg.uniform(-0.012, 0.022)
            stones.append(block((P0 - 0.17 + dx, (y + y1) / 2, (z0 + z1) / 2), (0.19, (y1 - y) / 2 - 0.007, (z1 - z0) / 2 - 0.007), 0.034, (gg.uniform(-1.5, 1.5), gg.uniform(-1, 1), gg.uniform(-1.5, 1.5))))
            y = y1
    arch = lambda p: np.maximum(np.hypot(p[:, 1], np.maximum(p[:, 2] - 0.55, 0)) - 0.185, 0.24 - p[:, 2])
    wall = either(block((P0 - 0.20, 0, 0.60), (0.17, 0.79, 0.60), 0.03), *stones)
    wall = carve(0.02, wall, lambda p: np.maximum(arch(p), (P0 - 0.24) - p[:, 0]))
    m = sculpt(wall, (P0 - 0.42, -0.88, -0.01), (P0 + 0.06, 0.88, 1.30), 0.0082)
    m.push(lambda p, n: 0.013 * fbm(p, 5.5, 5, seed) - 0.010 * np.clip(noise(p, 16, seed + 2) - 0.30, 0, 1) * 2)
    add("pier", masonry("c_stone"), m, side=side)
    # its mouth: an iron arch and bars
    t = np.linspace(0, math.pi, 40)
    ar = np.concatenate([[(P0 + 0.020, 0.195, z) for z in np.linspace(0.18, 0.54, 12)], np.stack([np.full(40, P0 + 0.020), np.cos(t) * 0.195, 0.55 + np.sin(t) * 0.195], 1), [(P0 + 0.020, -0.195, z) for z in np.linspace(0.54, 0.18, 12)]])
    N = np.stack([ar[:, 0] * 0 + 1.0, ar[:, 1] * 0, ar[:, 0] * 0], 1)
    hot = iron("c_mouth", tone=0.09, rust=0.55, wear=0.8, ash=0.2, hammer=0.3)
    add("mouth", hot, cord(resample(ar, 90), 1.0, flat=(0.062, 0.030), normals=np.tile((1.0, 0, 0), (90, 1))).push(lambda p, n: 0.003 * fbm(p, 14, 4)), *[cord([(P0 + 0.004, y, 0.20), (P0 + 0.012, y, 0.45), (P0 + 0.004, y, 0.55 + math.sqrt(0.19 ** 2 - y * y))], 0.0125, seg=12) for y in (-0.12, -0.06, 0, 0.06, 0.12)],
        cord([(P0 + 0.016, -0.19, 0.40), (P0 + 0.022, 0, 0.40), (P0 + 0.016, 0.19, 0.40)], 1.0, flat=(0.030, 0.012), normals=[(1, 0, 0)] * 3), studs([((P0 + 0.036, ar[i][1], ar[i][2]), (1, 0, 0)) for i in range(2, 63, 7)], 0.0125), side=side)
    pts = [(P0 - 0.09 - 0.11 * g.random(), g.uniform(-0.17, 0.17), 0.25 + 0.17 * g.random() ** 1.5) for _ in range(90)]
    add("fire_coals", ember("c_coal", 6.0, 0.72), lumps(pts, 0.040, seed + 5), side=side)
    # iron over the pier: corner straps and a cap beam
    cap = fuse(0.01, block((P0 - 0.16, 0, 1.262), (0.225, 0.86, 0.040), 0.014), block((P0 + 0.052, 0, 1.225), (0.018, 0.86, 0.062), 0.008))
    vs = [block((P0 + 0.034, y, 0.62), (0.014, 0.048, 0.64), 0.006) for y in (-0.735, 0.735)] + [block((P0 - 0.16, s * 0.835, 0.62), (0.050, 0.016, 0.64), 0.006) for s in (-1, 1)]
    add("ironwork", iron("c_cap", tone=0.080, rust=0.42, wear=1.0, ash=0.08, hammer=0.6, rough=0.5, scale=1.6), sculpt(either(cap, *vs), (P0 - 0.42, -0.90, -0.04), (P0 + 0.09, 0.90, 1.32), 0.0075).push(lambda p, n: 0.0040 * fbm(p, 7, 4, seed) + 0.0035 * planish(p, 0.06, seed)),
        studs([((P0 + 0.050, y, z), (1, 0, 0)) for y in (-0.735, 0.735) for z in np.linspace(0.08, 1.12, 8)] + [((P0 + 0.072, y, 1.225), (1, 0, 0)) for y in np.linspace(-0.6, 0.6, 9)] + [((P0 - 0.16, -0.853, z), (0, -1, 0)) for z in np.linspace(0.08, 1.12, 8)], 0.0175, 0.7), side=side)
    # chains from the cap to the jaw
    for y in (-0.52, 0.52):
        a, b = np.array((P0 + 0.075, y, 1.20)), np.array((X - 0.20, y * 0.92, 0.93))
        t = np.linspace(0, 1, 40)[:, None]
        add("chain", rim, chain(a * (1 - t) + b * t + np.array((0, 0, -0.15)) * 4 * t * (1 - t), 0.034, 0.0072), side=side)
        eye = either(ring(tuple(b), (0, 1, 0), 0.026, 0.009), ring(tuple(a), (0, 1, 0), 0.026, 0.009))
        add("chain_eye", rim, sculpt(eye, np.minimum(a, b) - 0.05, np.maximum(a, b) + 0.05, 0.005), side=side)


def turned_x(profile, at, flip=False):
    f = turned(profile)

    def fn(p):
        q = p - A(*at)
        x = -q[:, 0] if flip else q[:, 0]
        return f(np.stack([q[:, 1], q[:, 2], x], 1))
    return fn


@kept
def masonry(name, color=(0.085, 0.078, 0.072)):
    g = G(name)
    big, mid, fine = g.noise(3.5, 6, 0.6), g.noise(15, 8, 0.7), g.noise(80, 4, 0.6)
    cav, edge = g.step(g.ao(0.09), 0.85, 0.3), g.edges(0.010)
    c = g.mix(g.step(mid, 0.3, 0.7), tuple(x * 0.45 for x in color), tuple(x * 1.35 for x in color))
    c = g.mix(g.mul(g.step(big, 0.45, 0.68), 0.6), c, (0.050, 0.030, 0.020))
    c = g.mix(g.mul(edge, 0.45), c, (0.20, 0.185, 0.17))
    c = g.mix(g.mul(cav, 0.85), c, (0.006, 0.005, 0.005))
    c = g.mix(g.mul(g.step(g.axis(2), 0.75, 1.3), 0.7), c, (0.010, 0.009, 0.009))      # soot up the wall
    return g.done(c, g.add(0.70, g.mul(mid, 0.3)), 0.0, g.bump(g.add(mid, g.mul(fine, 0.3)), 0.008, 0.8))


def ground():
    """The slide the jaws run on: two worn rails and a grating over the ash pit."""
    rail = iron("c_rail", tone=0.24, rust=0.40, wear=1.0, ash=0.2, hammer=0.1, rough=0.3, polish=0.62, scale=1.3)
    dark = iron("c_grid", tone=0.07, rust=0.60, wear=0.9, ash=0.5, hammer=0.3, rough=0.5, scale=1.3)
    R = [block((0, s * 0.62, 0.012), (1.40, 0.048, 0.030), 0.010) for s in (-1, 1)] + [block((0, s * 0.62, 0.030), (1.40, 0.020, 0.030), 0.008) for s in (-1, 1)]
    add("rails", rail, sculpt(either(*R), (-1.44, -0.72, -0.03), (1.44, 0.72, 0.08), 0.0065).push(lambda p, n: 0.0030 * fbm(p, 8, 4)))
    bars = [block((x, 0, 0.004), (0.017, 0.58, 0.016), 0.006) for x in np.arange(-1.312, 1.32, 0.082)] + [block((0, y, 0.006), (1.36, 0.020, 0.018), 0.006) for y in (-0.55, -0.19, 0.19, 0.55)]
    add("grating", dark, sculpt(either(*bars), (-1.39, -0.62, -0.02), (1.39, 0.62, 0.035), 0.0050).push(lambda p, n: 0.0030 * fbm(p, 11, 4)))
    pit = M([(-1.37, -0.58, 0.0012), (1.37, -0.58, 0.0012), (1.37, 0.58, 0.0012), (-1.37, 0.58, 0.0012)], [np.array([(0, 1, 2, 3)])])
    g = G("c_pit")
    k = g.step(g.add(g.noise(5, 7, 0.65), g.mul(g.noise(26, 6, 0.6), 0.35)), 0.68, 0.90)
    g.put(g.b.inputs["Emission Color"], g.ramp(k, ((0, (0, 0, 0)), (0.5, (0.5, 0.03, 0.002)), (1, (1.0, 0.20, 0.02)))))
    g.put(g.b.inputs["Emission Strength"], g.mul(k, 2.2))
    add("pit", g.done((0.008, 0.007, 0.006), 0.95), pit)
    r = np.random.default_rng(4)
    at, sz = [], []
    for _ in range(150):
        x, y = r.uniform(-1.7, 1.7), r.choice([-1, 1]) * r.uniform(0.72, 1.35)
        s = 0.008 + 0.030 * r.random() ** 3
        at.append((x, y, s * 0.4)); sz.append(s)
    add("rubble", masonry("c_stone"), lumps(at, sz, 9, squash=(1, 1, 0.75)))


if __name__ == "__main__":
    t0 = time.time()
    q = "final" in sys.argv
    lab.start(384 if q else 72)
    lab.stage(scale=1.12)
    shut = next((float(a[5:]) for a in sys.argv if a.startswith("shut=")), 0.0)
    for s in (1, -1):
        half_(s)
    ground()
    for o in rig["jaw"]:                 # only what belongs to the jaw travels
        c = np.mean([v.co.x for v in o.data.vertices[:50]])
        o.location.x = shut * (1 if c < 0 else -1)
    bpy.context.view_layer.update()
    print(f"built in {time.time() - t0:.0f} s", flush=True)
    print("sculpt tris", lab.tris(rig["jaw"] + rig["frame"]), flush=True)
    for s in (-1, 1):
        for at, e in (((s * (GAP + 0.70), 0, 0.42), 26), ((s * (GAP - 0.06), 0, 0.48), 5)):
            d = bpy.data.lights.new("fire", "POINT")
            d.energy, d.color, d.shadow_soft_size = e, (1.0, 0.36, 0.08), 0.06
            o = bpy.data.objects.new("fire", d)
            o.location = at
            bpy.context.scene.collection.objects.link(o)
    v = next((a[2:] for a in sys.argv if a.startswith("v=")), "hero")
    if v == "hero":
        lab.lens((0.02, 0, 0.50), 10.2, elev=22, azim=17, res=(2400, 1650) if q else (1200, 825))
    elif v == "close":
        lab.lens((-0.42, 0, 0.55), 5.0, elev=16, azim=42, res=(1500, 1500) if q else (900, 900))
    elif v == "game":
        lab.lens((0, 0, 0.45), 20, elev=45, ortho=3.9, res=(700, 700))
    lab.shoot("claw_" + v + ("" if q else "_draft"))
    print(f"done at {time.time() - t0:.0f} s", flush=True)
