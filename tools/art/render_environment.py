"""
Render floors, walls and props.

    python3 render_environment.py [name ...]

Surfaces tile seamlessly. Props are trimmed, with the offset of their feet
recorded for packing.
"""
import json
import math
import pathlib
import random
import sys
import time

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

import kit
import props
from kit import V, box, material, obj

HERE = pathlib.Path(__file__).parent
OUT = HERE / "out" / "env"
PPM = 56 * 1.34          # art pixels per metre, the same density as the characters
TOP_DOWN = math.pi / 2


def fresh(samples):
    kit.reset(samples=samples)
    kit._mats.clear()


def link(objects):
    for o in objects:
        bpy.context.scene.collection.objects.link(o)


def slab(name, outline, height, mat, rnd, bevel=0.028, base=-0.05, dome=0.012):
    """A flat stone from a polygon outline, with a slightly uneven top."""
    n = len(outline)
    top = [V(x, y, height + rnd.uniform(-0.01, 0.01)) for x, y in outline]
    cx = sum(p.x for p in top) / n
    cy = sum(p.y for p in top) / n
    verts = top + [V(x, y, base) for x, y in outline] + [V(cx, cy, height + rnd.uniform(-dome, dome))]
    faces = [(i, (i + 1) % n, 2 * n) for i in range(n)]
    faces += [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    return obj(name, verts, faces, mat, smooth=False, bevel=bevel, bevel_seg=2)


def outline(x0, y0, x1, y1, rnd, j):
    """Eight points round a rectangle, jittered, with the corners knocked about."""
    k = lambda: rnd.uniform(-j, j)
    c = lambda: rnd.uniform(0.01, 0.07)
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    return [(x0 + c(), y0 + abs(k())), (mx + k(), y0 + k()), (x1 - c(), y0 + abs(k())), (x1 - abs(k()), my + k()),
            (x1 - c(), y1 - abs(k())), (mx + k(), y1 + k()), (x0 + c(), y1 - abs(k())), (x0 + abs(k()), my + k())]


def floor_light():
    kit.world(top=0.9, horizon=0.4, ground=0.1, strength=0.55)
    kit.sun((0.55, -0.6, -0.62), 3.1, angle=12, color=(1.0, 0.96, 0.9))


def copies(period, x0, x1, y0, y1, view):
    """Offsets at which something must be repeated so the texture wraps."""
    half = view / 2
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            dx, dy = i * period, j * period
            if x1 + dx > -half - 0.1 and x0 + dx < half + 0.1 and y1 + dy > -half - 0.1 and y0 + dy < half + 0.1:
                yield dx, dy


def render_square(path, size_m, samples_path_name):
    res = int(round(size_m * PPM))
    kit.camera(size_m, res, res, elev=TOP_DOWN)
    kit.render(path)


def flagstone():
    fresh(20)
    floor_light()
    rnd = random.Random(5)
    size = 8.0
    mats = [props.stone(f"flag{i}", t, warm=w, scale=2.6, bump=0.6, bump_scale=14, ao=0.6, wear_amt=0.25)
            for i, (t, w) in enumerate(((0.155, 1.0), (0.13, 1.03), (0.175, 0.98), (0.12, 0.97), (0.145, 1.05)))]
    mortar = material("mortar", (0.040, 0.034, 0.027), (0.012, 0.010, 0.008), rough=1, scale=22, bump=0.9, ao=0.5)
    link([box("ground", (size * 2, size * 2, 0.02), mortar, bevel=0, center=(0, 0, -0.02))])
    # Rows of uneven height, each cut into stones of uneven width.
    heights = []
    while sum(heights) < size - 1.3:
        heights.append(rnd.choice((0.72, 0.9, 1.06, 1.22)))
    heights.append(size - sum(heights))
    y = -size / 2
    crack = material("crack", (0.008, 0.007, 0.006), rough=1, ao=0, bump=0)
    for hi, h in enumerate(heights):
        widths = []
        while sum(widths) < size - 1.6:
            widths.append(rnd.uniform(0.7, 1.55))
        widths.append(size - sum(widths))
        x = -size / 2 + rnd.uniform(0, 1.2)
        for w in widths:
            parts = [(x, y, x + w, y + h)]
            if h > 1.0 and rnd.random() < 0.4:
                cut = y + h * rnd.uniform(0.4, 0.6)
                parts = [(x, y, x + w, cut), (x, cut, x + w, y + h)]
            for x0, y0, x1, y1 in parts:
                gap = rnd.uniform(0.014, 0.028)
                m = mats[rnd.randrange(len(mats))]
                seed = rnd.random()
                top = rnd.uniform(0.022, 0.048)
                for dx, dy in copies(size, x0, x1, y0, y1, size):
                    r2 = random.Random(seed)
                    link([slab("flag", outline(x0 + gap + dx, y0 + gap + dy, x1 - gap + dx, y1 - gap + dy, r2, 0.028),
                               top, m, r2)])
                if rnd.random() < 0.16:
                    # A crack wandering across the stone
                    px, py = rnd.uniform(x0 + 0.1, x1 - 0.1), y0 + gap
                    pts = [(px, py, top + 0.004)]
                    while py < y1 - 0.15:
                        py += rnd.uniform(0.08, 0.18)
                        px += rnd.uniform(-0.1, 0.1)
                        pts.append((min(max(px, x0 + 0.05), x1 - 0.05), py, top + 0.004))
                    for dx, dy in copies(size, x0, x1, y0, y1, size):
                        link([kit.tube("crack", [(a + dx, b + dy, c) for a, b, c in pts], 0.006, crack, seg=4, r_end=0.001)])
            x += w
        y += h
    grit = [props.stone("grit", 0.2), props.stone("grit2", 0.09)]
    for i in range(520):
        px, py = rnd.uniform(-4, 4), rnd.uniform(-4, 4)
        s = rnd.uniform(0.01, 0.032) if i > 12 else rnd.uniform(0.05, 0.08)
        g = rnd.randrange(2)
        for dx, dy in copies(size, px - s, px + s, py - s, py + s, size):
            link([props.rubble_stone(1, (s * 1.5, s, s * 0.7), grit[g], (px + dx, py + dy, 0.045), i)])
    render_square(OUT / "floor_flagstone.png", size, "flag")


def planks():
    fresh(20)
    floor_light()
    rnd = random.Random(8)
    size = 8.0
    mats = [props.wood(f"board{i}", c, stretch=(1, 11, 11), scale=2.4, bump=0.5, ao=0.55, rough=0.82) for i, c in
            enumerate(((0.100, 0.060, 0.030), (0.080, 0.048, 0.026), (0.118, 0.074, 0.040), (0.068, 0.043, 0.026)))]
    under = material("under", (0.010, 0.007, 0.005), rough=1, ao=0, bump=0)
    nail = props.iron("nailhead", 0.09)
    link([box("ground", (size * 2, size * 2, 0.02), under, bevel=0, center=(0, 0, -0.04))])
    rows = 27
    w = size / rows
    for r in range(rows):
        y0 = -size / 2 + r * w
        lengths = []
        while sum(lengths) < size - 2.6:
            lengths.append(rnd.uniform(1.3, 2.7))
        lengths.append(size - sum(lengths))
        x = -size / 2 + rnd.uniform(0, 2)
        for ln in lengths:
            m = mats[rnd.randrange(len(mats))]
            z = rnd.uniform(-0.006, 0.006)
            seed = rnd.randrange(1000)
            for dx, dy in copies(size, x, x + ln, y0, y0 + w, size):
                b = box("plank", (ln - 0.018, w - 0.016, 0.04), m, bevel=0.009, center=(0, 0, 0))
                b.location = (x + ln / 2 + dx, y0 + w / 2 + dy, z - 0.01)
                link([b])
                for end in (x + 0.07, x + ln - 0.07):
                    for off in (0.25, 0.75):
                        o = kit.ellipsoid("nail", (0.014, 0.014, 0.008), nail, seg=8, rings=4)
                        o.location = (end + dx, y0 + w * off + dy, z + 0.011)
                        link([o])
            x += ln
    straw = material("straw", (0.22, 0.16, 0.06), (0.1, 0.07, 0.025), rough=0.9, scale=10, bump=0.2, ao=0.3)
    for i in range(420):
        px, py, a, ln = rnd.uniform(-4, 4), rnd.uniform(-4, 4), rnd.uniform(0, math.tau), rnd.uniform(0.04, 0.16)
        qx, qy = px + math.cos(a) * ln, py + math.sin(a) * ln
        for dx, dy in copies(size, min(px, qx), max(px, qx), min(py, qy), max(py, qy), size):
            link([kit.tube("straw", [(px + dx, py + dy, 0.022), (qx + dx, qy + dy, 0.022)], 0.0045, straw, seg=3)])
    render_square(OUT / "floor_planks.png", size, "planks")


def periodic_noise(n, beta, seed):
    """n x n noise that wraps, with a 1/f^beta spectrum, scaled to 0..1."""
    rnd = np.random.default_rng(seed)
    f = np.fft.fft2(rnd.standard_normal((n, n)))
    k = np.hypot(*np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n))
    k[0, 0] = 1
    a = np.real(np.fft.ifft2(f / k ** beta))
    a -= a.min()
    return a / a.max()


