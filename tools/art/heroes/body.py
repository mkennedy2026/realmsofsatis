"""Reduce the approved Blender atelier meshes onto a shipped, rigid kit.Rig.

Run from the project root with a bpy Python; see body.md. Never writes .blend files.
"""
import argparse
import json
from pathlib import Path
import subprocess
import sys

import bpy
from mathutils import Matrix
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import bake
import characters
import kit

# Source grid widths for the non-lofted panels. Only approved configurations go here.
KNIGHT = dict(cloth=[('tailored.043', 155), ('tailored.046', 43), ('tailored.047', 121)],
              plates={'tailored.044', 'tailored.045'}, widths={'tailored.054': 25},
              extra=[dict(kind='tabard', bone='pelvis', nu=12, nv=16),
                     dict(kind='cloak', bone='chest', nu=30, nv=22, width=.285, flare=.21,
                          collar=.55, top=[-.188, 0, .186], length=1.24, tatter=.06)])
def style(first, tabard, existing_cloak, widths):
    key = lambda i: f'tailored.{i:03d}'
    cloak = (key(first+3+int(tabard)), 121)
    cloth = [(key(first), 155)] + ([cloak] if existing_cloak else [])
    extra = []
    if tabard:
        cloth.append((key(first+3), 43))
        extra.append(KNIGHT['extra'][0])
    if not existing_cloak:
        cloth.append(cloak)
        extra.append(KNIGHT['extra'][1])
    return dict(cloth=cloth, plates={key(first+1), key(first+2)},
                widths={key(i): w for i,w in widths.items()}, extra=extra)

STYLES = {'knight': KNIGHT, 'paladin': style(44, True, True, {}),
          'mage': style(33, False, False, {43:135}),
          'archer': style(39, True, True, {47:25,51:135}),
          'warlock': style(34, False, True, {44:135})}


def sample_indices(n, count):
    return np.linspace(0, n - 1, min(n, count)).round().astype(int)


def panel(o, style, low):
    """Keep the original plate profiles; spend more samples on wide, folded sheets."""
    p = bake.coords(o.data)
    plate = o.name in style['plates']
    width = 63 if plate else style['widths'].get(o.name, 113 if len(p) == 3729 else 65)
    grid = p.reshape(-1, width, 3)
    nu = 13 if low else (27 if width == 113 else 17)
    nv = 5 if low else 8
    if width in (25, 63):
        nu = 6 if low else 14
    grid = grid[sample_indices(len(grid), nv)][:, sample_indices(width, nu)]
    rows, cols = grid.shape[:2]
    a = np.arange(rows * cols).reshape(rows, cols)[:-1, :-1].ravel()
    faces = np.column_stack((a, a + 1, a + cols + 1, a + cols))
    # The sample rendered both sides. Orient open sheets for front-face culling.
    p = grid.reshape(-1, 3)
    n = np.cross(p[a + 1] - p[a], p[a + cols] - p[a])
    if (n[:, :2] * p[a, :2]).sum() < 0:
        faces = faces[:, ::-1]
    return kit.obj('plate', p, faces.tolist(), o.active_material).data


def piping(o):
    rings = bake.coords(o.data).reshape(-1, 7, 3)
    path = rings.mean(1)
    # Preserve short, tightly curved gold borders; simplify long straight runs.
    length = np.linalg.norm(np.diff(path, axis=0), axis=1).sum()
    steps = max(4, min(16, int(length / .055) + 2))
    if np.linalg.norm(path[-1] - path[0]) < .01:
        steps = max(10, steps)
    ids = sample_indices(len(path), steps)
    r = np.linalg.norm(rings[ids, 0] - path[ids], axis=1)
    return kit.tube('edge', path[ids].tolist(), r.tolist(), o.active_material, seg=4).data


def grip(rig, side):
    """Map a +Z grip axis and +X wrist to the hand's local coordinates at idle."""
    hand = rig.M['hand' + side]
    axis = rig.M['weapon' if side == 'R' else 'off'].to_3x3().col[2]
    origin = hand.translation.copy()
    origin_shift = .020 if getattr(rig, 'hero', '') == 'paladin' else .014
    if side == 'L':
        # The Paladin's crossed shield has a more deeply recessed back.
        origin += rig.M['off'].to_3x3().col[0] * origin_shift
    return hand.inverted() @ kit.basis(origin, axis, hand.to_3x3().col[2])


