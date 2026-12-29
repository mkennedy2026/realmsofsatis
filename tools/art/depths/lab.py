"""Look-dev stage shared by every sample: same floor, same lamps, same lens."""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import kit  # noqa: E402

OUT = HERE.parent / "out" / "depths"
OUT.mkdir(parents=True, exist_ok=True)


def gpu():
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "OPTIX"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "OPTIX"
    bpy.context.scene.cycles.device = "GPU"


def start(samples=96, exposure=0.0):
    s = kit.reset(samples=samples, transparent=False, exposure=exposure)
    kit._mats.clear()
    gpu()
    s.cycles.max_bounces = 6
    s.cycles.diffuse_bounces = 3
    s.cycles.glossy_bounces = 4
    s.cycles.adaptive_threshold = 0.015
    s.cycles.denoiser = "OPENIMAGEDENOISE"
    s.cycles.sample_clamp_indirect = 6
    s.render.use_persistent_data = False
    return s


def area(loc, at, size, power, color):
    d = bpy.data.lights.new("area", "AREA")
    d.shape, d.size, d.energy, d.color = "DISK", size, power, color
    o = bpy.data.objects.new("area", d)
    o.location = loc
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = (Vector(at) - Vector(loc)).to_track_quat("-Z", "Y")
    bpy.context.scene.collection.objects.link(o)
    return o


def stage(floor=True, scale=1.0):
    """The subject faces -Y (the lens). Key from its right, cold rim behind, forge light low on its left."""
    kit.world(top=0.34, horizon=0.16, ground=0.03, strength=0.42, tint=(0.80, 0.92, 1.10))
    k = scale
    area((-2.6 * k, -3.6 * k, 3.7 * k), (0, 0, 1.1 * k), 1.5 * k, 330 * k * k, (1.0, 0.90, 0.79))     # key
    area((2.5 * k, 2.6 * k, 3.1 * k), (0, 0, 1.2 * k), 1.1 * k, 420 * k * k, (0.60, 0.77, 1.0))       # rim
    area((-2.9 * k, 2.3 * k, 2.2 * k), (0, 0, 1.1 * k), 0.9 * k, 210 * k * k, (1.0, 0.56, 0.27))      # rim, warm
    area((3.0 * k, -2.4 * k, 0.7 * k), (0, 0, 0.9 * k), 1.0 * k, 62 * k * k, (1.0, 0.43, 0.16))       # forge glow
    if floor:
        flagstones()
    # the lens sees the dark beyond the lamps, not the sky that lights the steel
    nt = bpy.context.scene.world.node_tree
    out = next(n for n in nt.nodes if n.type == "OUTPUT_WORLD")
    sky = out.inputs[0].links[0].from_socket
    lp, mx, bg = nt.nodes.new("ShaderNodeLightPath"), nt.nodes.new("ShaderNodeMixShader"), nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.0042, 0.0044, 0.0052, 1)
    nt.links.new(lp.outputs["Is Camera Ray"], mx.inputs[0])
    nt.links.new(sky, mx.inputs[1])
    nt.links.new(bg.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs[0])


