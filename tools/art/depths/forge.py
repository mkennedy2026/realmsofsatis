"""Sculpting kit for the Depths samples: signed-distance solids, beaten plates, ring mail, simulated cloth, weathered surfaces.

Every builder gives an `M` (numpy vertices and faces) in the space of the bone it will hang from, so the results fit the game's format of
rigid parts on bones: kit.Rig poses them, and bake.py could take them as they are once each has its low-poly twin.
"""
import math
from concurrent.futures import ThreadPoolExecutor

import bpy
import numpy as np
from mathutils import Matrix, Vector
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

F4 = np.float32
rng = np.random.default_rng(11)
_POOL = ThreadPoolExecutor(20)

# ------------------------------------------------------------------ noise
_perm = np.random.default_rng(5).permutation(256).astype(np.int32)
_perm = np.concatenate([_perm, _perm])
_grad = np.random.default_rng(6).normal(size=(256, 3)).astype(F4)
_grad /= np.linalg.norm(_grad, axis=1, keepdims=True)


def noise(p, freq=1.0, seed=0.0):
    p = np.asarray(p, F4) * freq + seed * 17.13
    i = np.floor(p).astype(np.int32)
    f = p - i
    u = f * f * f * (f * (f * 6 - 15) + 10)
    out = np.zeros(len(p), F4)
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        q = (i + o) & 255
        h = _perm[_perm[_perm[q[:, 0]] + q[:, 1]] + q[:, 2]]
        w = np.prod(np.where(o, u, 1 - u), axis=1)
        out += w * np.einsum("ij,ij->i", _grad[h], f - o)
    return out * 1.6


def fbm(p, freq=1.0, octaves=4, seed=0.0, gain=0.5):
    out, a = 0, 1.0
    for k in range(octaves):
        out = out + a * noise(p, freq * 2 ** k, seed + k * 3.7)
        a *= gain
    return out


def planish(p, cell=0.03, seed=0):
    """Height of a surface beaten with a round hammer: shallow bowls that meet in soft ridges. 0..1"""
    lo, hi = p.min(0) - cell, p.max(0) + cell
    n = np.maximum(((hi - lo) / cell).astype(int), 1)
    r = np.random.default_rng(seed)
    g = np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing="ij"), -1).reshape(-1, 3)
    pts = lo + (g + r.random((len(g), 3))) * cell
    # keep only those near the surface
    d, _ = cKDTree(p).query(pts, workers=-1)
    pts = pts[d < cell * 0.6]
    if len(pts) < 4:
        return np.zeros(len(p), F4)
    d, _ = cKDTree(pts).query(p, k=2, workers=-1)
    a, b = d[:, 0] / cell, d[:, 1] / cell
    k = np.clip((b - a) / 0.25, 0, 1)
    return (np.minimum(a, 1.2) ** 2 * (0.6 + 0.4 * k)).astype(F4)


