"""Reduce a packed atelier sculpt and its guides to rigid, swappable parts. See head.md."""
import argparse
import io
import sys
from pathlib import Path

import bpy
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import bake

# Construction coordinates are millimetres in the atelier head frame.
ATLAS = np.array([1280, 1024])


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-8)


def read(data, key, width, dtype='f4'):
    a = np.empty(len(data) * width, dtype)
    data.foreach_get(key, a)
    return a.reshape(-1, width)


def tile(uv, x, y, w, h):
    return (uv * [w, h] + [x, y]) / ATLAS


def grid(rows, cols):
    a = np.arange(rows * cols).reshape(rows, cols)[:-1, :-1].ravel()[:, None]
    return (a + [0, 1, cols, cols, 1, cols + 1]).reshape(-1, 3)


def add(model, bone, name, chunks, **meta):
    pos, nor, uv, tri = zip(*chunks)
    offsets = np.cumsum([0] + [len(p) for p in pos])
    p = np.concatenate(pos) / 1000
    n = unit(np.concatenate(nor))
    t = np.concatenate([i + off for i, off in zip(tri, offsets)])
    assert np.isfinite(p).all() and np.linalg.norm(n, axis=1).min() > .99
    assert 0 <= t.min() and t.max() < len(p) < 65536
    model.add(name, bake.pack(p, n, np.concatenate(uv), np.full(len(p), bone), np.arange(len(p)), t.ravel()), **meta)


def dermis(mesh, colour, normal, detail, rng):
    # Transfer vascular pigment and roughness in scan UV space, before decimation.
    pixels = read(mesh.uv_layers.active.data, 'uv', 2) * 1024
    pixels[:, 1] = 1024 - pixels[:, 1]
    vi = read(mesh.loops, 'vertex_index', 1, 'i4').ravel()
    tone = read(mesh.color_attributes['Vascular'].data, 'color', 4)
    xy = np.indices((1024, 1024))[::-1].reshape(2, -1).T + .5
    # One sample per occupied texel keeps UV split edges and avoids repeated loops.
    _, first = np.unique(pixels.astype(int) @ [1, 1024], return_index=True)
    _, idx = cKDTree(pixels[first]).query(xy, workers=4)
    field = tone[vi[first[idx]]].reshape(1024, 1024, 4)
    for image in bpy.data.images:
        if image.name.endswith('-dermis.png') or 'Tangent' in image.name:
            pic = Image.open(io.BytesIO(image.packed_file.data)).convert('RGB').resize((1024, 1024), Image.Resampling.LANCZOS)
            if 'Tangent' in image.name:
                normal[:, :1024] = pic
            else:
                colour[:, :1024] = np.asarray(pic) * np.maximum(field[:, :, :3], 0)**.45 + rng.normal(0, 3, (1024, 1024, 1))
    detail[:, :1024, 1] = field[:, :, 3] * 255


def skin(o, ratio, neck=False):
    mesh = bake.evaluated(o, ratio)
    mesh.calc_loop_triangles()
    vi = read(mesh.loops, 'vertex_index', 1, 'i4').ravel()
    uv = read(mesh.uv_layers.active.data, 'uv', 2)
    tri = read(mesh.loop_triangles, 'loops', 3, 'i4')
    # Keep scan seams but not per-corner duplicates.
    _, first, inv = np.unique(np.column_stack([vi, (uv * 8192).round()]), axis=0, return_index=True, return_inverse=True)
    p = bake.coords(mesh)[vi[first]] * 1000
    n = read(mesh.vertices, 'normal', 3)[vi[first]]
    tri = inv.ravel()[tri]
    if neck:
        # Contract the flared scan shoulders into a neck inside the mail collar.
        x, y, z = p.T
        y *= np.minimum(1, (73 + np.maximum(0, z - 30)) / np.maximum(abs(y), 1))
        x[:] = np.maximum(x, -90 - np.maximum(z - 70, 0))
        tri = tri[z[tri].max(1) >= -55]
        z[:] = np.maximum(z, -55)
    used, indices = np.unique(tri, return_inverse=True)
    return p[used], n[used], tile(uv[first[used]], 0, 0, 1024, 1024), indices.reshape(-1, 3)