def earth():
    fresh(20)
    floor_light()
    rnd = random.Random(11)
    size = 8.0
    n = 320
    broad, mid, fine = periodic_noise(n, 1.8, 1), periodic_noise(n, 1.3, 2), periodic_noise(n, 0.7, 3)
    height = (broad - 0.5) * 0.14 + (mid - 0.5) * 0.06 + (fine - 0.5) * 0.035
    mix = np.clip((broad * 0.55 + mid * 0.45 - 0.5) * 2.6 + 0.5, 0, 1)[..., None]
    soil = np.array((0.090, 0.062, 0.040))
    mud = np.array((0.030, 0.023, 0.017))
    color = mud + (soil - mud) * mix
    color *= (0.7 + 0.6 * fine)[..., None]
    mossy = np.clip((periodic_noise(n, 1.7, 4) - 0.58) * 6, 0, 1)[..., None]
    color = color * (1 - mossy) + np.array((0.030, 0.040, 0.014)) * (0.6 + 0.8 * fine)[..., None] * mossy
    # The grid covers a little more than the view, sampling the wrapping noise.
    pad = 8
    m = n + 2 * pad + 1
    step = size / n
    idx = (np.arange(m) - pad) % n
    xs = -size / 2 + (np.arange(m) - pad) * step
    verts = [(float(xs[i]), float(xs[j]), float(height[idx[j], idx[i]])) for j in range(m) for i in range(m)]
    faces = [(j * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i) for j in range(m - 1) for i in range(m - 1)]
    mat = bpy.data.materials.new("soil")
    mat.use_nodes = True
    nt = mat.node_tree
    attr = nt.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "col"
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.95
    bsdf.inputs["Specular IOR Level"].default_value = 0.15
    nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    ground = obj("soil", [Vector(v) for v in verts], faces, mat, smooth=False)
    att = ground.data.color_attributes.new("col", "FLOAT_COLOR", "POINT")
    flat_colors = []
    for j in range(m):
        for i in range(m):
            flat_colors += [*color[idx[j], idx[i]].tolist(), 1.0]
    att.data.foreach_set("color", flat_colors)
    link([ground])

    pebble = [props.stone("peb", 0.14), props.stone("peb2", 0.08)]
    leaf = [material(f"leaf{i}", c, rough=0.85, ao=0.4) for i, c in enumerate(((0.11, 0.048, 0.012), (0.07, 0.032, 0.010), (0.13, 0.075, 0.020)))]
    grass = material("grass", (0.050, 0.066, 0.020), (0.02, 0.028, 0.008), rough=0.9, scale=8, ao=0.4)

    def lift(x, y):
        return float(height[int((y + size / 2) / step) % n, int((x + size / 2) / step) % n])

    for i in range(520):
        px, py = rnd.uniform(-4, 4), rnd.uniform(-4, 4)
        s = rnd.uniform(0.018, 0.055) if i > 25 else rnd.uniform(0.07, 0.13)
        g = rnd.randrange(2)
        for dx, dy in copies(size, px - s, px + s, py - s, py + s, size):
            link([props.rubble_stone(1, (s * 1.4, s, s * 0.7), pebble[g], (px + dx, py + dy, lift(px, py) + s * 0.15), i)])
    for i in range(520):
        px, py, a, s = rnd.uniform(-4, 4), rnd.uniform(-4, 4), rnd.uniform(0, math.tau), rnd.uniform(0.035, 0.075)
        k = rnd.randrange(3)
        z = lift(px, py) + 0.02
        for dx, dy in copies(size, px - s, px + s, py - s, py + s, size):
            c, sn = math.cos(a), math.sin(a)
            pts = [(1, 0), (0.3, 0.45), (-0.6, 0.35), (-1, 0), (-0.55, -0.4), (0.35, -0.42)]
            vs = [V(px + dx + (u * c - v * sn) * s, py + dy + (u * sn + v * c) * s, z + (0.015 if t % 2 else 0)) for t, (u, v) in enumerate(pts)]
            link([obj("leaf", vs, [tuple(range(6))], leaf[k], smooth=False)])
    for i in range(130):
        px, py = rnd.uniform(-4, 4), rnd.uniform(-4, 4)
        if mossy[int((py + 4) / step) % n, int((px + 4) / step) % n, 0] < 0.2 and rnd.random() < 0.75:
            continue
        z = lift(px, py)
        blades = [(rnd.uniform(-0.06, 0.06), rnd.uniform(-0.06, 0.06), rnd.uniform(-0.09, 0.09), rnd.uniform(-0.09, 0.09), rnd.uniform(0.07, 0.16)) for _ in range(9)]
        for dx, dy in copies(size, px - 0.2, px + 0.2, py - 0.2, py + 0.2, size):
            for ax, ay, bx, by, h in blades:
                link([kit.tube("blade", [(px + dx + ax, py + dy + ay, z), (px + dx + ax + bx, py + dy + ay + by, z + h)], 0.007, grass, seg=3, r_end=0.001)])
    render_square(OUT / "floor_earth.png", size, "earth")