def reduce_part(o, style, bone, low):
    if 'special' in style and style['special'](o):
        return style['reduce'](o, low)
    if o.name.startswith('tailored'):
        return panel(o, style, low)
    if o.name.startswith('fillet'):
        return None if low else piping(o)
    if o.name.startswith('setting'):
        r = np.ptp(bake.coords(o.data), axis=0) / 2
        small = r.max() < .014
        if small and low:
            return None
        return kit.ellipsoid('stud', r, o.active_material, seg=5 if small else 10, rings=3 if small else 6).data
    if bone.startswith('fist'):
        return bake.evaluated(o, .002 if low else .018)
    if o.name.split('.')[0] in {'shaft','vane','lip','quiver','belt','pages','front','back','strap','spine','clasp','corner','eye','jaw','band','face','link'}:
        # The kit supplies the equipped book and quiver instead of the studio props.
        return None
    raise ValueError(f'Unclassified body object {o.name} on {bone}')


def gather(objects, style, rig, meta, low):
    meshes = []
    for o in objects:
        bone = o.parent.name.rsplit('.', 1)[1]
        own = o.matrix_local.copy()
        if o.name.startswith('flask'):
            me = bake.evaluated(o, .25 if low else None)
            bone = 'flask'
            own = Matrix.LocRotScale(o.location, o.rotation_euler, (1.25,) * 3)
        else:
            me = reduce_part(o, style, bone, low)
            if me is None:
                continue
        if bone.startswith('fist'):
            own = grip(rig, bone[-1]) @ own
            bone = 'hand' + bone[-1]
        p = bake.coords(me)
        loc = bake.apply(own, p)
        # The atelier uses the same leg lengths, but a taller torso and longer arms.
        for tag, original in [('upper', .31), ('fore', .316), ('chest', .323)]:
            if bone.startswith(tag):
                target = meta['rig']['spine' if tag == 'chest' else tag]
                loc[:, 2] *= target / original
        if 'fit' in style:
            style['fit'](bone, loc)
        bake.attr(me, 'orig', p)
        bake.attr(me, 'loc', loc)
        bake.attr(me, 'bone', np.full(len(p), meta['bones'].index(bone)), 'FLOAT')
        me.vertices.foreach_set('co', bake.apply(rig.M[bone], loc).astype('f4').ravel())
        me.update()
        meshes.append(me)
    return bake.join(meshes, 'low' if low else 'body')


