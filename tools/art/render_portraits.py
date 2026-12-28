"""
Stills of each class for the title screen: public/assets/portraits.webp. A column for each class in the
order of CLASS_IDS; bare-handed in the first row, and below it each thing they can hold, in the order
of BASES, to be laid over them.

    python3 render_portraits.py
"""
import math
import pathlib

import bpy
from PIL import Image

import animations
import arms
import characters
import kit
from pack import lift
from render_characters import cut_out

HERE = pathlib.Path(__file__).parent
CLASSES = ("knight", "paladin", "mage", "archer", "warlock")
W, H = 200, 236
PX_PER_M = 118
# At rest they point their weapon at the viewer, who would see only the tip. Here it hangs at their side.
SIDEARM = {"weapon_yaw": -80, "weapon_pitch": -57, "handR": (0.12, -0.40, -0.14)}
STANCE = {"knight": SIDEARM, "paladin": SIDEARM}

if __name__ == "__main__":
    grid = Image.new("RGBA", (W * len(CLASSES), H * 7), (0, 0, 0, 0))
    order = list(arms.BUILD)
    for i, name in enumerate(CLASSES):
        for row, base in enumerate([None] + [b for hand in arms.CARRIES[name] for b in sorted(hand, key=order.index)]):
            kit.reset(samples=48)
            bpy.context.scene.cycles.adaptive_min_samples = 4
            kit._mats.clear()
            kit.character_lights()
            rig = characters.CAST[name]()
            if base:
                cut_out(rig, arms.hold(rig, base))
            rig.pose(**{**animations.CLIPS[name]()["idle"][0], **STANCE.get(name, {})})
            kit.exclude(rig.col)
            e = bpy.data.objects.new("model", None)
            e.instance_type = "COLLECTION"
            e.instance_collection = rig.col
            e.rotation_euler = (0, 0, math.radians(-62))
            bpy.context.scene.collection.objects.link(e)
            # Lower than the game's own camera, to see a face.
            kit.camera(W / PX_PER_M, W * 2, H * 2, elev=math.radians(20), target=(0, 0, 1.02))
            tmp = HERE / "out" / "_portrait.png"
            kit.render(tmp)
            grid.paste(lift(Image.open(tmp).convert("RGBA").resize((W, H), Image.LANCZOS), 0.84), (i * W, row * H))
    grid.save(HERE.parent.parent / "public" / "assets" / "portraits.webp", "WEBP", quality=90, alpha_quality=100, method=5)
