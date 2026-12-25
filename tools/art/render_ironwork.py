"""
The bars that fall across a doorway, and the hatchet a bandit throws: public/assets/ironwork.webp.
Three pictures side by side: a metre of the bars seen from the front, a metre of them seen end on
(for a door in a side wall), and the hatchet. The metres join up without a seam.

    python3 render_ironwork.py
"""
import pathlib

import bpy
from PIL import Image

import kit
import props
from kit import V, box, lathe, material, obj, put, tube
from pack import lift
from render_characters import PX_PER_M

HERE = pathlib.Path(__file__).parent
W, H = 128, 224
FEET = 0.75
TALL = 2.15


def metre(long):
    """One metre of portcullis, drawn `long` metres long."""
    # Pitted and rusted: bare metal would shine like silver along the top.
    dark = material("bar", (0.075, 0.066, 0.060), (0.050, 0.030, 0.019), rough=0.85, metal=0.25, scale=7, bump=0.5, bump_scale=30, ao=0.6)
    worn = material("strap", (0.060, 0.050, 0.044), (0.045, 0.026, 0.017), rough=0.9, metal=0.15, scale=6, bump=0.5, bump_scale=30, ao=0.6)
    parts = []
    for i in range(4):
        x = (-0.375 + i * 0.25) * long
        parts.append(put(box("upright", (0.062, 0.062, TALL - 0.16), dark, bevel=0.012, center=(0, 0, (TALL + 0.16) / 2)), (x, 0, 0)))
        parts.append(put(lathe("spike", [(0.044, 0.18), (0.040, 0.13), (0.001, 0)], dark, seg=4, smooth=False), (x, 0, 0), (0, 0, 45)))
        for z in (0.42, 0.98, 1.54):
            parts.append(put(kit.ellipsoid("rivet", (0.024, 0.024, 0.024), worn), (x, -0.052, z)))
    # A little long, so that there is no gap where two of them meet.
    for z in (0.42, 0.98, 1.54):
        parts.append(box("cross", (1.02 * long, 0.036, 0.085), worn, bevel=0.0, center=(0, -0.036, z)))
    parts.append(box("beam", (1.02 * long, 0.15, 0.13), worn, bevel=0.0, center=(0, 0, TALL)))
    return parts


def hatchet():
    """Lying in the plane of the picture; the game spins it."""
    wood = props.wood("haft") if hasattr(props, "wood") else material("haft", (0.16, 0.09, 0.045), rough=0.7)
    steel = props.iron("edge", 0.24)
    haft = tube("haft", [(0, 0, -0.26), (0.012, 0, 0), (0, 0, 0.2)], 0.02, wood, seg=8)
    pts = [(-0.03, 0.10), (-0.03, 0.20), (0.06, 0.205), (0.17, 0.25), (0.185, 0.14), (0.165, 0.02), (0.07, 0.10)]
    n = len(pts)
    verts = [V(x, -0.016 if x < 0.15 else -0.003, z) for x, z in pts] + [V(x, 0.016 if x < 0.15 else 0.003, z) for x, z in pts]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    return [haft, obj("head", verts, faces, steel, smooth=False)]


if __name__ == "__main__":
    strip = Image.new("RGBA", (W * 3, H), (0, 0, 0, 0))
    # The floor is drawn from straight above and whatever stands on it is not, so what runs away from the eye has to be longer.
    for i, (parts, turn) in enumerate([(metre, 0), (metre, 90), (hatchet, 0)]):
        kit.reset(samples=48)
        kit._mats.clear()
        kit.character_lights()
        stand = bpy.data.objects.new("stand", None)
        bpy.context.scene.collection.objects.link(stand)
        for o in parts(2**0.5 if turn else 1) if parts is metre else parts():
            bpy.context.scene.collection.objects.link(o)
            o.parent = stand
        stand.rotation_euler = (0, 0, turn * 3.14159265 / 180)
        flat = parts is hatchet
        # The feet go three quarters of the way down; the hatchet sits in the middle and is seen square on.
        up = 0 if flat else (FEET - 0.5) * H / PX_PER_M
        kit.camera(W / PX_PER_M, W, H, elev=0 if flat else kit.ELEV, target=(0, 0, 0))
        cam = bpy.context.scene.camera
        cam.data.shift_y = up / cam.data.ortho_scale
        tmp = HERE / "out" / "_ironwork.png"
        kit.render(tmp)
        strip.paste(lift(Image.open(tmp).convert("RGBA"), 0.84), (i * W, 0))
    strip.save(HERE.parent.parent / "public" / "assets" / "ironwork.webp", "WEBP", quality=92, alpha_quality=100, method=5)
