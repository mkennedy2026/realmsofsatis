"""Nonhuman rigs: sculpt in the standing pose, then put each part in its joint's frame."""
import numpy as np
import bpy
from mathutils import Matrix
from finish import Part, Down, bodies, charts, bake, say
from forge import egg, fuse, rod, path, ring, either, carve, sculpt, fbm, lumps, fire, ember, iron, hide, cord, pitch


class Beast:
    def __init__(self):
        self.parts, self.joints = [], {}

    def joint(self, key, parent, xyz):
        self.joints[key] = [parent, *xyz]

    def wear(self, key, name, material, n, mesh):
        obj = mesh.obj(name, material)
        bpy.context.scene.collection.objects.link(obj)
        self.parts.append(Part(key, name, obj, n=n))

    def finish(self, name, size, mesh_only):
        names = list(self.joints)
        places = {k: Matrix.Translation(v[1:]) for k,v in self.joints.items()}
        # carry() applies the object's local transform before the bone, retaining original material coordinates.
        for part in self.parts:
            part.obj.matrix_basis = places[part.bone].inverted()
        bpy.context.view_layer.update()
        high, low, dark = bodies(self.parts, places, {k:i for i,k in enumerate(names)})
        for part in self.parts:
            bpy.data.objects.remove(part.obj, do_unlink=True)
        charts(low['body'], size)
        pack = bake.Pack()
        turn = np.array([np.eye(3)] * len(names))
        pack.add('body', bake.buffers(low['body'], turn))
        pack.add('low', bake.buffers(dark['body'], turn))
        pack.write(name, bones=names, joints=self.joints, scale=1, cloth=[])
        if not mesh_only:
            Down(high, low['body'], size).pictures(name)
        say('done',name)


# ---- the Magma Hound: a starved mastiff of cooled lava, split wherever it bends.
def scorched():
    """Basalt skin. `seam` (0..1, on the mesh) is how far a crack has opened on the fire below."""
    from forge import G
    g = G('scorched')
    a = g.n('ShaderNodeAttribute')
    a.attribute_name = 'seam'
    seam = a.outputs['Fac']
    big, mid, fine = g.noise(5, 5, 0.6), g.noise(24, 8, 0.68), g.noise(110, 4, 0.6)
    cav, edge = g.step(g.ao(0.04), 0.85, 0.30), g.edges(0.005)
    c = g.mix(g.step(mid, 0.32, 0.70), (0.021, 0.018, 0.017), (0.088, 0.071, 0.063))
    c = g.mix(g.mul(g.step(big, 0.46, 0.66), 0.55), c, (0.088, 0.036, 0.021))       # burnt red where it was last soft
    c = g.mix(g.mul(edge, 0.60), c, (0.21, 0.18, 0.16))
    c = g.mix(g.mul(g.mul(g.step(g.up(), 0.30, 0.95), g.step(g.add(g.mul(mid, 0.7), g.mul(fine, 0.35)), 0.46, 0.66)), 0.62), c, (0.185, 0.170, 0.160))
    c = g.mix(g.mul(cav, 0.85), c, (0.006, 0.004, 0.004))
    c = g.mix(g.step(seam, 0.02, 0.30), c, (0.030, 0.006, 0.003))
    g.put(g.b.inputs['Emission Color'], g.ramp(seam, ((0, (0, 0, 0)), (0.30, (0.30, 0.018, 0.0)), (0.65, (1.0, 0.13, 0.008)), (1.0, (1.0, 0.29, 0.028)))))
    g.put(g.b.inputs['Emission Strength'], g.mul(g.math('POWER', seam, 1.25), 2.5))
    h = g.add(g.mul(mid, 0.9), g.mul(fine, 0.35))
    return g.done(c, g.add(0.50, g.mul(mid, 0.42)), 0.0, g.bump(h, 0.0040, 0.8))


