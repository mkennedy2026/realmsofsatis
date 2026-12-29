"""
Takes the dry masters into the game: public/assets/audio/*.mp3, the rooms they are heard in, src/client/audio/bank.ts
and public/assets/audio/CREDITS.md. Each cue is set as loud as the synthesised one it replaces, give or take TRIM.

    npx tsx tools/audio/synth.ts        (writes the synthesised sounds to HERE/current)
    python tools/audio/design.py; python tools/audio/render.py; python tools/audio/pack.py
"""
import datetime
import glob
import json
import os
import sys

from design import CUES
from dsp import HERE, S, SR, TOOLS, loud, np, room, sf, st, speed, todb
from more import MORE

ROOT = os.path.dirname(os.path.dirname(TOOLS))
OUT = ROOT + '/public/assets/audio'

# The options picked at the audition of 29 December 2026 (5 was left open, and 5A chosen for it).
PICKED = {
    '1A': 'bone-fracture', '2B': 'bone-rubble', '3A': 'bone-edge', '4C': 'flesh-edge', '5A': 'iron-edge', '6B': 'block', '7A': 'guard-break',
    '8B': 'parry', '9A': 'hurt', '10A': 'man-death', '11B': 'brute-hurt', '12A': 'beast-death', '13A': 'fire-cast', '14A': 'fire-blast', '15A': 'ice',
    '16B': 'bow', '17A': 'flesh-point', '18A': 'chest-open', '19A': 'coins', '20A': 'loot-drop', '21A': 'gate', '22A': 'bars-fall', '23B': 'boss-wakes',
    '24A': 'boss-roar', '25B': 'click', '26A': 'level-up',
}