def wall_cap():
    fresh(20)
    floor_light()
    rnd = random.Random(21)
    size = 4.0
    mats = [props.stone(f"cap{i}", t, scale=3, bump=0.8, bump_scale=12, ao=0.8) for i, t in enumerate((0.085, 0.066, 0.10))]
    mortar = material("capmortar", (0.020, 0.018, 0.015), rough=1, scale=20, bump=0.8, ao=0.4)
    link([box("ground", (size * 2, size * 2, 0.02), mortar, bevel=0, center=(0, 0, -0.04))])
    rows = 8
    h = size / rows
    for r in range(rows):
        widths = []
        while sum(widths) < size - 1.0:
            widths.append(rnd.uniform(0.35, 0.85))
        widths.append(size - sum(widths))
        x = -size / 2 + rnd.uniform(0, 0.8)
        y = -size / 2 + r * h
        for w in widths:
            m, seed, top = mats[rnd.randrange(3)], rnd.random(), rnd.uniform(0.02, 0.09)
            for dx, dy in copies(size, x, x + w, y, y + h, size):
                r2 = random.Random(seed)
                link([slab("cap", outline(x + 0.012 + dx, y + 0.012 + dy, x + w - 0.012 + dx, y + h - 0.012 + dy, r2, 0.035),
                           top, m, r2, bevel=0.04, dome=0.03)])
            x += w
    render_square(OUT / "wall_cap.png", size, "cap")