def crust(mesh, hot, cell=0.068, deep=0.008, wide=0.0066, seed=1):
    """Cracks the skin into plates, as lava does when it cools. hot(p, n) -> 0..1: where the cracks still glow.
    Returns the mesh and how open every point of it is."""
    from scipy.spatial import cKDTree
    from forge import noise
    p, n = mesh.v, mesh.normals()
    q = p + np.stack([fbm(p, 15, 3, seed + k * 5) for k in range(3)], 1) * cell * 0.30
    g = np.random.default_rng(seed)
    pts = p[:1]
    for i in g.permutation(len(p))[:5000]:
        if ((pts - p[i]) ** 2).sum(1).min() > (cell * 0.72) ** 2:
            pts = np.concatenate([pts, p[i:i + 1]])
    d, k = cKDTree(pts).query(q, k=2)
    edge = (d[:, 1] ** 2 - d[:, 0] ** 2) / (2 * np.maximum(np.linalg.norm(pts[k[:, 1]] - pts[k[:, 0]], axis=1), 1e-4))
    w = wide * np.clip(0.85 + 1.5 * fbm(p, 10, 3, seed + 9), 0.12, 1.9)              # some are hairlines, some gape
    line = np.exp(-(edge / w) ** 2)
    glow = np.clip(hot(p, n), 0, 1)
    dome = 1 - np.exp(-(edge / (w * 2.6)) ** 2)
    mesh.push(deep * (dome - 0.75) * (0.45 + 0.55 * glow) + 0.0035 * fbm(p, 20, 4, seed) + 0.0016 * noise(p, 70, seed))
    return mesh, np.clip(line * glow * (0.62 + 1.5 * fbm(p, 7, 2, seed + 13)) * 1.25 - 0.10, 0, 1)


def talon(points, radii, flat, wide=(0, 1, 0)):
    """A curved, tapering shard with a keel: flat < 1 thins it across `wide`."""
    from forge import resample
    P = resample(points, 12)
    R = np.interp(np.linspace(0, 1, 12), np.linspace(0, 1, len(radii)), radii)
    return fuse(0.004, *[rod(a, b, x, y, flat=(wide, flat)) for a, b, x, y in zip(P, P[1:], R, R[1:])])