# cue in the game: set, and how fast it is played (lower for the bigger of two that share one)
CUE = {
    'hurt_skeleton': 'bone-fracture', 'die_skeleton': 'bone-rubble', 'hurt_bonecaller': ('bone-fracture', .9), 'die_bonecaller': ('bone-rubble', .9),
    'dieBones': 'bone-rubble', 'alertBones': 'bone-stir', 'boneRise': 'bone-rise', 'boneStopped': 'bone-stopped', 'raiseDead': 'raise-dead',
    'hitBoneEdge': 'bone-edge', 'hitBoneBlunt': 'bone-blunt', 'hitBonePoint': 'bone-point', 'hitBoneFire': 'bone-fire',
    'hitFleshEdge': 'flesh-edge', 'hitFleshBlunt': 'flesh-blunt', 'hitFleshPoint': 'flesh-point', 'hitFleshFire': 'flesh-fire',
    'hitIronEdge': 'iron-edge', 'hitIronBlunt': 'iron-blunt', 'hitIronPoint': 'iron-point', 'hitIronFire': 'iron-fire',
    'hitWood': 'wood-hit', 'hitStone': 'stone-hit', 'smash': 'smash', 'block': 'block', 'guardBreak': 'guard-break', 'parry': 'parry',
    'hurt': 'hurt', 'hurt_bandit': 'man-hurt', 'hurt_crossbow': ('man-hurt', 1.07), 'hurt_thief': ('man-hurt', 1.12),
    'die_bandit': 'man-death', 'die_crossbow': ('man-death', 1.05), 'die_thief': ('man-death', 1.1),
    'hurt_sailor': ('drowned-hurt', 1.06), 'die_sailor': ('drowned-death', 1.08), 'hurt_dutchman': ('drowned-hurt', .86), 'die_dutchman': ('drowned-death', .84),
    'hurt_armored': 'armour-hurt', 'die_armored': 'armour-death', 'hurt_twin': ('armour-hurt', 1.07), 'die_twin': ('armour-death', 1.05),
    'hurt_warlord': ('armour-hurt', .9), 'die_warlord': ('armour-death', .88),
    'hurt_deepminer': ('brute-hurt', 1.07), 'die_deepminer': ('beast-death', 1.08), 'hurt_magmahound': 'brute-hurt', 'die_magmahound': 'beast-death',
    'hurt_furnaceguard': ('brute-hurt', .93), 'die_furnaceguard': 'iron-beast-death', 'hurt_minerboss': ('brute-hurt', .88), 'die_minerboss': ('iron-beast-death', .92),
    'hurt_kingdong': ('brute-hurt', .8), 'die_kingdong': ('iron-beast-death', .84), 'hurt_crystalcrawler': 'crawler-hurt', 'die_crystalcrawler': 'crawler-death',
    'hurt_sentinelstone': 'stone-hurt', 'die_sentinelstone': 'stone-death', 'hurt_mimic': 'mimic-hurt', 'die_mimic': 'mimic-death', 'mimicWake': 'mimic-wake', 'bite': 'bite',
    'alertMan': 'man-alert', 'alertArmour': 'armour-alert', 'alertBeast': 'beast-alert', 'rally': 'rally',
    'roar': 'boss-roar', 'entrance': 'boss-wakes', 'slam': 'slam', 'crash': 'crash', 'anchorSwing': 'anchor-swing', 'anchorThrow': 'anchor-throw', 'cannons': 'cannons',
    'ember': 'fire-cast', 'emberBig': 'fire-big', 'blast': 'fire-blast', 'flame': 'fire-wave', 'steam': 'steam', 'ward': 'ice', 'freeze': 'ice', 'thunder': 'thunder',
    'prayer': 'prayer', 'heal': 'heal', 'shelter': 'shelter', 'judge': 'judge', 'boon': 'boon',
    'hex': 'hex', 'hexBig': 'hex-big', 'harvest': 'harvest', 'dread': 'dread', 'curse': 'curse', 'ghostGo': 'ghost-go', 'ghostCome': 'ghost-come', 'riseUp': 'rise-up',
    'aim': 'aim', 'bowShot': 'bow', 'bowBig': ('bow', .86), 'shot': ('bow', .95), 'boltStopped': 'arrow-stopped', 'arrowRain': 'arrow-rain',
    'chargeReady': 'charge-ready', 'chargedSword': 'charge-sword', 'chargedMace': 'charge-mace', 'chargedBow': 'charge-bow', 'chargedStaff': 'charge-staff',
    'chestOpen': 'chest-open', 'coins': 'coins', 'spoils': 'loot-drop', 'treasure': 'treasure', 'take': 'take', 'buckle': 'buckle', 'paper': 'paper', 'drink': 'drink', 'fragment': 'fragment',
    'gateOpen': 'gate', 'barsFall': 'bars-fall', 'barsRise': 'bars-rise', 'exitOpen': 'exit-open', 'wallBreak': 'wall-break', 'wallHit': 'wall-hit', 'plate': 'stone-plate', 'scrape': 'stone-scrape',
    'spikesUp': 'spikes-up', 'spikesWarn': 'spikes-warn', 'bladePass': 'blade-pass', 'snareSet': 'snare-set', 'snareShut': 'snare-shut',
    'click': 'click', 'denied': 'denied', 'clear': 'clear', 'victory': 'victory', 'defeat': 'defeat', 'solved': 'solved', 'undone': 'undone', 'levelUp': 'level-up', 'toll': 'puzzle-bell', 'drip': 'drip',
}
# decibels over the sound it replaces: a dark sound of the same measured loudness is sooner lost behind a fight than a ringing one
TRIM = {'chestOpen': 4, 'coins': 4, 'spoils': 3, 'ember': 2, 'entrance': 1, 'hurt': 1, 'die_skeleton': 2, 'die_bonecaller': 2}


HUGE = ('roar', 'entrance', 'cannons', 'slam')


