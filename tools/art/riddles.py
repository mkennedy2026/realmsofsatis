"""The parts of the puzzles that are not among the relics: mirrors and what they send light to, levers, stones that turn over, the bone shelf."""
import math

import kit
import props
from kit import V, box, capsule, ellipsoid, flat, lathe, material, obj, put, tube
from render_relics import bronze, inlay, light

TAU = math.tau


def post(tall, tone=0.72):
    ir, st = props.iron("post_iron", 0.062), props.stone("post_stone", 0.14)
    return [box("base", (0.50, 0.50, 0.12), st, bevel=0.024, center=(0, 0, 0.06)), box("step", (0.36, 0.36, 0.08), st, bevel=0.018, center=(0, 0, 0.16)),
            lathe("stem", [(0.070, 0.19), (0.046, 0.25), (0.040, tall * 0.62), (0.060, tall * 0.66), (0.040, tall * 0.70), (0.044, tall - 0.06), (0.075, tall)], ir, seg=16),
            lathe("collar", [(0.082, tall - 0.012), (0.096, tall), (0.082, tall + 0.014)], bronze("post_bronze", tone), seg=20, cap=False)]


def mirror_foot():
    """Stays put while the mirror turns on it. Eight notches show where it will stop."""
    out = post(0.62)
    br = bronze("post_bronze", 0.72)
    for i in range(8):
        a = i / 8 * TAU
        out.append(put(box("notch", (0.046, 0.016, 0.018), br, bevel=0.004), (math.cos(a) * 0.142, math.sin(a) * 0.142, 0.207), (0, 0, math.degrees(a))))
    return out


def mirror():
    """A disc of polished bronze, the height of a man's chest. It faces -Y, and throws light back from there."""
    br, glass = bronze("mirror_rim", 0.9), material("mirror_face", (0.80, 0.74, 0.62), (0.66, 0.60, 0.48), metal=1.0, rough=0.10, rough2=0.20, scale=6, bump=0.03, ao=0.2)
    out = [lathe("yoke_foot", [(0.052, 0.60), (0.060, 0.64), (0.034, 0.68)], br, seg=16)]
    for s in (-1, 1):
        out.append(tube("yoke", [(0, 0, 0.665), (s * 0.20, 0, 0.70), (s * 0.355, 0, 0.84), (s * 0.385, 0, 1.06)], 0.020, br, seg=8))
        out.append(put(ellipsoid("pin", (0.034, 0.034, 0.034), br, seg=12, rings=8), (s * 0.385, 0, 1.08)))
    disc = [lathe("disc", [(0.0006, 0.016), (0.20, 0.013), (0.325, 0.004)], glass, seg=40, cap=False), lathe("back", [(0.335, 0.0), (0.30, -0.030), (0.0006, -0.045)], br, seg=40, cap=False),
            tube("rim", [(math.cos(k / 40 * TAU) * 0.338, math.sin(k / 40 * TAU) * 0.338, 0.0) for k in range(40)], 0.023, br, seg=8, closed=True)]
    for k in range(8):
        a = k / 8 * TAU
        disc.append(put(ellipsoid("stud", (0.020, 0.020, 0.016), br, seg=9, rings=6), (math.cos(a) * 0.338, math.sin(a) * 0.338, 0.020)))
    for o in disc:
        put(o, (0, 0, 0), (0, 0, 0))
        o.matrix_basis = kit.Matrix.Translation((0, 0, 1.08)) @ kit.Matrix.Rotation(math.pi / 2, 4, "X") @ o.matrix_basis
    return out + disc


def lens():
    """Where the beam comes from: a flame shut in a bronze drum, with one round eye. It looks to -Y."""
    br, dark = bronze("lens_drum", 0.62), props.iron("post_iron", 0.062)
    out = post(0.80)
    out += [lathe("drum", [(0.20, 0.82), (0.225, 0.84), (0.225, 1.26), (0.20, 1.28)], br, seg=28), lathe("hood", [(0.24, 1.27), (0.20, 1.33), (0.09, 1.40), (0.05, 1.47), (0.075, 1.50), (0.0006, 1.53)], dark, seg=24, cap=False)]
    for k in range(6):
        a = (k + 0.5) / 6 * TAU
        out.append(put(box("vent", (0.05, 0.012, 0.016), flat("void", (0.004, 0.003, 0.003)), bevel=0), (math.cos(a) * 0.222, math.sin(a) * 0.222, 1.20), (0, 0, math.degrees(a) + 90)))
    tubeway = lathe("barrel", [(0.112, 0.18), (0.112, 0.30), (0.135, 0.315), (0.135, 0.345), (0.100, 0.350)], br, seg=26, cap=False)
    eye = lathe("eye", [(0.0006, 0.335), (0.060, 0.330), (0.100, 0.318)], light("lens_light", (1.0, 0.86, 0.60), 6), seg=26, cap=False)
    for o in (tubeway, eye):
        o.matrix_basis = kit.Matrix.Translation((0, 0, 1.06)) @ kit.Matrix.Rotation(math.pi / 2, 4, "X") @ o.matrix_basis
        out.append(o)
    return out