# ------------------------------------------------------------------ meshes
class M:
    def __init__(self, v, f):
        self.v = np.asarray(v, F4)
        self.f = f if isinstance(f, list) else [np.asarray(f, np.int32)]

    def copy(self):
        return M(self.v.copy(), [f.copy() for f in self.f])

    def normals(self):
        n = np.zeros_like(self.v, dtype=np.float64)
        for f in self.f:
            a = self.v[f[:, 2]] - self.v[f[:, 0]]
            b = (self.v[f[:, 3]] if f.shape[1] == 4 else self.v[f[:, 2]]) - self.v[f[:, 1]]
            c = np.cross(a, b) if f.shape[1] == 4 else np.cross(self.v[f[:, 1]] - self.v[f[:, 0]], self.v[f[:, 2]] - self.v[f[:, 0]])
            for k in range(f.shape[1]):
                for j in range(3):
                    n[:, j] += np.bincount(f[:, k], c[:, j], len(self.v))
        return (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)).astype(F4)

    def push(self, amount):
        """amount: one number per vertex, or fn(p, n)."""
        n = self.normals()
        d = amount(self.v, n) if callable(amount) else amount
        self.v = self.v + n * np.asarray(d, F4)[:, None]
        return self

    def warp(self, fn):
        self.v = np.asarray(fn(self.v), F4)
        return self

    def mirror(self, axis=1):
        v = self.v.copy()
        v[:, axis] *= -1
        return M(v, [f[:, ::-1].copy() for f in self.f])

    def at(self, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
        m = Matrix.Translation(loc) @ Matrix.Rotation(math.radians(rot[2]), 4, "Z") @ Matrix.Rotation(math.radians(rot[1]), 4, "Y") @ Matrix.Rotation(math.radians(rot[0]), 4, "X")
        return self.by(m, scale)

    def by(self, m, scale=1.0):
        a = np.array(m, F4)
        self.v = (self.v * np.asarray(scale, F4)) @ a[:3, :3].T + a[:3, 3]
        return self

    def obj(self, name, mat, smooth=True):
        me = bpy.data.meshes.new(name)
        me.vertices.add(len(self.v))
        me.vertices.foreach_set("co", self.v.astype(F4).ravel())
        loops = np.concatenate([f.ravel() for f in self.f])
        sizes = np.concatenate([np.full(len(f), f.shape[1], np.int32) for f in self.f])
        me.loops.add(len(loops))
        me.loops.foreach_set("vertex_index", loops.astype(np.int32))
        me.polygons.add(len(sizes))
        me.polygons.foreach_set("loop_start", np.concatenate([[0], np.cumsum(sizes)[:-1]]).astype(np.int32))
        me.update(calc_edges=True)
        me.validate()
        me.polygons.foreach_set("use_smooth", np.full(len(me.polygons), smooth))
        me.materials.append(mat)
        return bpy.data.objects.new(name, me)


def join(*ms):
    ms = [m for m in ms if m is not None]
    out, k = [], 0
    for m in ms:
        out += [f + k for f in m.f]
        k += len(m.v)
    by = {}
    for f in out:
        by.setdefault(f.shape[1], []).append(f)
    return M(np.concatenate([m.v for m in ms]), [np.concatenate(x) for x in by.values()])


# ------------------------------------------------------------------ signed distances: each is fn(p) -> d
def A(*x):
    return np.array(x, F4)


def ball(c, r):
    c = A(*c)
    return lambda p: np.linalg.norm(p - c, axis=1) - r


def egg(c, r, rot=(0, 0, 0), power=2.0):
    """An ellipsoid; power above 2 squares its shoulders."""
    c, r = A(*c), A(*r)
    R = np.array(Matrix.Rotation(math.radians(rot[2]), 3, "Z") @ Matrix.Rotation(math.radians(rot[1]), 3, "Y") @ Matrix.Rotation(math.radians(rot[0]), 3, "X"), F4)

    def fn(p):
        q = np.abs((p - c) @ R) / r
        if power == 2.0:
            k0 = np.sqrt((q * q).sum(1)) + 1e-9
            k1 = np.sqrt(((q / r) ** 2).sum(1)) + 1e-9
            return k0 * (k0 - 1) / k1
        k = (q ** power).sum(1) ** (1 / power)
        return (k - 1) * r.min()
    return fn


def rod(a, b, ra, rb=None, belly=0.0, flat=None):
    """A limb from a to b; belly swells its middle. flat=(axis vector, factor) thins it along one direction."""
    a, b = A(*a), A(*b)
    rb = ra if rb is None else rb
    ab = b - a
    L2 = float(ab @ ab)
    if flat:
        ax = A(*flat[0]) / np.linalg.norm(flat[0])

    def fn(p):
        t = np.clip((p - a) @ ab / L2, 0, 1)
        d = p - (a + t[:, None] * ab)
        if flat:
            d = d + (d @ ax)[:, None] * ax * (1 / flat[1] - 1)
        return np.sqrt((d * d).sum(1)) - (ra + (rb - ra) * t + belly * np.sin(np.pi * t))
    return fn


def path(pts, radii, k=0.0):
    seg = [rod(a, b, ra, rb) for a, b, ra, rb in zip(pts, pts[1:], radii, radii[1:])]
    return fuse(k, *seg) if k else either(*seg)


def block(c, half, r=0.01, rot=(0, 0, 0)):
    c, h = A(*c), A(*half) - r
    R = np.array(Matrix.Rotation(math.radians(rot[2]), 3, "Z") @ Matrix.Rotation(math.radians(rot[1]), 3, "Y") @ Matrix.Rotation(math.radians(rot[0]), 3, "X"), F4)

    def fn(p):
        q = np.abs((p - c) @ R) - h
        return np.sqrt((np.maximum(q, 0) ** 2).sum(1)) + np.minimum(q.max(1), 0) - r
    return fn


def drum(c, axis, r, half, e=0.004):
    c, ax = A(*c), A(*axis) / np.linalg.norm(axis)

    def fn(p):
        d = p - c
        h = d @ ax
        w = np.sqrt(np.maximum((d * d).sum(1) - h * h, 0)) - r + e
        g = np.abs(h) - half + e
        return np.sqrt(np.maximum(w, 0) ** 2 + np.maximum(g, 0) ** 2) + np.minimum(np.maximum(w, g), 0) - e
    return fn


def ring(c, axis, R, r):
    c, ax = A(*c), A(*axis) / np.linalg.norm(axis)

    def fn(p):
        d = p - c
        h = d @ ax
        w = np.sqrt(np.maximum((d * d).sum(1) - h * h, 0)) - R
        return np.sqrt(w * w + h * h) - r
    return fn


def turned(profile, axis_c=(0, 0, 0), sx=1.0, sy=1.0):
    """A solid of revolution round z from (radius, z) pairs, sections squashed by sx, sy."""
    pr = np.array(profile, F4)
    z, r = pr[:, 1], pr[:, 0]
    c = A(*axis_c)

    def fn(p):
        q = p - c
        rad = np.sqrt((q[:, 0] / sx) ** 2 + (q[:, 1] / sy) ** 2)
        d = rad - np.interp(q[:, 2], z, r)
        return np.maximum(d * 0.8, np.maximum(z[0] - q[:, 2], q[:, 2] - z[-1]))
    return fn


def either(*f):
    return lambda p: np.minimum.reduce([g(p) for g in f])


def fuse(k, *f):
    """A union whose seams are filled with clay of depth k."""
    def fn(p):
        d = f[0](p)
        for g in f[1:]:
            e = g(p)
            h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.minimum(d, e) - h * h * k * 0.25
        return d
    return fn


def carve(k, base, *cuts):
    def fn(p):
        d = base(p)
        for g in cuts:
            e = -g(p)
            if k:
                h = np.maximum(k - np.abs(d - e), 0) / k
                d = np.maximum(d, e) + h * h * k * 0.25
            else:
                d = np.maximum(d, e)
        return d
    return fn


def meet(k, *f):
    def fn(p):
        d = f[0](p)
        for g in f[1:]:
            e = g(p)
            h = np.maximum(k - np.abs(d - e), 0) / k if k else 0
            d = np.maximum(d, e) + h * h * k * 0.25
        return d
    return fn


def shell(f, t):
    """A skin of thickness t, inwards from the surface."""
    return lambda p: np.abs(f(p) + t / 2) - t / 2


def half(n, d):
    """Everything on the near side of a plane: n.p < d"""
    n = A(*n) / np.linalg.norm(n)
    return lambda p: p @ n - d


def sculpt(f, lo, hi, step=0.004, safe=1.7):
    """The surface of f within a box, as a mesh."""
    lo, hi = A(*lo), A(*hi)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    B = 16
    vol = np.ones(n, F4)
    cells = [(i, j, k) for i in range(0, n[0], B) for j in range(0, n[1], B) for k in range(0, n[2], B)]
    mid = lo + (np.array(cells, F4) + B / 2) * step
    dm = f(mid)
    near = B * step * math.sqrt(3) / 2 * safe
    ax = [lo[a] + np.arange(n[a], dtype=F4) * step for a in range(3)]

    def work(it):
        (i, j, k), d = it
        s = (slice(i, min(i + B, n[0])), slice(j, min(j + B, n[1])), slice(k, min(k + B, n[2])))
        if abs(d) > near:
            vol[s] = np.sign(d)
            return
        g = np.stack(np.meshgrid(ax[0][s[0]], ax[1][s[1]], ax[2][s[2]], indexing="ij"), -1)
        vol[s] = f(g.reshape(-1, 3)).reshape(g.shape[:3])
    list(_POOL.map(work, zip(cells, dm)))
    vol[[0, -1]] = np.maximum(vol[[0, -1]], step * .5); vol[:, [0, -1]] = np.maximum(vol[:, [0, -1]], step * .5); vol[:, :, [0, -1]] = np.maximum(vol[:, :, [0, -1]], step * .5)
    v, t, _, _ = marching_cubes(vol, 0.0)
    m = M(v * step + lo, t[:, ::-1])
    # skimage winds towards lower values; make sure normals look out
    c = m.normals()
    k = rng.integers(0, len(m.v), 400)
    if (f(m.v[k] + c[k] * step) < f(m.v[k] - c[k] * step)).mean() > 0.5:
        m.f = [x[:, ::-1] for x in m.f]
    return m


# ------------------------------------------------------------------ plates and what holds them
def grid_faces(nu, nv, wrap=False):
    i, j = np.meshgrid(np.arange(nu), np.arange(nv), indexing="ij")
    w = nv + 1
    a = i * w + j
    b = ((i + 1) % nu if wrap else i + 1) * w + j
    return np.stack([a, b, b + 1, a + 1], -1).reshape(-1, 4)


class Plate:
    """A beaten sheet over fn(u, v) -> xyz (arrays), thickness and rounded edge included. Its outward side is du x dv."""

    def __init__(self, fn, nu=70, nv=50, t=0.005, dents=0.0022, cell=0.032, warp=0.003, seed=0, flip=False, nicks=0.0):
        u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing="ij")
        self.shape = (nu + 1, nv + 1)
        if nicks:                       # an edge that has been hit
            e = noise(np.stack([v.ravel() * 9, u.ravel() * 9, np.full(u.size, seed)], 1), 1.0).reshape(u.shape)
            v = v + nicks * np.clip(e, -1, 0) * (v > 0.98)
        self.fn, self.sign = fn, -1 if flip else 1
        P = np.stack(fn(u.ravel(), v.ravel()), 1).astype(F4)
        faces = grid_faces(nu, nv)
        if flip:
            faces = faces[:, ::-1]
        base = M(P, faces)
        n = base.normals()
        h = warp * fbm(P, 7, 3, seed + 1)
        if dents:
            h = h + dents * (planish(P, cell, seed) - 0.5)
        P = P + n * h[:, None]
        base.v = P
        self.n = n = base.normals()
        self.P = P
        N = len(P)
        idx = np.arange(N).reshape(self.shape)
        loop = np.concatenate([idx[:-1, 0], idx[-1, :-1], idx[:0:-1, -1], idx[0, :0:-1]])
        cen = P[loop]
        tan = np.roll(cen, -1, 0) - np.roll(cen, 1, 0)
        out = np.cross(tan, n[loop]) * self.sign
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
        mids = [cen + out * t * 0.36 - n[loop] * t * 0.18, cen + out * t * 0.36 - n[loop] * t * 0.82]
        V = np.concatenate([P, P - n * t, *mids])
        L = len(loop)
        k = np.arange(L)
        k2 = (k + 1) % L
        rows = [loop, 2 * N + k, 2 * N + L + k, loop + N]
        F = [faces, faces[:, ::-1] + N]
        for a, b in zip(rows, rows[1:]):
            q = np.stack([a[k], b[k], b[k2], a[k2]], 1)
            F.append(q[:, ::-1] if flip else q)
        self.mesh = M(V, [np.concatenate(F)])
        self.t = t

    def edge(self, side, inset=0.0):
        """The points along one border: u0, u1, v0, v1."""
        G, n = self.P.reshape(*self.shape, 3), self.n.reshape(*self.shape, 3)
        return {"u0": (G[0], n[0]), "u1": (G[-1], n[-1]), "v0": (G[:, 0], n[:, 0]), "v1": (G[:, -1], n[:, -1])}[side]

    def roll(self, r=0.006, sides=("v1",), lift=0.0):
        """The border turned over a wire."""
        out = []
        for s in sides:
            p, n = self.edge(s)
            out.append(cord(p + n * (lift - self.t * 0.4), r, seg=9))
        return join(*out)

    def on(self, u, v, lift=0.0):
        i, j = int(round(u * (self.shape[0] - 1))), int(round(v * (self.shape[1] - 1)))
        k = i * self.shape[1] + j
        return self.P[k] + self.n[k] * lift, self.n[k]

    def studs(self, uv, r=0.007, tall=0.6):
        return studs([self.on(u, v) for u, v in uv], r, tall)


