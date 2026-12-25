"""
Everything in the rooms that are not simply a fight, and in the camp outside: public/assets/relics.json.

    python3 render_relics.py            # the lot
    python3 render_relics.py altar bell # only these, and pack them with the rest

A lamp, a bell and a plate are told apart by a mark, which the game draws on them.
"""
import json
import math
import pathlib
import random
import sys

import bpy
from mathutils import Vector
from PIL import Image

import characters
import kit
import pack
import props
from kit import V, box, capsule, ellipsoid, lathe, material, obj, put, sheet, tube
from render_characters import PX_PER_M

HERE = pathlib.Path(__file__).parent
FRAMES = HERE / "out" / "relics"


def bronze(name="bronze", tone=1.0):
    return material(name, (0.27 * tone, 0.165 * tone, 0.065 * tone), (0.070 * tone, 0.072 * tone, 0.045 * tone), rough=0.5, rough2=0.75, metal=0.9, scale=7, bump=0.25, ao=0.8,
                    wear=(0.52, 0.36, 0.17), wear_amt=0.45)


def gold():
    return material("gold", (0.50, 0.34, 0.11), (0.21, 0.13, 0.04), rough=0.38, metal=1.0, scale=12, ao=0.6)


def wax():
    return material("wax", (0.45, 0.38, 0.26), rough=0.6, ao=0.4)


def light(name, color, strength):
    return material(name, tuple(c * 0.3 for c in color), rough=1, ao=0, bump=0, emission=color, emission_strength=strength)


def candle(x, y, z, h=0.12, r=0.026):
    """Lit. The flame is a drop of light and no more: the game throws the glow."""
    return [props.cylinder("candle", r, h, wax(), z=z, center=(x, y), seg=12),
            put(ellipsoid("flame", (0.013, 0.013, 0.036), light("candle_flame", (1.0, 0.55, 0.16), 12), seg=8, rings=6), (x, y, z + h + 0.034))]


def coins(x, y, z, n, seed, spread=0.07):
    rnd = random.Random(seed)
    out = []
    for i in range(n):
        a, d = rnd.uniform(0, math.tau), spread * math.sqrt(rnd.random())
        out.append(put(lathe("coin", [(0.026, -0.004), (0.026, 0.004)], gold(), seg=12, smooth=False), (x + math.cos(a) * d, y + math.sin(a) * d, z + 0.006 + i * 0.003),
                       (rnd.uniform(-14, 14), rnd.uniform(-14, 14), 0)))
    return out


def relic():
    """A reliquary: four gilded ribs round a light. The game lifts it off the floor."""
    g = gold()
    core = light("relic_light", (1.0, 0.80, 0.46), 6)
    out = [lathe("foot", [(0.115, 0.00), (0.125, 0.018), (0.070, 0.045), (0.040, 0.080)], g, seg=20),
           put(ellipsoid("light", (0.074, 0.074, 0.105), core, seg=16, rings=12), (0, 0, 0.235)),
           lathe("cap", [(0.060, 0.360), (0.075, 0.378), (0.042, 0.418), (0.016, 0.455)], g, seg=18),
           put(ellipsoid("knop", (0.024, 0.024, 0.030), g, seg=12, rings=8), (0, 0, 0.475))]
    for k in range(6):
        a = k / 6 * math.tau + 0.3
        c, s = math.cos(a), math.sin(a)
        out.append(tube("rib", [(c * 0.045, s * 0.045, 0.075), (c * 0.112, s * 0.112, 0.150), (c * 0.126, s * 0.126, 0.235), (c * 0.108, s * 0.108, 0.315), (c * 0.060, s * 0.060, 0.372)], 0.0095, g, seg=6))
    return out


def inlay(z, wide, thick=0.013):
    """Two rings of brass let into the stone. A plate and a block have the same, which says that one belongs on the other."""
    brass = material("inlay", (0.46, 0.31, 0.11), (0.24, 0.16, 0.06), rough=0.42, metal=0.9, scale=10, ao=0.4)

    def ring(r, w):
        return tube("ring", [(math.cos(k / 32 * math.tau) * r, math.sin(k / 32 * math.tau) * r, z) for k in range(32)], w, brass, seg=6, closed=True)
    return [ring(wide, thick), ring(wide * 0.66, thick * 0.7), put(ellipsoid("boss", (wide * 0.22, wide * 0.22, thick * 1.2), brass, seg=18, rings=6), (0, 0, z))]