def hound(size, mesh_only):
    from forge import noise, resample, join, G

    class Hound(Beast):
        def wear(self, key, name, material, n, mesh, low=None):
            seam = None
            if isinstance(mesh, tuple):
                mesh, seam = mesh
            super().wear(key, name, material, n, mesh)
            part = self.parts[-1]
            if seam is not None:
                bake.attr(part.obj.data, 'seam', seam, 'FLOAT')
            if low is not None:
                part.low = low.obj(name + '_low', material).data

    b = Hound()
    skin = scorched()
    glass = iron('obsidian', tone=0.050, rust=0.10, ash=0.16, hammer=0.22, rough=0.30, tint=(0.92, 0.95, 1.08), polish=0.34)
    ivory = hide('fangs', (0.40, 0.29, 0.17), ash=0.02, worn=0.3, rough=0.42)
    gum = hide('gum', (0.075, 0.016, 0.011), ash=0.0, worn=0.1, rough=0.45)
    throat = ember('gullet', 2.6, 0.30)
    eye = fire('hound_eye', (1.0, 0.27, 0.02), 1.9)
    S = (-1, 1)

    b.joint('body', None, (0, 0, 0.60))
    b.joint('head', 'body', (0.475, 0, 0.815))
    b.joint('mandible', 'head', (0.575, 0, 0.785))
    b.joint('tail', 'body', (-0.455, 0, 0.675))

    # ---------------------------------------------------------------- trunk: deep keel, starved loin, neck like a bull's
    trunk = fuse(0.055,
                 egg((0.150, 0, 0.600), (0.265, 0.150, 0.200), (0, -6, 0)),
                 egg((0.325, 0, 0.575), (0.120, 0.112, 0.150)),
                 egg((0.215, 0, 0.745), (0.175, 0.098, 0.085), (0, 6, 0)),
                 rod((0.02, 0, 0.690), (-0.300, 0, 0.690), 0.112, 0.098, flat=((0, 0, 1), 0.92)),
                 egg((-0.335, 0, 0.665), (0.148, 0.118, 0.112), (0, 14, 0)),
                 rod((0.300, 0, 0.690), (0.510, 0, 0.835), 0.138, 0.092))
    cord_ = [rod((0.23, s * 0.075, 0.76), (0.47, s * 0.062, 0.865), 0.045, 0.034) for s in S]           # the straps of the neck
    cord_ += [rod((-0.26, s * 0.040, 0.755), (0.12, s * 0.046, 0.775), 0.036, 0.040) for s in S]        # and of the back
    trunk = fuse(0.022, trunk, *cord_)

    def ribs(p, n):
        """Every rib shows, and the hollow behind the last."""
        side = np.clip((np.abs(p[:, 1]) - 0.055) / 0.05, 0, 1) * np.clip((0.745 - p[:, 2]) / 0.05, 0, 1) * np.clip((p[:, 2] - 0.44) / 0.06, 0, 1)
        x = p[:, 0] + 0.30 * (p[:, 2] - 0.6)
        run = np.clip((x + 0.115) / 0.03, 0, 1) * np.clip((0.235 - x) / 0.05, 0, 1)
        return side * run * 0.0105 * (np.abs(np.sin(x / 0.050 * np.pi)) ** 0.7 - 0.62)

    def heart(p, n):
        """Hottest over the shoulders and along the flank; the belly and the brisket have gone cold."""
        k = np.exp(-((p[:, 0] - 0.13) / 0.30) ** 2) * 1.05 + 0.45 * np.exp(-((p[:, 0] + 0.33) / 0.13) ** 2)
        k = k * np.clip((p[:, 2] - 0.48) / 0.22, 0, 1)
        return k * np.clip(0.86 + 1.6 * fbm(p, 5.5, 3, 4), 0.10, 1.10)
    body = sculpt(trunk, (-0.52, -0.21, 0.36), (0.64, 0.21, 0.97), 0.0032).push(ribs)
    b.wear('body', 'flank', skin, 2500, crust(body, heart, seed=3))

    # ---------------------------------------------------------------- hackles: volcanic glass forced up through the spine
    g = np.random.default_rng(21)
    shards, roots = [], []
    line = resample([(0.475, 0, 0.905), (0.36, 0, 0.880), (0.24, 0, 0.828), (0.08, 0, 0.795), (-0.10, 0, 0.785), (-0.28, 0, 0.782), (-0.42, 0, 0.750)], 12)
    tall = [0.085, 0.130, 0.175, 0.200, 0.175, 0.150, 0.118, 0.132, 0.100, 0.086, 0.070, 0.050]
    for i, (o, h) in enumerate(zip(line, tall)):
        y = (0.010 if i % 2 else -0.010)
        r = 0.020 + h * 0.105
        lean = 0.62 + 0.03 * i
        shards.append(talon([o + (0.012, y, -0.045), o + (-0.10 * h, y, h * 0.38), o + (-lean * 0.55 * h, y * 1.4, h * 0.76), o + (-lean * h * 1.12, y * 2, h * 1.04)], [r * 1.05, r, r * 0.62, 0.0015], 0.46))
        roots.append(egg(o + (0.004, y, -0.012), (r * 1.55, r * 1.05, 0.026)))
        for s in S:                      # lesser ones to either side
            if i in (0, 11):
                continue
            q = h * g.uniform(0.40, 0.66)
            u = o + (g.uniform(-0.03, 0.03), s * g.uniform(0.044, 0.062), -0.020)
            shards.append(talon([u - (0, 0, 0.03), u + (-0.18 * q, s * 0.16 * q, q * 0.5), u + (-0.85 * q, s * 0.42 * q, q * 0.98)], [0.019, 0.0145, 0.0012], 0.50, (0, 1, -0.35 * s)))
    chip = lambda p, n: 0.0030 * fbm(p, 26, 3, 2) + 0.0040 * np.minimum(noise(p, 15, 8), 0)
    b.wear('body', 'hackles', glass, 2300, sculpt(either(*shards), (-0.62, -0.17, 0.66), (0.52, 0.17, 1.08), 0.0026).push(chip))

    # ---------------------------------------------------------------- head: heavy jaws, low brow, cropped ears
    def blunt(v):
        """Modelled long and pressed short: a mastiff's muzzle, not a lizard's."""
        x, k = v[:, 0], np.clip((v[:, 0] - 0.50) / 0.14, 0, 1)
        k = k * k * (3 - 2 * k)
        f = np.clip((x - 0.66) / 0.15, 0, 1)
        return np.stack([np.where(x > 0.60, 0.60 + (x - 0.60) * 0.78, x), v[:, 1] * (1 + 0.20 * k + 0.24 * f), 0.785 + (v[:, 2] - 0.785) * (1 + 0.10 * k + 0.22 * f)], 1)
    skull = fuse(0.030,
                 egg((0.560, 0, 0.862), (0.108, 0.080, 0.072), (0, 10, 0)),
                 *[egg((0.572, s * 0.050, 0.822), (0.078, 0.040, 0.060), (0, 12, s * 6)) for s in S],
                 *[rod((0.640, s * 0.024, 0.846), (0.822, s * 0.017, 0.796), 0.042, 0.030) for s in S],
                 rod((0.610, 0, 0.890), (0.830, 0, 0.818), 0.026, 0.021))
    skull = fuse(0.013, skull, *[path([(0.560, s * 0.074, 0.905), (0.625, s * 0.062, 0.914), (0.688, s * 0.034, 0.882)], [0.014, 0.0215, 0.013]) for s in S],
                 *[rod((0.590, s * 0.082, 0.838), (0.690, s * 0.050, 0.836), 0.014, 0.012) for s in S])
    skull = carve(0.006, skull, *[egg((0.664, s * 0.062, 0.868), (0.026, 0.022, 0.014), (0, 16, -s * 24)) for s in S])
    skull = carve(0.005, skull, rod((0.60, 0, 0.762), (0.86, 0, 0.752), 0.031, 0.019, flat=((0, 0, 1), 0.8)))        # the roof of the mouth
    snout = fuse(0.010, egg((0.842, 0, 0.813), (0.025, 0.028, 0.022)), *[egg((0.838, s * 0.016, 0.806), (0.021, 0.015, 0.016)) for s in S])
    snout = carve(0.003, snout, *[egg((0.862, s * 0.0135, 0.813), (0.011, 0.0065, 0.0055), (0, 0, s * 28)) for s in S])
    skull = fuse(0.009, skull, snout)

    def snarl(p, n):
        """The lip drawn back in folds."""
        on = np.clip((p[:, 0] - 0.665) / 0.03, 0, 1) * np.clip((0.825 - p[:, 0]) / 0.03, 0, 1) * np.clip(np.abs(p[:, 1]) / 0.02, 0, 1)
        on = on * np.clip((0.872 - 0.33 * (p[:, 0] - 0.66) - p[:, 2]) / 0.03, 0, 1) * np.clip(0.55 + 1.6 * fbm(p, 22, 2, 3), 0, 1)
        return on * 0.0036 * np.sin((p[:, 0] * 0.9 - p[:, 2] * 0.75 + 0.010 * fbm(p, 16, 2, 6)) / 0.024 * 2 * np.pi)
    brow = lambda p, n: 0.80 * np.exp(-(np.linalg.norm((p - (0.655, 0, 0.88)) * (1, 0, 1), axis=1) / 0.062) ** 2) * np.clip(np.abs(p[:, 1]) / 0.03, 0, 1) + 0.55 * np.clip((0.56 - p[:, 0]) / 0.06, 0, 1)
    head = sculpt(skull, (0.42, -0.13, 0.73), (0.885, 0.13, 0.96), 0.0022).push(snarl).warp(blunt)
    b.wear('head', 'skull', skin, 1900, crust(head, brow, cell=0.036, deep=0.0040, wide=0.0040, seed=12))
    ears = []
    for s in S:
        out = fuse(0.006, talon([(0.545, s * 0.062, 0.895), (0.508, s * 0.094, 0.940), (0.462, s * 0.112, 0.975), (0.424, s * 0.118, 0.984)], [0.037, 0.036, 0.024, 0.003], 0.42, (0.75, s * 0.55, 0.35)))
        ears.append(carve(0.004, out, talon([(0.572, s * 0.078, 0.905), (0.528, s * 0.112, 0.946), (0.476, s * 0.128, 0.976)], [0.022, 0.021, 0.006], 0.5, (0.75, s * 0.55, 0.35))))
    b.wear('head', 'ears', skin, 420, crust(sculpt(either(*ears), (0.36, -0.15, 0.85), (0.62, 0.15, 1.05), 0.0021), lambda p, n: np.zeros(len(p)), cell=0.04, deep=0.002, wide=0.003, seed=7))
    b.wear('head', 'eyes', eye, 170, sculpt(either(*[egg((0.660, s * 0.0565, 0.867), (0.0150, 0.0115, 0.0066), (0, 16, -s * 24)) for s in S]), (0.62, -0.09, 0.84), (0.70, 0.09, 0.89), 0.0015).warp(blunt))
    b.wear('head', 'gullet', throat, 130, sculpt(egg((0.625, 0, 0.782), (0.085, 0.034, 0.024)), (0.52, -0.05, 0.74), (0.73, 0.05, 0.82), 0.003).warp(blunt))
    jaw = fuse(0.016, *[path([(0.555, s * 0.052, 0.792), (0.640, s * 0.041, 0.752), (0.800, s * 0.0165, 0.734)], [0.027, 0.0225, 0.0175]) for s in S], egg((0.807, 0, 0.732), (0.026, 0.024, 0.017)), egg((0.690, 0, 0.735), (0.105, 0.030, 0.013)))
    b.wear('mandible', 'jaw', skin, 620, crust(sculpt(jaw, (0.51, -0.1, 0.69), (0.85, 0.1, 0.83), 0.0023).warp(blunt), lambda p, n: 0.8 * np.clip((0.64 - p[:, 0]) / 0.06, 0, 1), cell=0.036, deep=0.0035, wide=0.0035, seed=15))
    b.wear('mandible', 'tongue', gum, 130, sculpt(path([(0.62, 0, 0.752), (0.72, 0, 0.757), (0.792, 0, 0.756)], [0.020, 0.0185, 0.011]), (0.57, -0.04, 0.72), (0.82, 0.04, 0.79), 0.0025).warp(blunt))

    def teeth(rows, seg):
        return join(*[cord(resample(P, 7 if seg > 4 else 3), np.interp(np.linspace(0, 1, 7 if seg > 4 else 3), [0, 0.45, 1], [r, r * 0.72, 0.0008]), seg=seg) for P, r in rows]).warp(blunt)
    upper, lower = [], []
    for s in S:
        upper.append(([(0.806, s * 0.0235, 0.790), (0.812, s * 0.0275, 0.758), (0.800, s * 0.0285, 0.722)], 0.0092))
        lower.append(([(0.788, s * 0.0195, 0.742), (0.797, s * 0.0235, 0.768), (0.790, s * 0.0250, 0.797)], 0.0080))
        for k, x in enumerate(np.linspace(0.655, 0.780, 6)):
            y, h = np.interp(x, [0.65, 0.80], [0.0455, 0.0265]), (0.030, 0.034, 0.026, 0.023, 0.020, 0.018)[k]
            z = np.interp(x, [0.65, 0.80], [0.796, 0.780])
            upper.append(([(x, s * y, z), (x + 0.002, s * (y + 0.002), z - h * 0.6), (x - 0.003, s * (y + 0.001), z - h)], 0.0078))
            lower.append(([(x - 0.010, s * (y - 0.005), 0.746), (x - 0.009, s * (y - 0.004), 0.746 + h * 0.55), (x - 0.013, s * (y - 0.005), 0.746 + h * 0.95)], 0.0070))
        for k in (0.0055, 0.0145):
            upper.append(([(0.834 - k * 0.5, s * k, 0.786), (0.838 - k * 0.5, s * k, 0.772), (0.834 - k * 0.5, s * k, 0.762)], 0.0048))
    b.wear('head', 'fangs', ivory, 400, teeth(upper, 10), teeth(upper, 4))
    b.wear('mandible', 'fangs', ivory, 330, teeth(lower, 10), teeth(lower, 4))

    # ---------------------------------------------------------------- tail: bare vertebrae, still alight inside
    spine = resample([(-0.41, 0, 0.690), (-0.53, 0, 0.660), (-0.64, 0, 0.560), (-0.745, 0, 0.465), (-0.860, 0, 0.440), (-0.965, 0, 0.500)], 15)
    thick = np.interp(np.linspace(0, 1, 15), [0, 0.25, 0.7, 1], [0.060, 0.041, 0.027, 0.004])
    tail = fuse(0.010, path(spine, thick * 0.86), *[egg(o, (r * 0.80, r * 1.06, r * 1.10)) for o, r in zip(spine[:-1], thick)])
    b.wear('tail', 'lash', skin, 700, crust(sculpt(tail, (-1.0, -0.08, 0.38), (-0.33, 0.08, 0.77), 0.0028), lambda p, n: np.clip((-0.50 - p[:, 0]) / 0.22, 0, 1.2), cell=0.034, deep=0.0045, wide=0.0055, seed=19))
    barbs = []
    for i in range(1, 12, 2):
        o, r = spine[i], thick[i]
        t = (spine[i + 1] - spine[i - 1]) / np.linalg.norm(spine[i + 1] - spine[i - 1])
        up = np.array((-t[2], 0, t[0])) * -1
        h = r * 1.9 + 0.012
        barbs.append(talon([o + up * r * 0.5, o + up * (r + h * 0.4) + t * h * 0.25, o + up * (r + h * 0.75) + t * h * 0.95], [r * 0.50, r * 0.34, 0.001], 0.55))
    b.wear('tail', 'barbs', glass, 420, sculpt(either(*barbs), (-1.0, -0.05, 0.38), (-0.38, 0.05, 0.80), 0.0024).push(lambda p, n: 0.0018 * fbm(p, 30, 3)))

    # ---------------------------------------------------------------- legs. One of each pair is set back: a beast never stands square.
    for s in S:
        side = 'L' if s > 0 else 'R'
        for front in (True, False):
            name = ('front' if front else 'rear') + side
            y = s * (0.112 if front else 0.108)
            if front:
                dx = 0.030 * s
                hip, bend = (0.265, y, 0.625), (0.170 + dx * 0.4, s * 0.130, 0.425)
                wrist, foot = (0.218 + dx, s * 0.132, 0.165), (0.262 + dx, s * 0.136, 0.034)
                top = fuse(0.030, egg((0.235, y, 0.640), (0.078, 0.052, 0.140), (0, 24, 0)), egg((0.305, y * 0.98, 0.565), (0.060, 0.050, 0.075)), egg((0.165, s * 0.122, 0.525), (0.062, 0.042, 0.100), (0, 12, 0)),
                           rod((0.300, s * 0.116, 0.550), bend, 0.056, 0.044))
                low = fuse(0.020, rod(bend, wrist, 0.043, 0.0245), egg((bend[0] + 0.012, bend[1], 0.360), (0.040, 0.035, 0.075), (0, -8, 0)), egg((bend[0] - 0.022, bend[1], 0.440), (0.024, 0.022, 0.030)),
                           egg(wrist, (0.030, 0.028, 0.034)), rod(wrist, (foot[0] - 0.012, foot[1], 0.052), 0.0245, 0.029))
            else:
                dx = -0.034 * s
                hip, bend = (-0.335, y, 0.655), (-0.232 + dx * 0.4, s * 0.134, 0.405)
                wrist, foot = (-0.432 + dx, s * 0.132, 0.232), (-0.362 + dx, s * 0.136, 0.034)
                top = fuse(0.030, egg((-0.315, y, 0.585), (0.112, 0.056, 0.140), (0, -20, 0)), egg((-0.395, y * 0.95, 0.610), (0.072, 0.048, 0.110), (0, 10, 0)), rod((-0.300, s * 0.118, 0.540), bend, 0.070, 0.050))
                low = fuse(0.018, rod(bend, wrist, 0.047, 0.0225), egg((-0.300 + dx * 0.6, s * 0.133, 0.365), (0.055, 0.034, 0.040), (0, -40, 0)), egg((wrist[0] - 0.012, wrist[1], wrist[2] + 0.006), (0.027, 0.021, 0.030)),
                           rod(wrist, (foot[0] - 0.022, foot[1], 0.052), 0.0225, 0.027))
            toes, claws = [egg((foot[0], foot[1], 0.036), (0.052, 0.046, 0.032), power=2.2)], []
            for j, fan in enumerate((-1.5, -0.5, 0.5, 1.5)):
                far = 0.060 - 0.010 * abs(fan)
                tx, ty = foot[0] + far, foot[1] + fan * 0.0245
                toes.append(fuse(0.006, rod((foot[0] + 0.010, foot[1] + fan * 0.019, 0.046), (tx - 0.006, ty, 0.040), 0.018, 0.019), egg((tx + 0.008, ty, 0.025), (0.022, 0.0135, 0.020))))
                claws.append(talon([(tx + 0.016, ty, 0.030), (tx + 0.040, ty + fan * 0.003, 0.028), (tx + 0.062, ty + fan * 0.005, 0.004)], [0.0105, 0.0085, 0.0012], 0.7))
            low = fuse(0.007, fuse(0.022, low, toes[0]), *toes[1:])
            low = carve(0.004, low, lambda p: p[:, 2] - 0.004)
            at = np.array(hip)
            limb = lambda p, n: np.clip((p[:, 2] - 0.47) / 0.16, 0, 1) * np.clip(0.64 + 1.6 * fbm(p, 6, 3, 8 + s), 0, 0.95)
            shin = lambda p, n: 0.70 * np.exp(-((p[:, 2] - wrist[2] - 0.015) / 0.055) ** 2) * np.clip(0.75 + 1.6 * fbm(p, 9, 3, 5 + s), 0, 1)
            b.joint(name, 'body', hip)
            b.joint(name + 'Paw', name, bend)
            lo, hi = np.array((min(hip[0], bend[0]) - 0.17, y - 0.12, bend[2] - 0.09)), np.array((max(hip[0], bend[0]) + 0.17, y + 0.12, 0.82))
            b.wear(name, 'muscle', skin, 640, crust(sculpt(top, lo, hi, 0.0032), limb, cell=0.070, deep=0.007, wide=0.0056, seed=30 + front + (s > 0) * 2))
            lo, hi = np.array((min(wrist[0], bend[0]) - 0.09, s * 0.134 - 0.085, -0.005)), np.array((foot[0] + 0.12, s * 0.134 + 0.085, bend[2] + 0.09))
            lo[0] = min(lo[0], foot[0] - 0.09); hi[0] = max(hi[0], bend[0] + 0.09)
            b.wear(name + 'Paw', 'shank', skin, 860, crust(sculpt(low, lo, hi, 0.0028), shin, cell=0.046, deep=0.0045, wide=0.0036, seed=40 + front + (s > 0) * 2))
            b.wear(name + 'Paw', 'claws', glass, 130, sculpt(either(*claws), np.array((foot[0] + 0.03, foot[1] - 0.07, -0.004)), np.array((foot[0] + 0.14, foot[1] + 0.07, 0.05)), 0.0018))
    b.finish('magmahound', size, mesh_only)