def eye():
    """Where the beam has to go: a dull crystal in four claws. The game lights it."""
    br = bronze("post_bronze", 0.72)
    out = post(0.72)
    rock = material("crystal", (0.115, 0.150, 0.165), (0.060, 0.085, 0.100), rough=0.10, rough2=0.22, scale=7, bump=0.05, ao=0.3)
    c = 1.02
    ring = [(math.cos(k / 6 * TAU) * 0.150, math.sin(k / 6 * TAU) * 0.150, c + 0.02) for k in range(6)]
    pts = [(0, 0, c - 0.26), *[(x * 0.86, y * 0.86, z - 0.09) for x, y, z in ring], *[(x, y, z + 0.06) for x, y, z in ring], (0, 0, c + 0.30)]
    faces = [(0, 1 + (k + 1) % 6, 1 + k) for k in range(6)] + [(1 + k, 1 + (k + 1) % 6, 7 + (k + 1) % 6, 7 + k) for k in range(6)] + [(7 + k, 7 + (k + 1) % 6, 13) for k in range(6)]
    out.append(obj("crystal", [V(*p) for p in pts], faces, rock, smooth=False, bevel=0.006))
    for k in range(4):
        a = k / 4 * TAU + 0.4
        x, y = math.cos(a), math.sin(a)
        out.append(tube("claw", [(x * 0.055, y * 0.055, 0.73), (x * 0.165, y * 0.165, 0.80), (x * 0.185, y * 0.185, 0.93), (x * 0.130, y * 0.130, 1.03)], [0.020, 0.018, 0.015, 0.006], br, seg=7))
    return out


def lever_foot():
    st, ir = props.stone("post_stone", 0.14), props.iron("post_iron", 0.062)
    out = [box("block", (0.52, 0.34, 0.34), st, bevel=0.030, center=(0, 0, 0.17)), box("slot", (0.34, 0.070, 0.012), flat("void", (0.004, 0.003, 0.003)), bevel=0, center=(0, 0, 0.342))]
    for s in (-1, 1):
        out.append(box("cheek", (0.40, 0.030, 0.060), ir, bevel=0.008, center=(0, s * 0.055, 0.355)))
        out.append(put(ellipsoid("bolt", (0.022, 0.012, 0.022), ir, seg=9, rings=6), (0, s * 0.074, 0.362)))
    return out


def lever_arm():
    """Upright on its axle, which is the origin. The game throws it over to one side or the other."""
    ir, wd = props.iron("post_iron", 0.062), props.wood("lever_grip", (0.130, 0.068, 0.030), stretch=(8, 8, 1))
    return [lathe("rod", [(0.030, -0.10), (0.026, 0.0), (0.021, 0.30), (0.019, 0.50)], ir, seg=12), put(capsule("grip", 0.034, 0.031, 0.17, wd, seg=14), (0, 0, 0.47)),
            put(ellipsoid("knob", (0.040, 0.040, 0.034), ir, seg=14, rings=8), (0, 0, 0.69)), lathe("ferrule", [(0.030, 0.455), (0.037, 0.465), (0.034, 0.490)], ir, seg=14, cap=False)]


def slab():
    """A stone of the floor that can go down, light up or turn over. Its other side is as plain as this one; the game writes on it."""
    st = props.stone("slab_stone", 0.150)
    edge = props.stone("slab_edge", 0.110)
    out = [box("slab", (0.86, 0.86, 0.10), st, bevel=0.022, bevel_seg=3, center=(0, 0, 0))]
    for s in (-1, 1):
        for z in (-1, 1):
            out.append(box("line", (0.70, 0.016, 0.006), edge, bevel=0.002, center=(0, s * 0.345, z * 0.0505)))
            out.append(box("line", (0.016, 0.70, 0.006), edge, bevel=0.002, center=(s * 0.345, 0, z * 0.0505)))
    return out


def pit():
    """What is under such a stone: a dark bed with a rim, level with the floor."""
    rim, dark = props.stone("plate_rim", 0.105), flat("void", (0.006, 0.005, 0.005))
    out = [box("bed", (0.92, 0.92, 0.004), dark, bevel=0, center=(0, 0, 0.003))]
    for x, y, w, d in ((0, 0.468, 1.0, 0.064), (0, -0.468, 1.0, 0.064), (0.468, 0, 0.064, 0.872), (-0.468, 0, 0.064, 0.872)):
        out.append(box("rim", (w, d, 0.044), rim, bevel=0.010, center=(x, y, 0.004)))
    return out


