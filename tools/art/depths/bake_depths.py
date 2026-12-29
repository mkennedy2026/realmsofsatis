"""
The Black Foundry: everyone and everything in Dongs Depths, from sculpt to game files in public/assets.

  python bake_depths.py furnaceguard            mesh, movements and pictures (two to four minutes on an RTX card)
  python bake_depths.py furnaceguard grade      its pictures again from the last bake, with another LOOK (seconds)
  python bake_depths.py furnaceguard mesh       mesh and movements alone (about half a minute)

Needs Blender as a module (bpy 5.x), scipy and scikit-image: see ART_PROGRESS.md in the project folder.
"""
import sys

import lab
import bpy

import moves
from finish import Part, figure, grade, say

# How each differs from the usual grade in finish.py
LOOK = {}

REST = dict(chest_pitch=0, head_pitch=0, handR=(0.26, -0.56, -0.10), handL=(0.22, 0.56, -0.10), weapon_yaw=-30, weapon_pitch=10, off_yaw=60, footL=(0, 0.17, 0), footR=(0, -0.17, 0), drop=0.03)


def parts(rig, budget, flat=(), low=None, k=0.6):
    low = low or {}
    return [Part(b, n, o, n=int(budget[n] * k) if n in budget else None, low=low.get(n), flat=n in flat) for b, n, o in rig.made]


def apron(front, **kw):
    return dict(dict(kind="apron", bone="pelvis", side=1 if front else -1, nu=16, nv=14, width=0.30, flare=0.22, length=0.70, top=0.075, waist=(0.200, 0.225), reach=0.200, tatter=0.13, folds=8.5, fold=0.013), **kw)


def furnaceguard(size, mesh_only, royal=False):
    from guard import Guard, lathed
    from forge import hide
    if royal:
        from king import King
        rig = King()
    else:
        rig = Guard()
    budget = dict(helm=2200, cuirass=1900, gorget=500, pauldron=700, lame=230, couter=420, vambrace=300, cuff=420, gauntlet=1100, cuisse=420, poleyn=520, greave=480, sabaton=560, sole=160, maul=1500, tasset=260, fauld=420,
                  horns=620, horn_break=150, boiler=420, mouth=460, grate=900, flue=220, flue_bands=320, haft=120, wrap=260, belt=220, belt_buckle=160, belt_chain=420, pauldron_rim=360, lame_rim=110, tasset_rim=200, tasset_spine=60,
                  fauld_rim=220, cuff_rim=200, cuisse_rim=220, knee_lames=200, knee_lame_rims=180, neck_rim=160, gorget_rim=180, haute=220, haute_rim=120, horn_socket=200, hinges=200, side_strap=60, side_buckle=90, greave_strap=80,
                  greave_buckle=80, thigh_strap=60, fore_strap=80, hose=160, elbow_pad=120, knee_pad=120, butt=160, langets=160, blaze=40, maul_fire=200, helm_fire=160, pauldron_spine=80, coals=700, sleeve_mail=None, mail_skirt=None)
    budget = {a: b for a, b in budget.items() if b}
    flat = {"helm_rivets", "mouth_bolts", "couter_rivet", "langet_rivets", "maul_studs", "helm_dark", "lining", "seat", "sleeve", "flue_fire"}
    mat = lab.kit.flat("low", (1, 1, 1))
    low = dict(sleeve_mail=lathed([(0.087, 0.12), (0.075, 0.335)], nu=20, nv=3, t=0.003, dents=0, warp=0), mail_skirt=lathed([(0.193, -0.055), (0.240, -0.262)], sx=0.97, sy=1.16, nu=40, nv=4, t=0.003, dents=0, warp=0))
    low = {a: b.mesh.obj(a, mat).data for a, b in low.items()}
    if royal:
        from king import APRON, CLOAK, velvet
        budget.update(circlet=700, tines=2300, collets=560, visor_rim=420, rubies=300, cuirass=2500, plackart_rim=200, sunburst=1500, heart=300, pelt=4300, brooch=520, garnets=90, mantle_chain=420,
                      blade=1100, quillons=1250, wrap=420, jewels=150, gauntlet=1300, pauldron=1000)
        low["pelt"] = rig.pelt_low.obj("pelt", mat).data
        clips, alts = moves.king()
        front = apron(True, **APRON)
        return figure('kingdong', rig, parts(rig, budget, flat, low, 0.62), REST, clips, 1.43, size, alts,
                      [(front, velvet('k_apron', front)), (CLOAK, velvet('k_mantle', CLOAK))], mesh_only=mesh_only)
    burnt = hide("g_apron", (0.066, 0.034, 0.020), rough=0.70, worn=0.8, ash=0.2, scorch=(-0.62, -0.30))
    clips, alts = moves.guard()
    figure("furnaceguard", rig, parts(rig, budget, flat, low), REST, clips, 1.14, size, alts, [(apron(True), burnt), (apron(False, width=0.37, length=0.84, tatter=0.17, waist=(0.245, 0.225)), burnt)],
           shape=dict(door=rig.hinge), look=LOOK.get("furnaceguard"), mesh_only=mesh_only)


