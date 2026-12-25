"""
Render every clip of every character to trimmed frames.

    python3 render_characters.py [name ...]       a name may be narrowed: knight:idle,walk
                                                  or be one layer: knight_broadsword, skeleton_trick

It takes hours of processor time. To share it out, start one for each layer, with
THREADS=1, as many at once as there are cores.

The four who can be played are drawn in layers, so that any weapon goes with any
offhand: the figure bare-handed (knight), and each thing it can carry on its own
(knight_broadsword), with a hole wherever the figure would hide it. The game lays them
over one another. `front.json` lists the frames in which the offhand is nearer the eye
than the weapon.

Frames land in out/frames/<name>/<clip>_<dir>_<frame>.png together with an
offsets file; pack.py turns them into texture atlases for the game.
"""
import json
import math
import os
import pathlib
import sys
import time

import bpy
import numpy as np
from PIL import Image

import animations
import arms
import characters
import kit

HERE = pathlib.Path(__file__).parent
OUT = HERE / "out"
WORLD_PX_PER_M = 56        # how large a metre is in the game world
ART_SCALE = 1.34           # sprites are drawn denser than the world grid
PX_PER_M = WORLD_PX_PER_M * ART_SCALE
DIRS = 16
FOOT = (0.5, 0.60)         # feet position inside a cell
CELL_M = {"attack1": 4.5, "attack2": 4.5, "heavy": 4.6, "death": 3.9}    # cell size in metres; other clips need less
SAMPLES = 22
SNUG = (*arms.CARRIES, "bonecaller", "twin", "thief")   # packed close, and rendered with a quicker denoiser
THREADS = int(os.environ.get("THREADS", 0))      # 0 is as many as there are


def cell_for(name, clip):
    m = CELL_M.get(clip, 3.1)
    if name == "armored":
        m = {"attack1": 5.0, "death": 4.4}.get(clip, 4.0)
    if name == "warlord":
        m = {"attack1": 6.0, "attack2": 6.0, "attack3": 5.2, "death": 5.4}.get(clip, 4.9)
    return int(math.ceil(m * PX_PER_M / 4) * 4)


def layers_of(name):
    return [name] + [f"{name}_{base}" for hand in arms.CARRIES.get(name, ()) for base in hand]


def cut_out(rig, kept):
    """Turns everything but `kept` into a hole in the picture. It still casts its shadow."""
    hole = bpy.data.materials.new("hole")
    hole.use_nodes = True
    nt = hole.node_tree
    nt.nodes.clear()
    nt.links.new(nt.nodes.new("ShaderNodeHoldout").outputs[0], nt.nodes.new("ShaderNodeOutputMaterial").inputs[0])
    for o in rig.col.objects:
        if o.type == "MESH" and o not in kept:
            for i in range(len(o.data.materials)):
                o.data.materials[i] = hole


def strike(rig, pose):
    if isinstance(pose, tuple):
        getattr(rig, pose[0])(pose[1])
    else:
        rig.pose(**pose)