def frame(n):
    n = np.asarray(n, float)
    n = n / np.linalg.norm(n)
    x = np.cross(n, (0, 0, 1) if abs(n[2]) < 0.9 else (1, 0, 0))
    x /= np.linalg.norm(x)
    return np.stack([x, np.cross(n, x), n], 1)


def studs(at, r=0.007, tall=0.6):
    """Rivet heads, each set down a little differently."""
    A0 = []
    seg, rows = 10, 4
    for p, n in at:
        k = rng.uniform(0.88, 1.12)
        R = frame(np.asarray(n) + rng.normal(size=3) * 0.06)
        a = np.arange(seg) / seg * math.tau
        V = []
        for j in range(rows):
            e = j / rows * math.pi / 2
            V.append(np.stack([np.cos(a) * math.cos(e) * r * k, np.sin(a) * math.cos(e) * r * k, np.full(seg, math.sin(e) * r * tall)], 1))
        V = np.concatenate([np.stack([np.cos(a) * r * k * 1.05, np.sin(a) * r * k * 1.05, np.full(seg, -r * 0.5)], 1), *V, [[0, 0, r * tall]]])
        F = np.array([(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for j in range(rows) for i in range(seg)])
        T = np.array([(rows * seg + i, rows * seg + (i + 1) % seg, (rows + 1) * seg) for i in range(seg)])
        A0.append(M(V @ R.T + p, [F, T]))
    return join(*A0)


def resample(pts, n, closed=False):
    pts = np.asarray(pts, float)
    if closed:
        pts = np.concatenate([pts, pts[:1]])
    from scipy.interpolate import CubicSpline
    d = np.concatenate([[0], np.cumsum(np.maximum(np.linalg.norm(np.diff(pts, axis=0), axis=1), 1e-6))])
    cs = CubicSpline(d, pts, bc_type="periodic" if closed else "natural")
    return cs(np.linspace(0, d[-1], n, endpoint=not closed))


def cord(pts, r, seg=8, closed=False, flat=None, normals=None, twist=0.0, lobes=0, lobe=0.0):
    """A round bar along points. flat=(wide, thick): a strap instead, its face along `normals`."""
    P = np.asarray(pts, float)
    n = len(P)
    t = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    a = np.zeros_like(P)
    ref = np.array((0, 0, 1.0)) if abs(t[0][2]) < 0.9 else np.array((1.0, 0, 0))
    for i in range(n):
        if normals is not None:
            ref = np.asarray(normals[i], float)
        x = ref - t[i] * (ref @ t[i])
        x /= max(np.linalg.norm(x), 1e-9)
        a[i], ref = x, x
    b = np.cross(t, a)
    rad = np.broadcast_to(np.asarray(r, float), (n,))
    if flat:
        w, h = flat
        th = np.arange(12) / 12 * math.tau
        sec = np.stack([np.sign(np.cos(th)) * np.abs(np.cos(th)) ** 0.35 * h / 2, np.sign(np.sin(th)) * np.abs(np.sin(th)) ** 0.35 * w / 2], 1)
        seg = 12
        V = P[:, None] + a[:, None] * sec[None, :, :1] * rad[:, None, None] + b[:, None] * sec[None, :, 1:] * rad[:, None, None]
    else:
        th = np.arange(seg) / seg * math.tau
        k = 1 + lobe * np.cos(lobes * th[None] + twist * np.arange(n)[:, None]) if lobes else np.ones((n, seg))
        V = P[:, None] + (a[:, None] * np.cos(th)[None, :, None] + b[:, None] * np.sin(th)[None, :, None]) * (rad[:, None] * k)[..., None]
    i, j = np.meshgrid(np.arange(n if closed else n - 1), np.arange(seg), indexing="ij")
    i2, j2 = (i + 1) % n, (j + 1) % seg
    F = np.stack([i * seg + j, i * seg + j2, i2 * seg + j2, i2 * seg + j], -1).reshape(-1, 4)
    V = V.reshape(-1, 3)
    fs = [F]
    if not closed:
        V = np.concatenate([V, P[:1], P[-1:]])
        m = n * seg
        s = np.arange(seg)
        fs.append(np.concatenate([np.stack([(s + 1) % seg, s, np.full(seg, m)], 1), np.stack([(n - 1) * seg + s, (n - 1) * seg + (s + 1) % seg, np.full(seg, m + 1)], 1)]))
    return M(V, fs)


def chain(pts, size=0.02, wire=0.0035):
    """Real links along a curve."""
    P = np.asarray(pts, float)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    n = max(2, int(d[-1] / (size * 1.45)))
    C = np.stack([np.interp(np.linspace(0, d[-1], n), d, P[:, k]) for k in range(3)], 1)
    T = np.gradient(C, axis=0)
    out = []
    a = np.arange(18) / 18 * math.tau
    for i in range(n):
        R = frame(T[i])
        s = i % 2 * math.pi / 2 + rng.normal() * 0.18
        x = R[:, 0] * math.cos(s) + R[:, 1] * math.sin(s)
        z = R[:, 2]
        q = C[i] + np.outer(np.cos(a) * size * 0.55, x) + np.outer(np.sin(a) * size * 0.98, z)
        out.append(cord(q, wire, seg=7, closed=True))
    return join(*out)


def ringmail(fn, across, down, size=0.0105, wire=0.0016, wrap=True):
    """Every ring of a mail shirt over fn(u, v): four through each."""
    out_v, out_f = [], []
    s, t = 12, 5
    a, b = np.arange(s) / s * math.tau, np.arange(t) / t * math.tau
    A_, B_ = np.meshgrid(a, b, indexing="ij")
    R, w = size * 0.62, wire
    base = np.stack([np.cos(A_) * (R + w * np.cos(B_)), np.sin(A_) * (R + w * np.cos(B_)), w * np.sin(B_)], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(s), np.arange(t), indexing="ij")
    F = np.stack([i * t + j, (i + 1) % s * t + j, (i + 1) % s * t + (j + 1) % t, i * t + (j + 1) % t], -1).reshape(-1, 4)
    jj, ii = np.meshgrid(np.arange(down), np.arange(across), indexing="ij")
    u = ((ii + 0.5 * (jj % 2)) / across).ravel()
    v = ((jj + 0.5) / down).ravel()
    e = 1e-3
    P = np.stack(fn(u, v), 1)
    du = np.stack(fn(u + e, v), 1) - P
    dv = np.stack(fn(u, v + e), 1) - P
    N = np.cross(du, dv)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    X = du / np.maximum(np.linalg.norm(du, axis=1, keepdims=True), 1e-12)
    Y = np.cross(N, X)
    tilt = np.where(jj.ravel() % 2, 0.42, -0.42) + rng.normal(size=len(u)) * 0.07
    # lean each row the other way, about the axis across
    Y2 = Y * np.cos(tilt)[:, None] + N * np.sin(tilt)[:, None]
    N2 = N * np.cos(tilt)[:, None] - Y * np.sin(tilt)[:, None]
    V = P[:, None] + X[:, None] * base[None, :, :1] + Y2[:, None] * base[None, :, 1:2] + N2[:, None] * base[None, :, 2:]
    k = np.arange(len(u))[:, None, None] * len(base)
    return M(V.reshape(-1, 3), (F[None] + k).reshape(-1, 4))


def lumps(at, r, seed=0, rough=0.28, squash=(1, 1, 1)):
    """Broken stones or coals: each a ball that has been split along several planes."""
    out = []
    g = np.random.default_rng(seed)
    u, v = 26, 16
    a, b = np.meshgrid(np.arange(u) / u * math.tau, np.linspace(0, math.pi, v + 1), indexing="ij")
    D = np.stack([np.cos(a) * np.sin(b), np.sin(a) * np.sin(b), np.cos(b)], -1).reshape(-1, 3)
    F = grid_faces(u, v, wrap=True)[:, ::-1]
    for k, p in enumerate(at):
        rr = (r[k] if hasattr(r, "__len__") else r) * g.uniform(0.75, 1.25)
        n = g.normal(size=(11, 3))
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        d = g.uniform(0.62, 0.95, 11)
        c = D @ n.T
        lim = np.where(c > 0.05, d / np.maximum(c, 0.05), 9).min(1)
        rad = np.minimum(lim, 1.0)
        rad = rad * (1 + rough * 0.35 * fbm(D * 1.0 + k * 3.1, 2.2, 4))
        out.append(M(D * rad[:, None] * rr * A(*squash) + p, F))
    return join(*out)


# ------------------------------------------------------------------ cloth, by simulation
def drape(verts, faces, pinned, colliders, frames=60, stiff=8.0, mass=0.35, thick=0.006, wind=None, self_hit=False, shrink=0.0):
    """Lets a sheet fall over the figure as it stands. verts are in world space; so is what comes back."""
    s = bpy.context.scene
    me = bpy.data.meshes.new("cloth")
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    o = bpy.data.objects.new("cloth", me)
    s.collection.objects.link(o)
    g = o.vertex_groups.new(name="pin")
    for i, w in enumerate(pinned):
        if w > 0:
            g.add([i], float(w), "REPLACE")
    added = []
    for m in colliders:
        c = m.obj("collider", bpy.data.materials.get("Material") or bpy.data.materials.new("Material"))
        s.collection.objects.link(c)
        mod = c.modifiers.new("thin", "DECIMATE")
        mod.ratio = min(1.0, 5000 / max(1, sum(len(f) for f in m.f)))
        c.modifiers.new("hit", "COLLISION")
        c.collision.thickness_outer = 0.008
        c.collision.cloth_friction = 12
        added.append(c)
    mod = o.modifiers.new("cloth", "CLOTH")
    q = mod.settings
    q.quality = 7
    q.mass = mass
    q.tension_stiffness = q.compression_stiffness = 25
    q.shear_stiffness = 12
    q.bending_stiffness = stiff
    q.vertex_group_mass = "pin"
    q.pin_stiffness = 1
    q.shrink_min = shrink
    mod.collision_settings.collision_quality = 3
    mod.collision_settings.distance_min = 0.006
    mod.collision_settings.use_self_collision = self_hit
    mod.collision_settings.self_distance_min = 0.002
    mod.point_cache.frame_start, mod.point_cache.frame_end = 1, frames
    f = None
    if wind:
        bpy.ops.object.effector_add(type="WIND")
        f = bpy.context.view_layer.objects.active
        f.field.strength = wind[0]
        f.field.noise = 1.5
        f.rotation_mode = "QUATERNION"
        f.rotation_quaternion = Vector(wind[1]).to_track_quat("Z", "Y")
    s.frame_start, s.frame_end = 1, frames
    for k in range(1, frames + 1):
        s.frame_set(k)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    P = np.empty(len(e.vertices) * 3, F4)
    e.vertices.foreach_get("co", P)
    for x in [o, *added, *([f] if f else [])]:
        bpy.data.objects.remove(x)
    s.frame_set(1)
    return P.reshape(-1, 3)


def finer(P, nu, nv, k=4):
    """The settled sheet at k times the resolution, for tearing. Returns points, faces and (u, v)."""
    from scipy.ndimage import map_coordinates
    G_ = np.asarray(P, float).reshape(nu + 1, nv + 1, 3)
    i, j = np.meshgrid(np.linspace(0, nu, nu * k + 1), np.linspace(0, nv, nv * k + 1), indexing="ij")
    Q = np.stack([map_coordinates(G_[..., c], [i, j], order=3, mode="nearest") for c in range(3)], -1)
    return Q.reshape(-1, 3), grid_faces(nu * k, nv * k), np.stack([i / nu, j / nv], -1).reshape(-1, 2)


def fabric(P, faces, t=0.005, ragged=None):
    """A sheet given thickness; ragged(p index) -> True where it is torn away."""
    faces = np.asarray(faces)
    if ragged is not None:
        faces = faces[~ragged[faces].any(1)]
        from scipy.sparse import coo_matrix          # scraps that hang on nothing are swept up
        from scipy.sparse.csgraph import connected_components
        a, b = faces[:, [0, 1, 2]].ravel(), faces[:, [1, 2, 3]].ravel()
        _, tag = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(len(P),) * 2), directed=False)
        faces = faces[tag[faces[:, 0]] == np.bincount(tag[faces[:, 0]]).argmax()]
    m = M(P, faces)
    n = m.normals()
    N = len(P)
    e = np.concatenate([faces[:, [k, (k + 1) % 4]] for k in range(4)])
    key = np.sort(e, 1)
    _, inv, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    b = e[cnt[inv.ravel()] == 1]
    side = np.stack([b[:, 1], b[:, 0], b[:, 0] + N, b[:, 1] + N], 1)
    out = M(np.concatenate([P + n * t / 2, P - n * t / 2]), np.concatenate([faces, faces[:, ::-1] + N, side]))
    return out


