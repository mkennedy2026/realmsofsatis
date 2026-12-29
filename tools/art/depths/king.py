"""The Lord Under the Mountain: fluted black harness, a crown of blades, wolf pelt and velvet, and a sword with the fault of the mountain in it."""
import math
import numpy as np
from guard import Guard, Figure, lathed
from forge import (G, A, iron, weave, hide, hairy, pitch, ember, fire, egg, rod, path, ring, carve, fuse, either, meet, half, block, sculpt, cord, chain, resample, studs,
                   fbm, noise, planish, join, kept)

SIDES = (-1, 1)
CLOAK = dict(kind='cloak', bone='chest', nu=22, nv=20, width=0.385, length=1.40, top=(-0.215, 0, 0.262), collar=0.82, tatter=0.13, flare=0.25)
APRON = dict(length=0.80, tatter=0.09)


# ------------------------------------------------------------------ surfaces
@kept
def blacksteel(name, tone=0.115, rough=0.33, wear=0.85, rust=0.35):
    """Blued plate rubbed bright on every ridge. `seam` (0..1, on the mesh) is where it has split and the fire shows."""
    g = G(name)
    big, mid, fine = g.noise(4, 5, 0.6), g.noise(21, 7, 0.62), g.noise(120, 4, 0.6)
    cav, edge = g.step(g.ao(0.040), 0.88, 0.30), g.edges(0.0045)
    c = g.mix(g.step(mid, 0.30, 0.72), tuple(tone * x for x in (0.74, 0.80, 0.90)), tuple(tone * x for x in (1.08, 1.14, 1.24)))
    c = g.mix(g.mul(g.step(big, 0.50, 0.68), 0.30), c, tuple(tone * x for x in (0.62, 0.60, 0.66)))
    pit = g.step(g.add(g.add(g.mul(big, 0.55), g.mul(mid, 0.65)), g.mul(cav, 0.26)), 0.82 - 0.20 * rust, 0.90 - 0.20 * rust)
    c = g.mix(g.mul(pit, 0.80), c, g.mix(fine, (0.045, 0.020, 0.011), (0.125, 0.050, 0.020)))
    shine = g.mul(g.mul(edge, g.step(mid, 0.30, 0.62)), wear, clamp=True)
    c = g.mix(shine, c, (0.50, 0.49, 0.47))
    scr = g.mul(g.step(g.noise(40, 3, 0.5, stretch=(0.15, 1.0, 6.0), distort=0.6), 0.655, 0.70), 0.30 * wear)
    c = g.mix(scr, c, (0.34, 0.34, 0.34))
    c = g.mix(g.mul(cav, 0.80), c, (0.007, 0.006, 0.006))
    a = g.n('ShaderNodeAttribute')
    a.attribute_name = 'seam'
    seam = a.outputs['Fac']
    c = g.mix(g.step(seam, 0.02, 0.35), c, (0.020, 0.006, 0.004))
    g.put(g.b.inputs['Emission Color'], g.ramp(seam, ((0, (0, 0, 0)), (0.30, (0.30, 0.018, 0.0)), (0.65, (1.0, 0.13, 0.008)), (1.0, (1.0, 0.30, 0.030)))))
    g.put(g.b.inputs['Emission Strength'], g.mul(g.math('POWER', seam, 1.3), 2.3))
    ro = g.add(rough, g.mul(g.step(g.add(g.mul(mid, 0.7), g.mul(fine, 0.3)), 0.36, 0.68), 0.20))
    ro = g.math('MAXIMUM', ro, g.mul(pit, 0.78))
    h = g.add(g.mul(fine, 0.30), g.sub(g.mul(mid, 0.45), g.add(g.mul(scr, 0.8), g.mul(pit, 0.5))))
    return g.done(c, ro, g.sub(1.0, g.mul(pit, 0.70)), g.bump(h, 0.0020, 0.7))


