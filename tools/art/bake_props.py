"""
Everything that stands about, in four sheets: the furniture of the halls, the wood outside, what came off the ship, and the relics and riddles.

  python bake_props.py hall 2048        one sheet, its pictures 2048 pixels wide
  python bake_props.py hall 2048 mesh   the meshes alone

Each thing is a part of <sheet>.json, standing on the origin and facing the viewer; all of them share the sheet's three pictures.
"""
import math
import sys

import bpy
import numpy as np
from mathutils import Matrix

import kit
import props
import render_ironwork as ironwork
import render_relics as relics
import riddles
import ship
from bake import Pack, apply, attr, buffers, coords, evaluated, join, pictures, pin_coords, unwrap


def bars():
    return ironwork.metre(1)


def slot():
    """The groove the bars drop into, one metre of it."""
    st, dark = props.stone("slot_stone", 0.105), kit.flat("void", (0.005, 0.004, 0.004))
    out = [kit.box("groove", (1.0, 0.11, 0.004), dark, bevel=0, center=(0, 0, 0.004))]
    for s in (-1, 1):
        out.append(kit.box("kerb", (1.0, 0.060, 0.030), st, bevel=0.006, center=(0, s * 0.082, 0.004)))
    return out


def bell_frame():
    return [o for o in relics.bell() if o.name.split(".")[0] not in ("bell", "rim", "band", "clapper", "hook")]


def bell_body():
    """The bell alone, hung from the origin."""
    out = [o for o in relics.bell() if o.name.split(".")[0] in ("bell", "rim", "band", "clapper", "hook")]
    for o in out:
        o.matrix_basis = Matrix.Translation((0, 0, -1.42)) @ o.matrix_basis
    return out


def plate_frame():
    return [o for o in relics.plate(True) if o.name.split(".")[0] == "rim"]


def plate_slab():
    """The part that goes down. Its top is the origin."""
    out = [o for o in relics.plate(True) if o.name.split(".")[0] != "rim"]
    for o in out:
        o.matrix_basis = Matrix.Translation((0, 0, -0.010)) @ o.matrix_basis
    return out


def candles():
    return relics.candle(-0.05, 0.02, 0, 0.16) + relics.candle(0.05, 0.05, 0, 0.10) + relics.candle(0.03, -0.06, 0, 0.06)


def pack():
    """What the trader could carry, and could not."""
    return [o for o in relics.trader() if o.type == "MESH" and o.name.split(".")[0] in ("pack", "flap", "bedroll", "pan", "handle", "strap")]


def boulder(k):
    return lambda: props.rock(k)


