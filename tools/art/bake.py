"""
Turns the modelled art, whose surfaces exist only as Cycles nodes, into what a browser can draw: small meshes, and pictures of their colour,
relief and shine.  bake_figures.py, bake_arms.py, bake_props.py and bake_rooms.py each use it for their own kind of thing; bake_all.sh runs them.

A model is written as <name>.json: its numbers, packed as base64 (some hosts serve no files of plain bytes, and as text it is compressed on the way),
with where each part begins. Its pictures are <name>_c (colour), <name>_n (relief) and <name>_r (red: what glows, green: roughness, blue: metal).
"""
import base64
import json
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent.parent / "public" / "assets"
GLOW = 8.0          # an emission of this strength fills the red channel


def evaluated(o, ratio=None):
    """The object as a plain mesh, with its bevels and thickness worked in, or thinned out for shadows."""
    if ratio and len(o.data.polygons) > 12:
        o.modifiers.new("thin", "DECIMATE").ratio = ratio
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    if ratio and "thin" in o.modifiers:
        o.modifiers.remove(o.modifiers["thin"])
    return me


def coords(me):
    a = np.empty(len(me.vertices) * 3, "f4")
    me.vertices.foreach_get("co", a)
    return a.reshape(-1, 3)


def apply(m, p):
    m = np.array(m)
    return p @ m[:3, :3].T + m[:3, 3]


def attr(me, name, data, kind="FLOAT_VECTOR"):
    a = me.attributes.new(name, kind, "POINT")
    a.data.foreach_set("vector" if kind == "FLOAT_VECTOR" else "value", np.asarray(data, "f4").ravel())


