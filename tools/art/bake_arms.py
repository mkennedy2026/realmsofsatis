"""
Everything that can be held, in one sheet: arms.json, one part for each of BASES in src/sim/data/arms.ts, one more for the paladin's own shield, and an arrow.

  python bake_arms.py 2048          with its pictures, 2048 pixels wide
  python bake_arms.py 2048 mesh     the meshes alone

Each is made by arms.hold(), as it was for the drawings, but on a rig of thin air that only remembers which bone it was given to.
What swings from the hand (charm, censer) hangs from a bone of its own.
"""
import sys

import bpy
import numpy as np

import arms
import characters
import kit
from bake import Pack, apply, attr, buffers, coords, evaluated, join, pictures, pin_coords, unwrap
from kit import box, capsule, ellipsoid, put

MOST = 2600


class Air:
    def __init__(self):
        self.parts, self.dynamic, self.M = [], [], {}

    def add(self, bone, *objects):
        for o in objects:
            if o.name not in bpy.context.scene.collection.objects:
                bpy.context.scene.collection.objects.link(o)
            self.parts.append((bone, o))


class Holy(Air, characters.Paladin):
    def __init__(self):
        Air.__init__(self)


def arrow(rig):
    m = arms.Stuff()
    rig.add("off", put(capsule("shaft", 0.0075, 0.0075, 0.74, arms.wood("arm_shaft", (0.30, 0.22, 0.13)), seg=6), (0, 0, 0)),
            put(ellipsoid("head", (0.016, 0.007, 0.036), arms.steel("arm_arrowhead", 0.42, 0.3, 0.3), seg=8, rings=6), (0, 0, 0.765)),
            *[put(box("vane", (0.030, 0.003, 0.085), m.pale, bevel=0), (0, 0, 0.075), (0, 0, i * 120)) for i in range(3)])


def main(size, mesh_only):
    kit.reset(samples=8)
    kit._mats.clear()
    arms.draw_string = lambda *a, **k: []
    names = [*arms.BUILD, "crossed", "arrow"]
    metas, whole = [], []
    for k, name in enumerate(names):
        rig = Holy() if name == "crossed" else Air()
        if name == "arrow":
            arrow(rig)
        else:
            arms.hold(rig, "heater" if name == "crossed" else name)
        bpy.context.view_layer.update()
        count = sum(sum(len(p.vertices) - 2 for p in evaluated(o).polygons) for _, o in rig.parts)
        spans = []
        for bone, o in rig.parts:
            me = evaluated(o, MOST / count if count > MOST and len(o.data.polygons) > 40 else None)
            p = coords(me)
            attr(me, "orig", p + k * 3.7)
            p = apply(o.matrix_basis, p)
            spans.append(p)
            attr(me, "loc", p)
            attr(me, "bone", np.full(len(p), k, "f4"), "FLOAT")
            me.vertices.foreach_set("co", (p + (k * 4.0, 0, 0)).astype("f4").ravel())
            if o.matrix_basis.determinant() < 0:
                me.flip_normals()
            me.update()
            whole.append(me)
        p = np.concatenate(spans)
        bone = {"handL": "hang"}.get(rig.parts[0][0], rig.parts[0][0])
        metas.append(dict(bone=bone, tip=round(float(p[:, 2].max()), 4), foot=round(float(p[:, 2].min()), 4)))
        for _, o in rig.parts:
            bpy.data.objects.remove(o)
    sheet = join(whole, "arms")
    unwrap(sheet, 0.0016)
    pin_coords(set(sheet.data.materials))
    b = buffers(sheet, np.tile(np.eye(3), (len(names), 1, 1)))
    out = Pack()
    for k, name in enumerate(names):
        keep = np.flatnonzero(b["bone"] == k)
        new = np.full(len(b["pos"]), -1, "i8")
        new[keep] = np.arange(len(keep))
        tri = b["idx"].reshape(-1, 3)
        tri = tri[b["bone"][tri[:, 0]] == k]
        out.add(name, dict(pos=b["pos"][keep], nor=b["nor"][keep], uv=b["uv"][keep], bone=None, idx=new[tri].ravel().astype("u4")), **metas[k])
    out.write("arms", bows={k: dict(tall=v["tall"], curl=v.get("curl", 1.0)) for k, v in arms.BOWS.items()})
    if not mesh_only:
        pictures([sheet], size, size, "arms", 10)


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 2048, "mesh" in sys.argv[2:])
