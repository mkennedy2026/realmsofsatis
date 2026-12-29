"""
From a sculpt of millions of triangles to what the game loads: every part thinned to its share, one atlas, and the sculpt baked down to it.
The files are those of tools/art/bake.py (name.json, _c colour, _n relief, _r glow / roughness / metal), so load.ts reads them as they are.
"""
import math
import time

import lab
import bpy
import numpy as np
from mathutils import Matrix

import bake
import kit
from forge import M

T0 = time.time()


def say(*a):
    print(f"[{time.time() - T0:5.0f} s]", *a, flush=True)


def tris(me):
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def area(me):
    a = np.empty(len(me.polygons), "f4")
    me.polygons.foreach_get("area", a)
    return float(a.sum())


def linked(me, at, name):
    o = bpy.data.objects.new(name, me)
    o.matrix_world = at
    bpy.context.scene.collection.objects.link(o)
    return o


def thinned(me, n):
    """me with about n triangles."""
    have = tris(me)
    if have <= n:
        return me.copy()
    o = linked(me, Matrix(), "thin")
    o.modifiers.new("weld", "WELD").merge_threshold = 1e-5
    d = o.modifiers.new("thin", "DECIMATE")
    d.ratio = n / have
    d.use_collapse_triangulate = True
    bpy.context.view_layer.update()
    out = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    return out


def share(me, k=1.0):
    """A part's fair number of triangles: large ones get more, but less than in proportion."""
    return max(24, int(k * 2100 * area(me) ** 0.58))


def one(meshes, name, whole=False):
    o = bake.join(meshes, name)
    if whole:                          # only triangles, so that charts can be cut from them
        o.modifiers.new("cut", "TRIANGULATE")
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        o.modifiers.clear()
        o.data = me
    o.data.polygons.foreach_set("use_smooth", np.ones(len(o.data.polygons), bool))
    o.data.update()
    return o


# These throw no shadow anyone would miss
DETAIL = ("rim", "stud", "rivet", "bolt", "buckle", "strap", "spine", "chain", "band", "coal", "fire", "blaze", "hinge", "wrap", "mail", "pad", "lace", "stitch", "seat", "hose", "grate", "mouth", "belt", "sole", "flame", "eyes")


def charts(o, size, pad=3):
    """Cuts the mesh into few, large pieces for its picture. Blender's own unwrapping gave a corner of its own to nearly every triangle."""
    import xatlas
    me = o.data
    v = bake.coords(me)
    f = np.empty(len(me.loops), "i4")
    me.loops.foreach_get("vertex_index", f)
    f = f.reshape(-1, 3)
    a = xatlas.Atlas()
    a.add_mesh(v, f.astype("u4"))
    c, p = xatlas.ChartOptions(), xatlas.PackOptions()
    c.max_cost, c.normal_seam_weight, c.normal_deviation_weight, c.max_iterations = 5.0, 1.0, 1.0, 3
    p.resolution, p.padding, p.bilinear, p.rotate_charts, p.create_image = size, pad, True, True, False
    a.generate(chart_options=c, pack_options=p)
    _, idx, uv = a[0]
    layer = me.uv_layers.active or me.uv_layers.new(name="uv")
    layer.data.foreach_set("uv", np.clip(uv[idx.ravel()], 0, 1).astype("f4").ravel())
    say("charts", a.chart_count, "filled", round(float(a.utilization), 2))


class Part:
    """bone, name, high-poly object; low: another mesh to bake it to; n: triangles; flat: only in the relief."""

    def __init__(self, bone, name, obj, n=None, low=None, flat=False, group="body"):
        self.bone, self.name, self.obj, self.n, self.low, self.flat, self.group = bone, name, obj, n, low, flat, group


def carry(me, own, at, bone):
    """World-space copy that remembers its bone, its place on it, and the grain's own coordinates."""
    p = bake.coords(me)
    loc = bake.apply(own, p)
    for k in ("orig", "loc", "bone"):
        if k in me.attributes:
            me.attributes.remove(me.attributes[k])
    bake.attr(me, "orig", p)
    bake.attr(me, "loc", loc)
    bake.attr(me, "bone", np.full(len(p), bone, "f4"), "FLOAT")
    me.vertices.foreach_set("co", bake.apply(at, loc).ravel())
    me.update()
    return me