def mark(cue):
    """How loud a cue is to be: as it was, within bounds. A blow that lands is always heard, whatever it lands on."""
    want = synthesised(cue) + TRIM.get(cue, 1 if cue.startswith(('hurt_', 'die_')) else 0)
    if cue.startswith('hit') or cue == 'block': want = min(-19.5, max(-23, want))
    if cue == 'boneStopped': want = -30
    return min(want, -12 if cue in HUGE else -13)


def masters(name):
    """The takes of a set, the room it is heard in, and how much of that room. The click carries its own, and nothing else has so small a one."""
    pick = next((k for k, v in PICKED.items() if v == name), None)
    if pick:
        c = CUES[(int(pick[:-1]), pick[-1])]
        kind = 'wet' if c['space'][0] == 'cell' else 'dry'
        return [f"{HERE}/out/{kind}/{int(pick[:-1]):02d}{pick[-1]}_{v + 1}.wav" for v in range(c['n'])], c['space']
    c = MORE[name]
    return [f'{HERE}/more/{name}_{v + 1}.wav' for v in range(c['n'])], c['space']


def mp3(x, path, quality):
    top = np.abs(x).max()
    sf.write(path, x * min(1, .97 / top), SR, format='MP3', subtype='MPEG_LAYER_III', compression_level=quality, bitrate_mode='VARIABLE')
    y, _ = sf.read(path)
    assert abs(len(y) - len(x)) < 5000 and .01 < np.abs(y).max() <= 1.1, (path, len(x), len(y), np.abs(y).max())


def synthesised(cue):
    files = sorted(glob.glob(f'{HERE}/current/{cue}.*.wav'))
    assert files, 'no synthesised ' + cue
    return np.mean([loud(st(S.resample_poly(sf.read(f, dtype='float64')[0], 3, 2)))[1] for f in files])


def bank():
    sets, cues, total = {}, {}, 0
    for f in glob.glob(OUT + '/*.mp3'): os.remove(f)
    for name in dict.fromkeys(c if isinstance(c, str) else c[0] for c in CUE.values()):
        files, (kind, wet) = masters(name)
        takes = [sf.read(f, dtype='float64')[0] for f in files]
        for v, x in enumerate(takes): mp3(x, f'{OUT}/{name}-{v + 1}.mp3', .5)
        sets[name] = dict(takes=takes, room=None if kind == 'cell' else kind, wet=wet)
        total += sum(len(x) for x in takes) / SR
    for kind in ('hall', 'vault'):
        x = room(kind)
        assert np.abs(x).max() < .97, kind
        mp3(x, f'{OUT}/room-{kind}.mp3', .3)
    for cue, c in CUE.items():
        name, rate = c if isinstance(c, tuple) else (c, 1)
        new = [speed(x, rate) if rate != 1 else x for x in sets[name]['takes']]
        gain = 10 ** ((mark(cue) - np.mean([loud(x)[1] for x in new])) / 20)
        top = max(np.abs(x).max() for x in new)
        if gain * top > 1.1: print(f'{cue}: held {todb(gain * top):.1f} dB under its mark'); gain = 1.1 / top
        cues[cue] = (name, gain, rate)
    unused = (set(PICKED.values()) | set(MORE)) - set(sets)
    assert not unused, unused
    lines = ['/** Made by tools/audio/pack.py: which recordings each cue is, how loud, how fast, and the room they are heard in. Change it there. */', "import type { SoundName } from './synth';", '',
             '/** takes: files, name-1.mp3 and on. room, wet: which of the two stone rooms answers it, and how loudly, in decibels. */',
             'export interface TakeSet {', '  takes: number;', "  room?: 'hall' | 'vault';", '  wet?: number;', '}', '', 'export const SETS = {']
    for name, s in sets.items(): lines.append(f"  '{name}': {{ takes: {len(s['takes'])}" + (f", room: '{s['room']}', wet: {s['wet']}" if s['room'] else '') + ' },')
    lines += ['} satisfies Record<string, TakeSet>;', '', 'export type SetName = keyof typeof SETS;', '', 'export interface Cue {', '  set: SetName;', '  gain: number;', '  rate: number;', '}', '',
              '/** Any cue not here is synthesised. */', 'export const BANK: Partial<Record<SoundName, Cue>> = {']
    for cue, (name, gain, rate) in cues.items(): lines.append(f"  {cue}: {{ set: '{name}', gain: {gain:.3f}, rate: {rate} }},")
    lines.append('};\n')
    open(ROOT + '/src/client/audio/bank.ts', 'w', encoding='utf8', newline='\n').write('\n'.join(lines))
    size = sum(os.path.getsize(f) for f in glob.glob(OUT + '/*.mp3'))
    print(len(cues), 'cues', len(sets), 'sets', len(glob.glob(OUT + '/*.mp3')), 'files', round(total), 'seconds', round(size / 1e6, 2), 'MB')