def plate(down):
    st = props.stone("plate_stone", 0.150)
    rim = props.stone("plate_rim", 0.105)
    z = 0.010 if down else 0.095
    out = []
    # A sunk frame in the floor with the slab standing proud of it, or level with it
    for x, y, w, d in ((0, 0.455, 1.0, 0.09), (0, -0.455, 1.0, 0.09), (0.455, 0, 0.09, 0.82), (-0.455, 0, 0.09, 0.82)):
        out.append(box("rim", (w, d, 0.05), rim, bevel=0.012, center=(x, y, 0.005)))
    out.append(box("slab", (0.79, 0.79, 0.16), st, bevel=0.030, center=(0, 0, z - 0.08)))
    return out + inlay(z, 0.29)


def block():
    st = props.stone("block_stone", 0.165)
    band = props.iron("band", 0.060)
    out = [box("body", (0.92, 0.92, 0.80), st, bevel=0.035, bevel_seg=3, center=(0, 0, 0.41)), box("cap", (0.74, 0.74, 0.05), props.stone("block_cap", 0.150), bevel=0.018, center=(0, 0, 0.815)), *inlay(0.842, 0.27)]
    for z in (0.17, 0.64):
        out.append(box("strap", (0.945, 0.945, 0.055), band, bevel=0.008, center=(0, 0, z)))
    for x in (-0.36, 0.36):
        for z in (0.17, 0.64):
            out.append(put(ellipsoid("rivet", (0.022, 0.014, 0.022), band, seg=8, rings=6), (x, -0.476, z)))
    # Scrapes along the foot, where it has been pushed before
    out.append(tube("handle", [(-0.13, -0.47, 0.47), (-0.13, -0.53, 0.43), (0, -0.55, 0.36), (0.13, -0.53, 0.43), (0.13, -0.47, 0.47)], 0.019, band, seg=7))
    return out


def bell():
    wd = props.wood("bell_frame", (0.090, 0.052, 0.028), stretch=(6, 6, 1))
    ir = props.iron("bell_iron", 0.06)
    br = bronze()
    out = []
    for s in (-1, 1):
        out.append(box("post", (0.095, 0.105, 1.46), wd, bevel=0.012, center=(s * 0.41, 0, 0.73)))
        out.append(box("foot", (0.12, 0.50, 0.10), wd, bevel=0.014, center=(s * 0.41, 0, 0.05)))
        out.append(put(box("brace", (0.055, 0.055, 0.36), wd, bevel=0.008), (s * 0.29, 0, 1.33), (0, s * 48, 0)))
    out.append(box("beam", (1.06, 0.115, 0.120), props.wood("bell_beam", (0.080, 0.046, 0.025)), bevel=0.014, center=(0, 0, 1.49)))
    out += [box("strap", (0.050, 0.140, 0.145), ir, bevel=0.006, center=(0, 0, 1.49)),
            tube("hook", [(0, 0, 1.42), (0, 0, 1.36)], 0.022, ir, seg=8),
            lathe("bell", [(0.262, 0.800), (0.268, 0.815), (0.250, 0.850), (0.208, 0.930), (0.182, 1.040), (0.168, 1.160), (0.136, 1.250), (0.070, 1.300), (0.030, 1.345), (0.0006, 1.352)], br, seg=34, solidify=0.016),
            lathe("rim", [(0.262, 0.800), (0.281, 0.812), (0.262, 0.838)], br, seg=34, cap=False),
            lathe("band", [(0.178, 1.075), (0.188, 1.085), (0.176, 1.100)], br, seg=34, cap=False),
            put(ellipsoid("clapper", (0.046, 0.046, 0.056), ir, seg=12, rings=8), (0, 0, 0.785))]
    # A board across the foot, for the mark
    out.append(box("board", (0.74, 0.040, 0.360), props.wood("board", (0.135, 0.080, 0.042)), bevel=0.010, center=(0, -0.085, 0.36)))
    for x in (-0.32, 0.32):
        for z in (0.23, 0.49):
            out.append(put(ellipsoid("nail", (0.013, 0.010, 0.013), ir, seg=8, rings=5), (x, -0.108, z)))
    return out