# ------------------------------------------------------------------ surfaces
class G:
    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.nt = self.m.node_tree
        self.b = self.nt.nodes["Principled BSDF"]
        self.co = self.n("ShaderNodeTexCoord").outputs["Object"]

    def n(self, kind, **props):
        x = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(x, k, v)
        return x

    def put(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.nt.links.new(v, sock)
        elif isinstance(v, (tuple, list)) and len(v) == 3 and len(sock.default_value) == 4:
            sock.default_value = (*v, 1)
        else:
            sock.default_value = v

    def math(self, op, a, b=0.0, c=None, clamp=False):
        x = self.n("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.put(x.inputs[0], a)
        self.put(x.inputs[1], b)
        if c is not None:
            self.put(x.inputs[2], c)
        return x.outputs[0]

    def add(self, a, b): return self.math("ADD", a, b)
    def sub(self, a, b): return self.math("SUBTRACT", a, b)
    def mul(self, a, b, clamp=False): return self.math("MULTIPLY", a, b, clamp=clamp)

    def step(self, x, lo, hi, out=(0.0, 1.0)):
        r = self.n("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        for k, v in zip(("Value", "From Min", "From Max", "To Min", "To Max"), (x, lo, hi, *out)):
            self.put(r.inputs[k], v)
        return r.outputs[0]

    def noise(self, scale, detail=6, rough=0.6, stretch=None, distort=0.0):
        x = self.n("ShaderNodeTexNoise")
        x.inputs["Scale"].default_value, x.inputs["Detail"].default_value = scale, detail
        x.inputs["Roughness"].default_value, x.inputs["Distortion"].default_value = rough, distort
        v = self.co
        if stretch:
            mp = self.n("ShaderNodeMapping")
            mp.inputs["Scale"].default_value = stretch
            self.nt.links.new(v, mp.inputs["Vector"])
            v = mp.outputs[0]
        self.nt.links.new(v, x.inputs["Vector"])
        return x.outputs["Fac"]

    def cells(self, scale, feature="SMOOTH_F1", smooth=0.35):
        x = self.n("ShaderNodeTexVoronoi", feature=feature)
        x.inputs["Scale"].default_value = scale
        if feature == "SMOOTH_F1":
            x.inputs["Smoothness"].default_value = smooth
        self.nt.links.new(self.co, x.inputs["Vector"])
        return x.outputs["Distance"]

    def mix(self, f, a, b, mode="MIX"):
        x = self.n("ShaderNodeMix", data_type="RGBA", blend_type=mode)
        self.put(x.inputs["Factor"], f)
        self.put(x.inputs["A"] if False else x.inputs[6], a)
        self.put(x.inputs[7], b)
        return x.outputs[2]

    def ao(self, dist):
        x = self.n("ShaderNodeAmbientOcclusion", samples=8)
        x.inputs["Distance"].default_value = dist
        return x.outputs["AO"]

    def edges(self, r=0.005):
        """1 along ridges: where a rounded normal and the true one part company, and nothing stands near."""
        bv = self.n("ShaderNodeBevel", samples=8)
        bv.inputs["Radius"].default_value = r
        geo = self.n("ShaderNodeNewGeometry")
        d = self.n("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        self.nt.links.new(bv.outputs[0], d.inputs[0])
        self.nt.links.new(geo.outputs["Normal"], d.inputs[1])
        e = self.step(d.outputs["Value"], 0.995, 0.90)
        pt = self.step(geo.outputs["Pointiness"], 0.515, 0.60)
        return self.mul(self.math("MAXIMUM", e, pt), self.step(self.ao(0.02), 0.45, 0.85))

    def up(self):
        geo = self.n("ShaderNodeNewGeometry")
        s = self.n("ShaderNodeSeparateXYZ")
        self.nt.links.new(geo.outputs["Normal"], s.inputs[0])
        return s.outputs["Z"]

    def axis(self, k):
        s = self.n("ShaderNodeSeparateXYZ")
        self.nt.links.new(self.co, s.inputs[0])
        return s.outputs[k]

    def bump(self, h, dist, strength=1.0, after=None):
        x = self.n("ShaderNodeBump")
        x.inputs["Strength"].default_value, x.inputs["Distance"].default_value = strength, dist
        self.put(x.inputs["Height"], h)
        if after:
            self.nt.links.new(after, x.inputs["Normal"])
        return x.outputs[0]

    def done(self, color, rough, metal=0.0, normal=None):
        for k, v in (("Base Color", color), ("Roughness", rough), ("Metallic", metal), ("Normal", normal)):
            if v is not None:
                self.put(self.b.inputs[k], v)
        return self.m

    def ramp(self, f, stops):
        x = self.n("ShaderNodeValToRGB")
        e = x.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for q, (at, c) in zip(e, stops):
            q.position, q.color = at, (*c, 1)
        self.put(x.inputs["Fac"], f)
        return x.outputs[0]


_kept = {}


def kept(fn):
    def get(name, *a, **kw):
        if name not in _kept or _kept[name].name not in bpy.data.materials:
            _kept[name] = fn(name, *a, **kw)
        return _kept[name]
    return get


RUST = ((0.0, (0.034, 0.014, 0.008)), (0.42, (0.082, 0.029, 0.012)), (0.68, (0.175, 0.056, 0.016)), (1.0, (0.290, 0.110, 0.034)))


@kept
def iron(name, tone=0.13, rust=0.35, wear=0.7, ash=0.35, hammer=0.5, rough=0.40, tint=(1.0, 0.97, 0.95), heat=None, scale=1.0, polish=0.55):
    """Forged iron that has stood by a fire for years. heat=(centre, inner, outer): glows there, in object space."""
    g = G(name)
    big, mid, fine = g.noise(3.2 / scale, 5, 0.6, distort=0.4), g.noise(17 / scale, 8, 0.68), g.noise(95 / scale, 4, 0.6)
    occ = g.ao(0.045 * scale)
    cav = g.step(occ, 0.85, 0.30)
    edge = g.edges(0.005 * scale)
    # rust gathers in patches and in corners, and is rubbed off ridges
    r = g.add(g.mul(big, 0.75), g.add(g.mul(mid, 0.55), g.mul(cav, 0.22)))
    r = g.sub(r, g.mul(edge, 0.25))
    lim = 0.895 - rust * 0.50
    rmask = g.step(g.add(r, g.mul(g.sub(fine, 0.5), 0.22)), lim - 0.03, lim + 0.06)
    streak = g.noise(9 / scale, 5, 0.6, stretch=(1, 1, 0.12))
    st = tuple(tone * t for t in tint)
    base = g.mix(g.step(mid, 0.34, 0.68), tuple(c * 0.62 for c in st), tuple(c * 1.25 for c in st))
    base = g.mix(g.mul(g.step(streak, 0.5, 0.72), 0.5), base, tuple(c * 0.4 for c in (0.12, 0.085, 0.06)))
    # a breath of blue and straw where it has been hot
    base = g.mix(g.mul(g.step(big, 0.52, 0.64), 0.22), base, (0.060 + tone * 0.4, 0.052 + tone * 0.35, 0.085 + tone * 0.4))
    col = g.mix(rmask, base, g.ramp(g.add(g.mul(mid, 0.8), g.mul(fine, 0.3)), RUST))
    em = g.mul(g.mul(edge, g.step(g.add(mid, g.mul(big, 0.4)), 0.42, 0.72)), wear, clamp=True)
    col = g.mix(em, col, (polish, polish * 0.96, polish * 0.91))
    # fine scratches across everything
    scr = g.step(g.noise(38 / scale, 3, 0.5, stretch=(0.15, 1.0, 6.0), distort=0.6), 0.665, 0.70)
    scr = g.mul(scr, g.mul(g.sub(1.0, rmask), 0.35 * wear))
    col = g.mix(scr, col, (polish * 0.7,) * 3)
    # soot in the hollows, ash on whatever faces up
    col = g.mix(g.mul(cav, 0.72), col, (0.008, 0.0065, 0.006))
    am = g.mul(g.mul(g.step(g.up(), 0.25, 0.95), g.step(g.add(g.mul(mid, 0.7), g.mul(big, 0.5)), 0.52, 0.74)), ash)
    col = g.mix(am, col, (0.115, 0.105, 0.097))
    ro = g.add(g.mul(g.step(g.add(g.mul(mid, 0.7), g.mul(fine, 0.35)), 0.38, 0.66), 0.30), rough)
    ro = g.math("MAXIMUM", ro, g.mul(rmask, 0.86))
    ro = g.math("MAXIMUM", ro, g.mul(am, 0.95))
    ro = g.math("MAXIMUM", g.sub(ro, g.mul(em, 0.20)), 0.24)
    me = g.sub(g.sub(1.0, g.mul(rmask, 0.88)), g.mul(am, 0.9))
    me = g.math("MAXIMUM", me, 0.0)
    nrm = g.bump(g.cells(30 / scale), 0.0065 * scale, hammer)
    h = g.add(g.mul(rmask, 0.55), g.add(g.mul(g.mul(mid, rmask), 0.9), g.add(g.mul(fine, 0.42), g.mul(scr, -0.35))))
    nrm = g.bump(h, 0.0022 * scale, 0.75, after=nrm)
    if heat:
        c, r0, r1 = heat
        d = g.n("ShaderNodeVectorMath", operation="DISTANCE")
        g.nt.links.new(g.co, d.inputs[0])
        d.inputs[1].default_value = c
        k = g.sub(d.outputs["Value"], g.mul(g.sub(mid, 0.5), (r1 - r0) * 0.9))
        k = g.step(k, r1, r0)
        g.put(g.b.inputs["Emission Color"], g.ramp(k, ((0, (0, 0, 0)), (0.35, (0.25, 0.012, 0.0)), (0.7, (1.0, 0.13, 0.012)), (1.0, (1.0, 0.36, 0.06)))))
        g.put(g.b.inputs["Emission Strength"], g.mul(g.math("POWER", k, 2.0), 5.0))
    return g.done(col, ro, me, nrm)


@kept
def hide(name, color=(0.055, 0.031, 0.019), rough=0.62, scorch=None, worn=0.6, scale=1.0, ash=0.25):
    """Thick leather: cracked grain, edges rubbed pale."""
    g = G(name)
    big, mid = g.noise(5 / scale, 6, 0.6), g.noise(26 / scale, 7, 0.65)
    crack = g.cells(75 / scale, "DISTANCE_TO_EDGE")
    crease = g.noise(16 / scale, 4, 0.6, stretch=(1, 1, 0.25), distort=1.5)
    cav, edge = g.step(g.ao(0.04), 0.85, 0.3), g.edges(0.004)
    c = g.mix(g.step(big, 0.32, 0.70), tuple(x * 0.38 for x in color), tuple(x * 1.35 for x in color))
    c = g.mix(g.mul(g.step(mid, 0.54, 0.74), 0.45), c, tuple(x * 2.3 + 0.012 for x in color))
    c = g.mix(g.mul(edge, worn), c, tuple(x * 3.2 + 0.02 for x in color))
    c = g.mix(g.mul(g.step(crack, 0.06, 0.0), 0.5), c, tuple(x * 0.25 for x in color))
    c = g.mix(g.mul(cav, 0.8), c, (0.004, 0.003, 0.003))
    c = g.mix(g.mul(g.mul(g.step(g.up(), 0.2, 0.9), g.step(mid, 0.45, 0.7)), ash), c, (0.10, 0.092, 0.085))
    if scorch:                              # charred towards the hem
        k = g.step(g.add(g.axis(2), g.mul(g.sub(g.add(big, g.mul(mid, 0.5)), 0.75), 0.55)), scorch[1], scorch[0])
        c = g.mix(g.mul(k, 0.93), c, (0.006, 0.005, 0.0045))
    ro = g.add(rough - 0.12, g.mul(mid, 0.38))
    nr = g.bump(g.add(g.mul(g.step(crack, 0.0, 0.12), 0.35), g.add(g.mul(mid, 0.7), g.mul(crease, 0.9))), 0.003 * scale, 0.7)
    g.b.inputs["Specular IOR Level"].default_value = 0.35
    return g.done(c, ro, 0.0, nr)


@kept
def weave(name, color=(0.08, 0.06, 0.045), dirt=(0.018, 0.014, 0.012), threads=420, soak=0.55, burnt=None):
    """Coarse cloth. burnt=(z0, z1) object heights between which it chars."""
    g = G(name)
    big, mid = g.noise(4.5, 6, 0.62), g.noise(22, 6, 0.65)
    w = []
    for d in ("Z", "Y"):
        x = g.n("ShaderNodeTexWave", wave_type="BANDS", bands_direction=d)
        x.inputs["Scale"].default_value = threads / 3
        x.inputs["Distortion"].default_value = 1.6
        x.inputs["Detail Scale"].default_value = 3
        g.nt.links.new(g.co, x.inputs["Vector"])
        w.append(x.outputs["Fac"])
    wv = g.mul(w[0], w[1])
    cav = g.step(g.ao(0.05), 0.85, 0.3)
    c = g.mix(g.step(mid, 0.3, 0.75), tuple(x * 0.6 for x in color), tuple(x * 1.3 for x in color))
    c = g.mix(g.mul(g.step(big, 0.42, 0.66), soak), c, dirt)
    c = g.mix(g.mul(g.sub(1, wv), 0.35), c, dirt)
    c = g.mix(g.mul(cav, 0.75), c, (0.003, 0.003, 0.003))
    if burnt:
        k = g.step(g.add(g.axis(2), g.mul(g.sub(big, 0.5), 0.35)), burnt[1], burnt[0])
        c = g.mix(k, c, (0.006, 0.005, 0.005))
    g.b.inputs["Sheen Weight"].default_value = 0.12
    return g.done(c, 0.95, 0.0, g.bump(g.add(g.mul(wv, 0.35), g.mul(mid, 0.8)), 0.0022, 0.8))


@kept
def flesh(name, color=(0.27, 0.20, 0.165), blood=(0.16, 0.060, 0.048), dust=0.75):
    """Skin gone grey underground, with coal worked into every crease."""
    g = G(name)
    big, mid, fine = g.noise(6, 6, 0.6), g.noise(30, 7, 0.65), g.noise(160, 3, 0.6)
    vein = g.step(g.math("ABSOLUTE", g.sub(g.noise(9, 3, 0.5, distort=1.2), 0.5)), 0.022, 0.0)
    cav, edge = g.step(g.ao(0.035), 0.90, 0.35), g.edges(0.006)
    c = g.mix(g.step(big, 0.35, 0.68), tuple(x * 0.66 for x in color), color)
    c = g.mix(g.mul(g.step(mid, 0.50, 0.75), 0.45), c, blood)
    c = g.mix(g.mul(vein, 0.30), c, (0.085, 0.080, 0.095))
    c = g.mix(g.mul(g.step(g.add(g.mul(big, 0.5), g.mul(mid, 0.6)), 0.48, 0.68), dust), c, (0.030, 0.025, 0.023))
    c = g.mix(g.mul(cav, 0.88), c, (0.012, 0.008, 0.007))
    pores = g.cells(210, "F1")
    ro = g.add(0.42, g.mul(mid, 0.35))
    g.b.inputs["Subsurface Weight"].default_value = 0.10
    g.b.inputs["Subsurface Radius"].default_value = (0.012, 0.004, 0.002)
    return g.done(c, ro, 0.0, g.bump(g.add(g.mul(mid, 0.8), g.add(g.mul(pores, 0.25), g.add(g.mul(fine, 0.2), g.mul(vein, 0.7)))), 0.0022, 0.7))


@kept
def timber(name, color=(0.105, 0.062, 0.035), along=2):
    g = G(name)
    s = [1.0, 1.0, 1.0]
    s[along] = 0.07
    grain, big = g.noise(42, 7, 0.62, stretch=tuple(s), distort=0.8), g.noise(6, 5, 0.6)
    split = g.step(g.noise(26, 3, 0.5, stretch=tuple(x if x == 1 else 0.03 for x in s)), 0.64, 0.69)
    cav, edge = g.step(g.ao(0.04), 0.85, 0.3), g.edges(0.004)
    c = g.mix(g.step(grain, 0.3, 0.7), tuple(x * 0.35 for x in color), tuple(x * 1.5 for x in color))
    c = g.mix(g.mul(g.step(big, 0.45, 0.7), 0.5), c, (0.020, 0.015, 0.012))
    c = g.mix(g.mul(edge, 0.5), c, tuple(x * 2.6 for x in color))
    c = g.mix(split, c, (0.006, 0.004, 0.003))
    c = g.mix(g.mul(cav, 0.8), c, (0.004, 0.003, 0.002))
    return g.done(c, g.add(0.5, g.mul(grain, 0.4)), 0.0, g.bump(g.sub(grain, g.mul(split, 1.5)), 0.003, 0.9))


@kept
def ember(name, heat=9.0, crust=0.5):
    """Coals: black skin, fire in the cracks and underneath."""
    g = G(name)
    mid = g.noise(30, 7, 0.65)
    crack = g.cells(34, "DISTANCE_TO_EDGE")
    k = g.add(g.mul(g.step(g.ao(0.03), 0.75, 0.15), 0.75), g.add(g.mul(g.step(crack, 0.05, 0.0), 0.55), g.mul(g.step(mid, 0.44, 0.7), 1 - crust)))
    k = g.math("MINIMUM", k, 1.0)
    g.put(g.b.inputs["Emission Color"], g.ramp(k, ((0, (0.02, 0.001, 0.0)), (0.4, (0.75, 0.055, 0.004)), (0.75, (1.0, 0.20, 0.02)), (1, (1.0, 0.46, 0.11)))))
    g.put(g.b.inputs["Emission Strength"], g.mul(k, heat))
    return g.done((0.012, 0.009, 0.008), 0.85, 0.0, g.bump(mid, 0.004, 0.8))


@kept
def fire(name, color=(1.0, 0.30, 0.055), power=8.0):
    g = G(name)
    g.put(g.b.inputs["Emission Color"], color)
    g.b.inputs["Emission Strength"].default_value = power
    return g.done((0.02, 0.01, 0.005), 0.9)


@kept
def pitch(name, color=(0.004, 0.0035, 0.003)):
    g = G(name)
    g.b.inputs["Specular IOR Level"].default_value = 0.1
    return g.done(color, 0.95)


@kept
def hairy(name, color=(0.20, 0.185, 0.165)):
    g = G(name)
    big, mid = g.noise(8, 5, 0.6), g.noise(120, 4, 0.6, stretch=(1, 1, 0.08))
    cav = g.step(g.ao(0.05), 0.85, 0.25)
    c = g.mix(g.step(mid, 0.35, 0.68), tuple(x * 0.35 for x in color), tuple(x * 1.3 for x in color))
    c = g.mix(g.mul(g.step(big, 0.45, 0.68), 0.65), c, (0.035, 0.028, 0.024))
    c = g.mix(g.mul(cav, 0.85), c, (0.006, 0.005, 0.004))
    return g.done(c, 0.72, 0.0, g.bump(mid, 0.004, 0.9))


@kept
def wax(name, color=(0.42, 0.34, 0.22)):
    g = G(name)
    c = g.mix(g.step(g.noise(20, 5), 0.45, 0.7), color, tuple(x * 0.45 for x in color))
    g.b.inputs["Subsurface Weight"].default_value = 0.4
    g.b.inputs["Subsurface Radius"].default_value = (0.02, 0.01, 0.004)
    return g.done(c, 0.45)
