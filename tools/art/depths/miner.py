"""The Forgotten Miner, last of the lost shift: a starved giant of a man, a drill strapped on where his left hand was."""
import math
import sys
import time

import lab
import bpy
import numpy as np
from mathutils import Matrix, Vector

import kit
from forge import *
from guard import Figure, buckle, fist, lathed


def land(f, pts, way, lift=0.0, steps=60):
    """Slides points along `way` until they lie on the surface of f."""
    p = np.asarray(pts, F4).copy()
    w = np.asarray(way, F4)
    w = w / np.linalg.norm(w, axis=-1, keepdims=True)
    for _ in range(steps):
        p = p + w * np.clip(f(p) - lift, -0.02, 0.05)[:, None] * 0.75
    return p


def wound(R, z0, z1, wide, thick, turns, sx=1.0, sy=1.0, wob=0.0, seed=0, cx=0.0):
    """Cloth strips wound round a limb of radius R(z)."""
    n = int(turns * 40)
    t = np.linspace(0, 1, n)
    a = t * turns * math.tau
    z = z0 + (z1 - z0) * t + wob * noise(np.stack([t * turns * 1.3, t * 0, t * 0], 1), 1.0, seed)
    r = R(z) * (1 + 0.012 * np.sin(a * 3 + seed))
    c, s = np.cos(a), np.sin(a)
    return cord(np.stack([cx + c * r * sx, s * r * sy, z], 1), 1.0, flat=(wide, thick), normals=np.stack([c, s, a * 0], 1))