def lamp(lit):
    ir = props.iron("lamp_iron", 0.062)
    st = props.stone("lamp_stone", 0.14)
    out = [box("base", (0.42, 0.42, 0.13), st, bevel=0.025, center=(0, 0, 0.065)), box("step", (0.30, 0.30, 0.09), st, bevel=0.020, center=(0, 0, 0.17)),
           lathe("post", [(0.062, 0.20), (0.040, 0.27), (0.034, 0.62), (0.050, 0.66), (0.034, 0.70), (0.034, 0.86), (0.060, 0.93)], ir, seg=16),
           lathe("bowl", [(0.055, 0.90), (0.170, 0.950), (0.235, 1.050), (0.246, 1.085), (0.222, 1.090), (0.190, 1.020)], bronze("lamp_bronze", 0.72), seg=24, cap=False)]
    for k in range(4):
        a = k / 4 * math.tau + math.pi / 4
        c, s = math.cos(a), math.sin(a)
        out.append(tube("arm", [(c * 0.035, s * 0.035, 0.66), (c * 0.150, s * 0.150, 0.74), (c * 0.225, s * 0.225, 0.90), (c * 0.240, s * 0.240, 1.07)], 0.013, ir, seg=6))
    oil = light("oil_lit", (1.0, 0.42, 0.08), 5) if lit else material("oil", (0.020, 0.015, 0.012), rough=0.25, ao=0.4)
    out.append(lathe("oil", [(0.0006, 1.045), (0.214, 1.046)], oil, seg=24, cap=False))
    out.append(put(capsule("wick", 0.020, 0.012, 0.075, kit.flat("wick", (0.015, 0.012, 0.010)), seg=8), (0, 0, 1.03)))
    return out


def altar():
    st = props.stone("altar_stone", 0.120, warm=1.03)
    dark = material("dried", (0.090, 0.009, 0.007), (0.028, 0.004, 0.004), rough=0.42, scale=9, bump=0.2, ao=0.5)
    wet = material("blood", (0.110, 0.006, 0.005), (0.050, 0.003, 0.003), rough=0.12, bump=0, ao=0.3)
    out = [box("step", (1.42, 0.98, 0.12), st, bevel=0.025, center=(0, 0, 0.06)), box("base", (1.10, 0.68, 0.14), st, bevel=0.022, center=(0, 0, 0.18)),
           box("body", (0.92, 0.52, 0.52), props.stone("altar_body", 0.095), bevel=0.020, center=(0, 0, 0.48)), box("slab", (1.26, 0.76, 0.12), st, bevel=0.026, center=(0, 0, 0.80))]
    # Blood has run down the front of it
    rnd = random.Random(11)
    for i in range(7):
        x = -0.34 + i * 0.112 + rnd.uniform(-0.02, 0.02)
        out.append(tube("run", [(x, -0.375, 0.858), (x + 0.004, -0.388, 0.80), (x - 0.004, -0.386, 0.80 - rnd.uniform(0.03, 0.06))], 0.017, dark, seg=5, r_end=0.007))
        out.append(tube("run", [(x, -0.264, 0.735), (x + rnd.uniform(-0.02, 0.02), -0.266, 0.735 - rnd.uniform(0.12, 0.44))], 0.014, dark, seg=5, r_end=0.006))
    out.append(lathe("stain", [(0.0006, 0.863), (0.330, 0.864)], dark, seg=24, cap=False, sx=1.25, sy=0.92))
    out += [lathe("bowl", [(0.075, 0.862), (0.120, 0.880), (0.185, 0.950), (0.196, 0.975), (0.176, 0.978), (0.150, 0.940)], bronze("bowl", 0.8), seg=28, cap=False),
            lathe("blood", [(0.0006, 0.952), (0.166, 0.953)], wet, seg=24, cap=False)]
    steel = characters.steel("altar_knife", 0.30, 0.35, 0.5)
    out += [put(box("knife", (0.26, 0.030, 0.010), steel, bevel=0.004), (0.37, -0.16, 0.872), (0, 0, 28)), put(capsule("grip", 0.015, 0.014, 0.11, props.wood("grip")), (0.245, -0.227, 0.876), (0, 90, 28 + 180))]
    out += candle(-0.50, 0.22, 0.86, 0.17) + candle(-0.40, 0.29, 0.86, 0.10) + candle(0.50, 0.24, 0.86, 0.13) + candle(0.53, 0.10, 0.86, 0.07)
    out += props.skull((-0.44, -0.14, 0.94), math.radians(-70))
    return out


