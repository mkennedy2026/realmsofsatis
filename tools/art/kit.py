"""
Shared Blender helpers for Realms of Satis's pre-rendered art.

Everything is built from code (no .blend files): small mesh builders, a set of
weathered medieval materials, a light rig, a two-bone IK rig and a renderer that
lays out 16 facings of a character in a single image.

Conventions
  * metres, Z up, characters face +X, their left hand is +Y
  * the camera is orthographic, looks north and down at ELEV degrees
"""
import math
import random

import bpy
from mathutils import Matrix, Vector

ELEV = math.radians(45)           # camera elevation above the horizon
UP = Vector((0, 0, 1))
FWD = Vector((1, 0, 0))


def V(*a):
    return Vector(a)


# --------------------------------------------------------------------------
# Scene
# --------------------------------------------------------------------------
def reset(samples=32, transparent=True, exposure=0.0, look="AgX - Medium High Contrast"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.03
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 4
    s.cycles.diffuse_bounces = 2
    s.cycles.glossy_bounces = 3
    s.cycles.transparent_max_bounces = 8
    s.cycles.caustics_reflective = False
    s.cycles.caustics_refractive = False
    s.render.film_transparent = transparent
    s.render.use_persistent_data = True
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = look
    s.view_settings.exposure = exposure
    return s


def world(top=0.9, horizon=0.35, ground=0.06, strength=0.7, tint=(1.0, 1.0, 1.0)):
    """A soft vertical gradient: gives steel something to reflect."""
    w = bpy.data.worlds.new("sky")
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    mapr = nt.nodes.new("ShaderNodeMapRange")
    mapr.inputs["From Min"].default_value = 1.0     # incoming vector points back at the camera
    mapr.inputs["From Max"].default_value = -1.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.elements[0].position = 0.0
    cr.elements[0].color = (*[ground * c for c in tint], 1)
    cr.elements[1].position = 1.0
    cr.elements[1].color = (*[top * c for c in tint], 1)
    mid = cr.elements.new(0.5)
    mid.color = (*[horizon * c for c in tint], 1)
    nt.links.new(geo.outputs["Incoming"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], mapr.inputs["Value"])
    nt.links.new(mapr.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs[0], out.inputs[0])


def sun(direction, strength, angle=8, color=(1, 1, 1)):
    """direction: the way the light travels."""
    d = bpy.data.lights.new("sun", "SUN")
    d.energy = strength
    d.angle = math.radians(angle)
    d.color = color
    o = bpy.data.objects.new("sun", d)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector(direction).normalized().to_track_quat("-Z", "Y")
    bpy.context.scene.collection.objects.link(o)
    return o


def camera(width_m, res_x, res_y, elev=ELEV, target=(0, 0, 0)):
    s = bpy.context.scene
    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    cam.ortho_scale = width_m * max(1.0, res_y / res_x)
    cam.clip_end = 400
    o = bpy.data.objects.new("cam", cam)
    s.collection.objects.link(o)
    o.rotation_euler = (math.pi / 2 - elev, 0, 0)
    back = Vector((0, -math.cos(elev), math.sin(elev)))
    o.location = Vector(target) + back * 100
    s.camera = o
    s.render.resolution_x = res_x
    s.render.resolution_y = res_y
    return o


def render(path):
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


# --------------------------------------------------------------------------
# Materials
# --------------------------------------------------------------------------
_mats = {}


def _nodes(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    return m, nt, nt.nodes["Principled BSDF"]


def material(name, color, color2=None, rough=0.6, rough2=None, metal=0.0, scale=6.0, detail=6.0,
             bump=0.15, bump_scale=None, ao=0.7, ao_dist=0.08, wear=None, wear_amt=0.0, sheen=0.0,
             emission=None, emission_strength=0.0, contrast=0.5, coords="Object", stretch=(1, 1, 1)):
    """
    One general weathered surface: two colours mixed by noise, crevices darkened by
    ambient occlusion and (optionally) bright worn edges.
    """
    key = name
    if key in _mats and _mats[key].name in bpy.data.materials:
        return _mats[key]
    m, nt, bsdf = _nodes(name)
    L = nt.links.new
    N = nt.nodes.new
    color2 = color2 or tuple(c * 0.55 for c in color)
    rough2 = rough if rough2 is None else rough2

    tc = N("ShaderNodeTexCoord")
    mp = N("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = stretch
    L(tc.outputs[coords], mp.inputs["Vector"])

    n1 = N("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = scale
    n1.inputs["Detail"].default_value = detail
    n1.inputs["Roughness"].default_value = 0.62
    L(mp.outputs[0], n1.inputs["Vector"])
    ramp = N("ShaderNodeValToRGB")
    half = 0.5 * (1.0 - contrast) * 0.6 + 0.04
    ramp.color_ramp.elements[0].position = 0.5 - half
    ramp.color_ramp.elements[1].position = 0.5 + half
    ramp.color_ramp.elements[0].color = (*color2, 1)
    ramp.color_ramp.elements[1].color = (*color, 1)
    L(n1.outputs["Fac"], ramp.inputs["Fac"])
    col = ramp.outputs["Color"]

    if wear is not None and wear_amt > 0:
        geo = N("ShaderNodeNewGeometry")
        wr = N("ShaderNodeValToRGB")
        wr.color_ramp.elements[0].position = 0.51
        wr.color_ramp.elements[1].position = 0.58
        L(geo.outputs["Pointiness"], wr.inputs["Fac"])
        mulw = N("ShaderNodeMath")
        mulw.operation = "MULTIPLY"
        mulw.inputs[1].default_value = wear_amt
        L(wr.outputs["Color"], mulw.inputs[0])
        mixw = N("ShaderNodeMix")
        mixw.data_type = "RGBA"
        L(mulw.outputs[0], mixw.inputs["Factor"])
        L(col, mixw.inputs["A"])
        mixw.inputs["B"].default_value = (*wear, 1)
        col = mixw.outputs["Result"]

    if ao > 0:
        a = N("ShaderNodeAmbientOcclusion")
        a.samples = 6
        a.inputs["Distance"].default_value = ao_dist
        pw = N("ShaderNodeMath")
        pw.operation = "POWER"
        pw.inputs[1].default_value = 1.6
        L(a.outputs["AO"], pw.inputs[0])
        mr = N("ShaderNodeMapRange")
        mr.inputs["To Min"].default_value = 1.0 - ao
        L(pw.outputs[0], mr.inputs["Value"])
        mixa = N("ShaderNodeMix")
        mixa.data_type = "RGBA"
        mixa.blend_type = "MULTIPLY"
        mixa.inputs["Factor"].default_value = 1.0
        L(col, mixa.inputs["A"])
        L(mr.outputs[0], mixa.inputs["B"])
        col = mixa.outputs["Result"]

    L(col, bsdf.inputs["Base Color"])

    rr = N("ShaderNodeMapRange")
    rr.inputs["To Min"].default_value = rough2
    rr.inputs["To Max"].default_value = rough
    L(n1.outputs["Fac"], rr.inputs["Value"])
    L(rr.outputs[0], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = metal
    if sheen:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    if bump > 0:
        n2 = N("ShaderNodeTexNoise")
        n2.inputs["Scale"].default_value = bump_scale or scale * 3
        n2.inputs["Detail"].default_value = 4
        L(mp.outputs[0], n2.inputs["Vector"])
        b = N("ShaderNodeBump")
        b.inputs["Strength"].default_value = bump
        b.inputs["Distance"].default_value = 0.02
        L(n2.outputs["Fac"], b.inputs["Height"])
        L(b.outputs[0], bsdf.inputs["Normal"])
    _mats[key] = m
    return m


def mail(name="mail", color=(0.20, 0.20, 0.215), scale=62):
    """Riveted mail: dark steel broken up by a fine cellular bump."""
    m, nt, bsdf = _nodes(name)
    L, N = nt.links.new, nt.nodes.new
    tc = N("ShaderNodeTexCoord")
    v = N("ShaderNodeTexVoronoi")
    v.inputs["Scale"].default_value = scale
    L(tc.outputs["Object"], v.inputs["Vector"])
    ramp = N("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.15
    ramp.color_ramp.elements[1].position = 0.6
    ramp.color_ramp.elements[0].color = (*[c * 1.7 for c in color], 1)
    ramp.color_ramp.elements[1].color = (*[c * 0.25 for c in color], 1)
    L(v.outputs["Distance"], ramp.inputs["Fac"])
    a = N("ShaderNodeAmbientOcclusion")
    a.samples = 6
    a.inputs["Distance"].default_value = 0.08
    mix = N("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 0.85
    L(ramp.outputs[0], mix.inputs["A"])
    L(a.outputs["Color"], mix.inputs["B"])
    L(mix.outputs["Result"], bsdf.inputs["Base Color"])
    b = N("ShaderNodeBump")
    b.invert = True
    b.inputs["Strength"].default_value = 0.7
    b.inputs["Distance"].default_value = 0.01
    L(v.outputs["Distance"], b.inputs["Height"])
    L(b.outputs[0], bsdf.inputs["Normal"])
    bsdf.inputs["Metallic"].default_value = 0.85
    bsdf.inputs["Roughness"].default_value = 0.42
    return m


def flat(name, color, rough=0.9):
    m, nt, bsdf = _nodes(name)
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Specular IOR Level"].default_value = 0.1
    return m


# --------------------------------------------------------------------------
# Meshes.  Every builder returns an object that is not yet linked anywhere.
# --------------------------------------------------------------------------
def obj(name, verts, faces, mats, smooth=True, face_mats=None, subsurf=0, solidify=0.0, bevel=0.0,
        bevel_seg=2, displace=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    mats = mats if isinstance(mats, (list, tuple)) else [mats]
    for m in mats:
        me.materials.append(m)
    if face_mats:
        for p, i in zip(me.polygons, face_mats):
            p.material_index = i
    for p in me.polygons:
        p.use_smooth = smooth
    me.update()
    o = bpy.data.objects.new(name, me)
    if solidify:
        mod = o.modifiers.new("solid", "SOLIDIFY")
        mod.thickness = solidify
        mod.offset = 0
    if bevel:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = bevel_seg
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(35)
    if subsurf:
        mod = o.modifiers.new("sub", "SUBSURF")
        mod.levels = subsurf
        mod.render_levels = subsurf
    return o


def lathe(name, profile, mat, seg=20, sx=1.0, sy=1.0, smooth=True, cap=True, arc=(0, 360), solidify=0.0,
          subsurf=0, bend=None):
    """Revolve (radius, z) pairs round Z.  sx / sy squash the section."""
    a0, a1 = math.radians(arc[0]), math.radians(arc[1])
    full = abs((a1 - a0) - math.tau) < 1e-6
    cols = seg if full else seg + 1
    verts, faces = [], []
    for r, z in profile:
        for i in range(cols):
            a = a0 + (a1 - a0) * i / seg
            p = Vector((math.cos(a) * r * sx, math.sin(a) * r * sy, z))
            verts.append(bend(p) if bend else p)
    for j in range(len(profile) - 1):
        for i in range(seg):
            k = (i + 1) % cols if full else i + 1
            faces.append((j * cols + i, j * cols + k, (j + 1) * cols + k, (j + 1) * cols + i))
    if cap and full:
        if profile[0][0] > 1e-4:
            faces.append(tuple(reversed(range(cols))))
        if profile[-1][0] > 1e-4:
            n = (len(profile) - 1) * cols
            faces.append(tuple(range(n, n + cols)))
    return obj(name, verts, faces, mat, smooth=smooth, solidify=solidify, subsurf=subsurf)


def ellipsoid(name, r, mat, seg=20, rings=12, zmin=-1.0, zmax=1.0, solidify=0.0):
    prof = []
    a0, a1 = math.asin(max(-1, zmin)), math.asin(min(1, zmax))
    for i in range(rings + 1):
        a = a0 + (a1 - a0) * i / rings
        prof.append((max(math.cos(a), 1e-5), math.sin(a) * r[2]))
    return lathe(name, prof, mat, seg=seg, sx=r[0], sy=r[1], cap=False, solidify=solidify)


def capsule(name, r0, r1, length, mat, seg=14, sx=1.0, sy=1.0, bulge=0.0):
    """Limb segment along +Z from the origin, with rounded ends."""
    prof = []
    for i in range(5):
        a = -math.pi / 2 + i / 4 * math.pi / 2
        prof.append((max(math.cos(a) * r0, 1e-5), math.sin(a) * r0 * 0.8))
    for i in range(1, 5):
        t = i / 5
        prof.append((r0 + (r1 - r0) * t + math.sin(t * math.pi) * bulge, length * t))
    for i in range(5):
        a = i / 4 * math.pi / 2
        prof.append((max(math.cos(a) * r1, 1e-5), length + math.sin(a) * r1 * 0.8))
    return lathe(name, prof, mat, seg=seg, sx=sx, sy=sy, cap=False)


def box(name, size, mat, bevel=0.01, bevel_seg=2, center=(0, 0, 0), smooth=False):
    x, y, z = (s / 2 for s in size)
    cx, cy, cz = center
    v = [(cx + sx * x, cy + sy * y, cz + sz * z) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
    f = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return obj(name, v, f, mat, smooth=smooth, bevel=bevel, bevel_seg=bevel_seg)


def sheet(name, nu, nv, fn, mats, mat_fn=None, solidify=0.0, smooth=True, subsurf=0):
    """A grid surface: fn(u, v) -> Vector with u, v in 0..1."""
    verts = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    faces, fm = [], []
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
            fm.append(mat_fn((i + 0.5) / nu, (j + 0.5) / nv) if mat_fn else 0)
    return obj(name, verts, faces, mats, smooth=smooth, face_mats=fm, solidify=solidify, subsurf=subsurf)


def tube(name, pts, r, mat, seg=7, r_end=None, closed=False):
    """A round rod following a polyline.  r may be a number or one radius per point."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    rad = r if isinstance(r, (list, tuple)) else [r + ((r_end if r_end is not None else r) - r) * i / max(n - 1, 1)
                                                  for i in range(n)]
    verts, faces = [], []
    ref = None
    for i, p in enumerate(pts):
        t = (pts[(i + 1) % n] - pts[i - 1]) if closed else (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)])
        t = t.normalized() if t.length > 1e-9 else Vector((0, 0, 1))
        if ref is None:
            ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        a = (ref - t * ref.dot(t)).normalized()
        b = t.cross(a)
        ref = a
        for k in range(seg):
            th = math.tau * k / seg
            verts.append(p + (a * math.cos(th) + b * math.sin(th)) * rad[i])
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(seg):
            k2 = (k + 1) % seg
            faces.append((i * seg + k, i * seg + k2, j * seg + k2, j * seg + k))
    if not closed:
        faces.append(tuple(reversed(range(seg))))
        faces.append(tuple(range((n - 1) * seg, n * seg)))
    return obj(name, verts, faces, mat)


def put(o, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """Local placement (euler degrees)."""
    o.location = loc
    o.rotation_euler = tuple(math.radians(r) for r in rot)
    o.scale = scale if isinstance(scale, (tuple, list)) else (scale,) * 3
    return o


# --------------------------------------------------------------------------
# Rig
# --------------------------------------------------------------------------
def basis(origin, z_dir, x_hint):
    z = Vector(z_dir).normalized()
    x = Vector(x_hint) - z * Vector(x_hint).dot(z)
    if x.length < 1e-5:
        x = Vector((1, 0, 0)) - z * z.x
    x.normalize()
    y = z.cross(x)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = origin
    return m


def euler(yaw=0, pitch=0, roll=0):
    """Degrees. yaw turns left, pitch leans forward, roll leans right."""
    return (Matrix.Rotation(math.radians(yaw), 4, "Z")
            @ Matrix.Rotation(math.radians(pitch), 4, "Y")
            @ Matrix.Rotation(math.radians(roll), 4, "X"))


def ik(a, target, l1, l2, pole):
    d = target - a
    dist = max(min(d.length, (l1 + l2) * 0.999), abs(l1 - l2) * 1.01)
    n = d.normalized() if d.length > 1e-6 else Vector((0, 0, -1))
    x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(l1 * l1 - x * x, 0.0))
    p = Vector(pole)
    p = p - n * p.dot(n)
    p = p.normalized() if p.length > 1e-6 else Vector((1, 0, 0))
    return a + n * x + p * h, a + n * dist


def aim(yaw, pitch):
    """Unit vector: yaw from +X towards +Y, pitch up from the horizon (degrees)."""
    y, p = math.radians(yaw), math.radians(pitch)
    return Vector((math.cos(y) * math.cos(p), math.sin(y) * math.cos(p), math.sin(p)))


def lerp_pose(a, b, t):
    out = dict(a)
    for k, vb in b.items():
        va = a.get(k, vb)
        if isinstance(vb, (int, float)):
            out[k] = va + (vb - va) * t
        elif isinstance(vb, (tuple, list, Vector)):
            out[k] = tuple(x + (y - x) * t for x, y in zip(va, vb))
        else:
            out[k] = vb if t >= 0.5 else va
    return out


def track(keys, t):
    """keys: [(time, pose)], smoothstep between neighbours."""
    if t <= keys[0][0]:
        return dict(keys[0][1])
    for (t0, p0), (t1, p1) in zip(keys, keys[1:]):
        if t <= t1:
            u = (t - t0) / max(t1 - t0, 1e-6)
            u = u * u * (3 - 2 * u)
            return lerp_pose(p0, p1, u)
    return dict(keys[-1][1])


class Rig:
    """
    Rigid-part humanoid.  Subclasses attach meshes to bones with `add`; `pose`
    solves the limbs and moves the bones.
    """
    hip_h = 0.93
    hip_w = 0.10
    thigh = 0.45
    shin = 0.43
    ankle = 0.08
    spine = 0.30      # pelvis origin to chest origin
    shoulder = (0.0, 0.215, 0.17)
    neck = (0.02, 0.0, 0.25)
    upper = 0.29
    fore = 0.26

    def __init__(self, name):
        self.name = name
        self.col = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(self.col)
        self.bones = {}
        self.dynamic = []        # callables run after each pose (cloth)
        for b in ("root", "pelvis", "chest", "head", "thighL", "thighR", "shinL", "shinR", "footL", "footR",
                  "upperL", "upperR", "foreL", "foreR", "handL", "handR", "weapon", "off", "kneeL", "kneeR",
                  "elbowL", "elbowR"):
            e = bpy.data.objects.new(f"{name}.{b}", None)
            self.col.objects.link(e)
            self.bones[b] = e
        self.M = {}

    def add(self, bone, *objects):
        for o in objects:
            self.col.objects.link(o)
            o.parent = self.bones[bone]
        return objects[0]

    def set(self, bone, m):
        self.M[bone] = m
        self.bones[bone].matrix_basis = m

    base = dict(
        root=(0, 0, 0), root_yaw=0, root_pitch=0, root_roll=0,
        drop=0.03, sway=0.0, shift=0.0,
        pelvis_yaw=0, pelvis_pitch=0, pelvis_roll=0,
        chest_yaw=0, chest_pitch=6, chest_roll=0,
        head_yaw=0, head_pitch=-9, head_roll=0,
        footL=(0.02, 0.13, 0.0), footR=(-0.02, -0.13, 0.0), toeL=0, toeR=0,
        splayL=14, splayR=-14,
        handL=(0.28, 0.22, -0.06), handR=(0.28, -0.26, -0.10),
        elbowL=(-0.35, 0.7, -0.7), elbowR=(-0.35, -0.7, -0.7),
        weapon_yaw=10, weapon_pitch=20, weapon_roll=0,
        off_yaw=20, off_pitch=0, off_roll=0,
        two_handed=0.0, grip2=0.22,
    )

    def pose(self, **p):
        q = dict(self.base)
        q.update(p)
        root = Matrix.Translation(q["root"]) @ euler(q["root_yaw"], q["root_pitch"], q["root_roll"])
        self.set("root", root)
        pel = root @ Matrix.Translation((q["shift"], q["sway"], self.hip_h - q["drop"])) @ euler(
            q["pelvis_yaw"], q["pelvis_pitch"], q["pelvis_roll"])
        self.set("pelvis", pel)
        chest = pel @ Matrix.Translation((0, 0, self.spine)) @ euler(q["chest_yaw"], q["chest_pitch"], q["chest_roll"])
        self.set("chest", chest)
        head = chest @ Matrix.Translation(self.neck) @ euler(q["head_yaw"], q["head_pitch"], q["head_roll"])
        self.set("head", head)
        r3 = root.to_3x3()

        for side, s in (("L", 1), ("R", -1)):
            hip = pel @ Vector((0, s * self.hip_w, -0.02))
            fx, fy, fz = q["foot" + side]
            ank = root @ Vector((fx, fy, fz + self.ankle))
            splay = q["splay" + side]
            toe = r3 @ (euler(splay, q["toe" + side]).to_3x3() @ FWD)
            pole = r3 @ (euler(splay * 0.8).to_3x3() @ Vector((1, 0, 0.15)))
            knee, ank2 = ik(hip, ank, self.thigh, self.shin, pole)
            self.set("thigh" + side, basis(hip, knee - hip, pole))
            self.set("shin" + side, basis(knee, ank2 - knee, pole))
            self.set("knee" + side, basis(knee, (hip - ank2), pole))
            self.set("foot" + side, basis(ank2, r3 @ UP if abs(q["toe" + side]) < 1 else
                                          (r3 @ (euler(splay, q["toe" + side]).to_3x3() @ UP)), toe))

        # Weapon first, so that a two-handed grip can place the off hand on it.
        wd = r3 @ aim(q["weapon_yaw"], q["weapon_pitch"])
        side_hint = r3 @ aim(q["weapon_yaw"] + 90, 0)
        roll = Matrix.Rotation(math.radians(q["weapon_roll"]), 3, wd)
        hr = chest @ Vector(q["handR"])
        wm = basis(hr, wd, roll @ side_hint)

        hl = chest @ Vector(q["handL"])
        if q["two_handed"] > 0:
            hl = hl.lerp(hr - wd * q["grip2"], q["two_handed"])
        for side, s, target in (("R", -1, hr), ("L", 1, hl)):
            sh = chest @ Vector((self.shoulder[0], s * self.shoulder[1], self.shoulder[2]))
            pole = chest.to_3x3() @ Vector(q["elbow" + side])
            elb, wr = ik(sh, target, self.upper, self.fore, pole)
            out = chest.to_3x3() @ Vector((0, s, 0.2))
            self.set("upper" + side, basis(sh, elb - sh, out))
            self.set("fore" + side, basis(elb, wr - elb, out))
            self.set("elbow" + side, basis(elb, (sh - wr), out))
            self.set("hand" + side, basis(wr, wr - elb, out))
            if side == "R":
                wm.translation = wr
        self.set("weapon", wm)
        off = r3 @ (euler(q["off_yaw"], q["off_pitch"], q["off_roll"]).to_3x3())
        mo = off.to_4x4()
        mo.translation = self.M["handL"].translation
        self.set("off", mo)
        self.q = q
        for fn in self.dynamic:
            fn(self, q)
        return self


def set_verts(o, pts):
    me = o.data
    flat_pts = [c for p in pts for c in p]
    me.vertices.foreach_set("co", flat_pts)
    me.update()


# --------------------------------------------------------------------------
# Turntable: every facing of the current pose in one image
# --------------------------------------------------------------------------
def screen_yaw(k, n):
    """Model yaw whose *projected* heading is k/n of a clockwise screen turn."""
    a = math.tau * k / n
    return math.atan2(-math.sin(a) / math.sin(ELEV), math.cos(a))


def exclude(col):
    def walk(lc):
        if lc.collection == col:
            lc.exclude = True
            return True
        return any(walk(c) for c in lc.children)
    walk(bpy.context.view_layer.layer_collection)


class Turntable:
    """n instances of a collection on a cols x rows grid facing n headings."""

    def __init__(self, col, n, cell_px, px_per_m, foot, cols=4, scale=1.0):
        self.n, self.cols, self.rows = n, cols, math.ceil(n / cols)
        self.cell = cell_px
        cm = cell_px / px_per_m
        right, up = Vector((1, 0, 0)), Vector((0, math.sin(ELEV), math.cos(ELEV)))
        camera(cm * self.cols, cell_px * self.cols, cell_px * self.rows)
        fx, fy = foot            # where the feet sit inside the cell, 0..1 from the top-left
        for k in range(n):
            cx, cy = k % cols, k // cols
            e = bpy.data.objects.new(f"dir{k}", None)
            e.instance_type = "COLLECTION"
            e.instance_collection = col
            x = (cx + fx - self.cols / 2) * cm
            y = (self.rows / 2 - (cy + fy)) * cm
            e.location = right * x + up * y
            e.rotation_euler = (0, 0, screen_yaw(k, n))
            e.scale = (scale,) * 3
            bpy.context.scene.collection.objects.link(e)
        exclude(col)


def character_lights():
    world(top=1.0, horizon=0.30, ground=0.05, strength=0.62)
    sun((0.45, 0.85, -1.1), 2.6, angle=14)                       # key: over the camera's left shoulder
    sun((-0.25, -1.0, -0.75), 3.4, angle=10, color=(1, 0.97, 0.93))  # rim: from behind, picks out edges


rng = random.Random(7)