class Miner(Figure):
    hip_h, hip_w, thigh, shin, ankle, spine = 0.925, 0.118, 0.44, 0.42, 0.085, 0.30
    shoulder, neck, upper, fore = (0.02, 0.262, 0.165), (0.085, 0.0, 0.205), 0.33, 0.335

    def __init__(self, powder=False):
        super().__init__("miner")
        self.skin = flesh("m_skin", (0.215, 0.165, 0.138), (0.12, 0.050, 0.040), 0.88)
        self.rust = iron("m_rust", tone=0.105, rust=0.52, wear=0.9, ash=0.45, hammer=0.65, rough=0.5)
        self.steel = iron("m_steel", tone=0.17, rust=0.42, wear=1.0, ash=0.2, hammer=0.4, rough=0.4)
        self.lt = hide("m_hide", (0.075, 0.040, 0.022), worn=0.75, ash=0.35)
        self.dl = hide("m_dark", (0.036, 0.022, 0.015), worn=0.6, ash=0.35)
        self.cloth = weave("m_trouser", color=(0.060, 0.047, 0.036), soak=0.65)
        self.linen = weave("m_wrap", color=(0.215, 0.168, 0.115), soak=0.60)
        self.torso_()
        self.right_arm()
        if powder:
            self.throwing_arm()
        else:
            self.drill()
        self.legs_()
        self.hips_()
        self.head_()
        if powder:
            self.powder_rack()
        else:
            self.pack()
        self.pick()

    # -------------------------------------------------------------- the trunk: skin over ribs
    def torso_(self):
        two = lambda fn: [fn(1), fn(-1)]
        f = fuse(0.055, egg((-0.012, 0, 0.035), (0.142, 0.182, 0.200)), egg((0.006, 0, -0.185), (0.126, 0.152, 0.185)),
                 *two(lambda s: rod((-0.065, s * 0.020, 0.185), (0.004, s * 0.215, 0.172), 0.056, 0.050)),
                 *two(lambda s: rod((-0.070, s * 0.125, 0.11), (-0.040, s * 0.105, -0.17), 0.062, 0.034)))
        f = fuse(0.020, f, *two(lambda s: egg((0.098, s * 0.086, 0.080), (0.046, 0.090, 0.060), (s * -14, 12, s * 18))), rod((-0.02, 0, 0.16), (0.075, 0, 0.265), 0.064, 0.056))
        f = fuse(0.012, f, *two(lambda s: rod((0.110, s * 0.018, 0.152), (0.040, s * 0.175, 0.182), 0.0125, 0.0120)),
                 *two(lambda s: rod((0.118, s * 0.012, 0.165), (0.112, s * 0.040, 0.262), 0.010, 0.013)), *[ball((-0.150 + 0.05 * abs(k / 9 - 0.45), 0, -0.22 + k * 0.042), 0.017) for k in range(10)])
        self.body = f
        m = sculpt(f, (-0.22, -0.30, -0.33), (0.20, 0.30, 0.33), 0.0034)

        def ribs(p, n):
            y = np.abs(p[:, 1])
            on = np.clip((0.075 - p[:, 2]) / 0.05, 0, 1) * np.clip((p[:, 2] + 0.19) / 0.05, 0, 1) * np.clip((y - 0.045) / 0.05, 0, 1)
            w = 0.5 + 0.5 * np.cos((p[:, 2] + 0.42 * y - 0.10 * p[:, 0]) / 0.041 * math.tau)
            return on * 0.0095 * (w ** 1.5 - 0.6) + 0.0030 * fbm(p, 13, 4) + 0.0016 * fbm(p * A(1, 1, 4), 22, 3, 2)
        self.wear("chest", "torso", self.skin, m.push(ribs))
        # A rag about the neck
        rag = []
        for k, (r, z, th) in enumerate(((0.108, 0.196, 0.026), (0.096, 0.226, 0.025), (0.118, 0.178, 0.020))):
            a = np.linspace(0, math.tau, 80, endpoint=False)
            rag.append(cord(np.stack([0.030 + np.cos(a) * r * 1.02 + 0.012 * k, np.sin(a) * r * 1.05, z - 0.045 * np.cos(a) + 0.010 * np.sin(a * 2 + k)], 1), th, seg=26, closed=True, lobes=5, lobe=0.13, twist=0.09))
        self.wear("chest", "neckrag", self.linen, join(*rag).push(lambda p, n: 0.0050 * fbm(p, 20, 4)))
        # The bib of the apron, laid on the breast
        nu, nv = 56, 70
        u, v = np.meshgrid(np.linspace(-1, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing="ij")
        u, v = u.ravel(), v.ravel()
        wide = 0.092 + 0.075 * np.clip((v - 0.15) / 0.85, 0, 1) ** 0.8
        an = u * wide / 0.150
        out_ = np.stack([np.cos(an), np.sin(an), an * 0], 1)
        P = land(f, out_ * 0.34 + np.stack([an * 0, an * 0, 0.105 - 0.42 * v], 1), -out_, 0.010)
        G_ = P.reshape(nu + 1, nv + 1, 3)
        for _ in range(26):                       # leather bridges hollows
            H = G_.copy()
            H[1:-1, 1:-1] = (G_[2:, 1:-1] + G_[:-2, 1:-1] + G_[1:-1, 2:] + G_[1:-1, :-2]) / 4
            G_[..., 0] = np.maximum(H[..., 0], G_[..., 0] - 0.0002)
        P = G_.reshape(-1, 3) + np.stack([0.006 * fbm(np.stack([u * 1.1, v * 2.6, u * 0], 1), 1.6, 4), u * 0, u * 0], 1)
        F = grid_faces(nu, nv)[:, ::-1]
        if (M(P, F).normals()[:, 0]).mean() < 0:
            F = F[:, ::-1]
        self.wear("chest", "bib", self.lt, fabric(P, F, 0.0075))
        q = P.reshape(nu + 1, nv + 1, 3)
        hem = np.concatenate([q[2, ::-1][:-4], q[2:-2, 3], q[-3][4:]])
        self.wear("chest", "bib_stitch", self.dl, *[cord([hem[i] + (0.006, 0, 0), hem[i + 1] * 0.4 + hem[i + 2] * 0.6 + (0.006, 0, 0)], 0.0019, seg=6) for i in range(0, len(hem) - 3, 3)])
        self.wear("chest", "bib_rivets", self.steel, studs([(q[i, 3] + (0.004, 0, 0), (1, 0, 0.2)) for i in (4, nu - 4)], 0.0095))
        # Straps: the apron's over both shoulders, and the pauldron's across the breast
        def strap(pts, way, wide_, lift=0.012, n=60, mat=None, name="strap"):
            c = resample(pts, n)
            for _ in range(40):          # down the slope of the field, so that nothing slides past a shoulder
                e = 2e-3
                g_ = np.stack([f(c + A(e, 0, 0)) - f(c - A(e, 0, 0)), f(c + A(0, e, 0)) - f(c - A(0, e, 0)), f(c + A(0, 0, e)) - f(c - A(0, 0, e))], 1)
                g_ /= np.maximum(np.linalg.norm(g_, axis=1, keepdims=True), 1e-9)
                c = (c - g_ * np.clip(f(c.astype(F4)) - lift, -0.03, 0.03)[:, None] * 0.7).astype(F4)
            c = resample(c[::4], n)
            e = 1e-3
            N = np.stack([f(c + A(e, 0, 0)) - f(c - A(e, 0, 0)), f(c + A(0, e, 0)) - f(c - A(0, e, 0)), f(c + A(0, 0, e)) - f(c - A(0, 0, e))], 1)
            self.wear("chest", name, mat or self.dl, cord(c, 1.0, flat=(wide_, 0.007), normals=N))
            return c, N
        away = lambda c: -(c - A(-0.01, 0, 0.02)) * A(1, 1, 1)
        for s in ():
            strap([(0.20, s * 0.080, 0.085), (0.15, s * 0.115, 0.20), (0.0, s * 0.125, 0.30), (-0.16, s * 0.105, 0.21), (-0.24, s * 0.06, 0.05), (-0.22, s * 0.03, -0.10)], away, 0.030)
        c, N = strap([(-0.12, 0.20, 0.28), (0.05, 0.19, 0.30), (0.20, 0.10, 0.17), (0.26, -0.02, 0.02), (0.20, -0.16, -0.10), (0.05, -0.26, -0.16), (-0.14, -0.20, -0.18), (-0.25, -0.02, -0.08), (-0.24, 0.14, 0.08), (-0.17, 0.20, 0.22)],
                     away, 0.042, 0.021, 110, self.lt, "baldric")
        self.wear("chest", "baldric_buckle", self.steel, buckle(c[38] + N[38] / np.linalg.norm(N[38]) * 0.004, N[38], 0.060, 0.052, 0.0055),
                  studs([(c[i] + N[i] / np.linalg.norm(N[i]) * 0.003, N[i]) for i in range(16, 62, 5) if abs(i - 38) > 3], 0.0062))

    # -------------------------------------------------------------- the arm he has left.  x: outwards, y: forwards when mirrored, z: down
    @staticmethod
    def arm_flesh():
        up = fuse(0.016, rod((0, 0, -0.01), (0, 0, 0.33), 0.043, 0.037), rod((0.002, 0.024, 0.085), (0.0, 0.018, 0.275), 0.028, 0.020, 0.021), rod((0.0, -0.027, 0.07), (0, -0.020, 0.27), 0.031, 0.021, 0.018),
                  rod((0.025, 0.002, 0.15), (0.020, 0.0, 0.31), 0.017, 0.019), egg((0.012, 0.004, 0.012), (0.066, 0.076, 0.098)), egg((-0.020, 0.010, 0.010), (0.060, 0.062, 0.080)))
        lo = fuse(0.013, rod((0, 0, -0.005), (0, 0, 0.25), 0.036, 0.027), rod((0.020, 0.020, -0.045), (0.008, 0.012, 0.18), 0.026, 0.011, 0.018), rod((-0.020, 0.010, -0.01), (-0.006, 0.004, 0.18), 0.027, 0.013, 0.014),
                  rod((0.012, -0.022, -0.01), (0.008, -0.008, 0.19), 0.024, 0.013, 0.011), rod((-0.008, -0.024, -0.02), (0.012, -0.014, 0.245), 0.014, 0.011))
        fine = lambda p, n: 0.0018 * fbm(p * A(1, 1, 0.5), 26, 4) + 0.0016 * fbm(p, 60, 2) - 0.0014 * np.exp(-(noise(p * A(1, 1, 0.45), 15, 4) / 0.10) ** 2)
        veins = lambda R, seed: [cord(R(np.linspace(0, 1, 40), k), 0.0024, seg=7) for k in range(3)]
        U = sculpt(up, (-0.12, -0.11, -0.11), (0.10, 0.11, 0.37), 0.0026).push(fine)
        L = sculpt(lo, (-0.08, -0.08, -0.08), (0.08, 0.08, 0.28), 0.0022).push(fine)

        def vein(f, a0, z0, z1, sway, seed):
            z = np.linspace(z0, z1, 46)
            a = a0 + sway * np.sin(np.linspace(0, 6, 46) + seed) + 0.25 * noise(np.stack([z * 20, z * 0, z * 0], 1), 1, seed)
            w = np.stack([np.cos(a), np.sin(a), a * 0], 1)
            return cord(land(f, w * 0.12 + np.stack([a * 0, a * 0, z], 1), -w, -0.0004), 0.0023, seg=7)
        Vn = [vein(lo, 0.55, 0.0, 0.24, 0.22, 1), vein(lo, 1.5, 0.03, 0.22, 0.3, 2), vein(lo, -0.5, 0.05, 0.24, 0.25, 4)]
        Un = [vein(up, 1.15, 0.09, 0.32, 0.15, 3)]
        return join(U, *Un), join(L, *Vn), up, lo

    def right_arm(self):
        U, L, up, lo = self.arm_flesh()
        self.wear("upperR", "arm", self.skin, U.copy().mirror())
        self.wear("foreR", "forearm", self.skin, L.copy().mirror())
        self.wear("elbowR", "elbow", self.skin, sculpt(fuse(0.02, egg((0, 0, 0), (0.041, 0.043, 0.046)), ball((0.010, 0.034, 0.0), 0.020)), (-0.07, -0.07, -0.07), (0.07, 0.07, 0.07), 0.003).push(lambda p, n: 0.0024 * fbm(p, 28, 3)))
        self.U, self.up = U, up
        el = [cord(np.stack([np.cos(q) * 0.050, np.sin(q) * 0.053, z0 + 0.012 * np.sin(q + ph)], 1), 1.0, flat=(0.034, 0.006), closed=True, normals=np.stack([np.cos(q), np.sin(q), q * 0], 1)) for z0, ph in ((-0.040, 0), (-0.018, 2), (0.006, 4), (0.030, 1)) for q in (np.linspace(0, math.tau, 40, endpoint=False),)]
        self.wear("elbowR", "elbow_bind", self.linen, *el, sculpt(egg((0, 0, 0), (0.049, 0.052, 0.054)), (-0.07, -0.07, -0.07), (0.07, 0.07, 0.07), 0.004).push(lambda p, n: 0.003 * fbm(p, 22, 3)))
        self.wear("foreR", "wrist_wrap", self.linen, wound(lambda z: np.interp(z, [0.10, 0.19, 0.25], [0.049, 0.037, 0.034]), 0.118, 0.248, 0.030, 0.0045, 7.5, 1.0, 0.95, 0.010, 3).push(lambda p, n: 0.0022 * fbm(p, 34, 3)))
        # A shackle, and what is left of its chain
        cuff = carve(0.003, drum((0, 0, 0.100), (0, 0, 1), 0.066, 0.021, 0.006), drum((0, 0, 0.1), (0, 0, 1), 0.056, 0.05))
        cuff = either(cuff, ring((-0.010, -0.080, 0.100), (0, 0, 1), 0.015, 0.0055), block((0.0, 0.068, 0.100), (0.018, 0.010, 0.017), 0.004))
        self.wear("foreR", "shackle", self.rust, sculpt(cuff, (-0.08, -0.11, 0.07), (0.08, 0.09, 0.13), 0.0024).push(lambda p, n: 0.0012 * fbm(p, 30, 3)))
        F = fist(1.16, plated=False).push(lambda p, n: 0.0013 * fbm(p, 45, 3) + 0.0010 * fbm(p, 110, 2))
        self.grips(left=False)
        self.wear("fistR", "hand", self.skin, F)
        t = np.linspace(-0.5, 0.5, 16)
        W = [cord(np.stack([-0.052 + 0.0 * t + k * 0.012, 0.052 * np.cos(t * 2.6) * 1.05 - 0.006, t * 0.115 + k * 0.006], 1), 1.0, flat=(0.019, 0.0035), normals=np.stack([t * 0, np.cos(t * 2.2), np.sin(t * 2.2)], 1)) for k in range(2)]
        self.wear("fistR", "hand_wrap", self.linen, *W)

    # -------------------------------------------------------------- the drill
    def throwing_arm(self):
        # The powder crew still have both arms. Mirror the flesh and the bindings, not the shackle.
        for bone, name, mesh, _ in list(self.parts):
            if name in ('arm', 'forearm', 'elbow', 'elbow_bind', 'wrist_wrap'):
                self.wear(bone[:-1] + 'L', name, self.linen if 'bind' in name or 'wrap' in name else self.skin, mesh.copy().mirror())
        self.wear('handL', 'hand', self.dl, fist(1.20, plated=False).mirror())
        charge = fuse(0.005, ball((0,0,0.058), 0.068), drum((0,0,0.126), (0,0,1), 0.023, 0.016, 0.003))
        self.wear('off', 'bomb', self.rust, sculpt(charge, (-0.08,-0.08,-0.02), (0.08,0.08,0.15), 0.003))
        self.wear('off', 'wick', self.linen, cord([(0,0,0.14), (0.012,0,0.186), (0.05,0,0.196)], 0.007))
        self.wear('off', 'spark', fire('wick_light', (1,0.34,0.042), 12), sculpt(egg((0.05,0,0.20), (0.014,0.014,0.026)), (0.03,-0.02,0.16), (0.07,0.02,0.24), 0.002))

    def powder_rack(self):
        red = hide('powder_red', (0.28,0.033,0.012), worn=0.84, ash=0.28)
        for y in (-0.092, 0, 0.092):
            case = lathed([(0.039,-0.20), (0.046,-0.19), (0.045,0.244), (0.037,0.26), (0.002,0.26)], off=(-0.21,y,0), nu=44, nv=20, t=0.006)
            self.wear('chest', 'canister', red, case.mesh)
            self.wear('chest', 'fuse', self.linen, cord([(-0.21,y,0.25), (-0.24,y,0.30), (-0.273,y,0.31)], 0.008))
        for z in (-0.126,0.154):
            a = np.linspace(0, math.tau, 80, endpoint=False)
            self.wear('chest', 'rack', self.steel, cord(np.stack([-0.19+0.088*np.cos(a),0.15*np.sin(a),z+0*a],1), 0.014, closed=True))

    def drill(self):
        s, r = self.steel, self.rust
        self.wear("upperL", "arm", self.skin, self.U.copy())
        self.wear("elbowL", "elbow_wrap", self.dl, sculpt(egg((0, 0, 0), (0.058, 0.060, 0.060)), (-0.08, -0.08, -0.08), (0.08, 0.08, 0.08), 0.004).push(lambda p, n: 0.004 * fbm(p * A(1, 1, 2.5), 16, 3)))
        # Plate off an ore cart, beaten round for a shoulder
        dome = [(0.020, -0.150), (0.085, -0.142), (0.138, -0.105), (0.166, -0.040), (0.174, 0.045)]
        top = lathed(dome, (-120, 120), sx=0.95, sy=1.10, off=(-0.030, 0, 0), nu=110, nv=60, t=0.009, dents=0.0065, cell=0.050, warp=0.009, seed=7, nicks=0.10)
        l2 = lathed([(0.158, 0.030), (0.160, 0.075), (0.146, 0.120)], (-100, 100), sx=0.88, sy=1.0, off=(-0.024, 0, 0), nu=90, nv=26, t=0.007, dents=0.0045, seed=17, nicks=0.22)
        self.wear("upperL", "pauldron", r, top.mesh, l2.mesh)
        band = [top.on(u, v, 0.003) for u, v in zip(np.full(26, 0.36), np.linspace(0.1, 0.96, 26))]
        band2 = [top.on(u, v, 0.003) for u, v in zip(np.full(26, 0.66), np.linspace(0.1, 0.96, 26))]
        self.wear("upperL", "pauldron_bands", s, *[cord([p for p, _ in b], 1.0, flat=(0.026, 0.007), normals=[n for _, n in b]) for b in (band, band2)])
        self.wear("upperL", "pauldron_rivets", s, top.studs([(u, v) for u in (0.36, 0.66) for v in (0.24, 0.48, 0.72, 0.93)] + [(k / 11, 0.93) for k in range(12)], 0.0095), l2.studs([(k / 7, 0.4) for k in range(8)], 0.0085))
        for z in (0.170, 0.235):
            a = np.linspace(0, math.tau, 44, endpoint=False)
            w = np.stack([np.cos(a), np.sin(a), a * 0], 1)
            P = land(self.up, w * 0.13 + A(0, 0, z), -w, 0.004)
            self.wear("upperL", "arm_strap", self.dl, cord(P, 1.0, flat=(0.032, 0.007), closed=True, normals=w))
            self.wear("upperL", "arm_buckle", s, buckle(P[5], w[5], 0.044, 0.040))
        # The housing, over the stump and forearm
        prof = [(0.046, -0.010), (0.066, 0.000), (0.078, 0.030), (0.083, 0.075), (0.083, 0.150), (0.098, 0.168), (0.106, 0.200), (0.106, 0.262), (0.094, 0.290), (0.060, 0.300), (0.052, 0.330)]
        hs = fuse(0.006, turned(prof), ring((0, 0, 0.030), (0, 0, 1), 0.079, 0.008), ring((0, 0, 0.158), (0, 0, 1), 0.090, 0.008), ring((0, 0, 0.268), (0, 0, 1), 0.106, 0.009))
        slot = [block((math.cos(a) * 0.1, math.sin(a) * 0.1, 0.228), (0.030, 0.0075, 0.022), 0.006, (0, 0, math.degrees(a))) for a in np.arange(7) / 7 * math.tau + 0.2]
        hs = carve(0.004, hs, *slot)
        self.wear("foreL", "housing", r, sculpt(hs, (-0.13, -0.13, -0.03), (0.13, 0.13, 0.35), 0.003).push(lambda p, n: 0.0030 * (planish(p, 0.034, 5) - 0.4) + 0.0022 * fbm(p, 12, 3)))
        self.wear("foreL", "housing_heat", ember("m_core", 4.0, 0.3), sculpt(turned([(0.080, 0.19), (0.086, 0.21), (0.086, 0.25), (0.080, 0.265)]), (-0.1, -0.1, 0.18), (0.1, 0.1, 0.28), 0.004))
        riv = [((math.cos(a) * 0.084, math.sin(a) * 0.084, z), (math.cos(a), math.sin(a), 0)) for z in (0.052, 0.134) for a in np.arange(12) / 12 * math.tau]
        # long bars bracing it to the elbow, a crank and its gear
        bars = [block((math.cos(a) * 0.089, math.sin(a) * 0.089, 0.085), (0.007, 0.014, 0.075), 0.004, (0, 0, math.degrees(a))) for a in (0.4, 2.5, 4.6)]
        self.wear("foreL", "braces", s, sculpt(either(*bars), (-0.12, -0.12, 0.0), (0.12, 0.12, 0.17), 0.003), studs(riv, 0.0065))
        gx = 0.128
        th = lambda p: np.arctan2(p[:, 2] - 0.095, p[:, 1])
        rad = lambda p: np.hypot(p[:, 1], p[:, 2] - 0.095)
        gear = lambda p: np.maximum((rad(p) - (0.066 + 0.0065 * np.clip(np.cos(th(p) * 16) * 2.2, -1, 1))) * 0.6, np.abs(p[:, 0] - gx) - 0.0085)
        gear = carve(0.003, gear, *[drum((gx, math.cos(a) * 0.036, 0.095 + math.sin(a) * 0.036), (1, 0, 0), 0.0125, 0.05) for a in np.arange(5) / 5 * math.tau])
        gear = fuse(0.004, gear, drum((gx - 0.012, 0, 0.095), (1, 0, 0), 0.016, 0.040, 0.004))
        crank = fuse(0.006, rod((gx + 0.026, 0, 0.095), (gx + 0.026, 0.060, 0.050), 0.0085), rod((gx + 0.022, 0.060, 0.050), (gx + 0.085, 0.062, 0.048), 0.0080))
        self.wear("foreL", "gear", s, sculpt(either(gear, crank), (0.07, -0.09, 0.0), (0.23, 0.09, 0.19), 0.0024))
        self.wear("foreL", "crank_grip", timber("m_grip"), sculpt(rod((gx + 0.045, 0.061, 0.049), (gx + 0.090, 0.062, 0.048), 0.0145, 0.0135), (0.15, 0.03, 0.02), (0.24, 0.09, 0.08), 0.003))
        # The auger: one long twisted flute, bright along its lip
        z0, z1 = 0.305, 0.930

        def auger(p):
            t = np.clip((p[:, 2] - z0) / (z1 - z0), 0, 1)
            R = 0.092 * (1 - t) ** 0.80 + 0.0045
            r_ = np.hypot(p[:, 0], p[:, 1])
            ph = np.arctan2(p[:, 1], p[:, 0]) / math.tau - (p[:, 2] - z0) / (0.150 - 0.062 * t)
            w = ph - np.floor(ph)
            lip = np.where(w < 0.80, (w / 0.80) ** 1.7, (1 - w) / 0.20)
            return np.maximum((r_ - R * (0.50 + 0.50 * lip)) * 0.40, np.maximum(z0 - p[:, 2], p[:, 2] - z1))
        self.joint("drill", lambda r, q: r.M["foreL"].copy())
        self.wear("drill", "auger", iron("m_auger", tone=0.20, rust=0.30, wear=1.0, ash=0.1, hammer=0.25, rough=0.32, polish=0.62), sculpt(auger, (-0.11, -0.11, z0 - 0.01), (0.11, 0.11, z1 + 0.01), 0.0024).push(lambda p, n: 0.0016 * fbm(p, 24, 4) - 0.003 * np.clip(noise(p, 45, 2) - 0.45, 0, 1)))

    # -------------------------------------------------------------- legs
    def legs_(self):
        fold = lambda p, n: 0.0060 * fbm(p * A(1, 1, 2.6), 9, 4) + 0.0100 * (0.42 - np.abs(noise(p * A(1, 1, 2.2) + 0.02 * p[:, 1:2], 8.5, 7)) - 0.5 * np.abs(noise(p * A(1, 1, 1.7), 17, 9))) + 0.0045 * np.sin(p[:, 2] * 95 + 5 * noise(p, 7, 3)) * np.clip((p[:, 2] - 0.20) / 0.15, 0, 1)
        self.pair("thigh", "trouser", self.cloth, sculpt(fuse(0.04, rod((-0.004, 0, -0.01), (0.002, 0, 0.45), 0.104, 0.074), egg((0.012, 0, 0.16), (0.095, 0.092, 0.17))), (-0.14, -0.14, -0.14), (0.14, 0.14, 0.55), 0.0045).push(fold))
        pad = lathed([(0.080, -0.070), (0.092, -0.030), (0.095, 0.015), (0.084, 0.070)], (-78, 78), sx=1.03, sy=0.98, nu=56, nv=40, t=0.009, dents=0.002, warp=0.005, seed=3)
        self.pair("knee", "kneepad", self.lt, pad.mesh)
        self.pair("knee", "kneepad_studs", self.steel, pad.studs([(u, v) for u in (0.08, 0.92) for v in (0.12, 0.5, 0.88)] + [(0.36, 0.06), (0.64, 0.06), (0.36, 0.94), (0.64, 0.94)], 0.0068))
        self.pair("knee", "knee_cloth", self.cloth, sculpt(egg((-0.002, 0, 0), (0.080, 0.080, 0.092)), (-0.1, -0.1, -0.11), (0.1, 0.1, 0.11), 0.004).push(lambda p, n: 0.007 * fbm(p * A(1, 1, 2.2), 13, 4)))
        for z in (-0.048, 0.050):
            a = np.linspace(math.radians(70), math.radians(290), 30)
            self.pair("knee", "knee_strap", self.dl, cord(np.stack([np.cos(a) * 0.088, np.sin(a) * 0.088, np.full(30, z)], 1), 1.0, flat=(0.020, 0.006), normals=np.stack([np.cos(a), np.sin(a), a * 0], 1)))
        calf = fuse(0.04, rod((0.002, 0, 0.02), (0, 0, 0.40), 0.066, 0.054), egg((-0.024, 0, 0.14), (0.056, 0.064, 0.13)))
        R = lambda z: np.interp(z, [0.05, 0.14, 0.26, 0.36, 0.41], [0.075, 0.080, 0.070, 0.064, 0.064])
        self.pair("shin", "boot_leg", self.dl, sculpt(calf, (-0.11, -0.1, -0.06), (0.1, 0.1, 0.46), 0.0045).push(lambda p, n: 0.005 * fbm(p * A(1, 1, 2), 11, 4)))
        self.pair("shin", "puttee", self.linen, wound(R, 0.055, 0.355, 0.046, 0.0055, 9.0, 1.0, 0.96, 0.014, 5, cx=-0.008).push(lambda p, n: 0.0030 * fbm(p, 26, 4)))
        for z, r_ in ((0.105, 0.086), (0.250, 0.0785)):
            a = np.linspace(0, math.tau, 40, endpoint=False)
            w = np.stack([np.cos(a), np.sin(a), a * 0], 1)
            P = np.stack([np.cos(a) * r_ - 0.008, np.sin(a) * r_ * 0.97, np.full(40, z)], 1)
            self.pair("shin", "shin_strap", self.dl, cord(P, 1.0, flat=(0.021, 0.006), closed=True, normals=w))
            self.pair("shin", "shin_buckle", self.steel, buckle(P[4], w[4], 0.034, 0.028))
        ft = fuse(0.035, rod((-0.052, 0, -0.040), (0.060, 0, -0.040), 0.050, 0.050), egg((0.112, 0, -0.056), (0.086, 0.060, 0.038), power=2.4), rod((-0.004, 0, -0.03), (0.0, 0, 0.075), 0.060, 0.062))
        ft = meet(0.006, ft, half((0, 0, -1), 0.076))
        crease = lambda p, n: 0.0040 * fbm(p * A(2.2, 1, 1), 13, 4) + 0.0035 * np.sin(p[:, 0] * 150 + 3 * noise(p, 9)) * np.exp(-((p[:, 0] - 0.050) / 0.030) ** 2) * (p[:, 2] > -0.05)
        grow = lambda v: np.stack([v[:, 0] * 1.10, v[:, 1] * 1.12, (v[:, 2] + 0.085) * 1.05 - 0.085], 1)
        self.pair("foot", "boot", self.dl, sculpt(ft, (-0.12, -0.09, -0.09), (0.21, 0.09, 0.14), 0.003).push(crease).warp(grow))
        cap = meet(0.004, shell(lambda p: egg((0.112, 0, -0.056), (0.086, 0.060, 0.038), power=2.4)(p) - 0.005, 0.007), half((-1, 0, -0.25), -0.128), half((0, 0, -1), 0.074))
        self.pair("foot", "toecap", self.rust, sculpt(cap, (0.07, -0.09, -0.09), (0.22, 0.09, 0.02), 0.0024).push(lambda p, n: 0.0020 * planish(p, 0.022, 3)).warp(grow))
        sole = meet(0.003, fuse(0.03, egg((0.105, 0, -0.078), (0.100, 0.072, 0.03)), egg((-0.045, 0, -0.078), (0.066, 0.060, 0.03))), half((0, 0, -1), 0.085), half((0, 0, 1), -0.068))
        self.pair("foot", "sole", self.dl, sculpt(sole, (-0.13, -0.09, -0.09), (0.22, 0.09, -0.06), 0.003).warp(grow))
        for k in range(4):              # laces
            x = 0.020 + 0.022 * k
            t = np.linspace(-1, 1, 14)
            z = -0.040 + 0.050 * np.sqrt(np.maximum(0, 1 - (t * 0.80) ** 2)) + 0.014 - 0.006 * k
            self.pair("foot", "lace", self.linen, cord(np.stack([x + 0.007 * t * (-1) ** k, t * 0.044, z + 0.006], 1), 0.0032, seg=7))

    # -------------------------------------------------------------- what hangs from his belt
    def hips_(self):
        self.wear("pelvis", "seat", self.cloth, sculpt(fuse(0.05, egg((0, 0, 0.01), (0.126, 0.170, 0.135), power=2.4), *[rod((0, s * 0.105, -0.01), (0.01, s * 0.115, -0.13), 0.100, 0.096) for s in (-1, 1)]), (-0.2, -0.26, -0.25), (0.2, 0.26, 0.20), 0.0055).push(
            lambda p, n: 0.0050 * fbm(p, 9, 4) + 0.0100 * (0.42 - np.abs(noise(p * A(1, 1, 1.8), 9, 7)) - 0.5 * np.abs(noise(p, 18, 9)))))
        a = np.linspace(0, math.tau, 90, endpoint=False)
        N = np.stack([np.cos(a), np.sin(a), a * 0], 1)
        B = np.stack([0.004 + np.cos(a) * 0.151, np.sin(a) * 0.184, 0.092 - 0.022 * np.cos(a) + 0.010 * np.sin(a)], 1)
        self.wear("pelvis", "belt", self.dl, cord(B, 1.0, flat=(0.070, 0.011), closed=True, normals=N))
        self.wear("pelvis", "belt_buckle", self.steel, buckle(B[0] + N[0] * 0.008, N[0], 0.090, 0.088, 0.0078), studs([(B[k] + N[k] * 0.005 + (0, 0, d), N[k]) for k in range(7, 86, 6) for d in (-0.022, 0.022)], 0.0066))
        self.wear("pelvis", "sash", self.linen, wound(lambda z: np.interp(z, [0.08, 0.15, 0.24], [0.147, 0.143, 0.128]), 0.085, 0.225, 0.052, 0.007, 4.2, 1.0, 1.20, 0.012, 8, cx=0.006).push(lambda p, n: 0.0035 * fbm(p, 18, 4)))
        # pouches
        def pouch(k, w, h, d, z):
            m = sculpt(either(fuse(0.012, block((0, 0, 0), (d, w, h), 0.018), egg((d * 0.4, 0, -h * 0.35), (d * 0.9, w * 0.92, h * 0.65))), block((d * 0.35, 0, h * 0.52), (d * 0.92, w * 1.06, h * 0.54), 0.012)), (-d - 0.02, -w - 0.02, -h - 0.03), (d * 2, w + 0.02, h + 0.04), 0.0032)
            return m.push(lambda p, n: 0.0030 * fbm(p, 20, 4)).at(tuple(B[k] + N[k] * (d + 0.008) + (0, 0, z)), (0, 0, math.degrees(a[k])))
        self.wear("pelvis", "pouches", self.lt, pouch(72, 0.050, 0.052, 0.026, -0.055), pouch(28, 0.044, 0.046, 0.024, -0.050), pouch(40, 0.055, 0.058, 0.028, -0.06), hit=False)
        self.wear("pelvis", "pouch_studs", self.steel, studs([(B[k] + N[k] * (2 * d + 0.012) + (0, 0, -0.050), N[k]) for k, d in ((72, 0.026), (28, 0.024))], 0.0075), hit=False)
        # blasting charges on short cords
        for k, z in ((13, -0.115), (19, -0.150)):
            c = B[k] + N[k] * 0.062 + (0, 0, z)
            self.wear("pelvis", "charge", self.rust, sculpt(fuse(0.004, ball((0, 0, 0), 0.043), ring((0, 0, 0), (0, 0, 1), 0.0425, 0.0050), drum((0, 0, 0.045), (0, 0, 1), 0.014, 0.010, 0.003)), (-0.055, -0.055, -0.055), (0.055, 0.055, 0.065), 0.0028).push(lambda p, n: 0.0013 * fbm(p, 24, 3)).at(tuple(c)), hit=False)
            self.wear("pelvis", "fuse", self.linen, cord(resample([c + (0, 0, 0.050), c + (0.006, 0.006, 0.080), B[k] + N[k] * 0.014 + (0, 0, 0.0)], 16), 0.0042, seg=8, lobes=3, lobe=0.2, twist=0.8), hit=False)
        # his lantern, on the right hip, still lit
        c = B[80] + N[80] * 0.075 + (0, 0, -0.165)
        lan = either(turned([(0.004, 0.058), (0.030, 0.060), (0.046, 0.064), (0.050, 0.070), (0.030, 0.088), (0.014, 0.104), (0.012, 0.116)]), turned([(0.044, -0.076), (0.050, -0.070), (0.050, -0.056), (0.042, -0.050)]),
                     *[rod((math.cos(q) * 0.044, math.sin(q) * 0.044, -0.056), (math.cos(q) * 0.044, math.sin(q) * 0.044, 0.066), 0.0042) for q in np.arange(5) / 5 * math.tau + 0.3], ring((0, 0, 0.004), (0, 0, 1), 0.045, 0.0032), ring((0, 0, 0.128), (0, 1, 0), 0.015, 0.0036))
        self.wear("pelvis", "lantern", self.rust, sculpt(lan, (-0.06, -0.06, -0.085), (0.06, 0.06, 0.15), 0.0022).at(tuple(c)), hit=False)
        self.wear("pelvis", "lantern_fire", fire("m_flame", (1.0, 0.36, 0.07), 14.0), sculpt(fuse(0.01, egg((0, 0, -0.022), (0.016, 0.016, 0.026)), rod((0, 0, -0.01), (0.002, 0, 0.032), 0.011, 0.002)), (-0.03, -0.03, -0.055), (0.03, 0.03, 0.045), 0.003).at(tuple(c)), hit=False)
        self.lamp_at = Vector(c)
        # a coil of rope behind the right hip
        t = np.linspace(0, 5 * math.tau, 420)
        c = B[60] + N[60] * 0.050 + (0, 0, -0.110)
        X, Z = np.array([-N[60][1], N[60][0], 0]), np.array([0, 0, 1.0])
        P = c + np.outer(np.cos(t) * (0.085 + 0.006 * np.sin(t * 0.37)), X) + np.outer(np.sin(t) * (0.110 + 0.006 * np.sin(t * 0.61)), Z) + np.outer(0.030 * np.sin(t * 0.21 + 1), N[60])
        self.wear("pelvis", "rope", self.linen, cord(P, 0.0098, seg=14, lobes=3, lobe=0.16, twist=0.55), hit=False)

    # -------------------------------------------------------------- the head
    def head_(self):
        S = (-1, 1)
        f = fuse(0.030, egg((-0.012, 0, 0.152), (0.096, 0.077, 0.094)), egg((0.040, 0, 0.082), (0.054, 0.056, 0.082)))
        f = fuse(0.012, f, *[path([(0.092, s * 0.006, 0.126), (0.092, s * 0.028, 0.135), (0.072, s * 0.056, 0.128)], [0.0135, 0.0145, 0.010], 0.008) for s in S], *[egg((0.070, s * 0.046, 0.090), (0.027, 0.019, 0.014), (0, 0, s * 28)) for s in S],
                 *[rod((0.010, s * 0.055, 0.055), (0.080, s * 0.018, 0.008), 0.016, 0.015) for s in S], ball((0.088, 0, 0.006), 0.019))
        f = fuse(0.009, f, path([(0.094, 0, 0.124), (0.108, 0, 0.102), (0.122, 0, 0.082)], [0.0085, 0.0100, 0.0125], 0.006), *[ball((0.106, s * 0.0125, 0.077), 0.0085) for s in S])
        f = carve(0.014, f, *[egg((0.100, s * 0.031, 0.111), (0.022, 0.0185, 0.0145)) for s in S])
        f = carve(0.022, f, *[egg((0.074, s * 0.062, 0.054), (0.030, 0.020, 0.026)) for s in S])
        f = fuse(0.003, f, *[ball((0.0795, s * 0.031, 0.1105), 0.0135) for s in S])
        wr = lambda p, n: 0.0015 * fbm(p, 32, 4) + 0.0016 * np.sin(p[:, 2] * 520 + 6 * noise(p, 14)) * np.clip((p[:, 2] - 0.135) / 0.01, 0, 1) * (p[:, 0] > 0.05) + 0.0014 * fbm(p * A(1, 3, 1), 45, 2, 5)
        self.wear("head", "face", self.skin, sculpt(f, (-0.12, -0.1, -0.03), (0.15, 0.1, 0.26), 0.0017).push(wr))
        self.wear("head", "eyes", fire("m_eye", (1.0, 0.36, 0.07), 4.0), *[sculpt(ball((0.0885, s * 0.031, 0.1105), 0.0062), (0.075, s * 0.031 - 0.01, 0.1), (0.1, s * 0.031 + 0.01, 0.122), 0.0014) for s in S])
        # leather coif
        co = fuse(0.04, egg((-0.018, 0, 0.142), (0.112, 0.094, 0.112)), rod((-0.02, 0, 0.10), (-0.045, 0, -0.02), 0.088, 0.098))
        ci = lambda p: co(p) + 0.007
        co2 = carve(0.004, co, ci, egg((0.115, 0, 0.085), (0.105, 0.066, 0.098)))
        self.wear("head", "coif", self.dl, sculpt(meet(0.003, co2, half((0, 0, -1), 0.055)), (-0.17, -0.13, -0.07), (0.12, 0.13, 0.27), 0.003).push(lambda p, n: 0.0035 * fbm(p * A(1, 1, 1.6), 15, 4)))
        # the hat: iron, brimmed, and hit by more than one roof
        c = A(-0.012, 0, 0.172)

        def tilt(g):
            m = np.array(Matrix.Rotation(math.radians(-7), 3, "Y") @ Matrix.Rotation(math.radians(4), 3, "X"), F4)
            return lambda p: g((p - c) @ m)

        def brim(p):
            r = np.hypot(p[:, 0] / 1.10, p[:, 1])
            z = -0.115 * np.clip(r - 0.108, 0, 1) ** 1.0 - 0.9 * np.clip(r - 0.108, 0, 1) ** 2 + 0.010 + 0.006 * np.sin(np.arctan2(p[:, 1], p[:, 0]) * 3 + 1)
            d = np.abs(p[:, 2] - z) - 0.0030
            edge = np.hypot(r - 0.176, p[:, 2] - z) - 0.0052
            return np.minimum(np.maximum(np.maximum(d, r - 0.176), 0.098 - r) * 0.85, edge)
        skull = lambda p: np.maximum(shell(egg((0, 0, 0), (0.128, 0.112, 0.128), power=2.15), 0.006)(p), -p[:, 2] + 0.004)
        comb = path([(0.118, 0, 0.055), (0.078, 0, 0.106), (0.0, 0, 0.131), (-0.078, 0, 0.106), (-0.120, 0, 0.050)], [0.006, 0.010, 0.012, 0.010, 0.006])
        cross = path([(0.0, 0.106, 0.036), (0, 0.075, 0.098), (0, 0, 0.129), (0, -0.075, 0.098), (0, -0.106, 0.036)], [0.006, 0.0075, 0.008, 0.0075, 0.006])
        hat = tilt(fuse(0.010, skull, brim, comb, cross))

        def dents(p, n):
            d = 0
            for q, r, h in (((0.05, -0.085, 0.262), 0.040, 0.017), ((-0.06, 0.080, 0.265), 0.034, 0.013), ((0.03, 0.05, 0.300), 0.026, 0.008)):
                d = d - h * np.exp(-((p - A(*q)) ** 2).sum(1) / r ** 2)
            return d + 0.0026 * (planish(p, 0.026, 3) - 0.4) + 0.0020 * fbm(p, 14, 3)
        self.wear("head", "hat", self.rust, sculpt(hat, (-0.24, -0.21, 0.09), (0.22, 0.21, 0.33), 0.0024).push(dents))
        T = lambda *q: tuple(np.array(Matrix.Rotation(math.radians(-7), 3, "Y") @ Matrix.Rotation(math.radians(4), 3, "X")) @ np.array(q) + c)
        # his lamp
        L = (0.150, 0, 0.066)
        body = carve(0.003, fuse(0.005, drum((0.142, 0, 0.066), (1, 0, 0), 0.036, 0.020, 0.005), ring((0.163, 0, 0.066), (1, 0, 0), 0.037, 0.0050), drum((0.137, 0, 0.020), (0, 0, 1), 0.020, 0.016, 0.004), rod((0.128, 0, 0.100), (0.124, 0, 0.122), 0.010, 0.008), block((0.112, 0, 0.062), (0.016, 0.030, 0.040), 0.005)),
                     lambda p: np.maximum(np.hypot(p[:, 1], p[:, 2] - 0.066) - (0.012 + 0.85 * (p[:, 0] - 0.140)), 0.140 - p[:, 0]))
        self.wear("head", "lamp", iron("m_brass", tone=0.30, tint=(1.0, 0.62, 0.26), rust=0.30, wear=0.8, ash=0.1, hammer=0.2, rough=0.35), sculpt(tilt(body), (0.05, -0.06, 0.15), (0.19, 0.06, 0.33), 0.0018))
        self.wear("head", "lamp_flame", fire("m_lamp", (1.0, 0.55, 0.20), 34.0), sculpt(tilt(egg((0.150, 0, 0.066), (0.010, 0.014, 0.017))), (0.11, -0.03, 0.20), (0.17, 0.03, 0.28), 0.002))
        self.head_lamp = Vector(T(0.185, 0, 0.066))
        a = np.linspace(0, math.tau, 80, endpoint=False)
        self.wear("head", "hat_band", self.dl, cord([T(math.cos(x) * 0.1275, math.sin(x) * 0.1125, 0.026) for x in a], 1.0, flat=(0.024, 0.005), closed=True, normals=np.stack([np.cos(a), np.sin(a), a * 0], 1)))
        # tallow stubs on the brim
        W, Fl = [], []
        for deg, h, lit in ((62, 0.044, 1), (80, 0.026, 0), (101, 0.054, 1), (-118, 0.036, 1), (-96, 0.020, 0)):
            q = np.array((math.cos(math.radians(deg)) * 0.146 * 1.08, math.sin(math.radians(deg)) * 0.146, 0.002))
            g = np.random.default_rng(abs(deg))
            dr = [rod(q + (math.cos(b) * 0.0115, math.sin(b) * 0.0115, h * g.uniform(0.6, 0.95)), q + (math.cos(b) * 0.0145, math.sin(b) * 0.0145, h * g.uniform(-0.35, 0.3)), 0.0030, 0.0042) for b in g.uniform(0, 6.28, 6)]
            w = fuse(0.006, rod(q, q + (0, 0, h), 0.0135, 0.0115), egg(tuple(q), (0.024, 0.022, 0.007)), *dr)
            w = carve(0.004, w, ball(tuple(q + (0, 0, h + 0.013)), 0.0085))
            W.append(sculpt(tilt(w), np.array(T(*q)) - (0.035, 0.035, 0.04), np.array(T(*q)) + (0.035, 0.035, h + 0.03), 0.0018))
            if lit:
                e = q + (0, 0, h + 0.016)
                Fl.append(sculpt(tilt(fuse(0.006, egg(tuple(e), (0.0055, 0.0055, 0.009)), rod(e, e + (-0.002, 0, 0.022), 0.0045, 0.0008))), np.array(T(*e)) - 0.02, np.array(T(*e)) + (0.02, 0.02, 0.035), 0.0014))
        self.wear("head", "tallow", wax("m_tallow"), *W)
        self.wear("head", "tallow_flame", fire("m_candle", (1.0, 0.50, 0.14), 22.0), *Fl)
        # the beard: long, matted, grey with stone dust
        g = np.random.default_rng(12)
        H = []

        def lock(root, way, long, r, n=16):
            t = np.linspace(0, 1, n)[:, None]
            root, way = np.asarray(root), np.asarray(way, float) / np.linalg.norm(way)
            drop = np.array((-0.10, 0, -1.0)) * long
            p = root + way * long * 0.42 * (1 - (1 - t) ** 2) + drop * t ** 1.35
            ph = g.uniform(0, 6.28, 2)
            wob = np.concatenate([np.sin(t * g.uniform(6, 11) + ph[0]), np.sin(t * g.uniform(6, 11) + ph[1]), t * 0], 1) * 0.010 * t
            p[:, 1:2] *= (1 - 0.42 * t ** 1.2)             # gathers to a point
            rad = r * np.interp(t[:, 0], [0, 0.2, 0.7, 1], [0.7, 1.0, 0.75, 0.10])
            return cord(p + wob, rad, seg=10, lobes=3, lobe=0.22, twist=g.uniform(-0.5, 0.5))
        for k in range(560):
            q = g.uniform(-1, 1)
            low = g.random()
            root = (0.086 - 0.066 * abs(q) ** 1.6 - 0.022 * low, 0.058 * q, 0.022 + 0.052 * abs(q) ** 1.5 - 0.026 * low)
            H.append(lock(root, (0.9 - 0.5 * abs(q), 0.75 * q, 0.1), (0.245 - 0.120 * abs(q) ** 1.3) * g.uniform(0.7, 1.12), g.uniform(0.0022, 0.0056)))
        for k in range(130):                     # moustache
            s = g.choice([-1, 1])
            H.append(lock((0.108 - 0.010 * g.random(), s * g.uniform(0.002, 0.026), 0.060 + g.uniform(-0.005, 0.005)), (0.35, s * 1.0, -0.25), g.uniform(0.07, 0.125), g.uniform(0.0020, 0.0040), 12))
        for k in range(46):                     # brows
            s = g.choice([-1, 1])
            y = g.uniform(0.006, 0.052)
            H.append(lock((0.104 - 0.45 * max(0, y - 0.022), s * y, 0.137), (0.8, s * 0.8, 0.5), g.uniform(0.018, 0.032), 0.0024, 8))
        for k in range(120):                     # what still grows behind the ears
            s = g.choice([-1, 1])
            H.append(lock((g.uniform(-0.06, 0.03), s * 0.100, 0.10 + g.uniform(-0.02, 0.02)), (-0.1, s * 0.5, 0), g.uniform(0.14, 0.24), g.uniform(0.0024, 0.005)))
        self.wear("head", "beard", hairy("m_beard"), *H)
        # What the game draws of it: a wedge with a fringe of thick locks. The strands are baked on to it.
        g = np.random.default_rng(3)
        low = [sculpt(fuse(0.03, *[rod((0.074 - 0.055 * abs(q) ** 1.6, 0.052 * q, 0.030 + 0.045 * abs(q)), (0.092 - 0.03 * abs(q), 0.030 * q, -0.175 + 0.085 * abs(q)), 0.020, 0.007) for q in (-1, -0.6, -0.2, 0.2, 0.6, 1)]), (-0.05, -0.1, -0.22), (0.14, 0.1, 0.12), 0.007)]

        def tuft(root, way, long, r):
            t = np.linspace(0, 1, 6)[:, None]
            root, way = np.asarray(root), np.asarray(way, float) / np.linalg.norm(way)
            p = root + way * long * 0.42 * (1 - (1 - t) ** 2) + np.array((-0.10, 0, -1.0)) * long * t ** 1.35
            p[:, 1:2] *= (1 - 0.42 * t ** 1.2)
            return cord(p, r * np.interp(t[:, 0], [0, 0.2, 0.7, 1], [0.7, 1.0, 0.75, 0.12]), seg=4)
        for q in np.linspace(-1, 1, 15):
            low.append(tuft((0.084 - 0.064 * abs(q) ** 1.6, 0.056 * q, 0.012 + 0.048 * abs(q) ** 1.5), (0.9 - 0.5 * abs(q), 0.75 * q, 0.1), (0.262 - 0.120 * abs(q) ** 1.3) * g.uniform(0.85, 1.1), 0.0135))
        for s in S:
            low += [tuft((0.104, s * y, 0.060), (0.35, s, -0.25), l, 0.0095) for y, l in ((0.006, 0.12), (0.018, 0.095))]
            low += [tuft((0.02 - 0.03 * k, s * 0.100, 0.10), (-0.1, s * 0.5, 0), 0.20 + 0.02 * k, 0.012) for k in range(3)]
        self.beard_low = join(*low)

    # -------------------------------------------------------------- his pack
    def pack(self):
        p0 = fuse(0.02, block((-0.235, 0, 0.0), (0.075, 0.135, 0.165), 0.045), egg((-0.27, 0, -0.06), (0.085, 0.140, 0.12)))
        self.wear("chest", "pack", self.lt, sculpt(p0, (-0.38, -0.17, -0.2), (-0.12, 0.17, 0.2), 0.0045).push(lambda p, n: 0.0060 * fbm(p, 9, 4)))
        y = np.linspace(-0.200, 0.200, 60)
        roll = cord(np.stack([-0.225 + 0.006 * np.sin(y * 20), y, 0.215 + 0.010 * np.cos(y * 9)], 1), 0.068, seg=40).push(lambda p, n: 0.0055 * fbm(p * A(1, 0.4, 1), 16, 4))
        self.wear("chest", "bedroll", self.linen, roll)
        a = np.linspace(0, math.tau, 40, endpoint=False)
        self.wear("chest", "roll_straps", self.dl, *[cord(np.stack([-0.225 + np.cos(a) * 0.074, np.full(40, s * 0.11), 0.220 + np.sin(a) * 0.074], 1), 1.0, flat=(0.024, 0.006), closed=True, normals=np.stack([np.cos(a), a * 0, np.sin(a)], 1)) for s in (-1, 1)])

    # -------------------------------------------------------------- the pick
    def pick(self):
        H = 0.62
        z = np.linspace(-0.40, H + 0.055, 90)
        w = timber("m_haft", (0.120, 0.072, 0.040))
        P = np.stack([0.010 * np.sin(z * 4.2 + 1), 0.006 * np.cos(z * 6), z], 1)
        self.wear("weapon", "haft", w, cord(P, np.interp(z, [-0.4, -0.36, -0.2, 0.4, 0.66], [0.024, 0.0255, 0.0205, 0.0215, 0.026]), seg=20).push(lambda p, n: 0.0026 * fbm(p * A(1, 1, 0.22), 34, 3) + 0.0018 * fbm(p, 9, 2)))
        t = np.linspace(-1, 1, 25)
        pts = np.stack([t * 0.395, t * 0, H + 0.030 - 0.150 * np.abs(t) ** 1.9], 1)
        rad = np.interp(np.abs(t), [0, 0.12, 0.5, 0.9, 1], [0.034, 0.032, 0.0245, 0.012, 0.0035])
        hd = fuse(0.012, path(pts, rad), block((0, 0, H + 0.012), (0.044, 0.040, 0.046), 0.010), drum((0, 0, H - 0.045), (0, 0, 1), 0.032, 0.022, 0.006))

        def facet(p):
            q = p.copy()
            q[:, 1] *= 1 + 0.35 * np.clip((np.abs(p[:, 0]) - 0.05) / 0.1, 0, 1) - 0.75 * np.clip((p[:, 0] - 0.24) / 0.15, 0, 1)      # one end drawn out to a chisel
            return q
        m = sculpt(lambda p: hd(facet(p)) * 0.8, (-0.42, -0.07, H - 0.16), (0.42, 0.07, H + 0.09), 0.0026)
        self.wear("weapon", "pick", iron("m_pick", tone=0.16, rust=0.48, wear=1.0, ash=0.2, hammer=0.6, rough=0.4, polish=0.62), m.push(lambda p, n: 0.0032 * (planish(p, 0.026, 8) - 0.4) + 0.0022 * fbm(p, 18, 4)))
        self.wear("weapon", "pick_lash", self.dl, wound(lambda z: np.full_like(z, 0.0265), H - 0.155, H - 0.070, 0.013, 0.004, 7, seed=2))
        self.wear("weapon", "grip", self.linen, wound(lambda z: np.full_like(z, 0.0245), -0.12, 0.13, 0.024, 0.0040, 11, wob=0.004, seed=6))

    def apron(self):
        hit = []
        for sd in "LR":
            hit.append(sculpt(rod((0, 0, 0.0), (0, 0, 0.44), 0.116, 0.100), (-0.2, -0.2, -0.2), (0.2, 0.2, 0.62), 0.016).by(self.M["thigh" + sd]))
            hit.append(sculpt(rod((0, 0, 0.0), (0, 0, 0.42), 0.106, 0.086), (-0.2, -0.2, -0.2), (0.2, 0.2, 0.55), 0.016).by(self.M["shin" + sd]))
        hit.append(sculpt(turned([(0.150, -0.25), (0.160, -0.10), (0.152, 0.02), (0.140, 0.12)], sx=0.98, sy=1.22), (-0.26, -0.28, -0.27), (0.26, 0.28, 0.14), 0.016).by(self.M["pelvis"]))
        nu, nv = 48, 70
        for name, front, wide, long, seed, mat in (("apron", 1, 0.165, 0.62, 3, self.lt), ("rag", -1, 0.175, 0.58, 5, self.cloth)):
            V_ = []
            for i in range(nu + 1):
                for j in range(nv + 1):
                    u, v = i / nu * 2 - 1, j / nv
                    y = u * wide * (1 + 0.15 * v) * front
                    c = math.sqrt(max(0, 1 - (y / 0.27) ** 2))
                    V_.append((front * (0.163 + 0.108 * min(1, v * 2.4)) * (0.40 + 0.60 * c) + front * 0.014 * min(1, v * 4) * math.sin(u * 8 + seed * 2 + v), y, 0.074 - 0.014 * front - v * long))
            F = grid_faces(nu, nv)
            m = np.array(self.M["pelvis"])
            W = np.array(V_) @ m[:3, :3].T + m[:3, 3]
            pin = np.array([1.0 if j <= 1 else 0.0 for i in range(nu + 1) for j in range(nv + 1)])
            P = drape(W, F, pin, hit, frames=45, stiff=9.0 if front > 0 else 3.0, mass=0.6, wind=(12.0, (0.3 * front, -0.6, 0.05)))
            P, F, uv = finer(P, nu, nv)
            e = np.stack([uv[:, 0] * 5, uv[:, 1] * 6, np.full(len(uv), seed * 7.0)], 1)
            torn = uv[:, 1] > (0.90 if front > 0 else 0.84) + 0.13 * fbm(e, 1.0, 6, seed, 0.55)
            torn |= (np.abs(uv[:, 0] - 0.30 + 0.05 * noise(e, 1.5)) < 0.012) & (uv[:, 1] > 0.66)
            self.wear("pelvis", name, mat, fabric(P, F, 0.0065 if front > 0 else 0.004, torn).by(self.M["pelvis"].inverted()))


STAND = dict(drop=0.075, footL=(0.17, 0.20, 0.0), footR=(-0.14, -0.20, 0.0), splayL=16, splayR=-38, pelvis_yaw=-10, pelvis_pitch=6, chest_yaw=12, chest_pitch=20, chest_roll=3, head_yaw=-8, head_pitch=-14, head_roll=4,
             handR=(0.30, -0.47, -0.21), handL=(0.44, 0.36, -0.26), elbowL=(-0.5, 0.8, -0.35), elbowR=(-0.5, -0.55, -0.9), weapon_yaw=-72, weapon_pitch=64, weapon_roll=74)

if __name__ == "__main__":
    t0 = time.time()
    q = "final" in sys.argv
    K = 1.20
    lab.start(384 if q else 72)
    lab.stage(scale=K)
    rig = Miner()
    print(f"built in {time.time() - t0:.0f} s", flush=True)
    rig.pose(**STAND)
    bpy.context.view_layer.update()
    if "bare" not in sys.argv:
        rig.apron()
    print(f"dressed at {time.time() - t0:.0f} s", flush=True)
    bpy.context.view_layer.update()
    print("sculpt tris", lab.tris(rig.col.objects), flush=True)
    model = lab.face_lens(rig, 20)
    model.scale = (K,) * 3
    bpy.context.view_layer.update()

    def glow(at, power, color, size, cone=None, way=None):
        d = bpy.data.lights.new("glow", "SPOT" if cone else "POINT")
        d.energy, d.color, d.shadow_soft_size = power, color, size
        if cone:
            d.spot_size, d.spot_blend = math.radians(cone), 0.8
        o = bpy.data.objects.new("glow", d)
        bpy.context.scene.collection.objects.link(o)
        o.location = model.matrix_world @ at
        if way:
            o.rotation_mode = "QUATERNION"
            o.rotation_quaternion = (model.matrix_world.to_3x3() @ way).to_track_quat("-Z", "Y")
    glow(rig.M["pelvis"] @ rig.lamp_at, 7, (1.0, 0.45, 0.13), 0.02)
    glow(rig.M["head"] @ rig.head_lamp, 45, (1.0, 0.66, 0.33), 0.02, 75, rig.M["head"].to_3x3() @ Vector((1, 0, -0.45)))
    v = next((a[2:] for a in sys.argv if a.startswith("v=")), "hero")
    if v == "hero":
        lab.lens((-0.06, 0, 0.98), 7.0, elev=8, res=(1650, 2100) if q else (900, 1145))
    elif v == "bust":
        lab.lens((-0.03, -0.2, 1.42), 3.7, elev=5, azim=-6, res=(1500, 1500) if q else (900, 900))
    elif v == "back":
        lab.lens((0, 0, 1.05), 7.4, elev=12, azim=160, res=(900, 1145))
    elif v == "game":
        lab.lens((0, 0, 0.95), 20, elev=45, ortho=2.9, res=(700, 700))
    lab.shoot("miner_" + v + ("" if q else "_draft"))
    print(f"done at {time.time() - t0:.0f} s", flush=True)