def fountain():
    st = props.stone("spring_stone", 0.155, moss=True)
    pale = props.stone("spring_pale", 0.190)
    water = material("water", (0.030, 0.085, 0.090), (0.014, 0.045, 0.052), rough=0.05, scale=7, bump=0.12, bump_scale=14, ao=0.2)
    fall = material("fall", (0.34, 0.44, 0.45), rough=0.12, ao=0, bump=0.1)
    out = [lathe("step", [(0.96, 0.0), (0.96, 0.10), (0.93, 0.13), (0.70, 0.13)], st, seg=12, smooth=False),
           lathe("basin", [(0.70, 0.10), (0.76, 0.22), (0.80, 0.42), (0.81, 0.50), (0.77, 0.52), (0.70, 0.50), (0.67, 0.34)], st, seg=12, smooth=False, cap=False),
           lathe("pool", [(0.0006, 0.430), (0.695, 0.431)], water, seg=32, cap=False),
           lathe("stem", [(0.150, 0.30), (0.120, 0.50), (0.080, 0.62), (0.090, 0.78), (0.130, 0.84)], pale, seg=16),
           lathe("dish", [(0.110, 0.82), (0.270, 0.880), (0.330, 0.945), (0.336, 0.970), (0.305, 0.972), (0.24, 0.93)], pale, seg=24, cap=False),
           lathe("upper", [(0.0006, 0.950), (0.300, 0.951)], water, seg=24, cap=False),
           lathe("finial", [(0.052, 0.94), (0.036, 1.02), (0.062, 1.09), (0.030, 1.16), (0.0006, 1.20)], pale, seg=14)]
    for k in range(5):
        a = k / 5 * math.tau - math.pi / 2 + 0.2
        c, s = math.cos(a), math.sin(a)
        out.append(tube("fall", [(c * 0.325, s * 0.325, 0.965), (c * 0.375, s * 0.375, 0.90), (c * 0.395, s * 0.395, 0.70), (c * 0.400, s * 0.400, 0.44)], 0.017, fall, seg=6, r_end=0.010))
        out.append(put(lathe("ripple", [(0.062, 0.0), (0.072, 0.006), (0.082, 0.0)], fall, seg=16, cap=False), (c * 0.400, s * 0.400, 0.431)))
    return out


def ware():
    """A trader's box with a cloth over it. What is for sale is drawn on top by the game."""
    wd = props.wood("ware_box", (0.105, 0.060, 0.032))
    ir = props.iron("ware_iron", 0.06)
    cl = props.red_cloth()
    out = [box("box", (0.66, 0.50, 0.50), wd, bevel=0.014, center=(0, 0, 0.26))]
    for x in (-0.26, 0.26):
        out.append(box("strap", (0.050, 0.520, 0.520), ir, bevel=0.005, center=(x, 0, 0.26)))

    def drape(u, v):
        x = (u - 0.5) * 0.74
        t = (v - 0.5) * 1.02
        fold = 0.012 * math.sin(u * 26)
        if abs(t) < 0.272:
            return V(x, t, 0.532 + 0.004 * math.sin(u * 14 + v * 9))
        over = abs(t) - 0.272
        return V(x * (1 + over * 0.12), math.copysign(0.274 + over * 0.10 + fold, t), 0.530 - over * 0.97)
    out.append(sheet("cloth", 34, 40, drape, cl, solidify=0.008))
    g = gold()
    for s in (-1, 1):
        out.append(tube("hem", [(-0.37 * 1.03, s * 0.300, 0.300), (0, s * 0.302, 0.298), (0.37 * 1.03, s * 0.300, 0.300)], 0.008, g, seg=5))
    return out