@kept
def gilding(name, rough=0.30):
    """Fire gilding: thick in the hollows, brown with age there, and thin on the ridges."""
    g = G(name)
    mid, fine = g.noise(19, 7, 0.62), g.noise(110, 4, 0.6)
    cav, edge = g.step(g.ao(0.030), 0.90, 0.35), g.edges(0.004)
    c = g.mix(g.step(mid, 0.30, 0.70), (0.250, 0.142, 0.040), (0.500, 0.320, 0.105))
    c = g.mix(g.mul(edge, 0.70), c, (0.80, 0.62, 0.30))
    c = g.mix(g.mul(g.step(g.add(mid, g.mul(fine, 0.3)), 0.70, 0.82), 0.6), c, (0.070, 0.044, 0.026))
    c = g.mix(g.mul(cav, 0.86), c, (0.022, 0.012, 0.006))
    return g.done(c, g.add(rough, g.mul(mid, 0.26)), 1.0, g.bump(g.add(g.mul(mid, 0.7), g.mul(fine, 0.35)), 0.0018, 0.7))


@kept
def velvet(name, d):
    """Velvet for one ClothShape, bordered in gold thread and, on a cloak, sewn with the sun he took from the mountain."""
    g = G(name)
    cloak = d['kind'] == 'cloak'
    top = d['top'][2] if cloak else d['top']
    y, z = g.axis(1), g.axis(2)
    v = g.math('DIVIDE', g.sub(top, z), d['length'])
    e = g.math('DIVIDE', g.math('ABSOLUTE', y), g.mul(g.add(1.0, g.mul(v, d['flare'])), d['width'] / 2))
    big, mid, fine = g.noise(6, 6, 0.62), g.noise(30, 6, 0.65), g.noise(150, 3, 0.6)
    c = g.mix(g.step(mid, 0.30, 0.74), (0.080, 0.0045, 0.0070), (0.175, 0.0095, 0.0130))
    c = g.mix(g.mul(g.step(big, 0.45, 0.70), 0.55), c, (0.045, 0.004, 0.006))
    c = g.mix(g.mul(g.step(v, 0.70, 1.05), 0.75), c, (0.022, 0.010, 0.008))                   # dragged through the ash
    band = lambda x, lo, hi, s=0.006: g.mul(g.step(x, lo - s, lo + s), g.step(x, hi + s, hi - s))
    k = (0.900, 0.965, 0.862, 0.878) if cloak else (0.800, 0.930, 0.735, 0.760)
    inside = g.step(v, 0.945, 0.935)
    sewn = g.math('MAXIMUM', g.mul(band(e, k[0], k[1], 0.008), inside), g.mul(band(e, k[2], k[3]), g.step(v, 0.885, 0.880)))
    sewn = g.math('MAXIMUM', sewn, g.mul(band(v, 0.905, 0.940, 0.004), g.step(e, k[1] + 0.01, k[1])))
    sewn = g.math('MAXIMUM', sewn, g.mul(band(v, 0.880, 0.888, 0.003), g.step(e, k[3] + 0.006, k[3])))
    # the sun: a ring, a boss and sixteen rays, drawn out sideways as little as the hang of the cloth allows
    zc, wide, size = (top - 0.36 * d['length'], 2.05, 0.155) if cloak else (top - 0.47 * d['length'], 1.10, 0.066)
    a, b = g.mul(y, wide), g.sub(z, zc)
    r = g.math('DIVIDE', g.math('SQRT', g.add(g.mul(a, a), g.mul(b, b))), size)
    th = g.math('ARCTAN2', b, a)
    wave = g.math('ABSOLUTE', g.math('SINE', g.mul(th, 8.0)))
    long = g.add(1.32, g.mul(g.math('COSINE', g.mul(th, 16.0)), 0.0))
    ray = g.step(g.sub(wave, g.math('DIVIDE', g.sub(r, 0.80), g.sub(long, 0.80))), 0.0, 0.10)
    sun = g.math('MAXIMUM', band(r, 0.60, 0.70, 0.02), g.mul(ray, g.step(r, 0.78, 0.82)))
    sun = g.math('MAXIMUM', sun, g.step(r, 0.36, 0.32))
    sewn = g.math('MAXIMUM', sewn, sun)
    sewn = g.mul(sewn, g.step(g.add(g.mul(mid, 0.7), g.mul(big, 0.4)), 0.36, 0.46))              # where the thread has not worn away
    stitch = g.math('ABSOLUTE', g.math('SINE', g.mul(g.add(y, z), 900.0)))
    c = g.mix(sewn, c, g.mix(stitch, (0.120, 0.062, 0.016), (0.420, 0.255, 0.080)))
    g.b.inputs['Sheen Weight'].default_value = 0.12
    return g.done(c, g.sub(0.92, g.mul(sewn, 0.42)), g.mul(sewn, 0.55), g.bump(g.add(g.mul(sewn, 0.9), g.add(g.mul(mid, 0.6), g.mul(g.mul(stitch, sewn), 0.4))), 0.0030, 0.8))


