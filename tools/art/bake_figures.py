"""
Everyone who walks: the four who can be played, bare-handed, then the foes, their captains, the trader and the chest that bites.

  python bake_figures.py knight 1024          one figure, its pictures 1024 pixels wide
  python bake_figures.py knight 1024 mesh     its mesh and movements alone, which takes a few seconds

A figure is rigid parts on bones; src/client/world/rig.ts poses it by the same rules as kit.py.
"""
import math
import sys

import bpy
import numpy as np
from mathutils import Matrix

import animations
import characters
import kit
from bake import Pack, apply, attr, buffers, coords, evaluated, join, pictures, pin_coords, unwrap

# Remember what each walk was asked for: the browser takes its steps by the same numbers, with the feet fixed to the ground.
_walk = animations.walk


class Walk(list):
    asked = None


def walk(base, n=8, **kw):
    out = Walk(_walk(base, n, **kw))
    out.asked = kw
    return out


animations.walk = walk
import crew          # noqa: E402  (they pose their figures as they are read)
import ship          # noqa: E402
import swings        # noqa: E402

NAMES = ("knight", "paladin", "mage", "warlock", "archer", "skeleton", "bandit", "armored", "crossbow", "warlord", "bonecaller", "twin", "thief", "dutchman", "sailor", "trader", "smith", "sergeant", "hermit", "mimic")
KEEPERS = ("trader", "smith", "sergeant", "hermit")       # they stand about, and fight nobody
SMALL = ("breath", "pivot", "fletch", "nose", "string", "cord", "buckle", "patella", "nut", "toe", "toes", "finger", "nail", "stud", "claw", "groove", "lump", "keyhole", "boss", "weed", "shell", "rivet", "ear")
SHARES = {"hip_h", "hip_w", "thigh", "shin", "ankle", "spine", "shoulder", "neck", "upper", "fore"}
P = animations.P


def bargaining():
    """The trader: he stands behind his pack, weighs a coin in his hand and looks at whoever comes."""
    base = dict(chest_pitch=4, head_pitch=-4, handR=(0.24, -0.20, -0.06), handL=(0.25, 0.17, -0.05), footL=(0.02, 0.15, 0), footR=(0.0, -0.15, 0), drop=0.02, weapon_yaw=0, weapon_pitch=0)
    show = P(base, handR=(0.40, -0.26, 0.02), chest_yaw=8, chest_pitch=7, head_yaw=-6)
    return dict(idle=animations.idle(P(base), 4, 1.6), offer=[show, P(show, handR=(0.44, -0.20, 0.05))], hurt=[P(base, chest_pitch=-8, head_pitch=-14)], death=[P(base)])


def tidy(v):
    if isinstance(v, (bool, str)):
        return v
    return round(float(v), 4) if isinstance(v, (int, float)) else [round(float(x), 4) for x in v]