def flask():
    glass = material("flask_red", (0.200, 0.018, 0.012), (0.085, 0.008, 0.006), rough=0.12, scale=6, bump=0.05, ao=0.35)
    out = [lathe("flask", [(0.060, 0.0), (0.095, 0.022), (0.105, 0.075), (0.082, 0.130), (0.038, 0.165), (0.034, 0.215), (0.046, 0.224)], glass, seg=22),
           props.cylinder("cork", 0.031, 0.045, props.wood("cork", (0.24, 0.16, 0.09)), z=0.222, seg=12),
           tube("cord", [(math.cos(k / 14 * math.tau) * 0.040, math.sin(k / 14 * math.tau) * 0.040, 0.178) for k in range(14)], 0.007, props.wood("cord", (0.22, 0.17, 0.10)), seg=5, closed=True)]
    return out


def tablet():
    st = props.stone("tablet_stone", 0.165)
    out = [box("foot", (0.86, 0.42, 0.14), props.stone("tablet_foot", 0.120), bevel=0.024, center=(0, 0, 0.07))]
    n = 14
    pts = [(-0.33, 0.10), (0.33, 0.10), (0.34, 0.98)] + [(0.34 * math.cos(k / n * math.pi), 0.98 + 0.20 * math.sin(k / n * math.pi)) for k in range(1, n)] + [(-0.34, 0.98)]
    m = len(pts)
    verts = [V(x, -0.075, z) for x, z in pts] + [V(x, 0.075, z) for x, z in pts]
    faces = [tuple(range(m)), tuple(range(2 * m - 1, m - 1, -1))] + [(i, m + i, m + (i + 1) % m, (i + 1) % m) for i in range(m)]
    out.append(put(obj("slab", verts, faces, st, smooth=False, bevel=0.018), (0, 0.02, 0), (-7, 0, 0)))
    cut = kit.flat("cut", (0.012, 0.010, 0.009))
    # The game writes the marks between these two lines, and only once it has been read
    for z in (0.90, 0.36):
        out.append(put(box("line", (0.50, 0.012, 0.016), cut, bevel=0), (0, -0.060 + (z - 0.1) * 0.12, z), (-7, 0, 0)))
    return out


def standing(rig, turn, **pose):
    """One of the cast, holding still, as something to put in the scene."""
    rig.pose(**pose)
    kit.exclude(rig.col)
    e = bpy.data.objects.new("stand", None)
    e.instance_type = "COLLECTION"
    e.instance_collection = rig.col
    e.rotation_euler = (0, 0, math.radians(turn))
    return e


def trader():
    e = standing(characters.CAST["trader"](), -84, drop=0.02, chest_pitch=4, head_pitch=-4, head_yaw=-10, handR=(0.24, -0.20, -0.06), handL=(0.25, 0.17, -0.05), footL=(0.02, 0.15, 0), footR=(0.0, -0.15, 0),
                 weapon_yaw=0, weapon_pitch=0)
    e.location = (0, 0.16, 0)
    e.scale = (1.04,) * 3
    # His pack stands beside him, hung with whatever he could not get into it
    lt = material("pack", (0.110, 0.062, 0.036), (0.050, 0.029, 0.018), rough=0.85, scale=8, bump=0.4, ao=0.8)
    roll = props.red_cloth()
    ir = props.iron("pan", 0.07)
    out = [e, put(ellipsoid("pack", (0.29, 0.22, 0.42), lt, seg=20, rings=14, zmin=-0.86), (0.66, 0.24, 0.37)), box("flap", (0.42, 0.34, 0.06), lt, bevel=0.024, center=(0.66, 0.20, 0.74)),
           put(capsule("bedroll", 0.095, 0.095, 0.56, roll, seg=14), (0.38, 0.22, 0.88), (0, 90, 0)), put(lathe("pan", [(0.0006, 0.0), (0.110, 0.004), (0.125, 0.030)], ir, seg=18, cap=False), (0.71, 0.00, 0.42), (90, 0, 0)),
           tube("handle", [(0.71, 0.0, 0.52), (0.71, 0.0, 0.72)], 0.012, ir, seg=6)]
    for x in (0.52, 0.80):
        out.append(tube("strap", [(x, 0.02, 0.12), (x, -0.005, 0.40), (x, 0.04, 0.72)], 0.018, props.wood("strap", (0.050, 0.030, 0.020)), seg=6))
    return out