def globe(o, slot, colour, detail):
    # The approved cornea defines the anterior surface, including asymmetric lid
    # contact and pupil position. Weld the canthi and continue around the sclera.
    mesh = o.data
    patch = bake.coords(mesh).reshape(61, 161, 3) * 1000
    pigment = read(mesh.color_attributes['Pigment'].data, 'color', 4).reshape(61, 161, 4)[:, :, :3]
    if patch[0, 0, 1] > patch[0, -1, 1]:
        patch, pigment = patch[:, ::-1], pigment[:, ::-1]
    y = 800 + slot * 108
    srgb = 255 * np.clip(bake.srgb(pigment*1.42), 0, 1)
    colour[1024-y-61:1024-y, 1072:1233] = srgb[::-1]
    detail[1024-y-72:1024-y+10, 1060:1244, 1] = 44
    front = patch[::10, ::8].copy()
    front[:, :, 0] += .12
    rows, cols = front.shape[:2]
    ids = np.arange(rows * cols).reshape(rows, cols)
    ids[:, [0, -1]] = ids[0, [0, -1]]
    keep, inv = np.unique(ids, return_inverse=True)
    ids = inv.reshape(rows, cols)
    tri = ids.ravel()[grid(rows, cols)]
    faces = [tri[(np.diff(np.sort(tri), axis=1) != 0).all(1)]]
    p = front.reshape(-1, 3)[keep]
    uv = tile(np.array(np.meshgrid(np.linspace(0, 1, cols), np.linspace(0, 1, rows))).reshape(2, -1).T[keep], 1072.5, y+.5, 160, 60)
    edge = np.r_[ids[0], ids[-1, -2:0:-1]]
    center = front[3, [0, -1]].mean(0)
    center[0] = 81
    rim = p[edge]
    delta = rim - center
    polar = np.arccos(unit(delta)[:, :1])
    azimuth = np.unwrap(np.arctan2(delta[:, 2], delta[:, 1]))[:, None]
    regular = azimuth[0] + np.arange(len(edge))[:, None]*(2*np.pi/len(edge))
    for t in np.linspace(0, 1, 12)[1:-1]:
        angle = polar + (np.pi-polar)*t
        theta = azimuth + (regular-azimuth)*t
        # Recess the limbus under the lower lid before expanding to the back
        # hemisphere; the scan has no carved socket behind its visible opening.
        radius = 17.5 + (np.linalg.norm(delta, axis=1, keepdims=True)-17.5)*(1-t)**9
        radius -= 1.8*np.exp(-((t-.135)/.145)**2)
        ring = center + radius*np.hstack([np.cos(angle), np.sin(angle)*np.cos(theta), np.sin(angle)*np.sin(theta)])
        outer = np.arange(len(edge)) + len(p)
        faces.extend([np.column_stack([edge, outer, np.roll(edge, -1)]), np.column_stack([np.roll(edge, -1), outer, np.roll(outer, -1)])])
        edge = outer
        p = np.vstack([p, ring])
    faces.append(np.column_stack([edge, np.full(len(edge), len(p)), np.roll(edge, -1)]))
    p = np.vstack([p, center - [17.5, 0, 0]])
    # Dark outer limbus under the lids.
    uv = np.vstack([uv, np.tile([1050, y], (len(p)-len(uv), 1)) / ATLAS])
    return (p, unit(p-center), uv, np.concatenate(faces)), (center / 1000).tolist()


def fibres(colour, normal, detail, rng):
    y, x = np.mgrid[:768, :256]
    u = (x + 1.2*np.sin(y*.023 + x*.09) + .5*np.cos(y*.041 + x*.15)) % 256
    noise = rng.normal(size=256)[u.astype(int)]
    shade = .85 + .27*noise + .15*np.sin(u*.42) + .12*np.sin(u*.19 + .003*y)
    shade *= .71 + .29*np.sin(np.pi*y/768)
    colour[256:, 1024:] = shade[:, :, None] * [66, 44, 34]
    normal[256:, 1024:, 0] += np.gradient(shade, axis=1)*98
    detail[256:, 1024:, 1] = 188 + 10*noise