def join(meshes, name):
    obs = []
    for me in meshes:
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        obs.append(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    return obs[0]


def pin_coords(mats):
    """The grain of a surface keeps to each part's own coordinates, though the parts have become one."""
    for m in mats:
        nt = m.node_tree
        for n in [n for n in nt.nodes if n.type == "TEX_COORD"]:
            links = [link.to_socket for link in n.outputs["Object"].links]
            if links:
                a = nt.nodes.new("ShaderNodeAttribute")
                a.attribute_name = "orig"
                for s in links:
                    nt.links.new(a.outputs["Vector"], s)


def unwrap(o, margin=0.002, angle=66):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    if not o.data.uv_layers:
        o.data.uv_layers.new(name="uv")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")


class Baker:
    def __init__(self, objects, w, h, margin=6):
        self.obs, self.w, self.h = objects, w, h
        self.mats = {m for o in objects for m in o.data.materials}
        self.img = bpy.data.images.new("bake", w, h, float_buffer=True, alpha=True)
        self.keep = {}
        for m in self.mats:
            nt = m.node_tree
            b = nt.nodes["Principled BSDF"]
            t = nt.nodes.new("ShaderNodeTexImage")
            t.image = self.img
            nt.nodes.active = t
            t.select = True
            self.keep[m] = (b.inputs["Emission Color"].default_value[:], b.inputs["Emission Strength"].default_value)
        s = bpy.context.scene
        s.render.engine = "CYCLES"
        s.cycles.device = "CPU"
        s.render.bake.margin = margin
        s.render.bake.margin_type = "EXTEND"
        s.render.bake.use_clear = True

    def run(self, kind, samples, **kw):
        t = time.time()
        s = bpy.context.scene
        s.cycles.samples = samples
        s.cycles.use_adaptive_sampling = False
        bpy.ops.object.select_all(action="DESELECT")
        for o in self.obs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = self.obs[0]
        bpy.ops.object.bake(type=kind, **kw)
        a = np.empty(self.w * self.h * 4, "f4")
        self.img.pixels.foreach_get(a)
        print(f"  baked {kind} {self.w} in {time.time() - t:.0f} s", flush=True)
        return a.reshape(self.h, self.w, 4)[::-1, :, :3].copy()

    def _unlit(self, fill, samples):
        """fill(bsdf, emission socket, node tree, material) says what each surface shows of itself."""
        for m in self.mats:
            nt = m.node_tree
            b = nt.nodes["Principled BSDF"]
            fill(b, b.inputs["Emission Color"], nt, m)
            b.inputs["Emission Strength"].default_value = 1
        out = self.run("EMIT", samples)
        for m in self.mats:
            nt = m.node_tree
            b = nt.nodes["Principled BSDF"]
            for link in list(b.inputs["Emission Color"].links):
                nt.links.remove(link)
            b.inputs["Emission Color"].default_value, b.inputs["Emission Strength"].default_value = self.keep[m]
        return out

    def socket(self, name, samples=8):
        """What goes into one socket of the surface."""
        def fill(b, e, nt, m):
            s = b.inputs[name]
            if name == "Base Color" and self.keep[m][1] > 0:
                e.default_value = self.keep[m][0]
            elif s.links:
                nt.links.new(s.links[0].from_socket, e)
            else:
                v = s.default_value
                e.default_value = tuple(v) if hasattr(v, "__len__") else (v, v, v, 1)
        return self._unlit(fill, samples)

    def glow(self):
        """How strongly each surface gives light of its own; None if none does."""
        if not any(k[1] > 0 for k in self.keep.values()):
            return None

        def fill(b, e, nt, m):
            v = min(1.0, self.keep[m][1] / GLOW)
            e.default_value = (v, v, v, 1)
        return self._unlit(fill, 1)

    def normal(self, samples=4):
        return self.run("NORMAL", samples, normal_space="TANGENT")


def srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def save(a, name, quality=88, shrink=1):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype("u1"))
    if shrink > 1:
        im = im.resize((im.width // shrink, im.height // shrink), Image.BOX)
    OUT.mkdir(parents=True, exist_ok=True)
    im.save(OUT / f"{name}.webp", quality=quality, method=6)


def pictures(objects, w, h, name, samples=12):
    k = Baker(objects, w, h)
    save(srgb(k.socket("Base Color", samples)), f"{name}_c", 90)
    rough, metal, glow = k.socket("Roughness", 4)[..., 0], k.socket("Metallic", 1)[..., 0], k.glow()
    save(np.stack([np.zeros_like(rough) if glow is None else glow[..., 0], rough, metal], -1), f"{name}_r", 86, 2)
    save(k.normal(4), f"{name}_n", 88)


def buffers(o, local=None):
    """Corners merged into the fewest vertices that keep every normal and UV. local: the turn of each bone, for a mesh that carries `loc` and `bone`."""
    me = o.data
    me.calc_loop_triangles()
    n = len(me.loops)
    vi = np.empty(n, "i4")
    me.loops.foreach_get("vertex_index", vi)
    nor = np.empty(n * 3, "f4")
    me.corner_normals.foreach_get("vector", nor)
    nor = nor.reshape(-1, 3)
    uv = np.zeros((n, 2), "f4")
    if me.uv_layers:
        a = np.empty(n * 2, "f4")
        me.uv_layers.active.data.foreach_get("uv", a)
        uv = a.reshape(-1, 2)
    tri = np.empty(len(me.loop_triangles) * 3, "i4")
    me.loop_triangles.foreach_get("loops", tri)
    pos, bone = coords(me)[vi], None
    if local is not None:
        a = np.empty(len(me.vertices) * 3, "f4")
        me.attributes["loc"].data.foreach_get("vector", a)
        pos = a.reshape(-1, 3)[vi]
        b = np.empty(len(me.vertices), "f4")
        me.attributes["bone"].data.foreach_get("value", b)
        bone = np.rint(b).astype("i4")[vi]
        nor = np.einsum("nij,ni->nj", local[bone], nor)      # the inverse of a turn is its transpose
    return pack(pos, nor, uv, bone, vi, tri)


def pack(pos, nor, uv, bone, vi, tri):
    nor = nor / np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
    key = np.concatenate([vi[:, None], np.rint(nor * 60).astype("i4"), np.rint(uv * 8192).astype("i4")], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return dict(pos=pos[first].astype("f4"), nor=np.rint(nor[first] * 127).astype("i1"), uv=np.rint(np.clip(uv[first], 0, 1) * 65535).astype("u2"),
                bone=None if bone is None else bone[first].astype("u1"), idx=inv.ravel()[tri].astype("u4"))


class Pack:
    """Every part of one model, end to end."""

    def __init__(self):
        self.data, self.parts = bytearray(), {}

    def add(self, name, b, **more):
        lo, hi = b["pos"].min(0), b["pos"].max(0)
        size = np.maximum(hi - lo, 1e-4)
        m = {"n": len(b["pos"]), "lo": [round(float(x), 5) for x in lo], "size": [round(float(x), 5) for x in size], **more}
        for k, v in b.items():
            if v is None:
                continue
            if k == "pos":
                v = np.rint((v - m["lo"]) / m["size"] * 65535).clip(0, 65535).astype("u2")
                v = np.concatenate([v, np.zeros((len(v), 1), "u2")], 1)
            if k == "nor":
                v = np.concatenate([v, np.zeros((len(v), 1), "i1")], 1)
            if k == "idx" and len(b["pos"]) < 65536:
                v = v.astype("u2")
            while len(self.data) % 4:
                self.data.append(0)
            m[k] = [len(self.data), v.dtype.str[1:], v.size]
            self.data += v.astype(v.dtype.newbyteorder("<")).tobytes()
        self.parts[name] = m
        print(f"  {name}: {m['n']} vertices, {len(b['idx']) // 3} triangles", flush=True)

    def write(self, name, **more):
        OUT.mkdir(parents=True, exist_ok=True)
        text = json.dumps({**more, "parts": self.parts, "data": base64.b64encode(self.data).decode()}, separators=(",", ":"))
        (OUT / f"{name}.json").write_text(text)
        print(f"{name}.json {len(text) // 1024} KB", flush=True)