def flagstones():
    m = bpy.data.materials.new("floor")
    m.use_nodes = True
    nt = m.node_tree
    N, L = nt.nodes.new, nt.links.new
    b = nt.nodes["Principled BSDF"]
    tc = N("ShaderNodeNewGeometry")
    wob = N("ShaderNodeTexNoise"); wob.inputs["Scale"].default_value = 3.0; wob.inputs["Detail"].default_value = 5
    L(tc.outputs["Position"], wob.inputs["Vector"])
    add = N("ShaderNodeVectorMath"); add.operation = "MULTIPLY_ADD"
    L(wob.outputs["Color"], add.inputs[0]); add.inputs[1].default_value = (0.05, 0.05, 0); L(tc.outputs["Position"], add.inputs[2])
    br = N("ShaderNodeTexBrick")
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Mortar Size"].default_value = 0.016
    br.inputs["Mortar Smooth"].default_value = 0.6
    br.inputs["Brick Width"].default_value = 0.78
    br.inputs["Row Height"].default_value = 0.52
    br.inputs["Color1"].default_value = (0.036, 0.033, 0.031, 1)
    br.inputs["Color2"].default_value = (0.022, 0.021, 0.021, 1)
    br.inputs["Mortar"].default_value = (0.007, 0.006, 0.006, 1)
    L(add.outputs[0], br.inputs["Vector"])
    n = N("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 9; n.inputs["Detail"].default_value = 9; n.inputs["Roughness"].default_value = 0.65
    L(tc.outputs["Position"], n.inputs["Vector"])
    mix = N("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"; mix.inputs["Factor"].default_value = 0.9
    ramp = N("ShaderNodeValToRGB"); ramp.color_ramp.elements[0].position = 0.3; ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[0].color = (0.35, 0.33, 0.32, 1); ramp.color_ramp.elements[1].color = (1.5, 1.45, 1.4, 1)
    L(n.outputs["Fac"], ramp.inputs["Fac"]); L(br.outputs["Color"], mix.inputs["A"]); L(ramp.outputs["Color"], mix.inputs["B"])
    L(mix.outputs["Result"], b.inputs["Base Color"])
    rr = N("ShaderNodeMapRange"); rr.inputs["To Min"].default_value = 0.42; rr.inputs["To Max"].default_value = 0.95
    L(n.outputs["Fac"], rr.inputs["Value"]); L(rr.outputs[0], b.inputs["Roughness"])
    h = N("ShaderNodeMath"); h.operation = "MULTIPLY_ADD"
    L(n.outputs["Fac"], h.inputs[0]); h.inputs[1].default_value = 0.35
    inv = N("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1; L(br.outputs["Fac"], inv.inputs[1])
    L(inv.outputs[0], h.inputs[2])
    bp = N("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.8; bp.inputs["Distance"].default_value = 0.025
    L(h.outputs[0], bp.inputs["Height"]); L(bp.outputs[0], b.inputs["Normal"])
    # falls away into the dark
    ln = N("ShaderNodeVectorMath"); ln.operation = "LENGTH"; L(tc.outputs["Position"], ln.inputs[0])
    fr = N("ShaderNodeMapRange"); fr.interpolation_type = "SMOOTHSTEP"; fr.inputs["From Min"].default_value = 1.4; fr.inputs["From Max"].default_value = 5.5
    L(ln.outputs["Value"], fr.inputs["Value"])
    em = N("ShaderNodeEmission"); em.inputs["Color"].default_value = (0.0042, 0.0044, 0.0052, 1)
    ms = N("ShaderNodeMixShader"); L(fr.outputs[0], ms.inputs[0]); L(b.outputs[0], ms.inputs[1]); L(em.outputs[0], ms.inputs[2])
    L(ms.outputs[0], nt.nodes["Material Output"].inputs[0])
    s = 30
    o = kit.obj("floor", [(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [(0, 1, 2, 3)], m, smooth=False)
    bpy.context.scene.collection.objects.link(o)


def lens(target, dist, elev=10, azim=0, focal=85, res=(1100, 1400), ortho=None):
    s = bpy.context.scene
    c = bpy.data.cameras.new("cam")
    o = bpy.data.objects.new("cam", c)
    s.collection.objects.link(o)
    e, a = math.radians(elev), math.radians(azim)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    o.location = Vector(target) + d * dist
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = (-d).to_track_quat("-Z", "Y")
    c.lens, c.clip_end = focal, 200
    if ortho:
        c.type, c.ortho_scale = "ORTHO", ortho
    s.camera = o
    s.render.resolution_x, s.render.resolution_y = res
    return o


def shoot(name, bloom=0.55):
    if name.endswith("_draft"):              # every draft keeps its own number
        name += str(len(list(OUT.glob(name + "*"))))
    p = OUT / f"{name}.png"
    kit.render(p)
    if bloom:
        im = Image.open(p).convert("RGB")
        a = np.asarray(im, "f4") / 255
        # only what is hot spills: red-heavy and bright
        hot = np.clip((a[..., 0] - 0.62) / 0.38, 0, 1) * np.clip((a[..., 0] - a[..., 2]) / 0.35, 0, 1)
        src = Image.fromarray((a * hot[..., None] * 255).astype("u1"))
        k = im.height / 1400
        glow = sum(np.asarray(src.filter(ImageFilter.GaussianBlur(r * k)), "f4") / 255 * w for r, w in ((6, .35), (22, .5), (70, .7)))
        a = 1 - (1 - a) * (1 - np.clip(glow * bloom, 0, 1))
        Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype("u1")).save(p)
    print("wrote", p, flush=True)
    return p


def face_lens(rig, yaw=0):
    """Figures are built facing +X; turn the whole collection towards the lens."""
    e = bpy.data.objects.new("model", None)
    e.instance_type = "COLLECTION"
    e.instance_collection = rig.col
    e.rotation_euler = (0, 0, math.radians(-90 + yaw))
    bpy.context.scene.collection.objects.link(e)
    kit.exclude(rig.col)
    return e


def tris(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    n = 0
    for o in objs:
        if o.type == "MESH":
            me = o.evaluated_get(dg).to_mesh()
            me.calc_loop_triangles()
            n += len(me.loop_triangles)
    return n
