"""Mark which pieces of a finished hero body are dyed fabric, so the chosen cloth colour reaches robes, tunics and collars.

python -B tools/art/heroes/fabric.py [CLASS ...]    after body.py and compact.py; running it again changes nothing

Adds one byte for each vertex of `body` (part key `dye`: 255 fabric, 0 not) and `dyeFrom`, the mean linear brightness of that fabric.
A piece is fabric when its picture has no metal in it and has the strong hue of the class's cloth. Leather, mail, trousers and the flask
have neither. It writes nothing else: geometry and pictures stay byte for byte as they were.
"""
import base64
import colorsys
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path('public/assets')
TYPES = {'u1': np.uint8, 'i1': np.int8, 'u2': np.uint16, 'u4': np.uint32}
# Hue in degrees, from and to (past 360 goes round), and the least saturation.
HUES = {'knight': (345, 368, .6), 'mage': (205, 245, .4), 'paladin': (10, 30, .7), 'archer': (70, 100, .35), 'warlock': (295, 335, .4)}


def pieces(count, idx):
    up = np.arange(count)

    def top(a):
        while up[a] != a:
            up[a] = up[up[a]]
            a = up[a]
        return a
    for tri in idx.reshape(-1, 3):
        a = top(tri[0])
        for b in tri[1:]:
            up[top(b)] = a
    return np.array([top(i) for i in range(count)])


def mark(name):
    path = OUT / f'{name}.json'
    pack = json.loads(path.read_text(encoding='utf-8'))
    raw = base64.b64decode(pack['data'])
    body = pack['parts']['body']
    if 'dye' in body:
        raw = raw[:body['dye'][0]]

    def read(key):
        at, kind, n = body[key]
        return np.frombuffer(raw, TYPES[kind], n, at)
    uv = read('uv').reshape(-1, 2) / 65535
    idx = read('idx').astype(int)
    pos = read('pos').reshape(-1, 4)[:, :3] / 65535 * np.array(body['size']) + body['lo']
    # Joined by place, so that a seam in the picture does not split a piece; and by bone, whose spaces overlap.
    key = np.column_stack(((pos * 20000).round().astype(int), read('bone')))
    weld = np.unique(key, axis=0, return_inverse=True)[1].ravel()
    group = pieces(weld.max() + 1, weld[idx])[weld]
    tri = idx.reshape(-1, 3)
    mid = uv[tri].mean(1)
    area = np.linalg.norm(np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]]), axis=1) / 2 + 1e-12

    def sample(kind):
        im = np.asarray(Image.open(OUT / f'{name}_{kind}.webp').convert('RGB')) / 255
        h, w = im.shape[:2]
        # The game turns pictures over: v goes up.
        return im[np.clip(((1 - mid[:, 1]) * h).astype(int), 0, h - 1), np.clip((mid[:, 0] * w).astype(int), 0, w - 1)]
    colour, metal = sample('c'), sample('r')[:, 2]
    of = group[tri[:, 0]]
    low, high, least = HUES[name.split('_')[0]]
    chosen, light, total = [], 0, 0
    for g in np.unique(of):
        m = of == g
        a = area[m] / area[m].sum()
        h, s, _ = colorsys.rgb_to_hsv(*(colour[m] * a[:, None]).sum(0))
        h *= 360
        if s < least or not (low <= h <= high or low <= h + 360 <= high) or (metal[m] * a).sum() > .025:
            continue
        chosen.append(g)
        lin = np.where(colour[m] <= .04045, colour[m] / 12.92, ((colour[m] + .055) / 1.055) ** 2.4) @ [.2126, .7152, .0722]
        light += (lin * area[m]).sum()
        total += area[m].sum()
    dye = np.where(np.isin(group, chosen), 255, 0).astype('u1')
    body['dye'] = [len(raw), 'u1', len(dye)]
    pack['dyeFrom'] = round(light / total, 4)
    data = pack.pop('data')
    pack['data'] = base64.b64encode(raw + dye.tobytes()).decode()
    assert pack['data'][:len(data) // 4 * 3] == data[:len(data) // 4 * 3]
    path.write_text(json.dumps(pack, separators=(',', ':')), encoding='utf-8', newline='\n')
    print(f'{name}: {len(chosen)} pieces, {total / area.sum():.0%} of the surface, brightness {pack["dyeFrom"]}')


if __name__ == '__main__':
    for hero in sys.argv[1:] or HUES:
        mark(hero)