SHEETS = {
    "hall": dict(pillar=props.pillar, barrel0=lambda: props.barrel(0), barrel1=lambda: props.barrel(1), crate0=lambda: props.crate(0), crate1=lambda: props.crate(1), table0=lambda: props.table(0), table1=lambda: props.table(1),
                 bench0=props.bench, sarcophagus0=lambda: props.sarcophagus(0), sarcophagus1=lambda: props.sarcophagus(1), throne0=props.throne, weaponrack0=props.weaponrack, brazier0=props.brazier, campfire0=props.campfire,
                 bedroll0=lambda: props.bedroll(0), bedroll1=lambda: props.bedroll(1), bones0=lambda: props.bones(0), bones1=lambda: props.bones(1), banner0=props.banner, chains0=props.chains, sconce=props.sconce,
                 rubble0=lambda: props.rubble(0), rubble1=lambda: props.rubble(1), note=props.note, scroll=props.scroll),
    "wild": dict(pine0=lambda: props.pine(0), pine1=lambda: props.pine(1), pine2=lambda: props.pine(2), deadtree0=props.deadtree, rock0=boulder(0), rock1=boulder(1)),
    "ship": dict({k + "0": fn for k, fn in ship.PROPS.items()}, lamp=ship.lamp, gate=ship.gate, hatch_frame=ship.hatch_frame, hatch_lid=ship.hatch_lid, chest_box0=lambda: ship.chest_box(0), chest_lid0=lambda: ship.chest_lid(0),
                 chest_box1=lambda: ship.chest_box(1), chest_lid1=lambda: ship.chest_lid(1), spike_plate=ship.spike_plate, spikes=ship.spikes, pendulum=ship.pendulum, bars=bars, slot=slot, ball=riddles.ball, link=riddles.link),
    "relics": dict(relic=relics.relic, plate_frame=plate_frame, plate_slab=plate_slab, block=relics.block, bell_frame=bell_frame, bell_body=bell_body, lampstand=lambda: relics.lamp(False), altar=relics.altar, fountain=relics.fountain,
                   ware=relics.ware, flask=relics.flask, tablet=relics.tablet, station0=relics.armour_stand, station2=relics.lectern, station3=relics.counter, traderpack=pack, candles=candles, hatchet=ironwork.hatchet,
                   mirror_foot=riddles.mirror_foot, mirror=riddles.mirror, lens=riddles.lens, eye=riddles.eye, lever_foot=riddles.lever_foot, lever_arm=riddles.lever_arm, slab=riddles.slab, pit=riddles.pit, ossuary=riddles.ossuary,
                   skull=riddles.skull, key=riddles.key_piece, shard=riddles.shard, quarrel=riddles.quarrel),
}
# No thing needs more triangles than this, seen from as high up as the game is.
MOST = 5200
FEWER = dict(bars=1500, spike_plate=1300, slab=700, pine0=3000, pine1=3000, pine2=3000, note=900, scroll=1300, banner0=1600, rubble0=2400, rubble1=2400, barrel0=2200, barrel1=2200, crate1=2400, ware=3000)          # these come by the dozen


def main(sheet, size, mesh_only):
    kit.reset(samples=8)
    kit._mats.clear()
    sc = bpy.context.scene
    parts, names = [], []
    for name, build in SHEETS[sheet].items():
        before = set(sc.collection.objects)
        for o in build():
            if o.name not in sc.collection.objects:
                sc.collection.objects.link(o)
        bpy.context.view_layer.update()
        got = sorted((o for o in set(sc.collection.objects) - before if o.type == "MESH"), key=lambda o: o.name)
        count = sum(sum(len(p.vertices) - 2 for p in evaluated(o).polygons) for o in got)
        k = len(names)
        names.append(name)
        for o in got:
            most = FEWER.get(name, MOST)
            thin = most / count if count > most and len(o.data.polygons) > 20 else None
            me = evaluated(o, thin)
            p = coords(me)
            attr(me, "orig", p + k * 3.7)           # no two of a kind have the same grain
            p = apply(o.matrix_world, p)
            attr(me, "loc", p)
            attr(me, "bone", np.full(len(p), k, "f4"), "FLOAT")
            # Far enough apart that none of them darkens the next
            me.vertices.foreach_set("co", (p + (k * 7.0, 0, 0)).astype("f4").ravel())
            if o.matrix_world.determinant() < 0:
                me.flip_normals()
            me.update()
            parts.append(me)
        for o in list(set(sc.collection.objects) - before):
            bpy.data.objects.remove(o)
    whole = join(parts, sheet)
    unwrap(whole, 0.0016)
    pin_coords(set(whole.data.materials))
    b = buffers(whole, np.tile(np.eye(3), (len(names), 1, 1)))
    out = Pack()
    for k, name in enumerate(names):
        keep = np.flatnonzero(b["bone"] == k)
        new = np.full(len(b["pos"]), -1, "i8")
        new[keep] = np.arange(len(keep))
        tri = b["idx"].reshape(-1, 3)
        tri = tri[b["bone"][tri[:, 0]] == k]
        out.add(name, dict(pos=b["pos"][keep], nor=b["nor"][keep], uv=b["uv"][keep], bone=None, idx=new[tri].ravel().astype("u4")))
    out.write(sheet)
    if not mesh_only:
        pictures([whole], size, size, sheet, 10)


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 2048, "mesh" in sys.argv[3:])