def kingdong(size, mesh_only):
    furnaceguard(max(size, 1536), mesh_only, royal=True)        # the largest figure on the screen: he needs the finer picture


def deepminer(size, mesh_only):
    minerboss(size, mesh_only, powder=True)


def minerboss(size, mesh_only, powder=False):
    from miner import Miner
    rig = Miner(powder)
    budget = dict(torso=1500, neckrag=420, bib=420, baldric=220, arm=620, forearm=560, elbow=80, elbow_bind=260, wrist_wrap=300, shackle=260, hand=1000, hand_wrap=120, elbow_wrap=220, pauldron=1100, pauldron_bands=200, pauldron_rivets=420, arm_strap=100,
                  arm_buckle=90, housing=1500, housing_heat=160, braces=260, gear=620, crank_grip=80, auger=1500, trouser=620, kneepad=420, knee_cloth=260, knee_strap=80, boot_leg=260, puttee=560, shin_strap=100, shin_buckle=80, boot=640, toecap=280,
                  sole=140, seat=520, belt=260, belt_buckle=160, sash=420, pouches=700, charge=240, fuse=70, lantern=700, lantern_fire=60, rope=620, face=1500, eyes=60, coif=700, hat=1700, lamp=560, lamp_flame=50, hat_band=200, tallow=420, tallow_flame=90,
                  beard=2000, pack=460, bedroll=420, roll_straps=160, haft=240, pick=900, pick_lash=140, grip=220, baldric_buckle=160)
    flat = {"bib_stitch", "bib_rivets", "kneepad_studs", "lace", "pouch_studs"}
    low = dict(beard=rig.beard_low.obj("beard", lab.kit.flat("low", (1, 1, 1))).data)
    if powder:
        budget.update(bomb=340, wick=60, spark=40, rack=150, canister=220)
        clips, alts = moves.powder()
        return figure('deepminer', rig, parts(rig, budget, flat, low, 0.49), dict(REST, handL=(0.29,0.54,-0.15)), clips, 0.97, size, alts,
                      [(apron(True, width=0.29, length=0.43, tatter=0.19, waist=(0.17,0.19)), rig.cloth)], mesh_only=mesh_only)
    clips, alts = moves.miner()
    figure("minerboss", rig, parts(rig, budget, flat, low, 0.78), dict(REST, handL=(0.30, 0.52, -0.20), elbowL=(-0.5, 0.8, -0.35)), clips, 1.30, size, alts,
           [(apron(True, width=0.33, length=0.62, flare=0.15, top=0.060, waist=(0.170, 0.190), reach=0.150, tatter=0.20), rig.lt), (apron(False, width=0.35, length=0.58, flare=0.15, top=0.088, waist=(0.180, 0.190), reach=0.150, tatter=0.28), rig.cloth)],
           look=LOOK.get("minerboss"), mesh_only=mesh_only)


