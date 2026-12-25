"""
What every room is made of: three floors and the top of the walls as sheets that repeat, and the walls themselves in pieces a metre wide.

  python bake_rooms.py flagstone 2048 1536     (or planks, earth, wall_cap) one sheet, worked out at 2048 pixels and kept at 1536
  python bake_rooms.py walls 2048              walls.json and its pictures
  python bake_rooms.py walls 2048 mesh         its meshes alone

The sheets take their relief from the stones that render_environment.py lays; red in <name>_r is their height, so that one floor can lie in the joints of another.
A wall repeats every eight metres. Its pieces come in three heights (one, three or six courses) and are cut where the tiles meet, so any run of tiles joins up.
"""
import math
import random
import sys

import bpy
import numpy as np

import kit
import props
import render_environment as env
from bake import Pack, Baker, apply, attr, coords, evaluated, join, pack, pin_coords, save, srgb

LONG, COURSES = 8, (0.40, 0.36, 0.38, 0.34, 0.32, 0.36)
TALL = {"low": 1, "mid": 3, "full": 6}
PROUD, OVER, DEEP = 0.055, 0.045, 0.34


def floor(name, size, keep):
    """The real stones, boards or soil, seen from straight above and written on to one flat sheet."""
    tile = 4.0 if name == "wall_cap" else 8.0
    env.fresh, env.floor_light, env.render_square = (lambda s: None), (lambda: None), (lambda *a: None)
    getattr(env, name)()
    bpy.context.view_layer.update()
    parts = []
    for o in sorted((o for o in bpy.context.scene.collection.objects if o.type == "MESH"), key=lambda o: o.name):
        me = evaluated(o)
        p = coords(me)
        attr(me, "orig", p)
        p = apply(o.matrix_world, p)
        if name == "flagstone" and o.name.startswith("flag"):       # feet would sink into their domes
            top = p[:, 2] > 0
            m = p[top, 2].mean()
            p[top, 2] = m + (p[top, 2] - m) * 0.3
        me.vertices.foreach_set("co", p.astype("f4").ravel())
        me.update()
        parts.append(me)
        bpy.data.objects.remove(o)
    stones = join(parts, "stones")
    pin_coords(set(stones.data.materials))
    half = tile / 2
    sheet = kit.obj("sheet", [(-half, -half, 0), (half, -half, 0), (half, half, 0), (-half, half, 0)], [(0, 1, 2, 3)], kit.flat("sheet", (0.5, 0.5, 0.5)), smooth=False)
    if sheet.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(sheet)
    sheet.data.uv_layers.new(name="uv").data.foreach_set("uv", [0, 0, 1, 0, 1, 1, 0, 1])
    reach = dict(use_selected_to_active=True, cage_extrusion=0.34 if name == "earth" else 0.14, max_ray_distance=0.60 if name == "earth" else 0.30)

    class Down(Baker):
        def __init__(self):
            super().__init__([stones], size, size, margin=0)
            m = sheet.data.materials[0]
            t = m.node_tree.nodes.new("ShaderNodeTexImage")
            t.image = self.img
            m.node_tree.nodes.active = t
            self.obs = [sheet, stones]
            for k in self.mats:
                k.node_tree.nodes.active = None

        def run(self, kind, samples, **kw):
            return super().run(kind, samples, **reach, **kw)

        def height(self):
            zs = coords(stones.data)[:, 2]
            inside = np.abs(coords(stones.data)[:, :2]).max(1) < half
            lo, hi = np.percentile(zs[inside], (1, 99.8))

            def fill(b, e, nt, m):
                g, s, r = nt.nodes.new("ShaderNodeNewGeometry"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeMapRange")
                nt.links.new(g.outputs["Position"], s.inputs[0])
                nt.links.new(s.outputs["Z"], r.inputs["Value"])
                r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = lo, hi
                nt.links.new(r.outputs[0], e)
            return self._unlit(fill, 4)
    k = Down()
    out = "cap" if name == "wall_cap" else name
    shrink = lambda a, n: np.asarray(bpy_resize(a, n))
    save(shrink(srgb(k.socket("Base Color", 10)), keep), f"{out}_c", 88)
    n = shrink(k.normal(6), keep) * 2 - 1
    save(n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6) * 0.5 + 0.5, f"{out}_n", 86)
    rough = k.socket("Roughness", 2)[..., 0]
    save(shrink(np.stack([k.height()[..., 0], rough, np.zeros_like(rough)], -1), keep // 2), f"{out}_r", 84)


def bpy_resize(a, n):
    """To n pixels, by whole areas. Channels one at a time, for Pillow keeps full precision only there."""
    from PIL import Image
    return np.stack([np.asarray(Image.fromarray(np.ascontiguousarray(a[..., c], "f4"), "F").resize((n, n), Image.BOX)) for c in range(a.shape[-1])], -1)


# --------------------------------------------------------------------------
# Walls
# --------------------------------------------------------------------------
def outline(x0, y0, x1, y1, rnd, wild=0.012):
    """The edge of a dressed stone, not quite straight, its corners knocked off."""
    c = min(0.05, (x1 - x0) * 0.12, (y1 - y0) * 0.12)
    pts = [(x0 + c, y0), ((x0 + x1) / 2, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), ((x0 + x1) / 2, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]
    return [(x + rnd.uniform(-wild, wild) * 0.6, y + rnd.uniform(-wild, wild) * 0.6) for x, y in pts]


def pillow(pts, base, out, dome, bevel):
    """A stone from its outline: sides, a rounded edge and a face that swells a little. z is out of the wall."""
    n = len(pts)
    cx, cy = sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n
    pull = lambda p: (p[0] + (cx - p[0]) * min(0.45, bevel / max(0.05, math.hypot(cx - p[0], cy - p[1])) * 1.25), p[1] + (cy - p[1]) * min(0.45, bevel / max(0.05, math.hypot(cx - p[0], cy - p[1])) * 1.25))
    half = lambda p, k: (p[0] + (cx - p[0]) * k, p[1] + (cy - p[1]) * k)
    v = [(*p, base) for p in pts] + [(*p, out - bevel) for p in pts] + [(*pull(p), out) for p in pts] + [(*half(p, 0.52), out + dome * 0.75) for p in pts] + [(cx, cy, out + dome)]
    f = [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for r in range(3) for i in range(n)]
    f += [(3 * n + i, 3 * n + (i + 1) % n, 4 * n) for i in range(n)]
    return v, f


def courses(rnd, start=0.0, spread=0.7, narrow=0.42, wide=0.95):
    """Widths of one row of stones, going round the eight metres."""
    w = []
    while sum(w) < LONG - 1.1:
        w.append(rnd.uniform(narrow, wide))
    w.append(LONG - sum(w))
    x = start + rnd.uniform(0, spread)
    for k in w:
        yield x, x + k
        x += k


class Mason:
    """Collects stones, with how each is laid on the sheet."""

    def __init__(self):
        self.stones = []            # (mesh, tag, uv per vertex in metres)

    def add(self, v, f, mat, tag, uv, turn=None):
        me = bpy.data.meshes.new("stone")
        v = [turn(p) for p in v] if turn else v
        me.from_pydata([tuple(p) for p in v], [], f)
        me.materials.append(mat)
        me.polygons.foreach_set("use_smooth", [True] * len(f))
        me.update()
        self.stones.append((me, tag, np.array([uv(p) for p in v], "f4")))


# How the sheet is shared out, in metres from its top edge: faces, coping, the two corners laid on their side, the corner's coping
SHEET = 8.24
ROW_FACE, ROW_COPE, ROW_QUOIN, ROW_CAP = 0.03, 2.24, 2.60, 3.42


def build():
    stone = [props.stone(f"ashlar{i}", t, warm=w, scale=4, bump=0.7, bump_scale=16, ao=0.7, ao_dist=0.1) for i, (t, w) in enumerate(((0.17, 1.0), (0.14, 1.03), (0.195, 0.97), (0.125, 1.0)))]
    top = [props.stone(f"cope{i}", t, scale=3, bump=0.8, bump_scale=12, ao=0.7, ao_dist=0.12) for i, t in enumerate((0.150, 0.125, 0.170))]
    mortar = kit.material("wallmortar", (0.085, 0.072, 0.056), (0.035, 0.030, 0.023), rough=1, scale=24, bump=0.9, ao=0.6)
    rnd = random.Random(31)
    m = Mason()
    up = lambda p: (p[0], -p[2], p[1])                       # laid flat, then stood up: what swelled upwards now swells to the south
    face_uv = lambda p: (p[0] + 0.12, ROW_FACE + 2.17 - p[2])
    # Mortar behind, in strips as high as the courses so that a low wall ends where its stones do
    z = 0.0
    for c, h in enumerate(COURSES):
        n = LONG
        v = [(i, 0.0, z + d * h) for d in (0, 1) for i in range(-1, n + 2)]
        k = n + 3
        m.add(v, [(i, i + 1, k + i + 1, k + i) for i in range(k - 1)], mortar, ("mortar", c, 0), face_uv)
        for i, (x0, x1) in enumerate(courses(rnd)):
            mat, seed, proud = stone[rnd.randrange(4)], rnd.random(), rnd.uniform(0.012, PROUD)
            for dx in (-LONG, 0):
                if x1 + dx <= 0 or x0 + dx >= LONG:
                    continue
                r = random.Random(seed)
                pts = outline(x0 + 0.008 + dx, z + 0.008, x1 - 0.008 + dx, z + h - 0.008, r)
                v, f = pillow(pts, -0.03, proud, 0.014, 0.020)
                m.add(v, f, mat, ("face", c, i), face_uv, up)
        z += h
    # The stones along the top edge, hanging over a little. They face the south like the rest; the sheet sees them from in front and above.
    r2 = math.sqrt(0.5)
    cope_uv = lambda p: (p[0] + 0.12, ROW_COPE + 0.30 - ((p[1] + p[2]) * r2 + 0.055))
    for i, (x0, x1) in enumerate(courses(rnd, narrow=0.50, wide=1.05)):
        mat, seed, tall = top[rnd.randrange(3)], rnd.random(), rnd.uniform(0.050, 0.072)
        for dx in (-LONG, 0):
            if x1 + dx <= 0 or x0 + dx >= LONG:
                continue
            r = random.Random(seed)
            pts = outline(x0 + 0.007 + dx, -OVER + r.uniform(0, 0.012), x1 - 0.007 + dx, DEEP - r.uniform(0, 0.05), r, 0.010)
            v, f = pillow(pts, -0.05, tall, 0.010, 0.022)
            m.add(v, f, mat, ("cope", 0, i), cope_uv)
    # The corner of a wall that stands out into a room: bigger stones that turn it, long and short by turns
    z = 0.0
    for c, h in enumerate(COURSES):
        a, b = (0.40, 0.25) if c % 2 else (0.25, 0.40)
        mat, r = stone[(c * 2 + 1) % 4], random.Random(c + 50)
        e = PROUD + 0.012
        # A box with rounded edges, from (-a, -e) to (e, b), standing in its course; seen from the south and from the east
        x0, x1, y0, y1, z0, z1 = -a, e, -e, b, z + 0.006, z + h - 0.006
        q = 0.022
        ring = lambda s, t: [(x0, y0 + s), (x0 + 0.02, y0 + s), ((x0 + x1) / 2, y0 + s - (0.004 if s == 0 else 0)), (x1 - q - s, y0 + s), (x1 - 0.29 * q - s, y0 + 0.29 * q + s), (x1 - s, y0 + q + s), (x1 - s + (0.004 if s == 0 else 0), (y0 + y1) / 2), (x1 - s, y1 - 0.02), (x1 - s, y1)]
        zs = [(z0, 0.020), (z0 + 0.020, 0.0), (z1 - 0.020, 0.0), (z1, 0.020)]
        v = [(x + r.uniform(-0.002, 0.002), y + r.uniform(-0.002, 0.002), zz) for zz, s in zs for x, y in ring(s, zz)]
        n = 9
        f = [(k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i) for k in range(3) for i in range(n - 1)]
        # its sheet: height along the row, the way round the corner down it
        way = lambda p: p[0] - x0 if p[1] < -0.02 and p[0] < x1 - 0.005 else x1 - x0 + p[1] - y0
        m.add(v, f, mat, ("quoin", c, 0), lambda p, w=way: (p[2] + 0.12, ROW_QUOIN + min(0.76, w(p))))
        z += h
    # and the stone on top of it
    r = random.Random(9)
    pts = outline(-DEEP - 0.03, -OVER - 0.012, OVER + 0.012, DEEP + 0.03, r, 0.008)
    v, f = pillow(pts, -0.05, 0.078, 0.012, 0.024)
    m.add(v, f, top[0], ("corner", 0, 0), lambda p: (p[0] + 0.12 + 0.45, ROW_CAP + 0.42 - ((p[1] + p[2]) * r2 + 0.06)))
    return m


def clip(p, a, axis, at, keep_above):
    """Triangles p (n, 3, 3) with what goes with each corner a (n, 3, k), cut by a plane."""
    s = p[:, :, axis] - at
    if not keep_above:
        s = -s
    inside = s >= -1e-7
    whole = inside.all(1)
    out_p, out_a = [p[whole]], [a[whole]]
    for t in np.flatnonzero(inside.any(1) & ~whole):
        poly_p, poly_a = [], []
        for i in range(3):
            j = (i + 1) % 3
            if inside[t, i]:
                poly_p.append(p[t, i])
                poly_a.append(a[t, i])
            if inside[t, i] != inside[t, j]:
                k = s[t, i] / (s[t, i] - s[t, j])
                poly_p.append(p[t, i] + (p[t, j] - p[t, i]) * k)
                poly_a.append(a[t, i] + (a[t, j] - a[t, i]) * k)
        for i in range(1, len(poly_p) - 1):
            out_p.append(np.stack([poly_p[0], poly_p[i], poly_p[i + 1]])[None])
            out_a.append(np.stack([poly_a[0], poly_a[i], poly_a[i + 1]])[None])
    return np.concatenate(out_p), np.concatenate(out_a)


def soup(stones):
    """Every triangle by itself: places, and normal + sheet place of each corner."""
    ps, xs = [], []
    for me, _, uv in stones:
        me.calc_loop_triangles()
        vi = np.empty(len(me.loops), "i4")
        me.loops.foreach_get("vertex_index", vi)
        nor = np.empty(len(me.loops) * 3, "f4")
        me.corner_normals.foreach_get("vector", nor)
        tri = np.empty(len(me.loop_triangles) * 3, "i4")
        me.loop_triangles.foreach_get("loops", tri)
        ps.append(coords(me)[vi[tri]].reshape(-1, 3, 3))
        xs.append(np.concatenate([nor.reshape(-1, 3)[tri], uv[vi[tri]] / SHEET * (1, 2)], 1).reshape(-1, 3, 5))
    return np.concatenate(ps).astype("f8"), np.concatenate(xs).astype("f8")


def part(p, x, bone=None):
    p, x = p.reshape(-1, 3), x.reshape(-1, 5)
    _, vi = np.unique(np.rint(p * 20000).astype("i8"), axis=0, return_inverse=True)
    x[:, 4] = 1 - x[:, 4]               # as the other models keep it: up is up
    return pack(p.astype("f4"), x[:, :3].astype("f4"), x[:, 3:].astype("f4"), bone, vi.ravel().astype("i4"), np.arange(len(p), dtype="i4"))


def walls(size, mesh_only):
    m = build()
    of = lambda kind, top=9: [s for s in m.stones if s[1][0] in kind and s[1][1] < top]
    out = Pack()
    shift = lambda p, dx: p - (dx, 0, 0)
    for name, n in TALL.items():
        p, x = soup(of(("face", "mortar"), n))
        for i in range(LONG):
            a, b = clip(*clip(p, x, 0, i, True), 0, i + 1, False)
            out.add(f"{name}{i}", part(shift(a, i), b))
        a, b = soup(of(("quoin",), n))
        out.add(f"{name}_east", part(a.copy(), b.copy()))
        a, b = a[:, ::-1].copy(), b[:, ::-1].copy()          # and its reflection, wound the other way
        a[..., 0] *= -1
        b[..., 0] *= -1
        out.add(f"{name}_west", part(a, b))
    p, x = soup(of(("cope",)))
    for i in range(LONG):
        a, b = clip(*clip(p, x, 0, i, True), 0, i + 1, False)
        out.add(f"cope{i}", part(shift(a, i), b))
    out.add("corner", part(*soup(of(("corner",)))))
    # Two metres of it that can fall: every stone for itself, with the cracks that run over them
    rnd = random.Random(4)
    void = (0.004, 0.5)
    ps, xs, bs, mids = [], [], [], []
    group = {}
    for s in of(("face", "mortar", "cope")):
        lift = (0, 0, sum(COURSES)) if s[1][0] == "cope" else (0, 0, 0)
        p, x = soup([s])
        p = p + lift
        a, b = clip(*clip(p, x, 0, 2.0, True), 0, 4.0, False)
        if len(a):
            key = ("mortar",) if s[1][0] == "mortar" else (*s[1], round(float(p[..., 0].mean()), 2))
            group.setdefault(key, []).append((a - (3.0, 0, 0), b))
    for key, got in sorted(group.items(), key=lambda g: g[0][0] != "mortar"):
        a, b = np.concatenate([g[0] for g in got]), np.concatenate([g[1] for g in got])
        mids.append([round(float(v), 3) for v in (a.reshape(-1, 3).min(0) + a.reshape(-1, 3).max(0)) / 2])
        ps.append(a)
        xs.append(b)
        bs.append(np.full(len(a) * 3, len(mids) - 1, "i4"))

    def line(x, z, dx, dz, n, w):
        """One crack: a thin dark strip that belongs, bit by bit, to the stones under it."""
        for k in range(n):
            nx, nz = x + dx * rnd.uniform(0.6, 1.4) + rnd.uniform(-0.06, 0.06), z + dz * rnd.uniform(0.6, 1.4)
            cx, cz = (x + nx) / 2, (z + nz) / 2
            own = min(range(1, len(mids)), key=lambda i: abs(mids[i][0] - cx) * 0.6 + abs(mids[i][2] - cz)) if len(mids) > 1 else 0
            ln = math.hypot(nx - x, nz - z)
            sx, sz = -(nz - z) / ln * w * (1 - k / n * 0.6), (nx - x) / ln * w * (1 - k / n * 0.6)
            y = -0.078
            quad = [(x - sx, y, z - sz), (nx - sx * 0.8, y, nz - sz * 0.8), (nx + sx * 0.8, y, nz + sz * 0.8), (x + sx, y, z + sz)]
            t = np.array([[quad[0], quad[1], quad[2]], [quad[0], quad[2], quad[3]]], "f8")
            t = t if np.cross(t[0, 1] - t[0, 0], t[0, 2] - t[0, 0])[1] < 0 else t[:, ::-1]
            q = np.zeros((2, 3, 5))
            q[..., 1] = -1
            q[..., 3:] = void
            ps.append(t)
            xs.append(q)
            bs.append(np.full(6, own, "i4"))
            x, z = nx, nz
    line(-0.15, 0.30, 0.05, 0.17, 11, 0.017)
    line(0.05, 0.95, 0.16, 0.10, 6, 0.012)
    line(-0.05, 1.20, -0.17, 0.11, 5, 0.012)
    line(-0.10, 0.62, -0.18, -0.06, 4, 0.010)
    line(0.28, 1.32, 0.05, 0.17, 4, 0.009)
    b = part(np.concatenate(ps), np.concatenate(xs), np.concatenate(bs))
    out.add("cracked", b, stones=mids)
    out.write("walls", proud=PROUD, over=OVER, deep=DEEP, tall={k: round(sum(COURSES[:n]), 3) for k, n in TALL.items()})
    if mesh_only:
        return
    # The pictures: every stone where it lies on the sheet, mortar first, since what is painted last is what stays
    parts = []
    for me, tag, uv in sorted(m.stones, key=lambda s: s[1][0] != "mortar"):
        attr(me, "orig", coords(me) + (sum(map(ord, tag[0])) + tag[1] * 31 + tag[2] * 7) % 97 * 1.7)       # no two with the same grain
        if tag[0] in ("cope", "corner", "quoin"):
            c = coords(me) + {"cope": (0, 0, 6), "corner": (20, 0, 0), "quoin": (26, 0, 0)}[tag[0]]
            me.vertices.foreach_set("co", c.astype("f4").ravel())
        vi = np.empty(len(me.loops), "i4")
        me.loops.foreach_get("vertex_index", vi)
        at = uv[vi] / SHEET * (1, 2)
        at[:, 1] = 1 - at[:, 1]
        me.uv_layers.new(name="uv").data.foreach_set("uv", at.astype("f4").ravel())
        me.update()
        parts.append(me)
    whole = join(parts, "walls")
    pin_coords(set(whole.data.materials))
    k = Baker([whole], size, size // 2, 4)
    c = srgb(k.socket("Base Color", 14))
    rough = k.socket("Roughness", 4)[..., 0]
    n = k.normal(4)
    # Damp and moss creep up from the foot; soot and rain come down from the top
    h, w = c.shape[:2]
    per = SHEET / w
    yy = np.arange(h) * per
    up_ = np.clip(ROW_FACE + 2.17 - yy, 0, 2.2)[:, None]
    xs_ = (np.arange(w) * per - 0.12)[None, :]
    noise = env.periodic_noise(512, 1.5, 7)
    fine = env.periodic_noise(512, 0.9, 8)
    look = lambda a, s: a[(np.arange(h) * per / LONG * 512 * s).astype(int)[:, None] % 512, (xs_[0] / LONG * 512 * s).astype(int)[None, :] % 512]
    broad, small = look(noise, 1), look(fine, 3)
    on = (yy < ROW_COPE - 0.02)[:, None]
    moss = np.clip((0.62 * (broad - 0.38) + 0.22 * (small - 0.5) + 0.05 - up_ * 0.62) * 9, 0, 1) * on
    damp = np.clip(1 - up_ / (0.30 + 0.5 * broad), 0, 1) * 0.42 * on
    c = c * (1 - damp)[..., None]
    c = c * (1 - moss * 0.55)[..., None] + np.array((0.205, 0.215, 0.135)) * (0.55 + 0.9 * small)[..., None] * (moss * 0.55)[..., None]
    c[int(h * 0.48):int(h * 0.52), :10] = 0.035                       # the inside of a crack
    rough = np.clip(rough * (1 - damp * 0.45) + moss * 0.1, 0.25, 1)
    save(c, "walls_c", 90)
    save(n, "walls_n", 88)
    save(np.stack([np.zeros_like(rough), rough, np.zeros_like(rough)], -1), "walls_r", 86, 2)


if __name__ == "__main__":
    kit.reset(samples=8)
    kit._mats.clear()
    what, size = sys.argv[1], int(sys.argv[2])
    if what == "walls":
        walls(size, "mesh" in sys.argv[3:])
    else:
        floor(what, size, int(sys.argv[3]))