def ossuary():
    """A shelf for the dead, with three hollows worn by the skulls that lay in them."""
    st, dark = props.stone("shelf_stone", 0.135), props.stone("shelf_dark", 0.080)
    out = [box("step", (1.86, 0.74, 0.10), st, bevel=0.022, center=(0, 0, 0.05)), box("body", (1.62, 0.48, 0.58), dark, bevel=0.020, center=(0, 0.02, 0.38)), box("top", (1.80, 0.62, 0.10), st, bevel=0.024, center=(0, 0, 0.71))]
    for i in range(3):
        x = (i - 1) * 0.56
        out.append(lathe("hollow", [(0.0006, 0.764), (0.100, 0.766), (0.150, 0.772)], flat("hollow", (0.018, 0.015, 0.013)), seg=26, cap=False))
        out[-1].location = (x, 0, 0)
        out.append(put(tube("hollow_rim", [(math.cos(k / 26 * TAU) * 0.152, math.sin(k / 26 * TAU) * 0.152, 0.762) for k in range(26)], 0.013, st, seg=6, closed=True), (x, 0, 0)))
        arch = [(x + math.cos(math.pi * k / 10) * 0.17, -0.226, 0.40 + math.sin(math.pi * k / 10) * 0.17) for k in range(11)]
        out.append(tube("arch", [(x + 0.17, -0.226, 0.13), *arch, (x - 0.17, -0.226, 0.13)], 0.017, st, seg=6))
    return out


def skull():
    return props.skull((0, 0, 0.0), 0)


def key_piece():
    """One of the three that open the captain's gate: a bronze roundel with a third of a wheel cut in it."""
    br, dark = bronze("key_bronze", 1.0), flat("void", (0.02, 0.014, 0.008))
    out = [lathe("disc", [(0.0006, 0.016), (0.060, 0.016), (0.090, 0.010), (0.092, 0.0), (0.090, -0.010), (0.0006, -0.012)], br, seg=30, cap=False),
           tube("rim", [(math.cos(k / 30 * TAU) * 0.084, math.sin(k / 30 * TAU) * 0.084, 0.012) for k in range(30)], 0.0075, br, seg=6, closed=True)]
    for k in range(3):
        a = k / 3 * TAU
        out.append(put(box("cut", (0.050, 0.011, 0.004), dark, bevel=0), (math.cos(a) * 0.040, math.sin(a) * 0.040, 0.0165), (0, 0, math.degrees(a))))
    for k in range(6):
        a = (k + 0.5) / 6 * TAU
        out.append(put(box("tooth", (0.024, 0.022, 0.016), br, bevel=0.003), (math.cos(a) * 0.096, math.sin(a) * 0.096, 0.0), (0, 0, math.degrees(a))))
    return out


def ball():
    return [ellipsoid("ball", (0.115,) * 3, props.iron("shot", 0.045), seg=20, rings=14)]


def shard():
    """What the caller of bones throws."""
    b = props.bone_mat()
    return [put(capsule("shard", 0.022, 0.013, 0.30, b, seg=9), (-0.15, 0, 0), (0, 90, 0)), put(ellipsoid("end", (0.032, 0.030, 0.026), b, seg=10, rings=7), (-0.165, 0.014, 0)), put(ellipsoid("end", (0.032, 0.030, 0.026), b, seg=10, rings=7), (-0.165, -0.014, 0))]


def quarrel():
    wd, st = props.wood("quarrel_wood", (0.17, 0.11, 0.06)), props.iron("quarrel_head", 0.26)
    out = [put(capsule("shaft", 0.0105, 0.0105, 0.36, wd, seg=7), (-0.20, 0, 0), (0, 90, 0)), put(lathe("head", [(0.0105, 0.0), (0.022, 0.018), (0.0006, 0.085)], st, seg=4, smooth=False, cap=False), (0.155, 0, 0), (0, 90, 0))]
    for s in (-1, 1):
        out.append(box("vane", (0.075, 0.034, 0.003), props.wood("vane", (0.20, 0.16, 0.11)), bevel=0, center=(-0.155, s * 0.020, 0)))
    return out


def link():
    """One link of the captain's chain, lying along X."""
    import crew
    return [tube("link", [(math.cos(k / 14 * TAU) * 0.048, math.sin(k / 14 * TAU) * 0.027, 0) for k in range(14)], 0.0115, crew.rust(), seg=7, closed=True)]
