"""Renders the cues of more.py to HERE/more, dry, one file to a take. python render.py [name ...]"""
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import soundfile as sf

from more import HERE, MORE, NOW, SLICES, SR, USED, air, master, measure


def build(name):
    c = MORE[name]
    NOW[0] = name
    made = []
    for v in range(c['n']):
        d = c['f'](v)
        if c['beast']: d = air(d, v, gain=-12)
        d = master(d, c['target'])
        sf.write(f'{HERE}/more/{name}_{v + 1}.wav', d, SR, subtype='PCM_24')
        made.append(measure(d))
    return made, sorted(USED.get(name, [])), sorted(SLICES)


if __name__ == '__main__':
    os.makedirs(HERE + '/more', exist_ok=True)
    note = HERE + '/more/used.json'
    used = json.load(open(note)) if os.path.exists(note) else {}
    slices = set()
    with ProcessPoolExecutor(6) as ex:
        for name, job in [(n, ex.submit(build, n)) for n in sys.argv[1:] or MORE]:
            try:
                made, sources, cut = job.result()
            except Exception as e:
                print('FAIL', name, repr(e)[:300])
                continue
            used[name] = sources
            slices |= set(map(tuple, cut))
            for v, m in enumerate(made):
                print(f"{name}.{v + 1} {m['dur']:.2f}s pk{m['peak']:.1f} L{m['lufs']:.1f} at{m['attack_ms']:.0f}ms f50 {m['f50']:.0f} f95 {m['f95']:.0f} hi{m['hi']:.0f} lo{m['lo']:.0f} ton{m['tonal']:.0f}")
    json.dump(used, open(note, 'w'), indent=1)
    json.dump(sorted(slices), open(HERE + '/more/slices.json', 'w'))