# ------------------------------------------------------------------ cracks
def fissure(at, way, long, seed, n=9, stray=0.35, forks=2):
    """Segments of a crack that wanders over a plane from `at` along `way` (degrees)."""
    g = np.random.default_rng(seed)
    out, p, a, step = [], np.array(at, float), math.radians(way), long / n
    for i in range(n):
        b = a + g.normal() * stray * 1.6
        q = p + step * g.uniform(0.6, 1.3) * np.array((math.cos(b), math.sin(b)))
        out.append((p, q, 1 - i / n))
        if forks and i in (2, 5) and g.random() < 0.8:
            out += [(s, e, k * (1 - i / n) * 0.7) for s, e, k in fissure(q, math.degrees(a) + g.choice([-1, 1]) * g.uniform(35, 65), long * 0.34, seed * 7 + i, 5, stray, 0)]
        p = q
    return out


def opened(q, cracks, w):
    """How far each point of a plane lies open: 1 in the bottom of a crack."""
    out = np.zeros(len(q))
    for a, b, k in cracks:
        ab = b - a
        t = np.clip((q - a) @ ab / (ab @ ab), 0, 1)
        d = np.linalg.norm(q - a - t[:, None] * ab, axis=1)
        out = np.maximum(out, np.exp(-(d / (w * (0.40 + 0.60 * k))) ** 2) * (0.45 + 0.55 * k))
    return out


def flutes(x, n):
    """Ridges like a scallop's: sharp crests, round valleys. 0..1"""
    return 1 - np.abs(np.sin(x * n * math.pi)) ** 0.75


