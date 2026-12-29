"""The cues. Every layer is a slice of a licensed recording; nothing here is an oscillator."""
import glob, json, os, sys, functools
from dsp import *
RNG = np.random.default_rng(11)
SPEECH = {'R27-16': [(18, 26)], 'R27-18': [(1.9, 11.5), (14, 19.7)], 'WOODImpt_Cutting': [(10, 11)]}  # spoken slates found on the archive tapes
USED = {}; SLICES = set(); THR = [None]; NOW = [None]; CUES = {}

@functools.lru_cache(None)
def find(p):
    g = sorted(glob.glob(os.path.join(HERE, 'src/*/*' + p + '*'))); assert g, 'no source ' + p; return g[0]
def align(x, pre=.0015, thr=-22):
    thr = THR[0] or thr
    m = np.abs(hp(x, 100)).max(1); i = np.nonzero(m > m.max() * db(thr))[0][0]; return fade(x[max(0, i - int(pre * SR)):], .0008, .02)
def T(p, a=0, b=None, al=True, s=1.0, dn=0):
    """A take: source, start, end; aligned to its attack, varispeeded, optionally denoised."""
    f = find(p); SLICES.add((f, round(a, 2), round(b or -1, 2))); USED.setdefault(NOW[0], set()).add(os.path.relpath(f, HERE).replace('\\', '/')); x = load(f, a, b)
    if dn: x = denoise(np.concatenate([x, load(f, a, b)]) if len(x) < 6000 else x, dn)[:len(x)]
    if al: x = align(x)
    return speed(x, s) if s != 1 else x
@functools.lru_cache(None)
def evs(p, n=24, longest=2.0, gap=.12):
    bad = SPEECH.get(p, []); return sorted(sorted([e for e in events(find(p), longest=longest, gap=gap) if not any(a < e[1] and e[0] < b for a, b in bad)], key=lambda e: -e[2])[:n])
def E(p, k, s=1.0, extra=.12, n=24, longest=2.0, **kw):
    e = evs(p, n, longest); a, b, _ = e[k % len(e)]; return T(p, a, b + extra, s=s, **kw)
def glide(x, r0, r1, curve=1.0):
    n = len(x); pos = [0.0]; r = r0
    m = int(n / min(r0, r1)); u = np.linspace(0, 1, m) ** curve; pos = np.cumsum(r0 + (r1 - r0) * u); pos = pos[pos < n - 1]
    return np.stack([np.interp(pos, np.arange(n), x[:, c]) for c in (0, 1)], 1)
def quick(x, thr=-9): 
    m = env(mono(hp(x, 80)), .004, .03); i = np.nonzero(m > m.max() * db(thr))[0][0]; return fade(x[max(0, i - int(.012 * SR)):], .012, .02)
def cut(x, d, r=.06): return fade(x[:int(d * SR)], 0, r)
def swell(x, up): return x * np.minimum(1, np.arange(len(x)) / SR / up)[:, None] ** 1.5
def rev(x): return x[::-1].copy()
def norm(x): return x / (np.abs(x).max() + 1e-9)

def cue(id, title, opt, label, note, target=-17, space=('hall', -15), n=1):
    def deco(f):
        CUES[(id, opt)] = dict(id=id, title=title, opt=opt, label=label, note=note, target=target, space=space, n=n, f=f); return f
    return deco