def main(name, size, mesh_only):
    kit.reset(samples=8)
    kit._mats.clear()
    cloths = []          # moved in the browser by the same rule

    def watch(fn):
        def made(rig, nm, mat, **kw):
            o = fn(rig, nm, mat, **kw)
            d = dict(kind=fn.__name__, **dict(zip(fn.__code__.co_varnames[3:fn.__code__.co_argcount], fn.__defaults__)))
            d.update(kw)
            cloths.append((o, d))
            return o
        return made
    skirt, cloak = watch(characters.skirt), watch(characters.cloak)
    for module in (characters, crew):
        module.skirt, module.cloak = skirt, cloak
    beast = name == "mimic"
    rig = ship.Mimic() if beast else characters.CAST[name]()
    clips, alts = {}, {}
    if name in KEEPERS:
        clips = bargaining()
    elif not beast:
        clips = dict(animations.CLIPS[name]())
        if name in animations.TRICKS:
            clips["trick"] = animations.TRICKS[name]()
        alts = swings.VARIANTS.get(name, {})
    if name == "dutchman":
        # His anchor hangs from the left fist, on a bone of its own.
        rig.bones["hang"] = bpy.data.objects.new("dutchman_hang", None)
        rig.col.objects.link(rig.bones["hang"])
        rig.M["hang"] = Matrix()
        rig.add("hang", *crew.kedge())
    for o in rig.col.objects:
        if o.name.startswith("tabard"):
            cloths.append((o, dict(kind="tabard", nu=10, nv=14)))
    if not beast:
        # Arms a little out, so that nothing is darkened by what only touches it now and then
        rig.pose(chest_pitch=0, head_pitch=0, handR=(0.26, -0.48, -0.12), handL=(0.22, 0.48, -0.12), weapon_yaw=-30, weapon_pitch=10, off_yaw=60, footL=(0, 0.15, 0), footR=(0, -0.15, 0))
    if name == "dutchman":
        rig.M["hang"] = Matrix.Translation((0, 2.2, 1.6))
        rig.bones["hang"].matrix_basis = rig.M["hang"]
    bpy.context.view_layer.update()
    flask_hand = next((k for o in rig.col.objects if o.name.startswith("flask") for k, e in rig.bones.items() if e == o.parent), "handR")
    bones = [*rig.bones, *([] if beast else ["flask"])]
    index = {b: i for i, b in enumerate(bones)}
    turn = np.array([np.array((rig.bones.get(b) or rig.bones[flask_hand]).matrix_basis)[:3, :3] for b in bones])
    turn /= np.linalg.norm(turn, axis=1, keepdims=True)
    loose = [o for o, _ in cloths]

    def gather(ratio=None):
        out = []
        for o in list(rig.col.objects):
            if o.type != "MESH" or o in loose:
                continue
            tag = next(k for k, e in rig.bones.items() if e == o.parent)
            at, own = o.parent.matrix_basis, o.matrix_basis.copy()
            if min(o.scale) == 0:
                tag, own = "flask", Matrix.LocRotScale(o.location, o.rotation_euler, (1.25,) * 3)
            if ratio and o.name.split(".")[0] in SMALL:
                continue
            me = evaluated(o, ratio)
            p = coords(me)
            loc = apply(own, p)
            attr(me, "orig", p)
            attr(me, "loc", loc)
            attr(me, "bone", np.full(len(p), index[tag], "f4"), "FLOAT")
            me.vertices.foreach_set("co", apply(at, loc).ravel())
            me.update()
            out.append(me)
        return out
    low, body = join(gather(0.16), "low"), join(gather(), "body")
    unwrap(body, 0.0025)
    count = len(cloths)
    for k, (o, d) in enumerate(cloths):
        nu, nv = d["nu"], d["nv"]
        me = o.data
        attr(me, "orig", coords(me))
        uv = me.uv_layers.new(name="uv")
        vi = np.empty(len(me.loops), "i4")
        me.loops.foreach_get("vertex_index", vi)
        pad = 0.012
        u = (k + pad + (vi % (nu + 1)) / nu * (1 - 2 * pad)) / count
        v = pad + (vi // (nu + 1)) / nv * (1 - 2 * pad)
        uv.data.foreach_set("uv", np.stack([u, v], 1).astype("f4").ravel())
        o.modifiers.clear()
        d.update(bone="chest" if d["kind"] == "cloak" else "pelvis")
    for o in list(rig.col.objects):
        if o.type == "MESH" and o not in loose:
            bpy.data.objects.remove(o)
    low.hide_render = True
    pin_coords({m for o in [body, *loose] for m in o.data.materials})

    fall = []            # those who come apart: every bone's place in each picture of it
    if any(isinstance(p, tuple) for p in clips.get("death", [])):
        for i in range(16):
            rig.collapse(i / 15)
            row = []
            for b in rig.bones:
                q, t = rig.M[b].to_quaternion(), rig.M[b].translation
                row += [round(x, 3) for x in (t.x, t.y, t.z, q.x, q.y, q.z, q.w)]
            fall.append(row)

    out = Pack()
    out.add("body", buffers(body, turn))
    out.add("low", buffers(low, turn))
    frame = lambda p: p[1] if isinstance(p, tuple) else {k: tidy(v) for k, v in p.items()}
    more = dict(bones=bones, scale=1.0 if beast else swings.SCALE.get(name) or animations.SCALE.get(name, 1.04))
    if not beast:
        more.update(clips={c: [frame(p) for p in ps] for c, ps in clips.items()}, alts={c: [[frame(p) for p in ps] for ps in sets] for c, sets in alts.items()},
                    gait={c: {k: tidy(v) for k, v in ps.asked.items()} for c, ps in clips.items() if isinstance(ps, Walk)}, base={k: tidy(v) for k, v in rig.base.items()}, fall=fall,
                    rig={k: tidy(getattr(rig, k)) for k in SHARES}, flask=flask_hand, cloth=[{k: tidy(v) if not isinstance(v, (str, bool)) else v for k, v in d.items()} for _, d in cloths])
    out.write(name, **more)
    if not mesh_only:
        pictures([body], size, size, name)
        if loose:
            pictures(loose, 512 * count, 512, name + "_cloth")


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1024, "mesh" in sys.argv[3:])