def armour_stand():
    """Where the calling is changed: a harness on a cross of wood."""
    wd = props.wood("cross", (0.100, 0.058, 0.030), stretch=(6, 6, 1))
    st = characters.steel("stand_steel", 0.20, 0.38, 0.45)
    ml = kit.mail("stand_mail")
    cl = props.red_cloth()
    out = [box("foot", (0.70, 0.11, 0.09), wd, bevel=0.012, center=(0, 0, 0.045)), box("foot", (0.11, 0.60, 0.09), wd, bevel=0.012, center=(0, 0, 0.045)), box("post", (0.085, 0.085, 1.45), wd, bevel=0.010, center=(0, 0, 0.76)),
           box("yoke", (0.66, 0.075, 0.075), wd, bevel=0.010, center=(0, 0, 1.26)),
           put(lathe("mail", [(0.215, 0.62), (0.205, 0.80), (0.185, 0.95)], ml, sx=1.12, sy=0.84, cap=False, solidify=0.010), (0, 0, 0)),
           lathe("breast", [(0.165, 0.86), (0.190, 0.98), (0.215, 1.12), (0.200, 1.24), (0.110, 1.345)], st, sx=1.12, sy=0.86, seg=30),
           lathe("helm", [(0.118, 1.40), (0.132, 1.46), (0.134, 1.56), (0.118, 1.65), (0.066, 1.71), (0.0006, 1.725)], st, sx=0.92, sy=1.08, seg=28),
           put(lathe("sight", [(0.1355, 1.530), (0.1355, 1.546)], kit.flat("void", (0.003, 0.003, 0.003)), sx=0.94, sy=1.10, arc=(-160, -20), seg=20, cap=False), (0, 0, 0))]
    for s in (-1, 1):
        out.append(put(ellipsoid("pauldron", (0.115, 0.110, 0.095), st, seg=18, rings=10, zmin=-0.3), (s * 0.285, 0, 1.245), (0, s * 16, 0)))

    def strip(u, v):
        return V((u - 0.5) * (0.30 + 0.05 * v), -0.200 - 0.010 * math.sin(u * 12) - 0.02 * v, 1.16 - v * 0.62 - 0.03 * math.sin(u * 15) * v)
    out.append(sheet("tabard", 14, 16, strip, cl, solidify=0.008))
    return out