def wall_face():
    """Four metres of dressed stone, 1.8 m high, seen from the game's camera."""
    fresh(24)
    kit.character_lights()
    rnd = random.Random(31)
    length, tall = 4.0, 1.8
    mats = [props.stone(f"ashlar{i}", t, warm=w, scale=4, bump=0.7, bump_scale=16, ao=0.7, ao_dist=0.1)
            for i, (t, w) in enumerate(((0.17, 1.0), (0.14, 1.03), (0.195, 0.97), (0.125, 1.0)))]
    mortar = material("wallmortar", (0.085, 0.072, 0.056), (0.035, 0.030, 0.023), rough=1, scale=24, bump=0.9, ao=0.6)
    link([box("back", (length * 3, 0.1, tall), mortar, bevel=0, center=(0, 0.07, tall / 2))])
    courses = [0.40, 0.36, 0.38, 0.34, 0.32]
    z = 0.0
    for ci, h in enumerate(courses):
        widths = []
        while sum(widths) < length - 1.1:
            widths.append(rnd.uniform(0.42, 0.95))
        widths.append(length - sum(widths))
        x = -length / 2 + rnd.uniform(0, 0.7)
        for w in widths:
            m, seed = mats[rnd.randrange(4)], rnd.random()
            proud = rnd.uniform(0.0, 0.05)
            for dx in (-length, 0, length):
                if x + w + dx < -length / 2 - 0.1 or x + dx > length / 2 + 0.1:
                    continue
                r2 = random.Random(seed)
                pts = outline(x + 0.007 + dx, z + 0.007, x + w - 0.007 + dx, z + h - 0.007, r2, 0.012)
                o = slab("ashlar", pts, proud, m, r2, bevel=0.022, base=-0.06, dome=0.02)
                # Lay the slab upright: its outline becomes the wall face, its height sticks out of it.
                o.rotation_euler = (math.pi / 2, 0, 0)
                link([o])
            x += w
        z += h
    moss = material("wallmoss", (0.040, 0.058, 0.016), (0.018, 0.028, 0.008), rough=1, scale=16, bump=0.7, ao=0.3)
    for i in range(170):
        x = rnd.uniform(-length / 2, length / 2)
        cluster = 0.5 + 0.5 * math.sin(x * math.tau / length * 2 + 1.0)
        if rnd.random() > cluster * 0.9:
            continue
        zz = abs(rnd.gauss(0, 0.13))
        sx, sz = rnd.uniform(0.02, 0.07), rnd.uniform(0.012, 0.04)
        for dx in (-length, 0, length):
            if abs(x + dx) > length / 2 + 0.1:
                continue
            o = kit.ellipsoid("moss", (sx, 0.02, sz), moss, seg=8, rings=4)
            o.location = (x + dx, -0.045, zz)
            link([o])
    res_x = int(round(length * PPM))
    res_y = int(round(tall * math.cos(kit.ELEV) * PPM))
    kit.camera(length, res_x, res_y, target=(0, 0, tall / 2))
    kit.render(OUT / "wall_face.png")