class King(Guard):
    def __init__(self):
        Figure.__init__(self, 'kingdong')
        self.st, self.rim = blacksteel('k_plate'), gilding('k_gilt')
        self.dark = blacksteel('k_dark', tone=0.060, rough=0.42, wear=0.65, rust=0.45)
        mail = iron('k_mail', tone=0.10, rust=0.21, rough=0.50)
        hose = weave('k_hose', (0.045, 0.006, 0.008))
        belt = hide('k_belt', (0.046, 0.016, 0.010))
        self.head_(self.st, self.rim, self.dark, pitch('k_visor'), horns=False)
        self.crown()
        self.breastplate()
        self.pelt()
        # The original fist sculpt is a left hand (+X fingers, +Z thumb, +Y back).
        self.arms_(self.st, self.rim, mail, hose, belt, mirror_fist='R')
        self.legs_(self.st, self.rim, mail, hose, belt)
        self.hips_(self.st, self.rim, mail, belt, self.dark)
        self.sword(belt)

    def wear(self, bone, name, mat, *ms, hit=True, seam=None):
        if name in ('haute', 'haute_rim'):
            return None                             # the pelt lies there
        m = join(*ms)
        p = m.v
        if name == 'pauldron':                      # fluted from the crown of the shoulder to its border
            a = np.arctan2(p[:, 1], p[:, 0] + 0.030)
            on = np.clip((p[:, 2] + 0.150) / 0.05, 0, 1) * np.clip((0.018 - p[:, 2]) / 0.03, 0, 1)
            m.push(0.0075 * on * (flutes(a / math.pi, 9) - 0.35))
        elif name == 'cuisse':
            on = np.clip((p[:, 2] - 0.13) / 0.04, 0, 1) * np.clip((0.40 - p[:, 2]) / 0.03, 0, 1)
            m.push(0.0040 * on * (flutes(np.arctan2(p[:, 1], p[:, 0]) / math.pi, 8) - 0.35))
        elif name == 'gauntlet':
            mat = self.dark
        elif name == 'helm_fire':
            mat = ember('k_eyes', 2.4, 0.0)
        out = super().wear(bone, name, mat, m, hit=hit)
        if seam is not None:
            import bake
            bake.attr(self.made[-1][2].data, 'seam', seam, 'FLOAT')
        return out

    # -------------------------------------------------------------- the crown
    def crown(self):
        sy, cx = 0.90, -0.004
        band = lathed([(0.147, 0.186), (0.152, 0.194), (0.149, 0.204), (0.151, 0.226), (0.158, 0.240)], sy=sy, off=(cx, 0, 0), nu=120, nv=20, t=0.008, dents=0.0012, warp=0.0015, seed=8)
        at = lambda a, r, z: np.array((math.cos(a) * r + cx, math.sin(a) * r * sy, z))
        beads = [(at(a, 0.151, 0.2005), at(a, 1, 0) * (1, 1, 0)) for a in np.arange(48) / 48 * math.tau]
        self.wear('head', 'circlet', self.rim, band.mesh, band.roll(0.0062, ('v0', 'v1')), studs(beads, 0.0042, 0.8))

        # Blades, not points: each drawn out like a spearhead with a keel, leaning from the brow. One was struck off long ago.
        g = np.random.default_rng(5)
        blades, gems, sets = [], [], []
        for i in range(16):
            a = math.tau * i / 16
            great = i % 2 == 0
            h = (0.205 if i == 0 else 0.168 if i % 4 == 0 else 0.146 if great else 0.078) * g.uniform(0.94, 1.05)
            w = 0.0235 if great else 0.0150
            lean, tilt = g.uniform(0.20, 0.27), g.uniform(-0.06, 0.06)
            o, n, t = at(a, 0.1505, 0.226), np.array((math.cos(a), math.sin(a), 0)), np.array((-math.sin(a), math.cos(a), 0))
            broken = i == 6

            def blade(p, o=o, n=n, t=t, h=h, w=w, lean=lean, tilt=tilt, broken=broken):
                q = p - A(*o)
                z = q[:, 2] / h
                k = np.clip(z, 0, 1)
                side = np.abs(q @ A(*t) - tilt * q[:, 2])
                out = np.abs(q @ A(*n) - lean * h * k ** 1.7 * 0.62)
                half_w = w * np.interp(k, [0, 0.10, 0.22, 0.44, 0.72, 1], [1.0, 0.86, 0.60, 0.80, 0.46, 0.02])
                thick = 0.0095 * np.interp(k, [0, 0.22, 0.44, 1], [0.95, 0.75, 0.80, 0.16])
                d = (side / half_w + out / thick - 1) * thick * 0.62
                d = np.maximum(d, np.maximum(-0.02 - q[:, 2], q[:, 2] - h))
                if broken:
                    d = np.maximum(d, (q[:, 2] - h * 0.40 - 0.6 * (q @ A(*t)) - 0.006 * noise(p, 90, 3)) * 0.7)
                return d
            blades.append(blade)
            if great:
                c, r = at(a, 0.158, 0.2175), 0.0125 if i else 0.0175
                gems.append(egg(c, (r * 0.80, r * 0.80, r * 1.05)))
                sets.append(ring(c + n * 0.001, n, r * 1.12, r * 0.30))
                sets += [egg(c + n * 0.004 + t * r * 1.05 * x + A(0, 0, 1) * r * 1.05 * y, (0.0036,) * 3) for x, y in ((0.75, 0.75), (-0.75, 0.75), (0.75, -0.75), (-0.75, -0.75))]
        self.wear('head', 'tines', self.rim, sculpt(either(*blades), (-0.25, -0.23, 0.195), (0.25, 0.23, 0.45), 0.0022).push(lambda p, n: 0.0010 * fbm(p, 26, 3)))
        self.wear('head', 'collets', self.rim, sculpt(either(*sets), (-0.20, -0.18, 0.18), (0.20, 0.18, 0.25), 0.0018))
        self.wear('head', 'rubies', fire('k_ruby', (1.0, 0.050, 0.012), 1.5), sculpt(either(*gems), (-0.19, -0.18, 0.19), (0.19, 0.18, 0.245), 0.0018))
        # Gold along the brow and down the keel of the visor
        trim = [path([(0.186, 0.0, 0.143), (0.163, s * 0.046, 0.161), (0.116, s * 0.098, 0.180), (0.036, s * 0.132, 0.187), (-0.050, s * 0.126, 0.183)], [0.0085, 0.0082, 0.0075, 0.0060, 0.0040]) for s in SIDES]
        trim.append(path([(0.184, 0, 0.140), (0.190, 0, 0.100), (0.184, 0, 0.052), (0.170, 0, 0.004)], [0.0080, 0.0062, 0.0056, 0.0040]))
        self.wear('head', 'visor_rim', self.rim, sculpt(fuse(0.006, *trim), (-0.08, -0.15, -0.02), (0.21, 0.15, 0.21), 0.0022))

    # -------------------------------------------------------------- the breast
    def breastplate(self):
        core = fuse(0.065, egg((0, 0, 0.075), (0.213, 0.293, 0.212), power=2.5), egg((0, 0, -0.10), (0.181, 0.217, 0.201), power=2.4))

        def keeled(p):
            q = p.copy()
            q[:, 0] -= 0.016 * np.exp(-np.abs(p[:, 1]) / 0.040) * np.clip(p[:, 0] / 0.08, 0, 1)
            return core(q)
        armour = carve(0.013, keeled, *[rod((0, s * 0.25, 0.19), (0, s * 0.45, 0.19), 0.114) for s in SIDES])

        def onto(y, z, lift=0.0):
            x = np.linspace(0.30, 0.0, 400)
            d = armour(np.stack([x, np.full(400, y), np.full(400, z)], 1).astype(np.float32))
            return np.array((x[np.argmax(d < 0)] + lift, y, z))
        HZ = 0.030                                   # the height of the reliquary

        def forged(p, n):
            """Flutes fan up out of the waist to the collarbones, and stop short of the reliquary."""
            u = p[:, 1] / (0.105 + 0.42 * np.clip(p[:, 2] + 0.24, 0, 1))
            on = np.clip(n[:, 0] / 0.35, 0, 1) * np.clip((0.150 - p[:, 2]) / 0.03, 0, 1) * np.clip((p[:, 2] + 0.255) / 0.04, 0, 1) * np.clip((np.abs(p[:, 1]) - 0.022) / 0.02, 0, 1)
            on = on * np.clip((np.hypot(p[:, 1], p[:, 2] - HZ) - 0.125) / 0.03, 0, 1)
            return 0.0068 * on * (flutes(u, 5.5) - 0.35) + 0.0016 * (planish(p, 0.04, 2) - 0.4) + 0.0016 * fbm(p, 9, 3)
        m = sculpt(armour, (-0.24, -0.32, -0.32), (0.25, 0.32, 0.31), 0.0032).push(forged)
        cracks = []
        for k, (way, long) in enumerate(((28, 0.21), (152, 0.17), (205, 0.24), (-28, 0.19), (262, 0.17), (84, 0.10))):
            a = math.radians(way)
            cracks += fissure((math.cos(a) * 0.082, HZ + math.sin(a) * 0.082), way, long, 31 + k)
        split = opened(m.v[:, 1:3], cracks, 0.0040) * (m.v[:, 0] > 0.03)
        m.push(-0.0045 * split)
        self.wear('chest', 'cuirass', self.st, m, seam=np.clip(split * 1.15 - 0.10, 0, 1))
        # A collar of plates round the throat
        gor = lathed([(0.247, 0.155), (0.222, 0.19), (0.18, 0.225), (0.151, 0.275), (0.164, 0.330)], nu=96, nv=32, t=0.009, dents=0.0016, tip=lambda a, v: -0.062 * np.cos(a) * v ** 2)
        self.wear('chest', 'gorget', self.st, gor.mesh)
        self.wear('chest', 'gorget_rim', self.rim, gor.roll(0.0085, ('v0', 'v1')))
        # Gold borders: a gothic point under the reliquary, and one line down each side
        lines = []
        for s in SIDES:
            pts = [onto(s * y, z, 0.002) for y, z in ((0.004, -0.098), (0.040, -0.128), (0.095, -0.150), (0.150, -0.150), (0.190, -0.128))]
            lines.append(cord(resample(pts, 40), np.linspace(0.0078, 0.0048, 40), seg=10))
        self.wear('chest', 'plackart_rim', self.rim, *lines)
        # The reliquary: a sun of forged rays about a coal that has never gone out
        c = onto(0, HZ)
        rays = [ring((c[0] - 0.004, 0, HZ), (1, 0, 0), 0.077, 0.0125), ring((c[0] + 0.004, 0, HZ), (1, 0, 0), 0.0615, 0.0052)]
        for k in range(16):
            a = math.tau * k / 16
            r1 = 0.140 if k % 4 == 0 else 0.122 if k % 2 == 0 else 0.104
            pts = [onto(math.cos(a) * r, HZ + math.sin(a) * r, lift) for r, lift in ((0.078, 0.003), ((0.080 + r1) / 2, 0.003), (r1, 0.000))]
            wide = 0.0108 if k % 2 == 0 else 0.0080
            rays.append(path(pts, [wide, wide * 0.74, 0.0016]))
        for k in range(8):                           # claws that hold the coal
            a = math.tau * (k + 0.5) / 8
            u = np.array((0, math.cos(a), math.sin(a)))
            rays.append(path([np.array((c[0] + 0.006, 0, HZ)) + u * 0.066, np.array((c[0] + 0.026, 0, HZ)) + u * 0.052, np.array((c[0] + 0.032, 0, HZ)) + u * 0.034], [0.0072, 0.0056, 0.0018]))
        self.wear('chest', 'sunburst', self.rim, sculpt(fuse(0.004, *rays), (0.08, -0.16, -0.13), (0.29, 0.16, 0.19), 0.0024).push(lambda p, n: 0.0008 * fbm(p, 30, 3)))
        self.wear('chest', 'heart', ember('k_sun', 2.7, 0.30), sculpt(egg((c[0] - 0.006, 0, HZ), (0.030, 0.064, 0.064)), (0.12, -0.08, -0.05), (0.27, 0.08, 0.11), 0.0026).push(lambda p, n: 0.0050 * fbm(p, 24, 3)))

    # -------------------------------------------------------------- wolf's pelt over the shoulders
    def pelt(self):
        spine = resample([(0.178, 0.172, 0.215), (0.110, 0.238, 0.288), (-0.010, 0.268, 0.338), (-0.130, 0.200, 0.318), (-0.212, 0.0, 0.292),
                          (-0.130, -0.200, 0.318), (-0.010, -0.268, 0.338), (0.110, -0.238, 0.288), (0.178, -0.172, 0.215)], 60)
        girth = np.interp(np.abs(np.linspace(-1, 1, 60)), [0, 0.45, 0.80, 1.0], [0.068, 0.064, 0.050, 0.030])
        along = np.gradient(spine, axis=0)
        along /= np.linalg.norm(along, axis=1, keepdims=True)
        g = np.random.default_rng(9)
        fur = hairy('k_fur', (0.185, 0.150, 0.120))

        def lock(i, a, long, r, n, seg, clump=0.0):
            """Grows out of the roll at angle a, then falls outwards and down."""
            x = np.cross(along[i], (0, 0, 1.0))
            x /= np.linalg.norm(x)
            if x @ (spine[i] * (1, 1, 0) + (0.02, 0, 0)) < 0:
                x = -x
            up = np.array((0, 0, 1.0))
            way = x * math.cos(a) + up * math.sin(a)
            t = np.linspace(0, 1, n)[:, None]
            root = spine[i] + way * girth[i] * 0.72
            fall = x * 0.60 - up * 0.85 + along[i] * clump
            p = root + way * long * 0.52 * (t - 0.35 * t ** 2) + fall * long * 0.72 * t ** 1.9
            return cord(p, r * np.interp(t[:, 0], [0, 0.25, 0.7, 1], [0.75, 1.0, 0.65, 0.08]), seg=seg)
        hairs = []
        for _ in range(3600):
            i = g.integers(0, 60)
            hairs.append(lock(i, math.radians(g.uniform(-75, 165)), g.uniform(0.055, 0.105) * (0.55 + 0.45 * girth[i] / 0.068), g.uniform(0.0022, 0.0046), 7, 5, 0.30 * math.sin(i * 2.4 + g.uniform(-0.5, 0.5))))
        roll = path(spine[::2], girth[::2] * 0.90)
        box = (-0.32, -0.38, 0.13), (0.26, 0.38, 0.44)
        self.wear('chest', 'pelt', fur, sculpt(roll, *box, 0.006).push(lambda p, n: 0.006 * fbm(p, 24, 3)), *hairs, hit=False)
        # What the game draws of it: the roll with a ragged fringe of locks, and the hairs baked on to both
        low = [sculpt(path(spine[::3], girth[::3] * 1.10), *box, 0.017)]
        for k in range(150):
            i = int((k + 0.5) / 150 * 60)
            a = math.radians((-48, 8, 62, 118, 34)[k % 5] + g.uniform(-14, 14))
            low.append(lock(i, a, g.uniform(0.088, 0.128) * (0.55 + 0.45 * girth[i] / 0.068), 0.0165, 4, 3, 0.30 * math.sin(i * 2.4)))
        self.pelt_low = join(*low)
        # Two brooches and the chain between
        parts, stones = [], []
        for s in SIDES:
            c = np.array((0.206, s * 0.158, 0.186))
            n = np.array((0.88, s * 0.30, 0.36)); n /= np.linalg.norm(n)
            parts += [egg(c, (0.022, 0.034, 0.034)), ring(c + n * 0.012, n, 0.030, 0.0068)]
            x = np.cross(n, (0, 0, 1.0)); x /= np.linalg.norm(x)
            y = np.cross(n, x)
            parts += [egg(c + n * 0.010 + (x * math.cos(b) + y * math.sin(b)) * 0.039, (0.0072,) * 3) for b in np.arange(8) / 8 * math.tau]
            stones.append(egg(c + n * 0.014, (0.014, 0.017, 0.017)))
        self.wear('chest', 'brooch', self.rim, sculpt(either(*parts), (0.14, -0.23, 0.11), (0.27, 0.23, 0.26), 0.0022))
        self.wear('chest', 'garnets', fire('k_ruby', (1.0, 0.050, 0.012), 1.5), sculpt(either(*stones), (0.18, -0.20, 0.15), (0.26, 0.20, 0.23), 0.002))
        t = np.linspace(-1, 1, 40)
        sag = np.stack([0.236 + 0.034 * (1 - t ** 2) ** 0.7, t * 0.140, 0.176 - 0.030 * (1 - t ** 2)], 1)
        self.wear('chest', 'mantle_chain', self.rim, chain(sag, 0.0185, 0.0040), hit=False)

    # -------------------------------------------------------------- the Fault
    def sword(self, leather):
        self.wear('weapon', 'haft', leather, cord([(0, 0, -0.26), (0, 0, 0.13)], 0.0225, seg=20))
        t = np.linspace(0, 1, 420)
        wire = [cord(np.stack([0.0235 * np.cos(t * 58 + o), 0.0235 * np.sin(t * 58 + o), -0.235 + t * 0.345], 1), 0.0030, seg=7) for o in (0, math.pi)]
        self.wear('weapon', 'wrap', self.rim, *wire)
        # A wheel for a pommel; a cross forged as two drooping horns
        hilt = [ring((0, 0, -0.282), (0, 1, 0), 0.036, 0.0125), egg((0, 0, -0.282), (0.034, 0.017, 0.034)), egg((0, 0, -0.238), (0.028, 0.026, 0.016)), egg((0, 0, -0.335), (0.012, 0.011, 0.016))]
        hilt += [fuse(0.02, egg((0, 0, 0.140), (0.050, 0.034, 0.036), power=2.5), egg((0, 0, 0.180), (0.022, 0.030, 0.050)))]
        for s in SIDES:
            hilt.append(path(resample([(0, 0, 0.142), (s * 0.085, 0, 0.128), (s * 0.150, 0, 0.142), (s * 0.196, 0, 0.196), (s * 0.206, 0, 0.262)], 12), np.interp(np.linspace(0, 1, 12), [0, 0.3, 0.6, 0.8, 1], [0.028, 0.0205, 0.0225, 0.0150, 0.0015])))
            hilt += [ring((s * x, 0, 0.131), (1, 0, 0), 0.0235, 0.0055) for x in (0.062, 0.076)]
        self.wear('weapon', 'quillons', self.rim, sculpt(either(*hilt), (-0.24, -0.06, -0.37), (0.24, 0.06, 0.29), 0.0026).push(lambda p, n: 0.0010 * fbm(p, 28, 3)))
        self.wear('weapon', 'jewels', fire('k_ruby', (1.0, 0.050, 0.012), 1.5), sculpt(either(egg((0, 0, -0.282), (0.018, 0.0215, 0.018)), egg((0, 0, 0.142), (0.017, 0.038, 0.021))), (-0.03, -0.05, -0.31), (0.03, 0.05, 0.18), 0.002))

        # The blade: ricasso and lugs, a broad fuller, bevels ground hollow and an edge that has met armour
        wide = lambda z: np.interp(z, [0.14, 0.27, 0.305, 0.335, 0.37, 0.80, 1.08, 1.25], [0.040, 0.043, 0.080, 0.056, 0.0640, 0.0570, 0.0460, 0.0015])
        g = np.random.default_rng(14)
        nicks = [(g.uniform(0.42, 1.12), g.choice([-1, 1]), g.uniform(0.004, 0.011), g.uniform(0.006, 0.016)) for _ in range(15)]

        def section(x, z):
            w = wide(z)
            for zn, s, deep, run in nicks:
                w = w - np.where(x * s > 0, deep * np.clip(1 - np.abs(z - zn) / run, 0, 1), 0)
            th = np.interp(z, [0.14, 0.40, 1.00, 1.25], [0.0165, 0.0150, 0.0090, 0.0020])
            y = th * np.clip((w - np.abs(x)) / np.minimum(w * 0.55, 0.030), 0, 1) ** 0.9 + 0.0008
            return w, y - np.minimum(0.0085, th * 0.55) * np.exp(-(x / 0.0135) ** 4) * np.clip((z - 0.20) / 0.03, 0, 1) * np.clip((0.98 - z) / 0.10, 0, 1)

        def blade(p):
            w, y = section(p[:, 0], p[:, 2])
            return np.maximum((np.abs(p[:, 1]) - y) * 0.60, np.maximum(np.abs(p[:, 0]) - w, np.maximum(0.13 - p[:, 2], p[:, 2] - 1.25)) * 0.60)
        m = sculpt(blade, (-0.10, -0.03, 0.12), (0.10, 0.03, 1.27), 0.0021).push(lambda p, n: 0.0005 * fbm(p, 40, 3))
        # The mountain's fault runs its length, and has started to work outwards
        cracks = fissure((0.0, 0.20), 90, 0.86, 5, n=24, stray=0.22, forks=0)
        cracks = [(a * (0.75, 1), b * (0.75, 1), 0.55 + 0.45 * k) for a, b, k in cracks]
        for k, i in enumerate((3, 7, 11, 14, 18, 21)):
            cracks += fissure(cracks[i][1], 90 + (-1) ** k * 52, 0.070, 60 + k, n=5, stray=0.3, forks=0)
        split = opened(m.v[:, [0, 2]], cracks, 0.0052)
        m.push(-0.0016 * split)
        self.wear('weapon', 'blade', blacksteel('k_blade', tone=0.20, rough=0.27, wear=1.0, rust=0.10), m, seam=np.clip(split * 1.25 - 0.08, 0, 1))