def lectern():
    """Where powers are learnt: a book on a stand, with candles."""
    wd = props.wood("lectern", (0.095, 0.054, 0.029), stretch=(6, 6, 1))
    page = material("page", (0.42, 0.34, 0.21), (0.28, 0.21, 0.12), rough=0.95, scale=9, bump=0.08, ao=0.3)
    ink = kit.flat("ink", (0.055, 0.032, 0.022))
    out = [box("foot", (0.60, 0.46, 0.09), wd, bevel=0.016, center=(0, 0, 0.045)), box("post", (0.17, 0.15, 0.86), wd, bevel=0.016, center=(0, 0.03, 0.50)), box("neck", (0.27, 0.22, 0.08), wd, bevel=0.014, center=(0, 0.02, 0.90))]
    lean = [box("desk", (0.78, 0.56, 0.05), wd, bevel=0.012, center=(0, 0, 0)), box("lip", (0.78, 0.045, 0.085), wd, bevel=0.010, center=(0, -0.268, 0.035)), box("cover", (0.66, 0.45, 0.022), material("cover", (0.105, 0.018, 0.014)), bevel=0.006, center=(0, 0.01, 0.036))]
    for s in (-1, 1):
        def leaf(u, v, s=s):
            return V(s * (0.006 + u * 0.305), 0.01 + (v - 0.5) * 0.41, 0.052 + 0.034 * math.sin(math.pi * min(1, u * 1.15)) + 0.006 * (1 - u))
        lean.append(sheet("leaf", 14, 6, leaf, page, solidify=0.010))
        for i in range(8):
            if (i, s) == (0, 1):
                continue
            w = 0.21 if i % 3 != 2 else 0.14
            lean.append(box("writing", (w, 0.011, 0.004), ink, bevel=0, center=(s * 0.165 - (0.21 - w) / 2, 0.165 - i * 0.043, 0.094)))
    for o in lean:
        out.append(put(o, (0, -0.02, 1.02), (24, 0, 0)))
    ir = props.iron("arm", 0.06)
    for s in (-1, 1):
        out += [tube("arm", [(s * 0.13, 0.05, 0.84), (s * 0.46, 0.06, 0.88), (s * 0.48, 0.06, 1.05)], 0.014, ir, seg=6), lathe("dish", [(0.030, 0.0), (0.062, 0.014)], ir, seg=14, cap=False)]
        out[-1].location = (s * 0.48, 0.06, 1.045)
        out += candle(s * 0.48, 0.06, 1.055, 0.15 if s < 0 else 0.09)
    return out


def counter():
    """Where advantages are bought: a strongbox, scales and small change on a table."""
    top = props.wood("counter_top", (0.120, 0.068, 0.034))
    leg = props.wood("counter_leg", (0.080, 0.046, 0.024), stretch=(6, 6, 1))
    br = bronze("scales", 1.1)
    ir = props.iron("strong_iron", 0.055)
    out = [box("plank", (1.24, 0.21, 0.07), top, bevel=0.012, center=(0, -0.215 + i * 0.215, 0.72)) for i in range(3)]
    for x in (-0.50, 0.50):
        for y in (-0.23, 0.23):
            out.append(box("leg", (0.095, 0.095, 0.69), leg, bevel=0.010, center=(x, y, 0.345)))
        out.append(box("rail", (0.065, 0.50, 0.075), leg, bevel=0.008, center=(x, 0, 0.22)))
    # The strongbox, a little open
    out += [box("box", (0.42, 0.30, 0.20), props.wood("strong", (0.075, 0.042, 0.024)), bevel=0.010, center=(-0.32, 0.06, 0.858)), put(box("lid", (0.43, 0.31, 0.065), props.wood("strong"), bevel=0.014), (-0.32, 0.165, 1.045), (-46, 0, 0)),
            box("lock", (0.075, 0.020, 0.085), br, bevel=0.006, center=(-0.32, -0.098, 0.885))]
    for x in (-0.48, -0.16):
        out.append(box("band", (0.040, 0.312, 0.212), ir, bevel=0.004, center=(x, 0.06, 0.858)))
    out += coins(-0.32, 0.03, 0.945, 26, 5, 0.12) + coins(0.10, -0.20, 0.756, 7, 8) + coins(0.52, -0.22, 0.756, 4, 9, 0.05)
    # Scales
    out += [lathe("base", [(0.095, 0.756), (0.095, 0.775), (0.030, 0.795), (0.014, 0.82), (0.014, 1.22), (0.026, 1.235), (0.0006, 1.26)], br, seg=16, cap=False)]
    out[-1].location = (0.30, 0.08, 0)
    out.append(tube("beam", [(0.09, 0.08, 1.215), (0.30, 0.08, 1.20), (0.51, 0.08, 1.165)], 0.0105, br, seg=6))
    for x, z in ((0.09, 0.935), (0.51, 0.885)):
        out.append(put(lathe("pan", [(0.0006, 0.0), (0.060, 0.008), (0.088, 0.032)], br, seg=18, cap=False), (x, 0.08, z)))
        hang = z + 0.28
        for k in range(3):
            a = k / 3 * math.tau + 0.4
            out.append(tube("chain", [(x, 0.08, hang), (x + math.cos(a) * 0.084, 0.08 + math.sin(a) * 0.084, z + 0.032)], 0.0045, br, seg=5))
    out += coins(0.51, 0.08, 0.900, 6, 13, 0.035)
    return out