def bodies(parts, places, index, shadow=0.16, detail=1.0):
    """high and low joined, and one shadow caster for each group. places: bone -> world matrix."""
    high, low, dark = [], {}, {}
    for p in parts:
        at, own = places[p.bone], p.obj.matrix_basis.copy()
        high.append(carry(p.obj.data.copy(), own, at, index[p.bone]))
        if p.flat:
            continue
        src = p.low or p.obj.data
        n = p.n or share(p.obj.data, detail)
        me = thinned(src, n)
        if tris(me) > n * 1.4:
            print(f"    {p.name} would not go below {tris(me)} (wanted {n})")
        if p.low is not None:
            me.materials.clear()
            me.materials.append(p.obj.data.materials[0])
        low.setdefault(p.group, []).append(carry(me, own, at, index[p.bone]))
        if shadow and area(p.obj.data) > 0.02 and not any(w in p.name for w in DETAIL):
            s = thinned(src, max(20, int(n * shadow)))
            dark.setdefault(p.group, []).append(carry(s, own, at, index[p.bone]))
    H = one(high, "high")
    bake.pin_coords(set(H.data.materials))
    return H, {k: one(v, k, True) for k, v in low.items()}, {k: one(v, k + "_low") for k, v in dark.items()}


class Down:
    """Bakes what the sculpt shows down to the game mesh."""

    def __init__(self, high, low, size, cage=0.012, reach=0.030):
        self.high, self.low, self.size = high, low, size
        self.mats = [m for m in {m.name: m for m in high.data.materials if m}.values()]
        m = bpy.data.materials.new("baked")
        m.use_nodes = True
        self.nt = m.node_tree
        low.data.materials.clear()
        low.data.materials.append(m)
        self.img = bpy.data.images.new("bake", size, size, float_buffer=True, alpha=True)
        self.img.colorspace_settings.name = "Non-Color"
        t = self.nt.nodes.new("ShaderNodeTexImage")
        t.image = self.img
        self.nt.nodes.active = t
        s = bpy.context.scene
        b = s.render.bake
        b.use_selected_to_active, b.cage_extrusion, b.max_ray_distance = True, cage, reach
        b.margin, b.margin_type, b.use_clear = max(4, size // 256), "EXTEND", True
        s.cycles.use_adaptive_sampling = False

    def run(self, kind, samples):
        s = bpy.context.scene
        bpy.ops.object.select_all(action="DESELECT")
        self.high.select_set(True)
        self.low.select_set(True)
        bpy.context.view_layer.objects.active = self.low
        s.cycles.samples = samples
        bpy.ops.object.bake(type=kind)
        a = np.empty(self.size ** 2 * 4, "f4")
        self.img.pixels.foreach_get(a)
        return a.reshape(self.size, self.size, 4)[::-1, :, :3].copy()

    def through(self, name):
        """Shows one socket of every surface as light."""
        for m in self.mats:
            t = m.node_tree
            q = t.nodes["Principled BSDF"]
            e, st = q.inputs["Emission Color"], q.inputs["Emission Strength"]
            for x in (e, st):
                for k in list(x.links):
                    t.links.remove(k)
            st.default_value = 1
            src = q.inputs[name]
            if src.links:
                t.links.new(src.links[0].from_socket, e)
            else:
                v = src.default_value
                e.default_value = tuple(v) if hasattr(v, "__len__") else (v, v, v, 1)

    def pictures(self, name, **look):
        glow = self.run("EMIT", 8)
        self.through("Base Color")
        c = self.run("EMIT", 16)
        self.through("Roughness")
        rough = self.run("EMIT", 8)[..., 0]
        self.through("Metallic")
        metal = self.run("EMIT", 8)[..., 0]
        np.savez(lab.OUT / f"{name}.npz", glow=glow.astype("f2"), c=c.astype("f2"), rough=rough.astype("f2"), metal=metal.astype("f2"), nor=self.run("NORMAL", 8).astype("f2"))
        grade(name, **look)


def grade(name, fire=(1.0, 0.95, 0.50), gain=0.50, lift=1.5, film=1.1, rich=1.35, sheen=0.80):
    """From the raw passes, kept in out/depths, to the game's pictures: its lamps are fewer, and its film bleaches a bright red to salmon.
    fire, gain: each colour of the glow, and all of it. lift: brighter paint. film: how far bright edges are held back, or every rim turns to
    white wire from above. rich: colour. sheen: below 1, smoother metal."""
    raw = {k: v.astype("f4") for k, v in np.load(lab.OUT / f"{name}.npz").items()}
    c, metal, nor = raw["c"] * lift, raw["metal"], raw["nor"]
    glow = raw["glow"] * np.array(fire, "f4") * gain
    grey = (c @ np.array((0.2126, 0.7152, 0.0722), "f4"))[..., None]
    c = np.maximum(grey + (c - grey) * rich, 0) / (1 + film * grey)
    rough = raw["rough"] * (1 - (1 - sheen) * metal)
    top = glow.max(-1)
    hot = np.clip(top / 0.12, 0, 1)[..., None]
    c = c * (1 - hot) + hot * glow / np.maximum(top, 1e-4)[..., None]
    bake.save(bake.srgb(c), f"{name}_c", 90)
    bake.save(np.stack([np.minimum(top / bake.GLOW, 1), rough, metal * (1 - hot[..., 0])], -1), f"{name}_r", 88, 2)
    bake.save(nor, f"{name}_n", 88)
    say("pictures", name, "glow up to", round(float(top.max()), 1))


def sheet(d, material, k):
    """A cloth as rig.ts hangs it, flat, to have its picture taken. d: the ClothShape."""
    nu, nv = d["nu"], d["nv"]
    j, i = np.meshgrid(np.arange(nv + 1), np.arange(nu + 1), indexing="ij")
    u, v = i.ravel() / nu, j.ravel() / nv
    s = d.get("side", -1)
    top = d["top"][2] if d["kind"] == "cloak" else d["top"]
    P = np.stack([np.full(len(u), 0.2 * s), (u - 0.5) * d["width"] * (1 + d["flare"] * v), top - v * d["length"]], 1)
    w = nu + 1
    a = (j[:-1, :-1] * w + i[:-1, :-1]).ravel()
    o = M(P, np.stack([a, a + 1, a + w + 1, a + w], 1)).obj("cloth", material)
    o.location = (0, 3 + k, 1.5)
    bpy.context.scene.collection.objects.link(o)
    return o


def cloths(shapes, name, size=512):
    """shapes: [(ClothShape, material)]. The same atlas as cast.ts cuts them from."""
    obs, count, pad = [], len(shapes), 0.012
    for k, (d, mat) in enumerate(shapes):
        o = sheet(d, mat, k)
        me = o.data
        bake.attr(me, "orig", bake.coords(me))
        uv = me.uv_layers.new(name="uv")
        vi = np.empty(len(me.loops), "i4")
        me.loops.foreach_get("vertex_index", vi)
        u = (k + pad + (vi % (d["nu"] + 1)) / d["nu"] * (1 - 2 * pad)) / count
        v = pad + (vi // (d["nu"] + 1)) / d["nv"] * (1 - 2 * pad)
        uv.data.foreach_set("uv", np.stack([u, v], 1).astype("f4").ravel())
        obs.append(o)
    bake.pin_coords({m for o in obs for m in o.data.materials})
    bpy.context.scene.render.bake.use_selected_to_active = False
    bake.pictures(obs, size * count, size, name + "_cloth")
    for o in obs:
        bpy.data.objects.remove(o)


def tidy(v):
    if isinstance(v, (bool, str)):
        return v
    return round(float(v), 4) if isinstance(v, (int, float, np.floating)) else [round(float(x), 4) for x in v]


SHARES = ("hip_h", "hip_w", "thigh", "shin", "ankle", "spine", "shoulder", "neck", "upper", "fore")


def figure(name, rig, parts, rest, clips, scale, size=1024, alts=None, cloth=(), detail=1.0, extra=None, shape=None, look=None, mesh_only=False):
    """Writes a two-legged figure. rest: the pose it is baked in, arms clear of the body."""
    rig.pose(**rest)
    bpy.context.view_layer.update()
    bones = [*rig.bones, "flask"]
    index = {b: i for i, b in enumerate(bones)}
    places = {b: rig.M[b].copy() for b in rig.bones}
    turn = np.array([np.array(places.get(b) or places["handR"])[:3, :3] for b in bones])
    turn /= np.linalg.norm(turn, axis=1, keepdims=True)
    H, low, dark = bodies(parts, places, index, detail=detail)
    kit.exclude(rig.col)
    body = low["body"]
    charts(body, size)
    b = np.empty(len(body.data.vertices), "f4")
    body.data.attributes["bone"].data.foreach_get("value", b)
    say(name, "sculpt", tris(H.data), "game", tris(body.data), {bones[i]: int(n) for i, n in enumerate(np.bincount(b.astype(int))) if n})
    out = bake.Pack()
    out.add("body", bake.buffers(body, turn))
    out.add("low", bake.buffers(dark["body"], turn))
    walks = {c: ps for c, ps in clips.items() if getattr(ps, "asked", None) is not None}
    frame = lambda p: {k: tidy(v) for k, v in p.items()}
    out.write(name, bones=bones, scale=scale, clips={c: [frame(p) for p in ps] for c, ps in clips.items()},
              alts={c: [[frame(p) for p in ps] for ps in sets] for c, sets in (alts or {}).items()},
              gait={c: {k: tidy(v) for k, v in ps.asked.items()} for c, ps in walks.items()}, base=frame(rig.base), fall=[],
              rig={**{k: tidy(getattr(rig, k)) for k in SHARES}, **{k: tidy(v) for k, v in (shape or {}).items()}}, flask="handR", cloth=[{k: tidy(v) for k, v in d.items()} for d, _ in cloth], **(extra or {}))
    if mesh_only:
        return
    Down(H, body, size).pictures(name, **(look or {}))
    bpy.data.objects.remove(H)
    if cloth:
        cloths(cloth, name)
    say("done", name)