"""
A picture of everything that can be held: public/assets/arms.webp, seven to a row
in the order of BASES in src/sim/data/arms.ts, and after them the paladin's own heater.
The menus and the floor share it.

    python3 render_arms.py
"""
import math
import pathlib

import bpy
from mathutils import Matrix, Vector
from PIL import Image

import arms
import kit
from pack import lift

HERE = pathlib.Path(__file__).parent
CELL, COLS, ROWS = 128, 7, 4
OVER = 2                 # rendered this much larger, then reduced
FILL = 0.88              # of the cell, on its longer side


class Bench:
    """Stands in for a rig: whatever is added is simply collected."""

    def __init__(self, name):
        self.at = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(self.at)
        self.parts = []

    def add(self, _bone, *objects):
        for o in objects:
            bpy.context.scene.collection.objects.link(o)
            o.parent = self.at
            self.parts.append(o)

    def place(self, col, row, turn):
        """Turned, made to fill its cell, and put in the middle of it."""
        r = turn.to_4x4()
        pts = [r @ (o.matrix_basis @ v.co) for o in self.parts for v in o.data.vertices]
        lo = Vector((min(p.x for p in pts), 0, min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), 0, max(p.z for p in pts)))
        k = FILL / max(hi.x - lo.x, hi.z - lo.z)
        mid = (lo + hi) / 2
        cell = Vector((col - COLS / 2 + 0.5, 0, ROWS / 2 - row - 0.5))
        self.at.matrix_basis = Matrix.Translation(cell - mid * k) @ Matrix.Scale(k, 4) @ r


def turned(yaw=0, lean=0, tip=0):
    """Degrees. lean is in the plane of the picture, clockwise."""
    return Matrix.Rotation(math.radians(lean), 3, "Y") @ Matrix.Rotation(math.radians(tip), 3, "X") @ Matrix.Rotation(math.radians(yaw), 3, "Z")


ACROSS = dict(yaw=12, lean=42)        # weapons lie corner to corner
FACE = dict(yaw=-90 + 24, lean=0, tip=6)   # shields look a little past you


TURNS = {
    "charm": dict(lean=8), "deathshead": dict(yaw=-90 + 20, lean=8), "grimoire": dict(yaw=16, lean=-8, tip=8), "soullantern": dict(yaw=10, lean=10), "tome": dict(yaw=16, lean=-8, tip=8), "censer": dict(yaw=10, lean=10),
    **{shield: FACE for shield in ("buckler", "heater", "tower", "crossed")},
    **{q: dict(yaw=-14, lean=20) for q in ("lightquiver", "quiver", "bodkins")},
}


if __name__ == "__main__":
    kit.reset(samples=64)
    kit._mats.clear()
    kit.character_lights()
    kit.sun((0.15, 1.0, -0.35), 1.6, angle=20)       # from beside the eye: there is no floor here to bounce light back up
    for i, base in enumerate([*arms.BUILD, "crossed"]):
        bench = Bench(base)
        if base == "crossed":
            arms.crossed(bench, arms.Stuff())
        else:
            arms.build(base, bench)
        bench.place(i % COLS, i // COLS, turned(**TURNS.get(base, ACROSS)))
    kit.camera(COLS, CELL * COLS * OVER, CELL * ROWS * OVER, elev=0)
    out = HERE / "out" / "_arms.png"
    out.parent.mkdir(exist_ok=True)
    kit.render(out)
    im = Image.open(out).convert("RGBA").resize((CELL * COLS, CELL * ROWS), Image.LANCZOS)
    lift(im, 0.86).save(HERE.parent.parent / "public" / "assets" / "arms.webp", "WEBP", quality=92, alpha_quality=100, method=5)