def points_of(parts, most=260):
    out = []
    for o in parts:
        m = o.parent.matrix_basis @ o.matrix_basis
        out += [m @ v.co for v in o.data.vertices]
    return np.array(out[:: max(1, len(out) // most)])


def across(points, k, dirs):
    """Points as the game's camera sees them on heading k: across the screen, up it, and out of it towards the eye."""
    yaw = kit.screen_yaw(k, dirs)
    c, s = math.cos(yaw), math.sin(yaw)
    turn = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    eye = np.array([[1, 0, 0], [0, math.sin(kit.ELEV), math.cos(kit.ELEV)], [0, -math.cos(kit.ELEV), math.sin(kit.ELEV)]]) @ turn
    return points @ eye.T


class Snug:
    """
    A turntable for the layers. Empty space costs as much to render as a figure does, so in each pose
    every heading is shifted to fill its cell. The feet stay on a whole pixel: that is what lets the
    layers of a figure meet exactly.
    """

    COLS = 4
    PAD = 9      # for what the bevels and the denoiser add

    def __init__(self, rig, dirs, scale):
        self.rig, self.dirs, self.scale = rig, dirs, scale
        # The whole figure counts, seen or not: it would cut into its neighbours.
        self.parts = [o for o in rig.col.objects if o.type == "MESH"]
        self.stands = []
        for k in range(dirs):
            e = bpy.data.objects.new(f"dir{k}", None)
            e.instance_type = "COLLECTION"
            e.instance_collection = rig.col
            e.rotation_euler = (0, 0, kit.screen_yaw(k, dirs))
            e.scale = (scale,) * 3
            bpy.context.scene.collection.objects.link(e)
            self.stands.append(e)
        kit.exclude(rig.col)
        kit.camera(1, 100, 100)

    def fit(self):
        """Call after each change of pose. Returns the size of a cell, and where in its cell each figure has its feet."""
        points = points_of(self.parts, 12000)
        points = points[np.abs(points).max(axis=1) < 5] * self.scale * PX_PER_M
        boxes = []
        for k in range(self.dirs):
            x, up, _ = across(points, k, self.dirs).T
            boxes.append((math.floor(x.min()), math.ceil(x.max()), math.floor(-up.max()), math.ceil(-up.min())))
        w = (max(b[1] - b[0] for b in boxes) + 2 * self.PAD + 1) // 2 * 2
        h = (max(b[3] - b[2] for b in boxes) + 2 * self.PAD + 1) // 2 * 2
        feet = [(self.PAD - b[0], self.PAD - b[2]) for b in boxes]
        rows = math.ceil(self.dirs / self.COLS)
        render, camera = bpy.context.scene.render, bpy.context.scene.camera
        render.resolution_x, render.resolution_y = w * self.COLS, h * rows
        camera.data.ortho_scale = max(w * self.COLS, h * rows) / PX_PER_M
        for k, (e, (fx, fy)) in enumerate(zip(self.stands, feet)):
            x = (k % self.COLS - self.COLS / 2) * w + fx
            up = (rows / 2 - k // self.COLS) * h - fy
            # Each stands well in front of the last. The camera, which has no perspective, cannot tell,
            # but none of them falls in another's shadow or shows in its armour.
            near = (k - (self.dirs - 1) / 2) * 7
            e.location = (x / PX_PER_M, up * math.sin(kit.ELEV) / PX_PER_M - near * math.cos(kit.ELEV), up * math.cos(kit.ELEV) / PX_PER_M + near * math.sin(kit.ELEV))
        return (w, h), feet


def find_front(name):
    """For each offhand, the frames in which it is nearer the eye than the weapon where the two overlap."""
    front = {}
    for base in arms.CARRIES[name][1]:
        kit.reset()
        kit._mats.clear()
        rig = characters.CAST[name]()
        weapon, off = arms.hold(rig, arms.CARRIES[name][0][0]), arms.hold(rig, base)
        front[base] = []
        for clip, poses in animations.CLIPS[name]().items():
            dirs = 8 if clip == "death" else DIRS
            for i, pose in enumerate(poses):
                strike(rig, pose)
                a, b = points_of(weapon), points_of(off)
                for k in range(dirs):
                    p, q = across(a, k, dirs), across(b, k, dirs)
                    over = np.hypot(p[:, None, 0] - q[None, :, 0], p[:, None, 1] - q[None, :, 1]) < 0.06
                    nearer = (q[None, :, 2] - p[:, None, 2])[over].mean() if over.any() else q[:, 2].mean() - p[:, 2].mean()
                    if nearer > 0:
                        front[base].append(f"{clip}_{k}_{i}")
    folder = OUT / "frames" / name
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "front.json").write_text(json.dumps(front))


def render_character(layer, only=None):
    name, _, base = layer.partition("_")
    folder = OUT / "frames" / layer
    folder.mkdir(parents=True, exist_ok=True)
    index_path = folder / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else {}
    trick = base == "trick"
    clips = {"trick": animations.TRICKS[name]()} if trick else animations.CLIPS[name]()
    for clip, poses in clips.items():
        if only and clip not in only:
            continue
        kit.reset(samples=SAMPLES)
        if trick or name in SNUG:
            # Three times as fast, and at the size of a sprite nobody can tell.
            bpy.context.scene.cycles.denoising_quality = "FAST"
            bpy.context.scene.cycles.denoising_prefilter = "NONE"
            bpy.context.scene.cycles.adaptive_min_samples = 4
        if THREADS:
            bpy.context.scene.render.threads_mode = "FIXED"
            bpy.context.scene.render.threads = THREADS
        kit._mats.clear()
        kit.character_lights()
        rig = characters.CAST[name]()
        dirs = 8 if clip == "death" else DIRS
        table = None
        if trick or name in SNUG:
            if base and not trick:
                cut_out(rig, arms.hold(rig, base))
            table = Snug(rig, dirs, animations.SCALE[name])
        else:
            cell = cell_for(name, clip)
            size, feet = (cell, cell), [(round(cell * FOOT[0]), round(cell * FOOT[1]))] * dirs
            kit.Turntable(rig.col, dirs, cell, PX_PER_M, FOOT, cols=4, scale=animations.SCALE[name])
        for i, pose in enumerate(poses):
            t = time.time()
            strike(rig, pose)
            if table:
                size, feet = table.fit()
            w, h = size
            tmp = OUT / f"_{layer}_{clip}.png"
            kit.render(tmp)
            sheet = Image.open(tmp).convert("RGBA")
            for k in range(dirs):
                cx, cy = (k % 4) * w, (k // 4) * h
                im = sheet.crop((cx, cy, cx + w, cy + h))
                # Ignore near-invisible denoiser haze when trimming
                box = im.getchannel("A").point(lambda a: 255 if a > 10 else 0).getbbox()
                if not box:
                    continue        # out of sight behind them, or put away
                if box[0] == 0 or box[1] == 0 or box[2] == w or box[3] == h:
                    print(f"CUT OFF: {layer} {clip}_{k}_{i} {box} of {size}", flush=True)
                box = (max(0, box[0] - 1), max(0, box[1] - 1), min(w, box[2] + 1), min(h, box[3] + 1))
                key = f"{clip}_{k}_{i}"
                im.crop(box).save(folder / f"{key}.png")
                # offset of the trimmed frame from the feet
                index[key] = [box[0] - feet[k][0], box[1] - feet[k][1], box[2] - box[0], box[3] - box[1]]
            print(f"{layer} {clip} {i + 1}/{len(poses)} {time.time() - t:.1f}s", flush=True)
        index_path.write_text(json.dumps(index))


if __name__ == "__main__":
    for a in sys.argv[1:] or list(characters.CAST):
        n, _, c = a.partition(":")
        if n in arms.CARRIES:
            find_front(n)
        for one in layers_of(n) if n in characters.CAST else [n]:
            render_character(one, c.split(",") if c else None)