# name: (what builds it, metres across, metres tall on the screen, how far down the picture its feet are)
THINGS = {
    "relic": (relic, 0.6, 1.0, 0.75), "plate0": (lambda: plate(False), 1.3, 1.3, 0.55), "plate1": (lambda: plate(True), 1.3, 1.3, 0.55), "block": (block, 1.4, 2.0, 0.70), "bell": (bell, 1.5, 2.2, 0.80),
    "lamp0": (lambda: lamp(False), 0.9, 1.8, 0.80), "lamp1": (lambda: lamp(True), 0.9, 1.8, 0.80), "altar": (altar, 1.9, 2.2, 0.68), "fountain": (fountain, 2.4, 2.8, 0.62), "ware": (ware, 1.1, 1.4, 0.70),
    "flask": (flask, 0.5, 0.6, 0.75), "tablet": (tablet, 1.2, 1.9, 0.78), "trader": (trader, 2.4, 2.8, 0.76), "station0": (armour_stand, 1.3, 2.4, 0.82), "station1": (props.weaponrack, 2.2, 2.4, 0.78),
    "station2": (lectern, 1.4, 2.0, 0.78), "station3": (counter, 1.7, 2.0, 0.70),
}
# Beside the other props these come out brighter than the floor they stand on.
TONE = {"plate0": 0.78, "plate1": 0.70, "block": 0.88, "altar": 0.86, "fountain": 0.74, "tablet": 0.74, "lamp0": 0.95, "ware": 1.0}


def render(name):
    build, width, tall, foot = THINGS[name]
    kit.reset(samples=28)
    kit._mats.clear()
    kit.character_lights()
    for o in build():
        if o.name not in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.link(o)
    res_x, res_y = int(round(width * PX_PER_M / 2) * 2), int(round(tall * PX_PER_M / 2) * 2)
    up = Vector((0, math.sin(kit.ELEV), math.cos(kit.ELEV)))
    kit.camera(res_x / PX_PER_M, res_x, res_y, target=up * ((foot - 0.5) * res_y / PX_PER_M))
    tmp = FRAMES / f"_{name}.png"
    kit.render(tmp)
    im = Image.open(tmp).convert("RGBA")
    tmp.unlink()
    x0, y0, x1, y1 = im.getchannel("A").point(lambda a: 255 if a > 10 else 0).getbbox()
    if x0 == 0 or y0 == 0 or x1 == res_x or y1 == res_y:
        print(f"CUT OFF: {name} {(x0, y0, x1, y1)} of {(res_x, res_y)}", flush=True)
    x0, y0, x1, y1 = max(0, x0 - 1), max(0, y0 - 1), min(res_x, x1 + 1), min(res_y, y1 + 1)
    im.crop((x0, y0, x1, y1)).save(FRAMES / f"{name}.png")
    index = json.loads((FRAMES / "index.json").read_text()) if (FRAMES / "index.json").exists() else {}
    index[name] = [x0 - res_x // 2, y0 - round(res_y * foot)]
    (FRAMES / "index.json").write_text(json.dumps(index))
    print(f"{name} {x1 - x0}x{y1 - y0}", flush=True)


if __name__ == "__main__":
    FRAMES.mkdir(parents=True, exist_ok=True)
    for one in sys.argv[1:] or THINGS:
        render(one)
    index = json.loads((FRAMES / "index.json").read_text())
    pack.pack("relics", {k: (pack.shade(Image.open(FRAMES / f"{k}.png").convert("RGBA"), TONE.get(k, 1.0)), *index[k]) for k in THINGS if k in index})