def steamvent(size, mesh_only):
    from machines import vent
    vent(size, mesh_only)


def lavaflow(size, mesh_only):
    from machines import sluice
    sluice(size, mesh_only)


def spikeworks(size, mesh_only):
    from machines import spikeworks as sculpt
    sculpt(size, mesh_only)


def orecart(size, mesh_only):
    from machines import cart
    cart(size, mesh_only)


def crystalcrawler(size, mesh_only):
    from beasts import crawler
    crawler(size, mesh_only)


def magmahound(size, mesh_only):
    from beasts import hound
    hound(size, mesh_only)


def sentinelstone(size, mesh_only):
    from sentinel import Sentinel
    rig = Sentinel()
    budget = dict(idol=1900, gaze=92, crest=660, tor=1600, geode=440, ribs=1400, rim=220, waist=640, shoulder=700,
                  shale=570, mallet=820, binding=190, seam=140, knuckles=1350, haunch=420, pillar=410, knee=290, toes=380)
    rest = dict(REST, handL=(0.28,0.79,-0.32), handR=(0.28,-0.79,-0.32), footL=(0,0.25,0), footR=(0,-0.25,0))
    figure('sentinelstone', rig, parts(rig,budget,k=1), rest, moves.stone(), 1.23, size, mesh_only=mesh_only)


def claw(size, mesh_only):
    """One side instanced twice; split out rigid parts only after unwrapping the shared atlas."""
    import claw as sculpt
    import numpy as np
    from mathutils import Matrix
    from finish import bake, bodies, charts, Down
    sculpt.half_(1)
    sculpt.ground()
    budget = dict(jaw_cast=1600, jaw_teeth=3000, jaw_coals=300, jaw_sockets=600, jaw_straps=1000,
                  jaw_rods=160, ram_cylinders=900, ram_bolts=240, pier=2100, mouth=420, fire_coals=360,
                  ironwork=950, chain=1100, chain_eye=210, rails=200, grating=1600, pit=2)
    bones = ['frame', 'jaw', 'ram', 'chain', 'slide']
    parts = []
    for group, objects in sculpt.rig.items():
        for obj in objects:
            name = obj.name.split('.')[0]
            if name == 'rubble':
                continue
            bone = {'jaw_rods': 'ram', 'chain': 'chain', 'chain_eye': 'chain',
                    'rails': 'slide', 'grating': 'slide', 'pit': 'slide'}.get(name, group)
            parts.append(Part(bone, name, obj, n=budget[name]))
    bpy.context.view_layer.update()
    high, low, _ = bodies(parts, {b: Matrix.Identity(4) for b in bones}, {b: i for i, b in enumerate(bones)}, shadow=0)
    for objects in sculpt.rig.values():
        for obj in objects:
            bpy.data.objects.remove(obj, do_unlink=True)
    body = low['body']
    charts(body, size)
    buffers = bake.buffers(body, np.array([np.eye(3)] * len(bones)))
    out = bake.Pack()
    for i, bone in enumerate(bones):
        owned = buffers['bone'] == i
        indices = buffers['idx']
        used, local = np.unique(indices[owned[indices]], return_inverse=True)
        out.add(bone, dict(pos=buffers['pos'][used], nor=buffers['nor'][used], uv=buffers['uv'][used], idx=local.astype('u4')))
    out.write('claw', gap=sculpt.GAP)
    if not mesh_only:
        Down(high, body, size).pictures('claw')
    say('done', 'claw')


if __name__ == "__main__":
    name = sys.argv[1]
    if "grade" in sys.argv:
        sys.exit(grade(name, **LOOK.get(name, {})))
    lab.start(16)
    bpy.context.scene.cycles.use_denoising = False
    say("sculpting", name)
    globals()[name](next((int(a) for a in sys.argv[2:] if a.isdigit()), 1024), "mesh" in sys.argv)