def crawler(size, mesh_only):
    from claw import masonry
    b = Beast()
    shell = iron('chitin', tone=0.119, tint=(0.62,0.45,1.0), hammer=0.53, ash=0.38, rust=0.14)
    slate = masonry('shale', (0.098,0.084,0.131))
    amethyst = iron('amethyst', tone=0.32, tint=(0.42,0.29,1), ash=0.07, rust=0.08, rough=0.21, polish=0.94)
    blue = fire('heart', (0.064,0.48,1.0), 3.6)
    b.joint('body', None, (0,0,0.355))
    b.joint('head', 'body', (0.288,0,0.383))
    b.joint('mandible', 'head', (0.428,0,0.322))
    carapace = fuse(0.048, egg((-0.174,0,0.398),(0.35,0.291,0.245),power=2.36),egg((0.162,0,0.36),(0.23,0.244,0.194)))
    b.wear('body','thorax',shell,1800,sculpt(carapace,(-0.565,-0.323,0.115),(0.43,0.326,0.68),0.004).push(lambda p,n: 0.015*fbm(p,10,4)))
    for i in range(4):
        x = -0.365+0.136*i
        width = (0.243,0.293,0.301,0.273)[i]
        a = np.linspace(-1.97,1.97,72)
        seam = np.stack([x + 0.042*np.cos(2*a), width*np.sin(a), 0.39 + width*0.84*np.cos(a)],1)
        b.wear('body','plates',slate,330,cord(seam,0.044,seg=15).push(lambda p,n:0.009*fbm(p,16,3)))
        b.wear('body','cracks',blue,120,cord(seam+np.array([0.044,0,0]),0.009))
    mask = fuse(0.018,egg((0.378,0,0.39),(0.167,0.185,0.157),power=2.6),*[rod((0.444,0,0.494),(0.381,s*0.191,0.449),0.058,0.038) for s in (-1,1)])
    b.wear('head','mask',shell,1100,sculpt(mask,(0.18,-0.249,0.20),(0.574,0.254,0.592),0.004).push(lambda p,n: 0.006*fbm(p,16,4)))
    for s in (-1,1):
        b.wear('head','eyes',blue,245,lumps([(0.523,s*0.068,0.44),(0.503,s*0.114,0.43),(0.454,s*0.158,0.423)], [0.035,0.03,0.021],43))
        fang = path([(0.393,s*0.123,0.318),(0.504,s*0.171,0.285),(0.616,s*0.107,0.29),(0.66,s*0.046,0.39)], [0.059,0.044,0.027,0.002])
        b.wear('mandible','tusk',amethyst,470,sculpt(fang,(0.29,-0.25,0.192),(0.7,0.25,0.43),0.004))
        side = 'L' if s>0 else 'R'
        b.joint('spine'+side,'body',(-0.13,0.108*s,0.543))
        for i,(x,h) in enumerate([(-0.337,0.895),(-0.147,1.094),(0.022,0.962),(0.171,0.779)]):
            # Weathered hexagonal mineral growth with a crooked termination.
            def quartz(p):
                z = p[:,2]
                xx = p[:,0]-x+0.37*(z-0.55)
                yy = p[:,1]*s-0.102-0.32*(z-0.55)
                radius = np.maximum(abs(xx),abs(xx)*0.5+abs(yy)*0.866)
                return np.maximum.reduce([radius-0.078,0.431-z,(z-h)*0.45+radius-xx*0.18])
            shard = sculpt(quartz,(x-0.34,-0.43,0.4),(x+0.159,0.43,h+0.03),0.005).push(lambda p,n:0.006*fbm(p,24,3))
            b.wear('spine'+side,'prism',amethyst if i%2==0 else blue,395,shard)
        for leg,x in [('front',0.218),('middle',0),('rear',-0.244)]:
            name = leg+side
            at = (x,s*0.172,0.331)
            hinge = (x*1.79,s*(0.481-abs(x)*0.17),0.486)
            b.joint(name,'body',at)
            b.joint(name+'Paw',name,hinge)
            arm = fuse(0.018,rod(at,hinge,0.08,0.054),egg(hinge,(0.074,0.071,0.08)))
            b.wear(name,'coxa',shell,420,sculpt(arm,(min(x,hinge[0])-0.1,min(at[1],hinge[1])-0.11,0.233),(max(x,hinge[0])+0.1,max(at[1],hinge[1])+0.11,0.589),0.005))
            toe = path([hinge, (x*2.08,s*0.543,0.373),(x*2.18,s*0.60,0.187),(x*2.31,s*0.579,0.008)],[0.056,0.066,0.042,0.006])
            b.wear(name+'Paw','hook',slate,566,sculpt(toe,(min(x*2.4,hinge[0])-0.09,min(0,s*0.709),-0.01),(max(x*2.4,hinge[0])+0.09,max(0,s*0.709),0.56),0.005).push(lambda p,n:0.005*fbm(p,12,4)))
    b.finish('crystalcrawler', size, mesh_only)
