"""Bake one armour study into a staging directory. Run from project root."""
import argparse
import json
from pathlib import Path
import bpy
import numpy as np
from mathutils import Matrix
from PIL import Image
import body
from body import bake
import fabric

ASSETS = bake.OUT
SUITS = dict(knight=('scoutmail','bastionplate'), paladin=('pilgrimmail','reliquaryplate'),
             mage=('wayfarer','wardedrobe'), archer=('stalker','warden'), warlock=('graveshroud','ironcowl'))


class Suit:
    def __init__(self, key):
        self.key = key
        self.hero, self.id = key.split('_')
        self.heavy = bool(SUITS[self.hero].index(self.id))

    def metadata(self, hero):
        m = json.loads((ASSETS / f'{hero}.json').read_bytes())
        if self.id == 'ironcowl':
            m['hideHair'] = True
        for c in m['cloth']:
            if c['kind'] == 'skirt':
                c['length'] = dict(scoutmail=.36, pilgrimmail=.28, wayfarer=.51, wardedrobe=.98,
                                   stalker=.29, graveshroud=.49).get(self.id, c['length'])
                if hero in ('paladin','knight','archer'):
                    c.update(hem=[.195,.269], fold=.006)
                if hero in ('mage', 'warlock'):
                    c.update(hem=[.24,.27] if self.heavy else [.28,.32], fold=.005)
                if self.id == 'graveshroud':
                    c['tatter'] = .24
            if c['kind'] == 'cloak':
                if self.id in ('stalker', 'wayfarer'):
                    # Preserve the shared cloth atlas tile count with an invisible drape.
                    c.update(width=0, length=0, nu=1, nv=1, collar=0, top=[0,0,0])
                elif hero == 'paladin':
                    c.update(top=[-.206,0,.188], collar=.53, length=1.08)
                elif self.id == 'scoutmail':
                    c.update(length=1.02, width=.25)
                elif self.id == 'warden':
                    c.update(length=1.27, top=[-.195,0,.20], collar=.52)
                elif hero == 'warlock':
                    c.update(top=[-.198,0,.19], collar=.50)
                    if self.id == 'graveshroud':
                        c['length'] = .58
            if c['kind'] == 'tabard' and not self.heavy:
                c.update(kind='apron', side=1, top=.07, length=.43 if hero!='paladin' else .39,
                         width=.18, reach=.175, flare=-.08, waist=[.19,.24], hem=[.20,.18], tatter=.05, fold=.003, folds=4)
        return m

    def special(self, o):
        return ' | ' in o.name or (self.id == 'graveshroud' and o.name.startswith(('tailored.035','tailored.036','tailored.044')))

    def reduce(self, o, low):
        # These additions are irregular, often cut to a curved boundary. Reduce the
        # evaluated solid rather than resampling it as a rectangular atelier loft.
        trim = any(k in o.name for k in ('rim','stud','stone','boss','band','hanger','crest'))
        if low and trim:
            return None
        budget = 90 if trim else 360
        if 'cowl | cowl' in o.name or o.name.startswith('tailored'):
            budget = 1400
        n = len(o.data.polygons)
        if n > 30 and trim:
            o.modifiers.clear()
        for mod in list(o.modifiers):
            if mod.type in ('SUBSURF','BEVEL') and n > 30:
                o.modifiers.remove(mod)
            elif mod.type == 'SOLIDIFY':
                mod.use_even_offset = False
                n *= 2
        return bake.evaluated(o, min(1., budget * (.23 if low else 1) / max(1,n*2)))

    def fit(self, bone, loc):
        if self.id in ('wardedrobe', 'ironcowl') and bone.startswith('shin'):
            # Only the boot below the robe is visible. End its shaft inside the
            # skirt rather than letting the raised knee pierce the cloth.
            loc[:, 2] = .45 + .52 * (loc[:, 2] - .45)
        if bone == 'head':
            # The studio cowl spread over both arms. Taper that extension so it
            # turns with the head without sweeping across the raised forearms.
            t = np.clip((.06 - loc[:, 2]) / .29, 0, 1)
            loc[:, 1] *= 1 - .32 * t
            loc[:, 2] += .115 * t

    def prepare(self, style, objects):
        style = dict(style, widths=dict(style['widths']), special=self.special, reduce=self.reduce, fit=self.fit)
        objects = [o for o in objects if ' | ' not in o.name]
        if self.id in ('wardedrobe', 'ironcowl'):
            objects = [o for o in objects if not o.parent.name.split('.')[-1].startswith(('thigh','knee'))]
        if self.id == 'wardedrobe':
            # The second mantle repeats every embroidery stitch of the upper one.
            # Keep only the long gold edges on the lower layer.
            objects = [o for o in objects if not (o.name.startswith('fillet.') and 4 <= int(o.name[7:]) <= 135)]
        for o in list(bpy.context.scene.objects):
            if o.type != 'MESH' or o.hide_render or not len(o.data.polygons):
                continue
            if o.name.startswith('Formed panel'):
                # The plate smith built these directly in world space, without parents.
                i = int(o.name.partition('.')[2] or 0)
                if self.heavy:
                    bone, width = ('chest',129) if i < 3 else ('pelvis',63)
                elif i == 10:
                    bone, width = 'chest',65
                else:
                    bone = ('upper' if i%5 < 3 else 'shin') + ('L' if i<5 else 'R')
                    width = 65 if i%5 == 0 else 113
                anchor = bpy.data.objects[self.hero+' atelier.'+bone]
                o.data.transform(anchor.matrix_world.inverted() @ o.matrix_world)
                o.parent = anchor
                o.matrix_basis = Matrix.Identity(4)
                o.name = 'tailored.smith.'+str(i)
                style['widths'][o.name] = width
                objects.append(o)
            elif o.name.startswith(self.id+' | ') and 'rivet' not in o.name:
                if self.id=='ironcowl' and o.name.split(' | ')[1].startswith(('cowl','crest')):
                    world = o.matrix_world.copy()
                    o.parent = bpy.data.objects['warlock atelier.head']
                    o.matrix_parent_inverse = o.parent.matrix_world.inverted()
                    o.matrix_basis = world
                objects.append(o)
        bpy.context.view_layer.update()
        return style, objects


class DeviceBaker(bake.Baker):
    def __init__(self, *args, **kw):
        super().__init__(*args, **kw)
        prefs = bpy.context.preferences.addons['cycles'].preferences
        if 'OPTIX' in [x[0] for x in prefs.get_device_types(bpy.context)]:
            prefs.compute_device_type = 'OPTIX'
            prefs.refresh_devices()
            for dev in prefs.devices:
                dev.use = dev.type == 'OPTIX'
            if any(dev.use for dev in prefs.devices):
                bpy.context.scene.cycles.device = 'GPU'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('key')
    parser.add_argument('source', type=Path)
    parser.add_argument('stage', type=Path)
    args = parser.parse_args()
    suit = Suit(args.key)
    bake.OUT = fabric.OUT = args.stage
    args.stage.mkdir(parents=True, exist_ok=True)
    bake.Baker = DeviceBaker
    body.bake_body(suit.hero, args.source, None, 1536, suit=suit)
    edge = 896 if suit.id in ('wardedrobe','ironcowl','warden') else 1024
    for channel in 'cnr':
        path = args.stage / f'{args.key}_{channel}.webp'
        with Image.open(path) as src:
            out = src.convert('RGB').resize((edge,edge), Image.Resampling.LANCZOS)
        out.save(path, quality=87 if channel=='c' else 83, method=6)
    fabric.mark(args.key)
