"""Check the published bytes (not the pre-quantization meshes) against the game rig."""
import argparse
import base64
import json
from pathlib import Path
import subprocess

import numpy as np
from PIL import Image

from body import STYLES, bake, grip, kit
from mathutils.bvhtree import BVHTree


def decode(model, part):
    raw = base64.b64decode(model['data'], validate=True)
    spec = model['parts'][part]
    def array(key, width):
        offset, kind, size = spec[key]
        assert offset % 4 == 0
        return np.frombuffer(raw, kind, size, offset).reshape(-1, width)
    pos = array('pos', 4)[:, :3] / 65535 * spec['size'] + spec['lo']
    normal = array('nor', 4)[:, :3] / 127
    index = array('idx', 3)
    uv = array('uv', 2) / 65535
    bone = array('bone', 1).ravel() if isinstance(spec.get('bone'), list) else None
    assert len(pos) == spec['n'] == len(normal) == len(uv) and index.max() < len(pos)
    assert np.isfinite(pos).all()
    return pos, normal, uv, index, bone


def check(name, folder, revision):
    pack = name
    name, _, suit = pack.partition('_')
    model = json.loads((folder / f'{pack}.json').read_bytes())
    if suit:
        old = json.loads((bake.OUT / f'{name}.json').read_bytes())
    else:
        old = json.loads(subprocess.check_output(['git', 'show', f'{revision}:public/assets/{name}.json']))
    for key in old.keys() - {'parts', 'data', 'cloth', 'dyeFrom'}:
        assert old[key] == model[key], key
    if suit:
        from suits import Suit
        assert model['cloth'] == Suit(pack).metadata(name)['cloth']
        assert model.get('hideHair', False) == (suit == 'ironcowl')
        assert 0 < model['dyeFrom'] < 1
        assert model['parts']['body']['dye'][2] == model['parts']['body']['n']
    else:
        assert model['cloth'] == old['cloth'] + STYLES[name]['extra']
    rig = kit.Rig('check')
    rig.hero = name
    for k, v in model['rig'].items():
        setattr(rig, k, v)
    rig.pose(**{**model['base'], **model['clips']['idle'][0]})
    hands = {}
    for part in ('body', 'low'):
        p, n, uv, idx, bone = decode(model, part)
        assert np.all(bone[idx] == bone[idx[:, :1]])
        tags = np.array(model['bones'])[bone]
        assert not {'weapon', 'off'}.intersection(tags)
        assert ('head' in tags) == bool(model.get('hideHair'))
        if suit:
            assert np.linalg.norm(np.diff(p[idx], axis=1), axis=2).max() < .55
        assert {'handR', 'handL', 'flask', 'chest', 'pelvis'} <= set(tags)
        visible = []
        for b in set(tags) - {'flask'}:
            visible.append(bake.apply(rig.M[b], p[tags == b]))
        v = np.concatenate(visible)
        print(part, len(p), 'vertices', len(idx), 'tris; idle bounds', v.min(0).round(4), v.max(0).round(4))
        assert -.015 < v[:, 2].min() < .015 and 1.4 < v[:, 2].max() < (1.91 if suit in ('ironcowl','wardedrobe') else 1.6)
        assert np.max(np.abs(v[:, :2])) < .8
        if part == 'body':
            assert np.ptp(uv, axis=0).min() > .85
            head_path = (bake.OUT if suit else folder) / f'{name}_head.json'
            if suit:
                assert head_path.exists()
            if head_path.exists():
                head = json.loads(head_path.read_bytes())
                face, _, _, _, ids = decode(head, 'face')
                assert np.all(ids == model['bones'].index('head'))
                hair = decode(head, 'hair')[0]
                crown = bake.apply(rig.M['head'], np.concatenate((face, hair)))[:, 2].max()
                height = (crown - v[:, 2].min()) * model['scale']
                print('idle height with original hair (m)', round(float(height), 4))
                assert 1.65 < height < 1.9
                assert face[:, 2].min() < 0 and face[:, 2].max() > .24
            for side in 'RL':
                local = bake.apply(grip(rig, side).inverted(), p[tags == 'hand' + side])
                # A curled hand around the grip centre, with the wrist behind it.
                print('fist', side, local.min(0).round(4), local.max(0).round(4))
                assert np.all(local.min(0) < [-.1, -.04, -.04]) and np.all(local.max(0) > [.04, .04, .04])
                hand = bake.apply(rig.M['hand' + side], p[tags == 'hand' + side])
                slot = 'weapon' if side == 'R' else 'off'
                hands[slot] = bake.apply(rig.M[slot].inverted(), hand)
                cuff = bake.apply(rig.M['fore' + side], p[tags == 'fore' + side])
                gap = min(np.linalg.norm(cuff - point, axis=1).min() for point in hand)
                print('nearest cuff vertex (m)', round(float(gap), 5))
                assert gap < .015
    frames = [q for clip in model['clips'].values() for q in clip if isinstance(q, dict)]
    frames.extend(q for group in model['alts'].values() for clip in group for q in clip if isinstance(q, dict))
    for q in frames:
        rig.pose(**{**model['base'], **q})
        for side, slot in [('L', 'off'), ('R', 'weapon')]:
            assert (rig.M['hand' + side].translation - rig.M[slot].translation).length < 1e-5
    print(len(frames), 'frames: hand pivots match both equipment slots')
    weapons = json.loads((bake.OUT / 'arms.json').read_bytes())
    loadouts = {
        'knight': [('weapon', ['shortsword', 'armingsword', 'broadsword']), ('off', ['heater', 'tower', 'buckler'])],
        'paladin': [('weapon', ['cudgel','mace','maul']), ('off',['crossed','tower','buckler'])],
        'archer': [('off',['shortbow','longbow','warbow'])],
        'mage': [('weapon',['wand','staff','stave'])],
        'warlock': [('weapon',['bonerod','skullcrook','reaper'])],
    }
    for slot, names in loadouts[name]:
        for key in names:
            assert weapons['parts'][key]['bone'] == slot
            points, _, _, faces, _ = decode(weapons, key)
            tree = BVHTree.FromPolygons(points.tolist(), faces.tolist(), all_triangles=True)
            nearest = min(tree.find_nearest(point)[3] for point in hands[slot])
            print(key, 'idle fist to equipment surface (m)', round(nearest, 4))
            assert nearest < .004
    for atlas in (pack, name + '_cloth'):
        for suffix in ('c', 'n', 'r'):
            path = (bake.OUT if suit and atlas.endswith('_cloth') else folder) / f'{atlas}_{suffix}.webp'
            with Image.open(path) as image:
                assert image.width == image.height * (len(model['cloth']) if atlas.endswith('_cloth') else 1)
                assert np.asarray(image).std() > 1
                print(path.name, image.size, path.stat().st_size)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('name')
    parser.add_argument('--out', type=Path, default=bake.OUT)
    parser.add_argument('--revision', default='623e741')
    args = parser.parse_args()
    check(args.name, args.out, args.revision)