class Groom:
    def __init__(self, face, rng):
        self.face, self.rng = face, rng
        self.tree = cKDTree(face[0])
        self.guides = {}
        for o in bpy.context.scene.objects:
            if o.type == 'CURVES':
                points = read(o.data.attributes['position'].data, 'vector', 3)
                self.guides[o.name.split()[0]] = points.reshape(len(o.data.curves), -1, 3) * 1000

    def base(self, groups, depth, distance):
        # Undercoat only where guide roots actually meet the sculpt.
        p, n, uv, tri = self.face
        roots = np.concatenate([self.guides[key][:, 0] for key in groups])
        # Reject isolated flyaways as a source for a whole undercoat triangle.
        d = cKDTree(roots).query(p, k=5)[0].mean(1)
        selected = tri[d[tri].min(1) < distance]
        vi, inv = np.unique(selected, return_inverse=True)
        thickness = depth * np.clip(1.25-d[vi, None]/distance, -.65, 1)
        return p[vi]+n[vi]*thickness, n[vi], tile(uv[vi], 1030, 10, 236, 735), inv.reshape(-1, 3)

    def sample(self, name, count, steps, length=1):
        seq = self.guides[name]
        ids = self.rng.choice(len(seq), max(12, int(count * .42)), replace=False)
        t = np.linspace(0, (seq.shape[1]-1)*length, steps)
        a, b = np.floor(t).astype(int), np.ceil(t).astype(int)
        return seq[ids][:, a] + (seq[ids][:, b]-seq[ids][:, a]) * (t-a)[None, :, None]

    def locks(self, p, width, braid=False):
        count, steps, _ = p.shape
        t = np.linspace(0, 1, steps)[None, :, None]
        n = self.face[1][self.tree.query(p[:, 0])[1]][:, None]
        if braid:
            n = np.array([1., 0., 0.])
        elif width >= 8:
            n = unit(n*(1-t) + unit(p-[0, 0, 185])*t)
        tangent = unit(np.gradient(p, axis=1))
        side = unit(np.cross(tangent, n))
        n = unit(np.cross(side, tangent))
        width = width * self.rng.uniform(.64, 1.28, (count, 1, 1)) * (.18+.84*np.sin(3.25*t)-.06*t**4)
        positions = np.stack([p-side*width/2, p+side*width/2], axis=2)
        normals = np.stack([n-side*.34, n+side*.34], axis=2)
        uv = np.zeros((count, steps, 2, 2))
        uv[:, :, :, 0] = self.rng.uniform(0, .74, (count, 1, 1)) + [0, .26]
        uv[:, :, :, 1] = t
        tri = grid(steps, 2)[None, :, :] + (2*steps*np.arange(count))[:, None, None]
        return positions.reshape(-1, 3), normals.reshape(-1, 3), tile(uv.reshape(-1, 2), 1032, 12, 240, 740), tri.reshape(-1, 3)

    def hair(self, style):
        crop = style == 1
        result = [self.base(['Crown', 'Temples'], 2.5 if crop else 3, 3.6)]
        # Fine hairline guides soften the transition into the larger locks.
        front = self.guides['Crown']
        front = front[(front[:, 0, 0] > 58) & (front[:, 0, 2] < 255)]
        fringe = front[self.rng.choice(len(front), 210), :7:2].copy()
        fringe[:, :, 0] += [0, 3, 3, 1]
        result.append(self.locks(fringe, 3.2))
        for key, total in [('Crown', 545), ('Temples', 175)]:
            p = self.sample(key, total, 4 if crop else 7, .39 if crop else 1)
            t = np.linspace(0, 1, p.shape[1])[None, :, None]
            if crop:
                p = p[:, :1] + .61*(p-p[:, :1])
            if style == 2:
                # Lengthen only the nape and side sweeps, not the hairline.
                fall = np.clip((50-p[:, -1:, 0:1])/64, 0, 1) * np.clip((246-p[:, -1:, 2:3])/100, 0, 1)
                p += fall * t**3 * [-23, 0, -84]
                p[:, :, 1] *= 1 + .14*fall[:, :, 0]*t[:, :, 0]**2
            result.append(self.locks(p, 9 if crop else 11))
        if 'Fringe' in self.guides and style == 4:
            result.append(self.locks(self.sample('Fringe', 380, 7), 4.8))
        if style == 3:
            # Interwoven temple plaits with alternating over/under crossings.
            t = np.linspace(0, 1, 64)
            plaits = []
            for sign in [-1, 1]:
                for phase in np.arange(3)*2*np.pi/3:
                    angle = 8*np.pi*t + phase
                    x = 53-46*t + 6*np.cos(angle*2)
                    y = sign*(76 + 24*np.sin(np.pi*t*.8) + 7*np.sin(angle))
                    z = 226 - 186*t
                    plaits.append(np.column_stack([x, y, z]))
            result.append(self.locks(np.array(plaits), 19, braid=True))
        return result

    def beard(self, style):
        short = style == 1
        result = [] if short else [self.base(['Jaw', 'Moustache'], 3.6, 4.2)]
        for key, count, width in [('Jaw', 600, 8), ('Moustache', 240, 4.4), ('Cheek', 245, 1.6)]:
            p = self.sample(key, count, 3 if short or key == 'Cheek' else 5, .23 if short and key != 'Cheek' else 1)
            if key == 'Jaw' and style in (2, 3):
                t = np.linspace(0, 1, p.shape[1])
                x, y, z = p.transpose(2, 0, 1)
                chin = np.clip((100-z[:, :1])/40, 0, 1)*np.clip((x[:, :1]-40)/55, 0, 1)
                if style == 2:
                    x += (5 + 8*chin)*t
                    y *= 1 + .14*t
                    z -= (15+21*chin)*t
                else:
                    sign = np.sign(y[:, :1])
                    y += (sign*35-y)*chin*t**1.4
                    z -= (6+47*chin)*t
            result.append(self.locks(p, 1.25 if short else width))
        return result