def air(x, k=0, lo=1400, gain=-13, s=.8, fast=.006):
    b = T('Steam_Hiss', .5 + k, 4.5 + k, al=False, s=s) if k % 2 else np.concatenate([T('Panting_Slow', .1, 3.9, al=False, s=.9)] * 2)
    b = np.concatenate([b] * (1 + len(x) // len(b)))[:len(x)]; b = b / (np.sqrt(S.fftconvolve(b ** 2, np.ones((2400, 1)) / 2400, 'same', axes=0)) + 1e-4)
    drive = np.abs(hp(mono(x), 250) if x.ndim == 1 else mono(hp(x, 250))); e = env(drive, .001, fast); g = env(drive, .02, .12)
    y = shelf(lp(hp(b * (e * .75 + g * .25)[:, None], lo), 11000, 1), 5000, -3)
    return x + y * (np.abs(x).max() / (np.abs(y).max() + 1e-9)) * db(gain)
def rasp(x, k=0, voice=-15): return air(x, k, lo=420, gain=20, fast=.004) * 1.0 + 0 * x if voice < -40 else mix((air(x, k, lo=420, gain=30, fast=.004), 0), (x, voice))
def excite(x, f=900, gain=-9):
    h = hp(sat(hp(x, f), 18), f * 2.2); return x + h * (np.abs(x).max() / (np.abs(h).max() + 1e-9)) * db(gain)
# ---------------------------------------------------------------- shared material
def subhit(k=0, f=130, d=.35):
    a, b = [(3.0, 3.9), (8.32, 9.3), (5.83, 6.8)][k % 3]; return fade(lp(cut(T('Giant_Tub', a, b), d, .2), f, 3), .001, .1)
def boxing(k, s=.8): return tail(hp(E('Boxing_Glove', k, s, n=20), 58, 3), .05, .45)
def body(k, s=.85): return tail(hp(E('CU_Swish_Impact', k, s, n=20), 58, 3), .05, .45)
def crack(k, s=.7):
    p, n = [('Branch_Snaps', 10), ('Twig_Medium_Snaps', 10), ('Simulated_Using_Celery', 20), ('Twig_Small_Medium', 6), ('Branch_Snaps', 10)][k % 5]
    return tail(sat(hp(E(p, k * 3 + 1, s, n=n, extra=.05), 130), 9), .06, .4)
def boneknock(k, s=.62): return sat(hp(cut(E('Skeleton_Bones', k, s, n=60, extra=.04), .13, .08), 130), 5)  # one knock only: a run of them ticks

def scatter(seed, dur=1.1, count=20, first=.03, s=(.5, .82), bright=6500, width=.7, dense=1.9):
    """Loose pieces dropping: thick at first, then stragglers, each a different take, darker as they settle."""
    r = np.random.default_rng(seed); L = []
    for i in range(count):
        u = r.random() ** dense; t = first + u * dur; k = int(r.integers(0, 60)); sp = r.uniform(*s); c = r.random()
        x = boneknock(k, sp) if c < .55 else cut(E('Sticks_Popsicle', k, sp * .8, n=24, extra=.02), .16, .1) if c < .72 else crack(k, sp * .9) if c < .88 else E('Brick_Drop', k, sp * 1.25, n=8, extra=0)
        L.append((lp(x, bright * (1 - .55 * u), 1), -2 - 15 * u - r.uniform(0, 7), t, r.uniform(-width, width)))
        if r.random() < .5: L.append((lp(x, bright * .6, 1), L[-1][1] - 9, t + r.uniform(.05, .11), L[-1][3]))  # it bounces once
    return mix(*L)
def grit(k, d=.7, s=.8): 
    a, b = [(0, 1.1), (2.7, 3.6), (4.97, 5.8), (7.2, 8.2)][k % 4]; return hp(cut(T('Small_Stones_Kicked', a, b, s=s), d, .3), 180)

# ---------------------------------------------------------------- 1 skeleton hurt
SK = 'Skeleton hurt'
@cue(1, SK, 'A', 'Dry fracture', 'Old bone splitting under a blow: low, close and short, with weight behind it and no pitched knock.', -18, ('hall', -17), 4)
def _(v):
    return mix((sat(peak(crack(v, .58), 420, 4), 6), 0), (crack(v + 7, .8), -7, .012), (shelf(boxing(v, .8), 1500, -6), -3), (cut(E('Flesh_Crunching', v * 2, .7), .16), -10, .01), (boneknock(v * 5 + 2, .55), -13, .07, .2), (grit(v, .3), -20, .03, -.2))
@cue(1, SK, 'B', 'Splintering', 'A longer, rougher break with splinters coming away and pieces shifting in the ribcage.', -18, ('hall', -16), 4)
def _(v):
    a = [(.45, .8), (8.22, 8.7), (14.51, 14.85), (33.62, 34.0)][v]
    return mix((shelf(sat(T('R27-16', *a, s=.82, dn=8), 5), 3000, 3), 0), (crack(v + 2, .62), -3, .0), (body(v + 2, .8), -4), (scatter(40 + v, .22, 4, .06, (.5, .7), 4500, .35), -11), (boneknock(v * 7 + 4, .7), -14, .11, -.2))
@cue(1, SK, 'C', 'Fracture and dead breath', 'The dry fracture, with a hollow, voiceless rasp forced out of the thing.', -18, ('hall', -15), 4)
def _(v):
    w = [(5.38, 6.0), (12.85, 13.7), (6.95, 7.6), (.35, 1.1)][v]; r = peak(hp(speed(T('dying_man', *w, dn=14), .74), 170), 900, 5); br = hp(E('Panting_Slow', v, .6, n=8, longest=.7), 500)
    return mix((sat(crack(v + 1, .6), 6), 0), (boxing(v + 4, .8), -4), (boneknock(v * 4 + 9, .55), -12, .06), (fade(cut(rasp(r, v), .5, .3), .03), -9, .035), (fade(cut(br, .5, .3), .04), -15, .04))

# ---------------------------------------------------------------- 2 skeleton death
SD = 'Skeleton death'
@cue(2, SD, 'A', 'Collapse on stone', 'The spine gives, the frame drops, and the pieces settle unevenly across the floor.', -17, ('hall', -13), 3)
def _(v):
    return mix((sat(crack(v + 3, .52), 7), -1), (crack(v + 9, .7), -5, .05), (boxing(v, .7), -3, .02), (scatter(100 + v, 1.15, 26, .16), -2, .05), (lp(E('Brick_Drop', v + 1, .62, n=8), 2500), -4, .27 + .03 * v), (subhit(v), -5, .27 + .03 * v), (grit(v, 1.0, .7), -13, .34))
@cue(2, SD, 'B', 'Crushed to rubble', 'Heavier and lower: bone breaking up like masonry, with dust and grit falling after it.', -17, ('hall', -13), 3)
def _(v):
    rk = [(.21, 1.2), (2.64, 3.6), (6.66, 7.5)][v]
    return mix((sat(crack(v + 5, .48), 8), -1), (shelf(T('ROCKCrsh_Heavy', *rk, s=.9, dn=8), 3500, 4), -4, .16), (scatter(130 + v, .9, 18, .12, (.42, .65), 5000), -3, .03), (cut(E('R27-16', v * 3 + 1, .7, n=14, dn=8), .5, .3), -6, .03), (subhit(v + 1), -3, .18), (grit(v + 1, 1.1, .6), -9, .3, .2), (hp(cut(T('G43-05', 20 + v * 2, 22 + v * 2, al=False, dn=10), 1.4, .9), 300), -19, .35, -.2))
@cue(2, SD, 'C', 'Collapse and last breath', 'The stone-floor collapse under a long, failing exhale.', -17, ('hall', -12), 3)
def _(v):
    w = [(6.95, 8.8), (.31, 1.7), (3.8, 5.1)][v]; r = peak(hp(glide(T('dying_man', *w, dn=14), .82, .55), 150), 800, 4)
    return mix((sat(crack(v + 4, .52), 7), -2), (boxing(v + 6, .72), -4, .02), (scatter(160 + v, 1.2, 24, .2), -3, .08), (fade(rasp(r, v), .04, .6), -8, .06), (subhit(v), -6, .3), (lp(E('Brick_Drop', v + 4, .6, n=8), 2300), -6, .3), (grit(v + 2, 1.0, .65), -15, .4))

# ---------------------------------------------------------------- 3 blade on bone
@cue(3, 'Blade on bone', 'A', 'Hard chop', 'Steel edge first, then the dry crack beneath it.', -17, ('hall', -17), 3)
def _(v): return mix((lp(E('CU_Sword_Hits', v, .85, n=6), 9000), -8), (sat(crack(v + 6, .6), 6), 0, .004), (body(v, .8), -3, .002), (cut(E('Flesh_Crunching', v * 3 + 1, .75), .22, .15), -14, .01), (scatter(200 + v, .25, 4, .05, (.55, .75), 4500, .4), -14))
@cue(3, 'Blade on bone', 'B', 'Cleave', 'A heavier cut that lodges and tears free.', -17, ('hall', -16), 3)
def _(v): return mix((T('R27-01', *[(3.11, 3.6), (12.07, 12.6), (18.17, 18.8)][v], s=.85, dn=8), -9), (sat(crack(v + 2, .5), 8), 0, .006), (shelf(E('WOODImpt_Cutting', v, .75, n=8, dn=6), 200, 3, False), -4, .004), (subhit(v), -6), (cut(E('Flesh_Crunching', v * 2 + 4, .6), .3, .15), -11, .03))

# ---------------------------------------------------------------- 4 blade on flesh
F = 'Blade on flesh'
def wet(v, s=.7): return cut(hp(T('Bloody_Splash', *[(.1, .8), (2.09, 2.9), (4.11, 4.9)][v % 3], s=s), 200), .32, .2)
@cue(4, F, 'A', 'Deep cut', 'Cloth and meat parting, a dull body under it, a little wet at the end.', -17, ('hall', -19), 4)
def _(v): return mix((body(v, .82), 0), (shelf(T('R26-30', *[(3.93, 4.35), (7.61, 8.05), (12.0, 12.4), (16.56, 16.95)][v], s=.9, dn=10), 5000, 3), -7), (wet(v, .8), -11, .03), (cut(T('CLOTHRip_CU_Single', .05 + .1 * v, .6, s=1.1), .12, .06), -13, .004), (cut(E('Flesh_Crunching', v * 3 + 2, .62), .2, .12), -12, .015))
@cue(4, F, 'B', 'Heavy and brutal', 'More mass and a crunch inside: suits mace, axe and charged blows too.', -16.5, ('hall', -18), 4)
def _(v): return mix((sat(E('R19-27', v, .85, n=4), 5), 0), (body(v + 5, .7), -3, .003), (subhit(v), -5), (crack(v + 1, .55), -10, .012), (wet(v + 1, .62), -9, .025), (cut(E('Flesh_Crunching', v * 2 + 1, .55), .28, .16), -9, .02))
@cue(4, F, 'C', 'Restrained', 'Dry, short and close. The least gory; holds up best when heard hundreds of times.', -18, ('hall', -20), 4)
def _(v): return mix((boxing(v + 2, .82), 0), (body(v + 9, .95), -5, .002), (cut(T('CLOTHRip_CU_Single', .1 + .1 * v, .6), .09, .05), -12), (shelf(E('WOODImpt_Cutting', v + 2, .8, n=8, dn=8), 2500, -3), -9, .003))

# ---------------------------------------------------------------- 5 weapon on armour
A5 = 'Weapon on armour'
def helm(k, s=.9): return T('armor_helmet', *[(1.61, 2.1), (24.06, 24.6), (13.53, 14.0), (32.87, 33.35), (35.98, 36.5)][k % 5], s=s, dn=8)
@cue(5, A5, 'A', 'Blade glances off plate', 'Edge bite, plate buckling, harness shifting. The ring is cut short, as a worn suit would.', -17, ('hall', -17), 4)
def _(v): return mix((swords(v * 4 + 1, .8), -5), (sat(helm(v, .85), 5), 0), (tail(lp(T('Railing_Hit_0' + str(v % 2 + 1), 0, .8, s=[.9, .8, 1.05, .7][v]), 5000), .03, .5), -6), (body(v + 1, .75), -3), (cut(E('CHAINMvmt_CU_Chains_Rust', v * 2, .8, n=12, longest=.4), .3, .2), -19, .04))
@cue(5, A5, 'B', 'Mace into plate', 'Blunt weight: a deep dent and a groan from the metal.', -16.5, ('hall', -16), 4)
def _(v): return peak(mix((sat(T('Giant_Tub', *[(3.02, 3.8), (8.33, 9.2), (5.84, 6.7), (3.02, 3.8)][v], s=[1, .9, .95, .84][v]), 6), 0), (helm(v + 1, .7), -3), (tail(T('Railing_Hit_02', 0, .9, s=[.62, .7, .56, .66][v]), .05, .6), -5), (boxing(v, .65), -3), (lp(E('CU_Sword_Hits', v, .6, n=6), 5000), -14)), 300, -9, 1.4)

# ---------------------------------------------------------------- 6-8 shield and parry
B6 = 'Shield block'
def board(k, s=.8): return E('Board_Hits', k, s, n=10)
def axe(k, s=.85): return cut(E('R27-18', k, s, n=4, dn=8), .42, .25)
def swords(k, s, d=.45): return cut(E('Swords_Fighting', k, s, n=24, extra=.05, longest=.5), d, .3)
@cue(6, B6, 'A', 'Oak and iron', 'A planked shield with an iron rim, taking it on the arm.', -17, ('hall', -17), 4)
def _(v): return mix((sat(axe(v + 1, .8), 4), 0), (tail(board(v, .62), .04, .3), -6), (body(v, .7), -3), (tail(swords(v * 3 + 2, .72), .03, .35), -11), (subhit(v), -7), (helm(v, .8), -10, .01))
@cue(6, B6, 'B', 'Steel heater', 'A metal-faced shield: denser and brighter, still no bell tone.', -17, ('hall', -16), 4)
def _(v): return mix((sat(helm(v + 2, .75), 6), 0), (tail(T('Railing_Hit_01', 0, .5, s=[.8, .7, .9, .75][v]), .03, .35), -4), (E('CU_Sword_Hits', v, .75, n=6), -7), (body(v + 3, .72), -2), (subhit(v + 1), -6))
@cue(7, 'Guard broken', 'A', 'Shield torn aside', 'The block fails: wood splits, metal wrenches, the stance goes.', -16, ('hall', -14), 2)
def _(v): return mix((sat(axe(v + 3, .62), 6), 0), (cut(E('R27-16', v * 4 + 2, .7, n=14, dn=8), .6, .35), -5, .02), (tail(T('Railing_Hit_02', 0, 1.2, s=.55 + .06 * v), .1, .8), -6), (subhit(v), -2), (helm(v, .62), -4, .03), (scatter(300 + v, .5, 6, .12, (.5, .7), 4000), -14, .05), (E('CHAINHndl', v + 1, .7, n=8, longest=.8), -18, .1))
P8 = 'Parry'
@cue(8, P8, 'A', 'Steel turned aside', 'Two real blades meeting hard, then a scrape as one slides off.', -16.5, ('hall', -14), 3)
def _(v): return mix((sat(swords(v * 5 + 3, .92), 3), 0), (T('R26-33', *[(5.07, 5.75), (27.47, 28.15), (31.94, 32.6)][v], s=.92, dn=8), -5), (body(v, .75), -5), (cut(T('Hits_Scrapes_Shings', 48.83, 49.35, al=False, s=[.9, .8, 1][v]), .4, .25), -13, .03, .25))
@cue(8, P8, 'B', 'Greatsword bind', 'Longer blades and more mass, ringing low into the hall.', -16.5, ('hall', -12), 3)
def _(v): return mix((T('R26-33', *[(.74, 1.44), (23.42, 24.1), (41.46, 42.15)][v], s=.68, dn=8), 0), (sat(swords(v * 4 + 6, .66), 4), -2), (subhit(v), -4), (helm(v, .7), -7), (tail(T('R27-03', *[(2.56, 3.5), (17.18, 17.9), (23.89, 24.7)][v], s=.6, dn=10), .1, 1.2), -10, .01))
@cue(8, P8, 'C', 'Deflect with impact', 'Made to be unmistakable in a fight: hard clash, deep hit, and the room answering.', -16, ('vault', -11), 3)
def _(v): return mix((sat(E('CU_Sword_Hits', v + 1, .8, n=6), 6), 0), (swords(v * 3 + 1, .85), -3), (subhit(v, 160, .5), -1), (T('R26-32', *[(.88, 1.35), (19.87, 20.35), (28.03, 28.5)][v], s=.75, dn=8), -6), (boxing(v, .6), -3), (cut(hp(rev(T('Hits_Scrapes_Shings', 48.83, 49.3, al=False)), 800), .3), -24, 0))

# ---------------------------------------------------------------- 9-10 people
def man(x, drop=-2, drive=5): return excite(shelf(peak(sat(peak(hp(pitch(x, drop), 110), 260, -4), drive, .6), 1100, 3, .8), 2200, 7), 1000, -12)
H = 'Your own hurt'
@cue(9, H, 'A', 'Short and winded', 'A tight, unwilling grunt with the blow landing under it. No yelping.', -18, ('hall', -19), 4)
def _(v): return mix((man(cut(E('Grunts_Efforts', [1, 3, 4, 5][v], n=6, dn=10), .38, .12), [-3, -2.5, -3.5, -2][v]), 0), (shelf(boxing(v, .8), 1000, -6), -9), (cut(E('CHAINMvmt_CU_Chains_Rust', v, .8, n=12, longest=.3), .25, .15), -24, .03))
@cue(9, H, 'B', 'Hurt through the teeth', 'Rougher film-library voices, older and more desperate.', -18, ('hall', -18), 4)
def _(v):
    s = [('R15-27', 2.63, 2.95), ('VOXEfrt_Man_Grunts', 14.04, 14.4), ('R15-29', 13.5, 13.85), ('VOXEfrt_Man_Grunts', 3.55, 3.76)][v]
    return mix((shelf(man(T(*s, dn=14), -1, 6), 3500, 5), 0), (hp(cut(E('Gasps_Short', v, .9, n=6, dn=8), .25, .15), 900), -14, .02), (shelf(body(v, .85), 1000, -6), -9))
M = 'Man killed'
def fall(v, s=.85): return mix((E('CU_Swish_Impact', v + 3, .62, n=20), 0), (T(*[('G24-10-', 2.0, 3.2), ('G24-02', 4.63, 5.6), ('G24-02', 7.99, 9.1)][v % 3], s=s, dn=10), -3), (subhit(v), -5), (T('Bodyfall_On_Grass', .08, 1.0, s=.8), -11, .01), (E('CHAINHndl', v, .75, n=8, longest=.9), -17, .03))
@cue(10, M, 'A', 'Cut off mid-cry', 'A raw shout that fails, then the body and its gear reaching the floor.', -17, ('hall', -14), 3)
def _(v):
    x = [T('Scream_Man_03', 0, .85, dn=8), T('Scream_Man_02', .02, 1.0, dn=8), T('Scream_Angry', .05, .95, dn=8)][v]; x = fade(glide(x, .88, .68, 1.6), .004, .4)
    return mix((sat(shelf(hp(x, 110), 6000, -4), 5, .5), 0), (wet(v, .7), -13, .02), (fall(v), -2, .72 + .05 * v))
@cue(10, M, 'B', 'Last breath', 'Grim and quiet: a choked grunt, a long wheeze, then dead weight.', -18, ('hall', -13), 3)
def _(v):
    g = man(T(*[('R15-29', 5.69, 6.1), ('VOXEfrt_Man_Grunts', 1.53, 1.85), ('R15-27', 3.2, 3.7)][v], dn=14), -3, 6); w = T('dying_man', *[(7.3, 8.8), (.45, 1.7), (13.9, 15.2)][v], dn=16)
    return mix((shelf(g, 3500, 4), 0), (fade(shelf(peak(hp(speed(w, .9), 150), 1200, 5), 4000, 6), .08, .5), -4, .22), (fall(v + 1), -2, .85))

# ---------------------------------------------------------------- 11-12 beasts
MH = 'Monster hurt'
def beast(p, a, b, s, dn=10): return excite(shelf(peak(hp(T(p, a, b, s=s, dn=dn), 50), 200, -3, .8), 1100, 7), 700, -10)
@cue(11, MH, 'A', 'Big predator', 'Lion and big-cat snarls dropped in pitch, with breath and spit on top.', -17, ('hall', -16), 4)
def _(v):
    a = [('Lion_growl_snarl', 11.95, 12.9), ('Lion_growls_close', .5, 1.2), ('G12-30', 35.4, 36.3), ('Lion_growl_snarl', 22.2, 23.0)][v]
    return mix((sat(cut(quick(beast(*a, .74), -12), .75, .4), 6), 0), (sat(cut(beast('Monster_Growls_and_roars', *[(9.95, 10.8), (16.3, 17.2), (21.0, 21.9), (27.3, 28.2)][v], .85), .65, .35), 4), -5, .01), (hp(cut(E('Aggessive_Dog', v, .62, n=5, longest=.8), .55, .3), 500), -11, .02), (body(v, .7), -8))
@cue(11, MH, 'B', 'Deep-chested brute', 'Slower and lower, for trolls, miners and the furnace guard.', -17, ('hall', -15), 4)
def _(v):
    a = [('big_cat', 12.6, 13.8), ('Panther_growl', 1.6, 2.8), ('big_cat', 33.0, 34.1), ('Panther_growl', 29.3, 30.4)][v]
    h = pitch(E('Grunts_Efforts', [0, 1, 3, 5][v], n=6, dn=10), -8)
    return mix((shelf(sat(cut(quick(beast(*a, .95), -11), .8, .45), 9), 900, 5), -1), (sat(peak(h, 500, 4), 9), 0), (hp(cut(E('Bull_Growls', [4, 1, 4, 0][v], .8, n=6, longest=.8), .5, .3), 250), -9, .03), (subhit(v), -8))
MD = 'Monster death'
def topple(v): return mix((T(*[('R15-19', 6.09, 6.55), ('G24-10-', 4.11, 5.3), ('G24-10-', 12.53, 13.7)][v % 3], s=.7, dn=8), 0), (subhit(v, 110, .6), 0), (E('CU_Swish_Impact', v + 6, .5, n=20), -2), (T('ROCKCrsh_Heavy', *[(.21, 1.2), (2.64, 3.6), (6.66, 7.5)][v % 3], s=.8, dn=8), -12, .02), (grit(v, .9, .6), -16, .06))
@cue(12, MD, 'A', 'Felled predator', 'A full roar that breaks and sinks, then real mass hitting stone.', -16.5, ('hall', -13), 3)
def _(v):
    a = [('roars_snarls_1', 13.7, 15.3), ('Lion_growl_snarl', 4.3, 6.2), ('Lion_growl_snarl', 28.2, 29.7)][v]
    return mix((sat(fade(glide(beast(*a, 1), .86, .5, 1.4), .02, .8), 7), 0), (sat(fade(glide(beast('Monster_Growls_and_roars', *[(11.3, 13.2), (1.3, 3.3), (28.6, 29.8)][v], 1), .95, .55), .02, .7), 5), -4, .02), (hp(cut(E('Aggessive_Dog', v + 1, .5, n=5, longest=1), 1.1, .7), 600), -14, .05), (sat(topple(v), 6), 4, 1.45))
@cue(12, MD, 'B', 'Something older', 'Slowed animal voices with a long throat rattle, for the larger things below.', -16.5, ('vault', -13), 3)
def _(v):
    a = [('Elephant_grunt', 18.9, 21.4), ('Elephant_grunt', 11.8, 14.3), ('R19-12', 27.0, 29.6)][v]
    return mix((sat(shelf(fade(glide(beast(*a, 1), .95, .6), .04, .9), 700, 5), 10), 0), (sat(fade(beast('big_cat', *[(1, 3.4), (21.5, 24), (50, 51.8)][v], .8), .08, .8), 8), -3, .1), (fade(peak(hp(speed(T('dying_man', *[(6.95, 8.8), (3.8, 5.1), (.31, 1.7)][v], dn=14), .5), 100), 500, 6), .2, 1), -9, .7), (sat(topple(v + 1), 6), 4, 2.1))

# ---------------------------------------------------------------- 13-15 fire and ice
def crackle(a, d, s=.9): return hp(fade(T('Small_Crackling_Sim', a, a + d, al=False, s=s), .05, d * .6), 250)
def torch(k, s=.8): return T('R27-33', *[(3.84, 4.5), (5.9, 7.2), (9.6, 11.0), (15.2, 15.95)][k % 4], al=False, s=s, dn=8)
FC = 'Fire spell cast'
@cue(13, FC, 'A', 'Thrown flame', 'A real torch swung past the microphone, pushed until it roars, with sparks in its wake.', -18, ('hall', -16), 3)
def _(v): return mix((shelf(sat(cut(quick(torch(v, .8)), .95, .6), 7), 2500, 5), 0), (fade(cut(T('Swoosh_Huge', .3, 2.2, al=False, s=1.35), .9, .5), .03), -6), (E('Gas_Stove_Ignite', v + 2, .5, n=8, longest=.4), -9), (crackle(12.1 + v * 7, 1.1), -13, .12), (subhit(v), -11, .02))
@cue(13, FC, 'B', 'Furnace breath', 'Pressure first, then a low jet of flame. Slower and more dangerous.', -17.5, ('hall', -15), 3)
def _(v): return mix((shelf(sat(cut(quick(T('Flame_thrower', *[(.62, 2.4), (17.65, 19.6), (25.1, 27.0)][v], al=False, s=.95, dn=6), -11), 1.35, .9), 6), 1800, 6), 0), (fade(cut(T('gas_jets', *[(10.3, 11.8), (16.2, 17.4), (13.1, 14.0)][v], al=False, dn=6), 1.0, .6), .04), -5, .02), (crackle(28 + v * 5, 1.3), -14, .15), (fade(cut(T('Steam_Hiss', 1 + v, 2.2 + v, al=False, s=.6), 1.0, .7), .08), -17, .05), (subhit(v), -5))
FB = 'Fire blast'
@cue(14, FB, 'A', 'Detonation', 'A crack, a deep push of air, then burning debris coming down.', -15.5, ('hall', -13), 2)
def _(v): return mix((sat(fade(T('Thunder_Sharp', *[(.2, 1.9), (5.33, 6.7)][v], s=1.1), .001, .7), 8), 0), (sat(crack(v + 1, .42), 9), -4), (hp(cut(E('Shotglass_Break', 0, .5), .3, .25), 900), -18, .01), (sat(subhit(v, 150, .7), 6), 0), (shelf(sat(fade(T('Flame_thrower', *[(17.8, 20.2), (6.6, 9.0)][v], al=False, s=.8, dn=6), .02, 1.4), 6), 1500, 6), -3, .03), (T('Swoosh_Huge', .5, 2.3, al=False, s=.9), -7, .0), (E('ROCKCrsh_Heavy', v, .9, n=5, dn=8), -10, .12), (crackle(40 + v * 4, 2.2), -13, .25), (grit(v, 1, .7), -15, .4))
@cue(14, FB, 'B', 'Rolling fireball', 'Less crack and more roar, with a longer burn-off.', -16, ('hall', -13), 2)
def _(v): return mix((shelf(sat(fade(quick(T('Flame_thrower', *[(25.1, 28.0), (11.7, 14.6)][v], al=False, s=.72, dn=6)), .01, 1.8), 8), 1600, 6), 0), (sat(subhit(v + 1, 120, .9), 6), 0), (torch(v + 1, .55), -3, .02), (fade(T('Thunder_Sharp', 9.45, 11.0, s=.9), .01, .9), -7, .01), (crackle(20 + v * 5, 2.6), -12, .3))
IC = 'Ice spell'
def ice(k, s=.8): return T('ICEBrk', *[(.03, .75), (1.41, 1.85)][k % 2], s=s)
@cue(15, IC, 'A', 'Flash freeze', 'Air drawn in, then ice cracking outward over stone. Hard and cold, no sparkle.', -17, ('hall', -13), 3)
def _(v): return mix((hp(cut(rev(T('Swoosh_Huge', .5, 1.6, al=False, s=3.2)), .11, .02), 350), -11), (sat(ice(v, [.62, .7, .55][v]), 4), 0, .1), (shelf(T('ICECrsh_Drop', .4, 2.2, s=[.85, .75, .92][v], dn=8), 5000, 4), -3, .11), (crack(v, .5), -5, .10), (subhit(v), -4, .1), (hp(fade(cut(T('Steam_Hiss', 4 + v * .5, 5.6 + v * .5, al=False, s=.8), 1.3, 1), .02), 2500), -19, .12), (crack(v + 4, .9), -12, .35, .4), (ice(v + 1, 1.0), -11, .52, -.4))
@cue(15, IC, 'B', 'Glacier', 'Low and massive: a slab giving way, long cracks running off into the dark.', -16.5, ('vault', -12), 3)
def _(v): return mix((shelf(T('ICECrsh_Cement', .04, 2.1, s=[.62, .7, .55][v], dn=8), 3500, 5), 0), (sat(ice(v, .42), 5), -2), (subhit(v, 110, .7), -2), (E('ROCKCrsh_Heavy', v, .7, n=5, dn=8), -6, .02), (crack(v + 1, .36), -7, .22, .5), (crack(v + 6, .42), -10, .47, -.5), (hp(ice(v + 1, .7), 1500), -13, .6, .3))

# ---------------------------------------------------------------- 16-17 bow
BR = 'Bow release'
def pass_by(k, s=1.1): return T('Five_arrows', *[(.42, .75), (1.4, 1.75), (2.58, 2.9), (3.64, 3.95), (4.95, 5.3)][k % 5], al=False, s=s, dn=8)
@cue(16, BR, 'A', 'War bow', 'String slap and limb thump, then the shaft leaving. The pluck is damped so it never twangs.', -18, ('hall', -20), 4)
def _(v): return mix((shelf(cut(E('Shooting_arrows_from_bow', [0, 1, 4, 5][v], .9, n=6, dn=10), .3, .18), 3000, 4), 0), (crack(v + 3, .95), -13), (boxing(v, 1.0), -7), (fade(cut(E('CLOTHImpt_CU_Glove', 0, [1, .9, 1.1, .95][v]), .12, .08), 0), -9), (hp(pass_by(v, 1.25), 500), -9, .03))
@cue(16, BR, 'B', 'Crossbow or heavy draw', 'Mechanism and wood as well as string, for charged shots and crossbowmen.', -17.5, ('hall', -19), 4)
def _(v): return mix((shelf(cut(T('Cross_bow', *[(.73, 1.1), (1.94, 2.4), (8.85, 9.3), (11.92, 12.4)][v], s=.75, dn=10), .32, .2), 200, 4, False), -3), (axe(v, 1.0), -4), (body(v, .9), 0), (hp(pass_by(v + 2, 1.05), 400), -8, .035), (cut(board(v, .8), .15, .1), -10))
AI = 'Arrow strikes'
@cue(17, AI, 'A', 'Into a body', 'A short, blunt punch in, with cloth and a little meat.', -18, ('hall', -20), 4)
def _(v): return mix((cut(T('Shooting_person', *[(4.68, 5.1), (7.7, 8.1), (2.5, 2.85), (1.1, 1.45)][v], dn=10), .3, .18), -2), (body(v + 4, 1.0), 0), (cut(E('Flesh_Crunching', v * 2, .8), .12, .08), -11, .005), (E('CLOTHImpt_CU_Glove', 0, 1.2), -9))
@cue(17, AI, 'B', 'Into wood or stone', 'Hard stop and a brief shaft quiver.', -18, ('hall', -17), 4)
def _(v): return mix((T('Hard_arrow_thud_into', .41, .9, s=[1, .93, 1.07, .88][v], dn=6), 0), (cut(T('hard_wood', *[(.25, .9), (2.58, 3.2), (6.0, 6.5), (8.0, 8.5)][v], dn=10), .4, .25), -4), (crack(v, 1.1), -9), (grit(v, .25, 1.1), -17, .02))

# ---------------------------------------------------------------- 18-20 chest, coin, loot
CH = 'Chest opened'
@cue(18, CH, 'A', 'Iron-bound chest', 'Key and lock, one slow hinge, the lid dropping back.', -19, ('hall', -13), 2)
def _(v): return mix((lp(E('OBJKey', v + 1, .72, n=8, longest=.35), 6500), -9), (E('Drawer_Antique', v * 3, .8, n=8), -5, .26), (helm(v + 1, .9), -9, .27), (fade(T('R26-05', *[(29.75, 31.6), (21.1, 22.6)][v], al=False, s=1.35, dn=10), .08, .3), -5, .42), (E('Shed_Open', 1, .85, n=2), 0, 1.52), (tail(board(v, .55), .05, .4), -6, 1.53), (cut(E('CHAINHndl', v + 2, .8, n=8, longest=.5), .4, .3), -19, 1.55))
@cue(18, CH, 'B', 'Long-sealed coffer', 'Heavier: a stuck lid breaking free, stone dust, a low settling thud.', -19, ('hall', -12), 2)
def _(v): return mix((axe(v, .6), -5), (helm(v, .65), -8, .01), (fade(T('WOODFric_CU_Board_Scrape', 1 + v, 2.3 + v, al=False, s=.6), .06, .5), -10, .12), (fade(T('extrem', *[(53.5, 54.9), (60.45, 61.8)][v], al=False, s=.72, dn=12), .1, .4), -7, .3), (subhit(v), -2, 1.9), (T('Battering_ram_bangs', *[(2.22, 2.8), (5.36, 5.8)][v], s=.85, dn=8), -2, 1.9), (grit(v, .9, .6), -15, 1.95))
CO = 'Coins'
def coin(k, s=.8): 
    p = f"{['Penny', 'Quarter'][k % 2]}_Drop_Spin_0{k % 9 + 1}"; return hp(cut(T(p, 0, .5, s=s), .3, .22), 700)
@cue(19, CO, 'A', 'Into the purse', 'Worn coin on coin, muffled by leather. Short enough to hear often.', -20, ('hall', -22), 4)
def _(v): 
    r = np.random.default_rng(500 + v); return mix(*[(lp(coin(int(r.integers(0, 18)), r.uniform(.68, .88)), 7500), -r.uniform(0, 8), i * .045 + r.uniform(0, .02), r.uniform(-.25, .25)) for i in range(5 + v % 2)], (E('CU_Swish_Impact', v, 1.1, n=20), -9, .03), (cut(E('CHAINMvmt_CU_Chains_Jump', v, .8, n=8), .25, .15), -14, .05))
@cue(19, CO, 'B', 'Handful on stone', 'Heavier gold spilling and settling. For larger finds.', -19, ('hall', -15), 3)
def _(v):
    r = np.random.default_rng(520 + v); return mix(*[(coin(int(r.integers(0, 18)), r.uniform(.6, .85)), -r.uniform(0, 6) - 9 * i / 14, (i / 14) ** 1.3 * .75 + r.uniform(0, .03), r.uniform(-.5, .5)) for i in range(14)], (lp(cut(T('Large_Drop_Spin', *[(4.12, 5.3), (68.5, 69.6), (86.9, 87.7)][v], s=.75), 1.1, .7), 8000), -5, .02), (boxing(v, 1), -10))
@cue(20, 'Loot drops', 'A', 'Arms on flagstones', 'A blade, its belt and a few fittings landing together.', -19, ('hall', -14), 3)
def _(v): return mix((lp(E('Wrench_Drop_On_Concrete', [0, 2, 4][v], .72, n=6, longest=.7), 8000), -2), (tail(T('R27-03', *[(2.56, 3.4), (23.89, 24.6), (17.18, 17.8)][v], s=.8, dn=10), .1, .7), -8, .015), (body(v, .9), -3), (T('CLOTHImpt_CU_Glove', 0, .3, s=.8), -8), (cut(E('CHAINHndl', v + 3, .85, n=8, longest=.6), .5, .35), -14, .06))

# ---------------------------------------------------------------- 21-22 gate and bars
G = 'Gate opens'
def chain(a, d, s=.75): return fade(T('R16-33', a, a + d, al=False, s=s, dn=8), .1, .3)
@cue(21, G, 'A', 'Castle gate', 'Bar lifted, timber and hinge groaning under load, and a final stop you feel.', -17, ('vault', -13))
def _(v): return mix((T('Battering_ram_bangs', .69, 1.2, s=.8, dn=8), -4), (helm(1, .6), -8, .02), (fade(T('R26-04', 13.3, 17.3, al=False, s=.95, dn=8), .25, .6), 0, .35), (fade(T('Giant_Door_Creaks', 35.6, 39, al=False, s=.9, dn=10), .3, .8), -4, .5), (chain(7.1, 2.2), -14, .4, .4), (T('Battering_ram_bangs', 8.41, 9.1, s=.62, dn=8), 0, 4.15), (axe(0, .5), -6, 4.15), (subhit(0, 110, .8), 0, 4.15), (grit(1, 1, .6), -14, 4.25))
@cue(21, G, 'B', 'Portcullis and chain', 'Windlass, chain and iron rising in the dark, then locked off.', -17, ('vault', -13))
def _(v): return mix((T('Railing_Hit_02', 0, 1, s=.5), -3), (fade(T('R18-08', 2.3, 6.2, al=False, s=.9, dn=8), .2, .5), 0, .2), (fade(lp(T('G27-01', 7.9, 11, al=False, s=.72, dn=8), 5000), .2, .4), -9, .3), (chain(7.1, 2.2, .65), -7, .3, -.35), (chain(3.2, 2.4, .65), -8, 1.9, .35), (sat(T('Giant_Tub', 8.33, 9.4, s=.7), 5), 0, 4.45), (helm(2, .55), -4, 4.45), (T('Railing_Hit_01', 0, .8, s=.5), -5, 4.46))
@cue(22, 'Bars slam down', 'A', 'You are locked in', 'Chain runs out, iron lands in its sockets, stone takes the weight.', -15.5, ('vault', -11))
def _(v): return mix((fade(speed(T('CHAINMvmt_CU_Chains_Rust', 24.1, 24.4, al=False), 1.1), .02, .04), -11), (sat(T('Giant_Tub', 3.0, 4.2, s=.66), 8), 0, .2), (sat(T('Railing_Hit_02', 0, 1.4, s=.48), 5), -1, .2), (helm(3, .5), -3, .2), (T('Pipe_Drop', 14.73, 15.6, s=.42), -13, .205), (T('ROCKCrsh_Heavy', 2.64, 3.7, s=.7, dn=8), -7, .21), (cut(E('CHAINHndl', 4, .7, n=8, longest=1), 1, .7), -15, .4), (grit(2, 1.1, .55), -14, .3))

# ---------------------------------------------------------------- 23-24 boss
def bell(k, s, d=4.4):
    a = STRIKES[k]; return fade(T('G19-15', a - .05, a + min(d, 4.4), s=s, dn=6), .001, d / s * .6)
def roar(v=0, s=.78):
    r = [('Monster_Growls_and_roars', 11.2, 13.5), ('Monster_Growls_and_roars', 20.5, 23.7)][v]
    return mix((sat(fade(beast(*r, s), .06, .7), 8), 0), (sat(fade(beast('roars_snarls_1', *[(9.4, 12.9), (13.6, 16.1)][v], s * .95), .08, .8), 7), -3, .05), (sat(shelf(fade(beast('Elephant_grunt', 18.7, 22.4, s * 1.05), .1, 1), 600, 4), 8), -5, .02), (hp(fade(T('Aggessive_Dog', *[(4.11, 5.28), (29.12, 30.7)][v], s=.42), .1, 1), 700), -15, .15), (sat(fade(beast('big_cat', .8, 3.9, s), .2, 1), 6), -5, .1))
BE = 'Boss entrance'
@cue(23, BE, 'A', 'Tolling bell, then the roar', 'One real tower bell, slowed until it is enormous. The roar comes out of its decay.', -16, ('vault', -11))
def _(v): return mix((bell(1, .55), -2), (subhit(0, 110, .8), -4), (roar(0, .74), 0, 1.9), (fade(T('G43-02', 12, 17, al=False, s=.6, dn=0), 1.5, 2.5), -15, .6))
@cue(23, BE, 'B', 'It wakes below', 'Stone shifting and a breath in the dark before a lower, longer roar. No bell.', -16, ('vault', -11))
def _(v): return mix((fade(T('DESTRClpse_Mine', 10, 13, al=False, s=.7, dn=8), .8, 1.5), -9), (sat(fade(beast('Panther_growl', 7.6, 11, .7), .5, 1.2), 8), -7, .3), (subhit(1, 100, .9), -4, 2.3), (roar(1, .62), 0, 2.3), (grit(1, 1.2, .5), -17, 2.5))
@cue(23, BE, 'C', 'Low church bell', 'Two slow strokes from a hand-pulled church bell, the roar under the second.', -16, ('vault', -11))
def _(v):
    b = lambda: fade(shelf(T('Cool_Spring', 6.9, 9.4, s=.42), 3000, -4), .001, 3)
    return mix((b(), -3), (subhit(0), -8), (b(), -1, 2.4), (subhit(1, 110, .8), -4, 2.4), (roar(1, .7), 0, 2.75))
@cue(24, 'Boss roar', 'A', 'Enraged', 'The same creature mid-fight: faster on, hard edge, shorter tail.', -15.5, ('hall', -13), 2)
def _(v): return mix((sat(cut(quick(roar(v, .92), -12), 2.5, 1.0), 6), 0), (body(v, .6), -9))

# ---------------------------------------------------------------- 25-26 interface
U = 'Menu click'
@cue(25, U, 'A', 'Worn wood', 'A fingertip on an old drawer. Very small.', -27, ('cell', -30), 3)
def _(v): return mix((lp(cut(E('Drawer_Antique', v * 2 + 1, 1.25, n=8), .09, .06), 5000), 0), (cut(E('Sticks_Popsicle', v * 3, .9, n=24), .04, .03), -14))
@cue(25, U, 'B', 'Iron latch', 'A small catch closing. A little brighter.', -27, ('cell', -28), 3)
def _(v): return mix((lp(cut(E('OBJKey', v + 2, .9, n=8, longest=.2, extra=0), .07, .05), 7000), -3), (cut(boxing(v, 1.3), .08, .05), 0), (cut(helm(v, 1.3), .09, .06), -8))
LV = 'Level up'
def drum(k, s=.8): return fade(E('Bass_Drum_Bang', k, s, n=8, longest=1.6), .001, .5)
@cue(26, LV, 'A', 'War drum and tower bell', 'Two drum strokes and one deep bell. Earned, not cheerful.', -17, ('vault', -11))
def _(v): return mix((drum(2, .8), -3), (T('Timpani', 0, 1.2, s=.8), -4), (drum(4, .7), 0, .52), (T('Timpani', 0, 1.2, s=.66), -2, .52), (bell(2, .8), -4, .53), (fade(rev(T('Soft_Crash', 0, 1.2, s=1)), .3, .02), -20, .0))
@cue(26, LV, 'B', 'Steel and ember', 'A blade raised, fire catching behind it, a low stroke beneath.', -17, ('vault', -12))
def _(v): return mix((fade(T('R27-03', 23.89, 24.9, s=.55, dn=10), .001, 1.2), -3, .42), (cut(rev(T('Hits_Scrapes_Shings', 48.83, 49.4, al=False, s=.6)), .5, .05), -14), (drum(4, .7), 0, .42), (shelf(fade(torch(1, .6), .3, .8), 2000, 4), -5, .3), (crackle(30, 2), -16, .6), (bell(1, .6), -13, .45))
@cue(26, LV, 'C', 'Low gong swell', 'A dark gong rising into a single drum. The most restrained.', -17.5, ('vault', -11))
def _(v): return mix((fade(rev(cut(T('Soft_Crash', 0, 1.6, s=.8), 1.0)), .4, .01), -7), (drum(3, .66), 0, 1.0), (fade(T('Soft_Crash', 0, 4.5, s=.72), .001, 2.5), -2, 1.0), (bell(2, .5), -9, 1.01))

STRIKES = [x for x in (a for a, _, _ in [])]
def _strikes():
    x = load(find('G19-15'), 0, 40); e = env(hp(mono(st(mono(x))), 1500) if False else mono(hp(x, 1500)), .001, .05); d = np.maximum(0, np.log(e[480:] + 1e-4) - np.log(e[:-480] + 1e-4)); out = []
    for i in np.argsort(-d)[:4000]:
        t = i / SR
        if t > 2.2 and all(abs(t - u) > 2 for u in out): out.append(t)
    return sorted(out)[:6]
STRIKES = _strikes()

def build(key):
    c = dict(CUES[key], target=CUES[(key[0], 'A')]['target']); NOW[0] = key; outs = []; beastly = key[0] in (11, 12, 23, 24)
    for v in range(c['n']):
        d = c['f'](v)
        if beastly: d = air(d, v + (key[1] == 'B'), gain=-14 if key[0] == 23 else -12)
        dry = master(d, c['target']); w = master(verb(d, c['space'][0], c['space'][1]), c['target']); outs.append((dry, w))
    return key, outs, sorted(USED.get(key, [])), sorted(SLICES)

def save(key, outs):
    for v, (d, w) in enumerate(outs):
        for f, x in (('dry', d), ('wet', w)):
            os.makedirs(f'{HERE}/out/{f}', exist_ok=True); sf.write(f"{HERE}/out/{f}/{key[0]:02d}{key[1]}_{v + 1}.wav", x, SR, subtype='PCM_24')

if __name__ == '__main__':
    want = sys.argv[1:]; keys = [k for k in CUES if not want or f'{k[0]}{k[1]}' in want or str(k[0]) in want]
    from concurrent.futures import ProcessPoolExecutor
    used = json.load(open(HERE + '/used.json')) if os.path.exists(HERE + '/used.json') else {}
    with ProcessPoolExecutor(6) as ex:
        for f in [(k, ex.submit(build, k)) for k in keys]:
            try: k, o, u, sl = f[1].result(); SLICES |= set(map(tuple, sl))
            except Exception as e: print('FAIL', f[0], repr(e)[:300]); continue
            save(k, o); used[f'{k[0]}{k[1]}'] = u
            for v, (d, w) in enumerate(o):
                m = measure(w); print(f"{k[0]:2d}{k[1]}.{v+1} {m['dur']:.2f}s pk{m['peak']:.1f} L{m['lufs']:.1f} cr{m['crest']:.0f} f50 {m['f50']:.0f} f95 {m['f95']:.0f} hi{m['hi']:.0f} lo{m['lo']:.0f} ton{m['tonal']:.0f} clip{m['clip']}")
    json.dump(used, open(HERE + '/used.json', 'w'), indent=1); json.dump(sorted(SLICES), open(HERE + '/slices.json', 'w')); print('strikes', STRIKES)