def cloth_atlas(style, name):
    """Give the original drape and the two new drapes one equal-width tile each."""
    pieces = []
    count = len(style['cloth'])
    for k, (key, cols) in enumerate(style['cloth']):
        me = bpy.data.objects[key].data.copy()
        p = bake.coords(me)
        rows = len(p) // cols
        bake.attr(me, 'orig', p)
        # Separate the sheets for AO; runtime uses rig.drape instead of these positions.
        p[:, 0] += 3 + k * 2
        me.vertices.foreach_set('co', p.ravel())
        vi = np.empty(len(me.loops), 'i4')
        me.loops.foreach_get('vertex_index', vi)
        u = (k + .012 + (vi % cols) / (cols - 1) * .976) / count
        v = .012 + (vi // cols) / (rows - 1) * .976
        me.uv_layers.new(name='uv').data.foreach_set('uv', np.column_stack((u, v)).astype('f4').ravel())
        pieces.append(me)
    cloth = bake.join(pieces, 'cloth')
    bake.pictures([cloth], count * 512, 512, name + '_cloth', samples=6)
    # Retain the gold border and the nine linked loops from the source tabard.
    for suffix, colour in [('c', (188, 148, 95)), ('r', (0, 90, 206))]:
        path = bake.OUT / f'{name}_cloth_{suffix}.webp'
        im = Image.open(path).convert('RGB')
        size = im.height
        draw = ImageDraw.Draw(im)
        for tile in range(1, count):
            def point(u, v):
                return (int((tile + .012 + .976 * u) * size), int((.988 - .976 * v) * size))
            for u in (.041, .092, .905, .96) if tile == 1 else (.01, .99):
                draw.line([point(u, 0), point(u, 1)], colour, max(1, size // 180))
            draw.line([point(0, .99), point(1, .99)], colour, max(1, size // 180))
            if tile == 1 and name == 'knight':
                for v in .145 + .085 * np.arange(9):
                    draw.ellipse([point(.324, v + .046), point(.676, v - .046)], outline=colour, width=max(1, size // 170))
        im.save(path, quality=95, method=6)


def bake_body(name, source, revision, size, *, suit=None):
    style = STYLES[name]
    meta = json.loads(subprocess.check_output(['git', 'show', f'{revision}:public/assets/{name}.json'])) if not suit else suit.metadata(name)
    del meta['data'], meta['parts']
    bpy.ops.wm.open_mainfile(filepath=str(source.resolve()), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    scene.render.use_persistent_data = False
    objects = []
    # Trim belongs to the panel immediately before it in the atelier collection.
    # Drop loose hems along with their sheets, never the ornament on the cuirass.
    loose = {key for key, _ in style['cloth']}
    skip = False
    for o in bpy.data.collections[name + ' atelier'].objects:
        if o.type != 'MESH' or not o.parent:
            continue
        bone = o.parent.name.rsplit('.', 1)[1]
        if bone in ('weapon', 'off', 'head'):
            continue
        if o.name.startswith('tailored'):
            skip = o.name in loose
        # The arrow and quiver trim is grouped separately from the studio props.
        if name == 'archer' and o.name.startswith('fillet.') and 2249 <= int(o.name[7:]) <= 2272:
            continue
        if not skip and not (suit and o.hide_render):
            objects.append(o)
    if suit:
        style, objects = suit.prepare(style, objects)
    for o in scene.objects:
        o.hide_render = True
    rig = kit.Rig('bake')
    rig.hero = name
    for key, value in meta['rig'].items():
        setattr(rig, key, value)
    rig.pose(**{**meta['base'], **meta['clips']['idle'][0]})
    rig.M['flask'] = Matrix.Translation((2, 0, 1))
    characters.flask(rig, bpy.data.materials['burnished'], meta['flask'])
    objects.extend(o for o in rig.col.objects if o.type == 'MESH')
    bpy.context.view_layer.update()
    low = gather(objects, style, rig, meta, True)
    low.hide_render = True
    body = gather(objects, style, rig, meta, False)
    bake.unwrap(body, .0018)
    turn = np.array([np.array(rig.M[b])[:3, :3] for b in meta['bones']])
    pack = bake.Pack()
    for label, obj in [('body', body), ('low', low)]:
        mesh = bake.buffers(obj, turn)
        tags = {meta['bones'][i] for i in np.unique(mesh['bone'])}
        assert not tags.intersection({'weapon', 'off'} if meta.get('hideHair') else {'weapon', 'off', 'head'})
        assert {'handR', 'handL', 'flask', 'footL', 'footR'} <= tags
        assert np.isfinite(mesh['pos']).all() and mesh['idx'].max() < len(mesh['pos'])
        pack.add(label, mesh)
    if suit:
        name = suit.key
        loose = set()
    else:
        meta['cloth'].extend(style['extra'])
    if size:
        mats = set(body.data.materials) | {bpy.data.objects[o].active_material for o in loose}
        bake.pin_coords(mats)
        bake.pictures([body], size, size, name, samples=8)
        if not suit:
            cloth_atlas(style, name)
    pack.write(name, **meta)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('name', choices=STYLES)
    parser.add_argument('source', type=Path)
    parser.add_argument('--revision', default='623e741')
    parser.add_argument('--size', type=int, default=2048, help='atlas size, 0 for mesh only')
    parser.add_argument('--out', type=Path, default=bake.OUT)
    args = parser.parse_args()
    bake.OUT = args.out
    bake_body(args.name, args.source, args.revision, args.size)
