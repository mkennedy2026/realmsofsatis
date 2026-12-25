"""
Render every clip of every character to trimmed frames.

    python3 render_characters.py [name ...]

Frames land in out/frames/<name>/<clip>_<dir>_<frame>.png together with an
offsets file; pack.py turns them into texture atlases for the game.
"""
import json
import math
import pathlib
import sys
import time

import bpy
from PIL import Image

import animations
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


def cell_for(name, clip):
    m = CELL_M.get(clip, 3.1)
    if name == "armored":
        m = {"attack1": 5.0, "death": 4.4}.get(clip, 4.0)
    if name == "warlord":
        m = {"attack1": 6.0, "attack2": 6.0, "attack3": 5.2, "death": 5.4}.get(clip, 4.9)
    if name == "mage":
        m = max(m, 4.2)      # the staff stands taller than its owner
    if name == "archer":
        m = max(m, 3.7)
    return int(math.ceil(m * PX_PER_M / 4) * 4)


def render_character(name, only=None):
    folder = OUT / "frames" / name
    folder.mkdir(parents=True, exist_ok=True)
    index_path = folder / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else {}
    clips = animations.CLIPS[name]()
    for clip, poses in clips.items():
        if only and clip not in only:
            continue
        kit.reset(samples=SAMPLES)
        kit._mats.clear()
        kit.character_lights()
        rig = characters.CAST[name]()
        dirs = 8 if clip == "death" else DIRS
        cell = cell_for(name, clip)
        kit.Turntable(rig.col, dirs, cell, PX_PER_M, FOOT, cols=4, scale=animations.SCALE[name])
        for i, pose in enumerate(poses):
            t = time.time()
            if isinstance(pose, tuple):
                getattr(rig, pose[0])(pose[1])
            else:
                rig.pose(**pose)
            tmp = OUT / f"_{name}.png"
            kit.render(tmp)
            sheet = Image.open(tmp).convert("RGBA")
            for k in range(dirs):
                cx, cy = (k % 4) * cell, (k // 4) * cell
                im = sheet.crop((cx, cy, cx + cell, cy + cell))
                # Ignore near-invisible denoiser haze when trimming
                box = im.getchannel("A").point(lambda a: 255 if a > 10 else 0).getbbox()
                box = (max(0, box[0] - 1), max(0, box[1] - 1), min(cell, box[2] + 1), min(cell, box[3] + 1))
                key = f"{clip}_{k}_{i}"
                im.crop(box).save(folder / f"{key}.png")
                # offset of the trimmed frame from the feet
                index[key] = [box[0] - round(cell * FOOT[0]), box[1] - round(cell * FOOT[1]), box[2] - box[0], box[3] - box[1]]
            print(f"{name} {clip} {i + 1}/{len(poses)} {time.time() - t:.1f}s", flush=True)
        index_path.write_text(json.dumps(index))


if __name__ == "__main__":
    args = sys.argv[1:] or list(characters.CAST)
    for a in args:
        n, _, c = a.partition(":")
        render_character(n, c.split(",") if c else None)