def build(source, hero, bone):
    bpy.ops.wm.open_mainfile(filepath=str(source.resolve()), load_ui=False)
    head = bpy.data.objects['LeePerrySmith']
    for o in bpy.context.scene.objects:
        if o.type == 'CURVES' or o.name.startswith(('Cornea', 'Lid', 'Lee')):
            assert np.allclose(o.matrix_world, head.parent.matrix_world, atol=1e-5), o.name
    model = bake.Pack()
    rng = np.random.default_rng(1801)
    colour = np.full((1024, 1280, 3), [62, 39, 31], dtype='f4')
    normal = np.full_like(colour, [128, 128, 255])
    detail = np.full_like(colour, [0, 155, 0])
    dermis(head.data, colour, normal, detail, rng)
    fibres(colour, normal, detail, rng)
    tint = {'mage':[160,151,141], 'paladin':[107,74,48], 'archer':[99,62,37], 'warlock':[43,32,43]}
    if hero in tint:
        colour[256:,1024:] *= np.array(tint[hero]) / [66,44,34]
    if hero == 'mage':
        detail[:, :1024, 1] = np.maximum(164, detail[:, :1024, 1])
        normal[:, :1024, :2] = 128 + (normal[:, :1024, :2]-128)*.67
    face = skin(head, .0055, neck=True)
    lids = [skin(o, .065) for o in bpy.data.objects if o.name.startswith('Lid')]
    add(model, bone, 'face', [face] + lids)
    eyes = [o for o in bpy.data.objects if o.name.startswith('Cornea')]
    assert len(eyes) == 2
    globes, centers = zip(*(globe(o, i, colour, detail) for i, o in enumerate(eyes)))
    add(model, bone, 'eyes', globes, eyeCenters=centers)
    groom = Groom(face, rng)
    if hero in ('paladin','mage'):
        for key, strands in groom.guides.items():
            # Remove looping guides that turn back on themselves.
            travel = np.linalg.norm(np.diff(strands, axis=1), axis=2).sum(1)
            groom.guides[key] = strands[np.linalg.norm(strands[:, -1]-strands[:, 0],axis=1) > travel*.59]
    brow = groom.sample('Brow', 490, 3)
    brow = brow[(brow[:, :, 2].max(1) < 185) & (brow[:, :, 2].min(1) > 171)]
    add(model, bone, 'brows', [groom.base(['Brow'], 1.1, 1.9), groom.locks(brow, 1.65),
                               groom.locks(groom.sample('Lashes', 120, 3), .28)])
    for style in (4, 1, 2, 3):
        for key, make in [('hair', groom.hair), ('beard', groom.beard)]:
            add(model, bone, key if style == 4 else key+str(style), make(style))
    for channel, pixels in [('c', colour), ('n', normal), ('r', detail)]:
        bake.save(pixels/255, hero+'_head_'+channel, quality=94)
    model.write(hero+'_head')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--hero', choices=['knight','paladin','archer','mage','warlock'], default='knight')
    parser.add_argument('--bone', default=3, type=int)
    args = parser.parse_args()
    build(args.source, args.hero, args.bone)
