"""
One still of each class for the title screen: public/assets/portraits.webp, side by side in the order of CLASSES.

    python3 render_portraits.py
"""
import math
import pathlib

import bpy
from PIL import Image

import animations
import characters
import kit
from pack import lift

HERE = pathlib.Path(__file__).parent
CLASSES = ("knight", "paladin", "mage", "archer")
W, H = 200, 260
PX_PER_M = 118

if __name__ == "__main__":
    strip = Image.new("RGBA", (W * len(CLASSES), H), (0, 0, 0, 0))
    for i, name in enumerate(CLASSES):
        kit.reset(samples=48)
        kit._mats.clear()
        kit.character_lights()
        rig = characters.CAST[name]()
        rig.pose(**animations.CLIPS[name]()["idle"][0])
        kit.exclude(rig.col)
        e = bpy.data.objects.new("model", None)
        e.instance_type = "COLLECTION"
        e.instance_collection = rig.col
        e.rotation_euler = (0, 0, math.radians(-62))
        bpy.context.scene.collection.objects.link(e)
        # Lower than the game's own camera, to see a face.
        kit.camera(W * 2 / (PX_PER_M * 2), W * 2, H * 2, elev=math.radians(20), target=(0, 0, 1.02))
        tmp = HERE / "out" / "_portrait.png"
        kit.render(tmp)
        strip.paste(lift(Image.open(tmp).convert("RGBA").resize((W, H), Image.LANCZOS), 0.84), (i * W, 0))
    strip.save(HERE.parent.parent / "public" / "assets" / "portraits.webp", "WEBP", quality=90, alpha_quality=100, method=5)