# name: (builder, width m, height m on screen, how far down the feet sit, samples)
PROPS = {
    "pillar": (props.pillar, 1.6, 2.8, 0.82),
    "barrel0": (lambda: props.barrel(0), 1.2, 1.6, 0.76),
    "barrel1": (lambda: props.barrel(1), 1.2, 1.6, 0.76),
    "crate0": (lambda: props.crate(0), 1.5, 1.7, 0.72),
    "crate1": (lambda: props.crate(1), 1.5, 2.0, 0.76),
    "table0": (lambda: props.table(0), 2.2, 1.9, 0.68),
    "table1": (lambda: props.table(1), 2.2, 1.9, 0.68),
    "bench0": (props.bench, 1.8, 1.1, 0.68),
    "sarcophagus0": (lambda: props.sarcophagus(0), 2.6, 2.0, 0.66),
    "sarcophagus1": (lambda: props.sarcophagus(1), 2.9, 2.3, 0.66),
    "bones0": (lambda: props.bones(0), 1.5, 1.1, 0.56),
    "bones1": (lambda: props.bones(1), 1.5, 1.1, 0.56),
    "rubble0": (lambda: props.rubble(0), 2.0, 1.4, 0.56),
    "rubble1": (lambda: props.rubble(1), 2.0, 1.4, 0.56),
    "weaponrack0": (props.weaponrack, 2.0, 2.0, 0.76),
    "brazier0": (props.brazier, 1.2, 1.5, 0.78),
    "campfire0": (props.campfire, 1.5, 1.2, 0.58),
    "bedroll0": (lambda: props.bedroll(0), 1.9, 1.6, 0.55),
    "bedroll1": (lambda: props.bedroll(1), 1.9, 1.6, 0.55),
    "throne0": (props.throne, 2.6, 2.9, 0.72),
    "banner0": (props.banner, 1.2, 1.6, 0.94),
    "chains0": (props.chains, 1.0, 1.5, 0.94),
    "sconce0": (props.sconce, 0.6, 1.5, 0.94),
    "pine0": (lambda: props.pine(0), 2.8, 4.4, 0.83),
    "pine1": (lambda: props.pine(1), 2.8, 4.8, 0.83),
    "pine2": (lambda: props.pine(2), 2.8, 5.0, 0.83),
    "deadtree0": (props.deadtree, 3.4, 3.8, 0.84),
    "rock0": (lambda: props.rock(0), 1.8, 1.6, 0.68),
    "rock1": (lambda: props.rock(1), 1.8, 1.6, 0.68),
    "scroll0": (props.scroll, 1.0, 0.8, 0.55),
    "note0": (props.note, 1.0, 0.9, 0.62),
}