def credits():
    man = json.load(open(HERE + '/manifest.json'))
    picked, more = json.load(open(HERE + '/used.json')), json.load(open(HERE + '/more/used.json'))
    used = {v: picked[k] for k, v in PICKED.items()} | {k: more[k] for k in MORE}
    files = sorted({f for l in used.values() for f in l})
    assert all(man[f]['licence'].startswith('CC0') for f in files)
    pages = {}
    for f in files: pages.setdefault(man[f]['page'], []).append(f)
    usc = [k for k, l in used.items() if any('/usc/' in f for f in l)]
    cues = {}
    for cue, c in CUE.items(): cues.setdefault(c if isinstance(c, str) else c[0], []).append(cue)
    out = [f'''# Sound credits and licence

The files in this folder are the recorded sounds of Realms of Satis, last made on {datetime.date.today():%d %B %Y}. Each is several recordings cut, layered and processed by the scripts in `tools/audio`.

Every recording used is marked **CC0 1.0 Universal** (https://creativecommons.org/publicdomain/zero/1.0/), which allows use, change and redistribution, sold or free, without credit. The mark was read from each archive.org item's own record (`licenseurl`) at download. The two `room-` files are computed from the shape of a room, not recorded, and come from no one else.

## Where they come from

- **The Designer's Choice SFX Collection**, recorded and uploaded by Nicholas A. Judy himself.
- **USC Optical Library (Red and Gold) and Sunset Editorial (SSE)**, film sound effects given to USC Cinema, restored by Craig Smith and hosted by the Internet Archive.

**One caution.** The first was marked CC0 by the person who made it. The second was marked CC0 by the archive that hosts it, on behalf of a donated collection whose recordists are mostly unknown, which is a weaker title. The sets that use it are marked below, so that they can be replaced if only first-party CC0 will do.

## By set

{len(used)} sets, {len(usc)} of them with something from USC in them. *Picked* are the options chosen at the audition; the others follow their direction.

| Set | Heard as | Recordings | USC |
|---|---|---|---|''']
    for name, l in used.items():
        pick = next((f' (picked, {k})' for k, v in PICKED.items() if v == name), '')
        out.append(f"| {name}{pick} | {', '.join(cues[name])} | {len(l)} | {'yes' if name in usc else 'no'} |")
    out.append(f'\n## Every recording ({len(files)})\n')
    for page, l in sorted(pages.items()):
        out.append(f"### {man[l[0]]['author']}\n\nItem: {page}  \nLicence: CC0 1.0\n")
        for f in l: out.append(f"- [{man[f]['title']}]({man[f]['file'].replace('(', '%28').replace(')', '%29')}), in {', '.join(k for k, v in used.items() if f in v)}")
        out.append('')
    open(OUT + '/CREDITS.md', 'w', encoding='utf8', newline='\n').write('\n'.join(out))
    print(len(files), 'recordings', sum('/usc/' in f for f in files), 'from USC')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if 'credits' not in sys.argv: bank()
    credits()