def render_prop(name):
    builder, width, tall, foot = PROPS[name]
    fresh(20)
    kit.character_lights()
    link(builder())
    res_x, res_y = int(round(width * PPM / 2) * 2), int(round(tall * PPM / 2) * 2)
    up = Vector((0, math.sin(kit.ELEV), math.cos(kit.ELEV)))
    # Put the feet `foot` of the way down the picture.
    kit.camera(res_x / PPM, res_x, res_y, target=up * ((foot - 0.5) * res_y / PPM))
    tmp = OUT / f"_{name}.png"
    kit.render(tmp)
    im = Image.open(tmp).convert("RGBA")
    bbox = im.getchannel("A").point(lambda a: 255 if a > 10 else 0).getbbox()
    bbox = (max(0, bbox[0] - 1), max(0, bbox[1] - 1), min(res_x, bbox[2] + 1), min(res_y, bbox[3] + 1))
    clipped = bbox[0] == 0 or bbox[1] == 0 or bbox[2] == res_x or bbox[3] == res_y
    im.crop(bbox).save(OUT / "props" / f"{name}.png")
    tmp.unlink()
    index_path = OUT / "props" / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else {}
    index[name] = [bbox[0] - res_x // 2, bbox[1] - round(res_y * foot), bbox[2] - bbox[0], bbox[3] - bbox[1]]
    index_path.write_text(json.dumps(index))
    return clipped


SURFACES = {"flagstone": flagstone, "planks": planks, "earth": earth, "wall_cap": wall_cap, "wall_face": wall_face}

if __name__ == "__main__":
    (OUT / "props").mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or [*SURFACES, *PROPS]:
        t = time.time()
        if name in SURFACES:
            SURFACES[name]()
            clipped = False
        else:
            clipped = render_prop(name)
        print(f"ENV {name} {time.time() - t:.1f}s{'  CLIPPED' if clipped else ''}", flush=True)
