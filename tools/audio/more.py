"""
The rest of the game's cues, in the direction the approved auditions set: real recordings, layered, low and close.
design.py holds the auditioned cues and is left as it was approved; these are built from the same shared material.
"""
from design import *

MORE = {}


def new(name, target=-17, space=('hall', -16), n=3, beast=False):
    def deco(f):
        MORE[name] = dict(f=f, n=n, target=target, space=space, beast=beast)
        return f
    return deco


# ---------------------------------------------------------------- shared material
def sizzle(k, d): return hp(fade(T('Meat_Dousing', .6 + k * 1.7, .6 + k * 1.7 + d, al=False, s=.85), .015, d * .7), 900)
def thud(v): return cut(T('Hard_arrow_thud_into', .41, .9, s=[1, .93, 1.07, .88][v % 4], dn=6), .22, .14)
def planks(v): return tail(T('Board_Drop_0' + str(v % 5 + 1), 0, .6, s=[.62, .7, .58, .66, .74][v % 5]), .05, .4)
def splinter(v, d=.5): return cut(E('R27-16', v * 3 + 1, .72, n=14, dn=8), d, d * .6)
def rubble(k, d=1.2, s=.8): return hp(fade(T('G43-05', 20 + k * 3, 20 + k * 3 + d, al=False, s=s, dn=10), .04, d * .7), 160)
def stone(k, s=.8): return T('ROCKCrsh_Heavy', *[(.21, 1.2), (2.64, 3.6), (6.66, 7.5)][k % 3], s=s, dn=8)
def armourfall(k, s=.85): return T('METLCrsh_Heavy', *[(.03, 1.3), (2.22, 3.5), (3.93, 4.9)][k % 3], s=s, dn=8)
def rust(k, d=.3): return cut(E('CHAINMvmt_CU_Chains_Rust', k, .8, n=12, longest=.4), d, d * .6)
def gargle(k, d=.8, s=.75): return hp(fade(cut(T('Gargles', *[(12.3, 14.4), (16.0, 17.6), (23.0, 24.5)][k % 3], al=False, s=s), d, d * .6), .03), 140)
def breath(k, d=1.0, s=.7): return peak(hp(fade(T('dying_man', *[(6.95, 8.8), (.31, 1.7), (3.8, 5.1), (13.9, 15.2)][k % 4], dn=16, s=s), .05, .5), 170), 800, 4)[:int(d * SR)]
def exhale(k, d, s=.7): return fade(cut(hp(T('Breathing_Deep', 1.45, 2.95, al=False, s=s, dn=8), 220), d, d * .7), .04, .05)
def gust(k, d, s=.45): return fade(cut(T('Swoosh_Huge', .2 + .15 * k, 2.3, al=False, s=s), d, d * .6), d * .25, d * .5)
def low(x, f=900): return lp(x, f, 2)
def splash(k, s=.7): return T('Water_Jump_In', *[(2.11, 3.6), (6.27, 7.7), (10.18, 11.8)][k % 3], s=s)
def helmed(x): return peak(lp(x, 1500, 2), 520, 5)
def creak(k, d=.45, s=1.3): return fade(cut(T('R28-03', 18 + k * 9, 18 + k * 9 + d * s + .1, al=False, s=s, dn=8), d, d * .4), d * .3, d * .4)
def rustle(k, d=.28): return hp(fade(cut(T('Jacket_Put_On', [17.32, 18.38, 13.3, 6.05][k % 4], [17.75, 18.8, 13.75, 6.5][k % 4], al=False, s=.9, dn=10), d, d * .55), .03), 350)  # cloth only: the same take has a zip in it
def ship(k, d=.5, s=1.0): return fade(cut(T('Ship_Creaking_Sound', [9, 29, 37, 45, 53][k % 5], [9, 29, 37, 45, 53][k % 5] + d * s + .1, al=False, s=s), d, d * .4), d * .2, d * .4)
def ring(k, s=1.0, t=.4): return tail(T('R27-03', *[(2.56, 3.5), (17.18, 17.9), (23.89, 24.7)][k % 3], s=s, dn=10), .03, t)
def hanging(s, d=2.6): return fade(shelf(T('Rope_Hung_Bell_Ringing.wav', .535, 4.2, al=False, s=s), 3000, -6)[:int(d * SR)], .004, d * .7)  # from the stroke itself: the rope is heard before it
def grunt(k, drop, d=.38): return man(cut(E('Grunts_Efforts', k, n=6, dn=10), d, .13), drop)


# ---------------------------------------------------------------- bone
@new('bone-blunt', n=4)
def _(v): return mix((sat(crack(v + 8, .42), 8), 0), (subhit(v), -2), (boxing(v + 6, .65), -2), (boneknock(v * 6 + 3, .5), -10, .03), (scatter(220 + v, .35, 6, .06, (.45, .65), 4200, .4), -11), (grit(v, .4, .8), -18, .05))
@new('bone-point', -18)
def _(v): return mix((thud(v), -4), (sat(crack(v + 3, .8), 6), 0, .003), (body(v + 2, .95), -5))
@new('bone-fire', -18)
def _(v): return mix((shelf(cut(quick(torch(v, .95)), .5, .35), 2000, 3), -2), (sat(crack(v + 5, .62), 5), 0, .01), (sizzle(v, .6), -13, .03), (boxing(v + 1, .8), -5))
@new('bone-stir', -20, ('hall', -13))
def _(v): return mix((crack(v, .75), -5), (scatter(700 + v, .4, 8, .03, (.5, .72), 4800, .4), 0), (grit(v, .5, .7), -9, .05), (creak(v, .4, 1.1), -12, .08))
@new('bone-rise', -18, ('hall', -13))
def _(v): return mix((rubble(v, .9, .7), -6), (scatter(720 + v, .75, 16, .05, (.42, .66), 4400, .6, .55), -1, .05), (grit(v + 1, .9, .6), -9, .1), (sat(crack(v + 7, .5), 6), -3, .82), (subhit(v), -8, .8))
@new('bone-stopped', -20, ('hall', -15), 4)
def _(v): return mix((sat(crack(v + 2, .85), 4), 0), (lp(E('Brick_Drop', v, 1.0, n=8, extra=0), 4500), -6), (scatter(740 + v, .3, 4, .07, (.55, .8), 4500, .3), -8), (grit(v, .25, .9), -15, .02))
@new('raise-dead', -17, ('vault', -13))
def _(v): return mix((rubble(v + 2, 1.1, .6), -3), (sat(low(stone(v, .5), 500), 5), -3, .05), (scatter(760 + v, .8, 16, .2, (.4, .62), 4000, .6, .6), -3, .15), (breath(v, 1.2, .5), -7, .15), (sat(crack(v + 4, .45), 6), -4, .95), (subhit(v, 110, .6), -4, .93))

# ---------------------------------------------------------------- flesh, iron, wood, stone
@new('flesh-blunt', -17, ('hall', -19), 4)
def _(v): return mix((boxing(v + 2, .68), 0), (body(v + 9, .72), -3, .002), (subhit(v), -5), (cut(E('Flesh_Crunching', v * 2 + 1, .55), .2, .12), -14, .015), (crack(v + 2, .6), -15, .01))
@new('flesh-fire', -18, ('hall', -18))
def _(v): return mix((shelf(cut(quick(torch(v + 1, .95)), .5, .35), 2000, 3), 0), (boxing(v + 3, .8), -2), (sizzle(v, .7), -11, .03))
@new('iron-blunt', -16.5, ('hall', -17), 4)
def _(v): return peak(mix((sat(T('Giant_Tub', *[(3.02, 3.8), (8.33, 9.2), (5.84, 6.7), (3.02, 3.8)][v], s=[1.05, .95, 1, .9][v]), 6), -2), (sat(helm(v + 1, .72), 4), -1), (boxing(v, .65), -1), (tail(T('Railing_Hit_02', 0, .8, s=[.72, .8, .66, .76][v]), .03, .4), -9), (rust(v, .3), -19, .04)), 300, -8, 1.4)
@new('iron-point', -18, ('hall', -18))
def _(v): return mix((sat(helm(v + 2, 1.05), 4), 0), (cut(E('CU_Sword_Hits', v, 1.05, n=6), .1, .07), -7), (body(v + 3, .95), -3), (cut(thud(v), .12, .08), -8))
@new('iron-fire', -18, ('hall', -17))
def _(v): return mix((shelf(cut(quick(torch(v + 2, .9)), .55, .4), 2000, 3), 0), (helm(v, .75), -6), (sizzle(v + 1, .7), -12, .03), (boxing(v, .75), -5))
@new('wood-hit', -17, ('hall', -17), 4)
def _(v): return mix((sat(axe(v, .85), 3), 0), (planks(v), -7), (body(v + 1, .8), -4), (cut(splinter(v, .2), .2, .12), -11, .01))
@new('stone-hit', -17, ('hall', -16), 4)
def _(v): return mix((cut(stone(v, 1.0 + .08 * (v == 3)), .4, .25), 0), (E('Brick_Drop', v, .8, n=8, extra=0), -3), (swords(v * 3, .9, .16), -12), (subhit(v), -7), (grit(v, .4, .9), -11, .03))
@new('smash', -16.5, ('hall', -14), 4)
def _(v): return mix((sat(axe(v, .72), 5), 0), (splinter(v, .6), -3, .01), (planks(v), -4, .05), (planks(v + 2), -13, .19 + .03 * v), (planks(v + 3), -16, .36), (body(v, .7), -1), (hp(cut(T('Tree_Branches', [.91, 5.0, 9.4, 2.4][v], [1.9, 6.0, 10.4, 3.4][v], s=.8, dn=8), .8, .5), 200), -13, .05))

# ---------------------------------------------------------------- people and armoured men
@new('man-hurt', -18, ('hall', -18), 6)
def _(v): return mix((grunt(v, [-5, -5.5, -4.5, -5, -5.8, -4.6][v]), 0), (shelf(boxing(v, .75), 1000, -6), -9))
@new('armour-hurt', -18, ('hall', -17), 4)
def _(v): return mix((helmed(grunt([1, 3, 4, 5][v], -7, .42)), 0), (helm(v, .75), -10, .02), (rust(v, .3), -17, .03), (boxing(v + 2, .7), -8))
@new('armour-death', -16.5, ('hall', -13))
def _(v):
    x = [T('Scream_Man_02', .02, 1.0, dn=8), T('Scream_Man_03', 0, .85, dn=8), T('Scream_Angry', .05, .95, dn=8)][v]
    x = fade(helmed(glide(x, .74, .54, 1.5)), .004, .4)
    return mix((sat(x, 5, .5), 0), (fall(v, .75), -4, .82), (armourfall(v, .72), -1, .84), (helm(v, .6), -8, 1.12 + .05 * v), (subhit(v, 110, .5), -3, .83))
@new('man-alert', -20, ('hall', -15))
def _(v): return mix((grunt([2, 0, 4][v], -4, .45), 0), (cut(T('Hits_Scrapes_Shings', 48.83, 49.35, al=False, s=[.85, .95, .78][v]), .4, .25), -15, .1), (rust(v, .3), -15, .05), (E('CLOTHImpt_CU_Glove', 0, .9), -13, .02))
@new('armour-alert', -19, ('hall', -14))
def _(v): return mix((helmed(grunt([0, 2, 5][v], -8, .5)), 0), (helm(v, .65), -8, .12), (cut(E('CHAINHndl', v, .75, n=8, longest=.6), .5, .3), -13, .02), (subhit(v), -9, .13))
@new('rally', -17, ('hall', -12), 2)
def _(v):
    a, c = [(T('Scream_Angry', .05, 1.1, dn=8), T('Scream_Man_02', .02, 1.0, dn=8)), (T('Scream_Man_03', 0, .9, dn=8), T('Scream_Angry', .05, 1.1, dn=8))][v]
    return mix((sat(shelf(hp(speed(a, .82), 110), 6000, -4), 6, .6), 0), (sat(hp(speed(c, .72), 100), 6, .6), -4, .035), (grunt(v * 3 + 1, -6, .6), -5, .02), (drum(2, .75), -3, .0), (sat(axe(v, .7), 3), -9, .0), (rust(v, .4), -18, .05))

# ---------------------------------------------------------------- beasts and the Depths
@new('beast-alert', -18, ('hall', -14), beast=True)
def _(v): return mix((sat(cut(quick(beast('Panther_growl', *[(7.6, 9.6), (28.6, 30.6), (33.5, 35.5)][v], .95), -14), 1.1, .7), 8), 0), (sat(cut(beast('Lion_growl_snarl', *[(11.95, 12.9), (22.2, 23.0), (4.3, 5.4)][v], .8), .9, .5), 5), -5, .12))
@new('crawler-hurt', -18, ('hall', -16), 4)
def _(v): return mix((sat(ice(v, [.8, .9, .72, .82][v]), 4), -2), (crack(v + 2, .9), -5), (cut(E('GLASCrsh_Small', v, .55, n=8, longest=.5, dn=6), .28, .18), -10, .01), (sat(cut(quick(beast('Lion_growl_snarl', *[(11.95, 12.9), (22.2, 23.0), (4.3, 5.2), (28.2, 29.0)][v], 1.15)), .5, .32), 6), 0, .015), (cut(quick(hp(T('Snake_Hiss_Sim', 14.3 + v * .6, 15.3 + v * .6, al=False, s=.7), 700)), .4, .28), -14, .03))
@new('crawler-death', -17, ('hall', -13))
def _(v): return mix((sat(fade(glide(beast('Lion_growl_snarl', *[(4.3, 5.6), (28.2, 29.4), (22.2, 23.2)][v], 1), 1.2, .7, 1.4), .02, .5), 7), 0), (fade(hp(glide(T('Snake_Hiss_Sim', 14.4 + v, 15.8 + v, al=False), .8, .45), 500), .03, .6), -14, .05), (shelf(T('ICECrsh_Drop', .4, 2.2, s=[.9, .8, 1][v], dn=8), 5000, 3), -2, .7), (sat(ice(v, .6), 4), -1, .7), (E('GLASCrsh_Small', v + 2, .5, n=8, longest=1.0, dn=6), -11, .74), (scatter(800 + v, .8, 14, .1, (.6, .9), 6000), -9, .78), (subhit(v), -4, .7))
@new('stone-hurt', -17, ('hall', -15), 4)
def _(v): return mix((cut(stone(v, .72), .6, .4), 0), (sat(cut(quick(beast('Elephant_grunt', *[(18.9, 20.2), (11.8, 13.0), (24.8, 26.0), (30.9, 32.0)][v], 1.05)), .6, .4), 9), -2), (grit(v, .6, .7), -10, .03), (subhit(v), -6))
@new('stone-death', -16, ('vault', -14))
def _(v): return mix((sat(fade(glide(beast('Elephant_grunt', *[(18.9, 20.8), (24.8, 26.7), (11.8, 13.7)][v], 1), .95, .55), .04, .8), 9), -2), (stone(v, .6), -2, .0), (fade(T('Wall_falls', *[(8.6, 10.4), (2.96, 4.7), (11.6, 13.2)][v], al=False, s=.75, dn=8), .15, .9), -1, .75), (stone(v + 1, .5), 0, 1.15), (subhit(v, 110, .7), -1, 1.15), (rubble(v, 1.4, .7), -8, 1.2), (grit(v, 1.1, .6), -13, 1.35))
@new('iron-beast-death', -16, ('vault', -14), beast=True)
def _(v): return mix((CUES[(12, 'A')]['f'](v), 0), (armourfall(v, .62), -4, 1.47), (sat(T('Giant_Tub', *[(3.0, 4.2), (8.33, 9.4), (5.84, 6.8)][v], s=.6), 6), -6, 1.47), (helm(v, .5), -10, 1.8), (rubble(v, 1.0, .7), -13, 1.6))
@new('drowned-hurt', -18, ('hall', -15), 4)
def _(v): return mix((grunt([1, 4, 3, 5][v], -7.5, .45), 0), (gargle(v, .55, .8), -4, .02), (low(cut(splash(v, .6), .4, .25), 2500), -12, .01), (boxing(v, .75), -8))
@new('drowned-death', -17, ('hall', -13))
def _(v): return mix((grunt([3, 1, 4][v], -8, .55), 0), (gargle(v, 1.5, .6), -2, .15), (breath(v, 1.4, .62), -6, .35), (fall(v + 1, .8), -2, 1.1), (T('Dive_Into', .05, 1.8, s=[.8, .72, .88][v]), -6, 1.1), (low(splash(v, .6), 3500), -10, 1.2))

# ---------------------------------------------------------------- mimic
@new('mimic-hurt', -17, ('hall', -17), 4)
def _(v): return mix((sat(axe(v + 1, .7), 4), -2), (splinter(v, .35), -6, .01), (sat(cut(quick(beast('Monster_Growls_and_roars', *[(9.95, 10.8), (16.3, 17.2), (21.0, 21.9), (27.3, 28.2)][v], .95)), .55, .35), 6), 0, .02), (creak(v, .35, .9), -11, .04))
@new('mimic-death', -16.5, ('hall', -13))
def _(v): return mix((sat(fade(glide(beast('Monster_Growls_and_roars', *[(11.3, 13.0), (1.3, 3.0), (28.6, 29.8)][v], 1), .95, .55), .02, .7), 7), 0), (sat(axe(v, .55), 5), -3), (splinter(v, .7), -4, .03), (splinter(v + 2, .7), -6, .75), (planks(v), -3, 1.0), (planks(v + 1), -7, 1.18), (E('Shed_Open', 1, .7, n=2), -2, 1.0), (subhit(v), -5, 1.0))
@new('mimic-wake', -17, ('hall', -13), 2)
def _(v): return mix((lp(E('OBJKey', v + 1, .7, n=8, longest=.3), 6000), -10), (sat(E('Shed_Open', 1, .8, n=2), 4), -3, .03), (creak(v, .5, .8), -6, .05), (sat(cut(quick(beast('Monster_Growls_and_roars', *[(11.2, 13.2), (20.5, 22.4)][v], .85)), 1.3, .8), 8), 0, .16), (hp(cut(E('Aggessive_Dog', v, .6, n=5, longest=1.0), .9, .5), 500), -9, .2))
@new('bite', -17, ('hall', -18), 4)
def _(v): return mix((hp(cut(quick(E('Aggessive_Dog', v, .75, n=5, longest=.6)), .3, .18), 200), -5), (sat(T('Treasure_Chest_Close', 0, .28, s=[.9, 1, .82, .95][v]), 5), 0, .07), (sat(axe(v, .95), 4), -4, .07), (crack(v, .9), -8, .075), (cut(E('Flesh_Crunching', v * 2, .7), .15, .1), -13, .08))

# ---------------------------------------------------------------- a blow drawn back
@new('charge-ready', -20, ('hall', -22))
def _(v): return mix((tail(ring(0, [.8, .81, .79][v], .9), .04, .8), 0, .045), (cut(E('OBJKey', v + 2, 1.0, n=8, longest=.2, extra=0), .07, .05), -3), (cut(boxing(v, 1.2), .1, .07), -5))
@new('charge-sword', -22, ('hall', -20))
def _(v): return mix((creak(v, .3, 1.5), -3), (cut(E('CLOTHImpt_CU_Glove', 0, [.7, .78, .64][v]), .16, .1), -2, .16), (rust(v, .25), -10, .12), (boxing(v, .7), -4, .2))
@new('charge-mace', -21, ('hall', -19))
def _(v): return mix((creak(v + 1, .32, 1.2), -4), (rust(v + 1, .3), -7, .1), (boxing(v + 1, .6), 0, .2), (subhit(v), -7, .2))
@new('charge-bow', -22, ('hall', -21))
def _(v): return mix((ship(v, .45, 1.5), 0), (creak(v + 2, .4, 1.8), -5, .04), (cut(E('Sticks_Popsicle', v * 3, .9, n=24), .05, .03), -12, .36))
@new('charge-staff', -21, ('hall', -16))
def _(v): return mix((fade(rev(cut(torch(v, .6), .5, .1)), .3, .06), 0), (E('Gas_Stove_Ignite', v + 2, .6, n=8, longest=.3), -7, .42), (crackle(16 + v * 6, .7), -10, .15), (low(gust(v, .6), 500), -6))
@new('aim', -22, ('hall', -21))
def _(v): return mix((ship(v + 2, .3, 1.8), 0), (cut(E('Sticks_Popsicle', v * 3 + 1, 1.0, n=24), .05, .03), -7), (cut(E('CLOTHImpt_CU_Glove', 0, 1.2), .08, .05), -10, .02))

# ---------------------------------------------------------------- slams
@new('slam', -15.5, ('hall', -12))
def _(v): return mix((sat(subhit(v, 120, .8), 7), 0), (stone(v, .7), -2, .004), (sat(boxing(v, .5), 5), -3), (T('Battering_ram_bangs', *[(2.22, 2.9), (5.36, 6.0), (8.41, 9.1)][v], s=.58, dn=8), -3), (lp(E('Brick_Drop', v, .6, n=8), 2800), -10, .11), (rubble(v, 1.0, .75), -13, .08), (grit(v, .9, .6), -13, .12))
@new('crash', -15.5, ('hall', -12))
def _(v): return mix((sat(T('Giant_Tub', *[(3.0, 4.2), (8.33, 9.4), (5.84, 6.8)][v], s=.62), 7), -2), (sat(subhit(v, 130, .7), 6), 0), (stone(v, .68), -2, .005), (sat(helm(v, .5), 4), -5), (armourfall(v, .7), -8, .02), (scatter(820 + v, .9, 12, .12, (.45, .7), 4200), -13, .05), (rubble(v + 1, 1.1, .75), -10, .1))
@new('judge', -16, ('vault', -12), 2)
def _(v): return mix((sat(subhit(v, 130, .8), 6), 0), (hanging([.62, .58][v], 1.6), -9), (cut(T('Thunder_Sharp', *[(.2, 1.9), (5.33, 6.7)][v], s=1.0), 1.1, .8), -4), (sat(boxing(v, .55), 5), -3), (stone(v, .75), -7, .005), (grit(v, .9, .7), -15, .12))
def whirl(k, s, d=.6): return fade(cut(E('Swishes_Big_Low', k, s, n=8, extra=.12), d, .25), .05, .1)
@new('anchor-swing', -17, ('hall', -15), 2)
def _(v): return mix((whirl(v, .5, .75), 0), (whirl(v + 3, .46, .8), -1, .62), (fade(T('Swoosh_Huge', .3, 2.2, al=False, s=1.5), .1, .5), -7), (fade(T('Swoosh_Huge', .3, 2.2, al=False, s=1.4), .1, .5), -7, .62), (fade(cut(T('R16-33', 7.1 + v * .6, 8.9 + v * .6, al=False, s=1.0, dn=8), 1.4, .5), .1), -9))
@new('anchor-throw', -16.5, ('hall', -14), 2)
def _(v): return mix((whirl(v + 1, .55, .6), -2), (fade(cut(T('R16-33', 7.6 + v * .5, 9.2 + v * .5, al=False, s=1.2, dn=8), .9, .4), .03), -6, .04), (sat(T('Giant_Tub', *[(3.0, 4.0), (8.33, 9.3)][v], s=.7), 6), 0, .42), (helm(v, .5), -5, .42), (subhit(v), -3, .42), (stone(v, .8), -8, .43))
@new('cannons', -16, ('vault', -12), 2)
def _(v):
    shot = lambda k, s: mix((sat(cut(T('EXPLMisc', .04, 2.6, s=s), 1.6, 1.0), 8), 0), (sat(subhit(k, 120, .8), 6), -1), (cut(T('Thunder_Sharp', *[(.2, 1.9), (5.33, 6.7)][k % 2], s=.8), .8, .6), -7))
    return mix((shot(v, .9), 0), (shot(v + 1, .8), -2, .17, -.4), (shot(v, .95), -3, .38, .4), (shot(v + 1, .74), -4, .55, -.1), (fade(T('Distant_Cannons', 9, 11.5, al=False, s=.9), .3, 1.6), -9, .4))

# ---------------------------------------------------------------- fire, steam, storm
@new('fire-big', -17, ('hall', -14))
def _(v): return mix((shelf(sat(cut(quick(torch(v + 1, .62)), 1.2, .8), 8), 2200, 5), 0), (fade(cut(T('Swoosh_Huge', .3, 2.2, al=False, s=1.0), 1.2, .7), .03), -5), (shelf(sat(cut(quick(T('Flame_thrower', *[(17.8, 19.6), (6.6, 8.4), (25.1, 27.0)][v], al=False, s=.85, dn=6)), 1.1, .8), 5), 1500, 4), -5, .03), (E('Gas_Stove_Ignite', v + 2, .45, n=8, longest=.4), -9), (crackle(14 + v * 6, 1.3), -13, .15), (subhit(v), -6, .02))
@new('fire-wave', -16.5, ('hall', -14), 2)
def _(v): return mix((shelf(sat(cut(quick(T('Flame_thrower', *[(25.1, 27.4), (11.7, 14.0)][v], al=False, s=.9, dn=6)), 1.3, .9), 7), 1700, 5), 0), (torch(v, .6), -2, .02), (fade(cut(T('Swoosh_Huge', .3, 2.2, al=False, s=1.2), 1.1, .6), .03), -5), (sat(subhit(v), 4), -5), (crackle(24 + v * 5, 1.6), -13, .2))
@new('steam', -18, ('hall', -17))
def _(v): return mix((fade(cut(hp(T('Steam_Release', .04 + v * .35, 2.2 + v * .35, al=False, s=[.8, .9, .7][v]), 250), .95, .75), .012), 0), (fade(cut(T('Steam_Hiss', 1 + v, 2.4 + v, al=False, s=.7), 1.0, .8), .02), -7), (helm(v, .8), -16), (boxing(v, .8), -10))
@new('thunder', -16, ('hall', -13))
def _(v): return mix((sat(fade(T('Thunder_Sharp', *[(.2, 1.9), (5.33, 6.7), (9.45, 10.9)][v], s=1.15)[:int(1.1 * SR)], .001, .7), 7), 0), (cut(hp(E('Tesla', v * 2, .8, n=12, longest=.3), 500), .22, .15), -9), (fade(cut(T('Lightning_Strike', .02 + .5 * v, 1.9 + .5 * v, s=1.05), 1.05, .85), .001), -4, .01), (sat(subhit(v, 130, .6), 5), -3), (sat(crack(v + 1, .5), 6), -8))

# ---------------------------------------------------------------- holy: bell metal and breath, no choir
@new('prayer', -18, ('vault', -9), 2)
def _(v): return mix((fade(hanging([.42, .4][v], 2.6), .12), -1, .1), (gust(v, 1.6, .5), -9), (exhale(v, 1.6, .75), -10, .1), (fade(cut(T('Soft_Crash', 0, 3.0, s=.6), 1.8, 1.2), .3), -15, .15), (low(drum(3, .7), 400), -8, .1))
@new('heal', -21, ('vault', -10))
def _(v): return mix((fade(hanging([.55, .52, .58][v], 1.4), .06), 0), (exhale(v, 1.0, .9), -9), (gust(v, .9, .7), -12))
@new('shelter', -18, ('vault', -10), 2)
def _(v): return mix((sat(axe(v, .55), 4), -3), (helm(v + 1, .6), -7), (subhit(v), -3), (fade(hanging([.38, .36][v], 2.4), .05), -3, .03), (gust(v, 1.4, .45), -8, .05))
@new('boon', -19, ('vault', -10), 2)
def _(v): return mix((low(drum(2, .75), 900), -4), (hanging([.5, .48][v], 2.2), 0, .02), (fade(ring(v, .55, 1.4), .02, .3), -11, .05), (gust(v, 1.2, .55), -13))

# ---------------------------------------------------------------- dark: breath, weight and wind
@new('hex', -18, ('hall', -13))
def _(v): return mix((peak(exhale(v, .8, [.62, .56, .68][v]), 520, 6), 0), (gust(v, .7, .8), -4), (low(subhit(v), 110), -5), (sat(cut(quick(beast('big_cat', *[(1, 2.2), (21.5, 22.7), (33.2, 34.4)][v], .7)), .6, .4), 5), -11, .02))
@new('hex-big', -17, ('vault', -12), 2)
def _(v): return mix((fade(rev(cut(breath(v, 1.2, .6), .5, .05)), .3, .04), -5), (peak(exhale(v, 1.3, .5), 450, 6), 0, .42), (sat(cut(beast('big_cat', *[(1, 3.0), (21.5, 23.5)][v], .55), 1.3, .8), 7), -5, .42), (gust(v, 1.2, .5), -4, .35), (sat(subhit(v, 110, .8), 5), -3, .45))
@new('harvest', -17, ('vault', -12), 2)
def _(v): return mix((fade(rev(cut(breath(v, 1.4, .55), .85, .05)), .5, .03), 0), (fade(rev(cut(T('Swoosh_Huge', .5, 2.2, al=False, s=1.1), .85, .1)), .5, .03), -3), (fade(rev(sat(cut(beast('Panther_growl', *[(7.6, 9.2), (24.3, 25.9)][v], .7), .85, .1), 6)), .4, .03), -7), (sat(subhit(v, 110, .6), 5), -2, .86), (cut(boxing(v, .55), .3, .2), -5, .86), (exhale(v, .7, .6), -9, .9))
@new('dread', -16, ('vault', -11), 2)
def _(v): return mix((sat(fade(beast('Elephant_grunt', *[(18.7, 21.0), (24.8, 27.2)][v], .62), .06, 1.6), 9), 0), (sat(fade(beast('big_cat', *[(1, 3.0), (21.5, 23.5)][v], .5), .06, 1.6), 8), -3, .03), (breath(v, 2.0, .42), -8, .1), (gust(v, 1.8, .4), -8), (sat(subhit(v, 100, .9), 6), -2), (fade(cut(hp(T('Heavy_Blowing', 20 + v * 2, 23 + v * 2, al=False, s=.6), 200), 2.0, 1.3), .3), -16))
@new('curse', -17, ('vault', -10), 2)
def _(v): return mix((fade(shelf(T('Cool_Spring', 6.9, 9.4, s=[.42, .4][v]), 3000, -8), .001, 3), 0), (breath(v + 1, 1.8, .45), -6, .2), (sat(low(rubble(v, 1.4, .5), 500), 4), -9, .1), (subhit(v, 100, .8), -7))
@new('ghost-go', -18, ('vault', -11), 2)
def _(v): return mix((fade(glide(T('Swoosh_Huge', .2, 2.3, al=False), 1.1, .5), .08, .9), 0), (peak(exhale(v, 1.5, .5), 480, 6), -4, .1), (fade(cut(hp(T('Heavy_Blowing', 20.2 + v, 22.4 + v, al=False, s=.8), 250), 1.4, 1), .2), -13))
@new('ghost-come', -17, ('vault', -12), 2)
def _(v): return mix((fade(rev(cut(T('Swoosh_Huge', .5, 2.0, al=False, s=1.7), .32, .04)), .2, .02), -2), (fade(rev(cut(breath(v, .9, .7), .32, .04)), .2, .02), -6), (sat(subhit(v, 120, .6), 5), 0, .31), (peak(exhale(v, .7, .55), 500, 5), -6, .32), (low(splash(v, .6), 2500), -13, .32))
@new('rise-up', -17, ('hall', -13), 2)
def _(v): return mix((T('Dive_Into', .05, 2.2, s=[.75, .68][v]), 0), (splash(v, .65), -7, .12), (gargle(v, 1.0, .55), -5, .3), (sat(cut(beast('Monster_Growls_and_roars', *[(16.3, 17.8), (21.0, 22.5)][v], .7), 1.1, .6), 6), -7, .35))

# ---------------------------------------------------------------- arrows
@new('arrow-stopped', -18, ('hall', -17), 4)
def _(v): return mix((thud(v), 0), (cut(T('hard_wood', *[(.25, .9), (2.58, 3.2), (6.0, 6.5), (8.0, 8.5)][v], dn=10), .35, .2), -5), (crack(v, 1.1), -10), (grit(v, .25, 1.1), -17, .02))
@new('arrow-rain', -17, ('hall', -14), 2)
def _(v):
    r = np.random.default_rng(900 + v); L = [(hp(pass_by(i, r.uniform(.9, 1.3)), 500), -7 - r.uniform(0, 6), .02 + i * .13 + r.uniform(0, .05), r.uniform(-.6, .6)) for i in range(14)]
    for i in range(24): L.append((lp(speed(thud(i), r.uniform(.8, 1.15)), r.uniform(3000, 7000)), -r.uniform(0, 9), .24 + i * .082 + r.uniform(0, .04), r.uniform(-.6, .6)))
    return mix(*L, (grit(v, 1.0, .9), -16, .5), (grit(v + 1, 1.0, .9), -16, 1.3))

# ---------------------------------------------------------------- picked up, put on, read, drunk
@new('take', -22, ('hall', -20), 4)
def _(v): return mix((rustle(v), 0), (hp(cut(T('Cloth_Swoosh', *[(.19, .54), (10.45, 10.8), (12.66, 13.0), (23.52, 23.9)][v], s=.95, dn=8), .28, .16), 90), -3), (cut(E('CLOTHImpt_CU_Glove', 0, [1, .9, 1.1, .95][v]), .1, .06), -5, .03), (cut(E('CHAINHndl', v, 1.0, n=8, longest=.25), .16, .1), -12, .07))
@new('buckle', -21, ('hall', -20))
def _(v): return mix((rustle(v + 1, .34), -2), (creak(v, .25, 1.6), -8, .05), (lp(cut(E('OBJKey', v + 1, .85, n=8, longest=.25), .14, .09), 6500), -3, .2), (cut(helm(v, 1.1), .16, .1), -7, .21), (cut(boxing(v, 1.0), .12, .08), -5, .2))
@new('paper', -23, ('cell', -26), 4)
def _(v): return mix((fade(cut(T(*[('Book_Page_Turn_01', .06, .95), ('Book_Page_Turn_03', .12, .98), ('Book_Page_Turn_04', .48, 1.24), ('Paper_Fold', 4.75, 5.7)][v], al=False, s=.88, dn=8), .85, .3), .02), 0), (fade(cut(T('Paper_Crumple', .3 + v * .4, .9 + v * .4, al=False, s=.75), .4, .25), .05), -13, .08))
@new('drink', -21, ('hall', -20))
def _(v): return mix((cut(T('Cork_Pops', *[(.05, .34), (3.44, 3.67), (4.59, 4.8)][v], s=.72), .14, .1), -5), (cut(E('Glugs_Multiple_Short_02', v, 1.15, n=8, longest=.6), .4, .15), 0, .2), (cut(E('Glugs_Multiple_Short_01', v, 1.1, n=8, longest=.6), .4, .15), -2, .5), (T('Swallow_Liquid', .08, .5, s=1.0, dn=8), -4, .84))
@new('fragment', -19, ('vault', -11), 2)
def _(v): return mix((lp(E('OBJKey', v + 3, .62, n=8, longest=.5), 6000), -4), (cut(E('Brick_Drop', v, 1.0, n=8, extra=0), .2, .12), -7), (hanging([.66, .62][v], 1.8), -1, .28), (low(drum(2, .8), 600), -5, .28))
@new('treasure', -20, ('vault', -11), 2)
def _(v): return mix((fade(ring(v, .72, 1.6), .003, .3), -3), (hanging([.72, .68][v], 1.6), 0, .12), (lp(coin(3 + v, .7), 6000), -12, .05))

# ---------------------------------------------------------------- gates, traps and stone
@new('bars-rise', -17.5, ('vault', -13), 2)
def _(v): return mix((helm(v, .55), -5), (chain([7.1, 3.2][v], 1.6, .8), 0, .05), (fade(cut(T('R18-08', *[(2.6, 4.2), (5.4, 7.0)][v], al=False, s=.95, dn=8), 1.4, .4), .1), -2, .05), (sat(T('Giant_Tub', *[(8.33, 9.2), (5.84, 6.7)][v], s=.75), 4), -3, 1.45), (helm(v + 2, .6), -6, 1.45))
@new('exit-open', -17, ('vault', -11), 1)
def _(v): return mix((sat(axe(0, .5), 4), -3), (helm(1, .55), -6, .02), (fade(T('R26-04', 13.4, 15.4, al=False, s=.95, dn=8), .2, .6), -3, .3), (sat(T('Battering_ram_bangs', 8.41, 9.1, s=.6, dn=8), 4), -1, 2.1), (subhit(0, 110, .8), -2, 2.1), (hanging(.4, 2.8), -5, 2.14))
@new('wall-break', -16, ('hall', -12), 2)
def _(v): return mix((sat(stone(v, .7), 6), 0), (sat(subhit(v, 130, .8), 6), -1), (fade(T('Wall_falls', *[(8.6, 10.5), (2.96, 4.8)][v], al=False, s=.9, dn=8), .02, 1.0), -2, .05), (rubble(v, 1.6, .8), -6, .15), (lp(E('Brick_Drop', v, .7, n=8), 3500), -7, .3), (lp(E('Brick_Drop', v + 3, .65, n=8), 3000), -10, .62), (grit(v, 1.0, .7), -12, .5))
@new('wall-hit', -18, ('hall', -15))
def _(v): return mix((E('Brick_Drop', v, .9, n=8, extra=0), 0), (swords(v * 4 + 1, .9, .14), -11), (cut(stone(v, 1.1), .25, .16), -4), (grit(v, .45, .9), -9, .04), (boxing(v, .9), -7))
@new('stone-plate', -18, ('hall', -14))
def _(v): return mix((sat(T('Battering_ram_bangs', *[(2.22, 2.8), (5.36, 5.8), (.69, 1.2)][v], s=.75, dn=8), 3), 0), (fade(cut(T('Board_Scrape_On', .3 + v * .8, .9 + v * .8, al=False, s=.42), .28, .16), .04), -7, .02), (E('Brick_Drop', v + 1, .6, n=8, extra=0), -5, .12), (grit(v, .4, .7), -14, .1))
@new('stone-scrape', -18, ('hall', -14))
def _(v): return mix((low(fade(cut(T('Board_Scrape_On', .2 + v * .7, 1.2 + v * .7, al=False, s=.36), .7, .25), .08), 2600), 0), (cut(sat(low(rubble(v, .8, .5), 700), 4), .8, .3), -3), (E('Brick_Drop', v, .55, n=8, extra=0), -4, .58), (grit(v, .6, .6), -12, .1))
@new('spikes-up', -17.5, ('hall', -15))
def _(v): return mix((cut(T('Hits_Scrapes_Shings', 48.83, 49.35, al=False, s=[1.1, 1.0, 1.2][v]), .28, .18), -6), (sat(helm(v, .8), 5), 0, .02), (E('Toolbox_Unlatch', v, .7, n=3, longest=.5), -5, .01), (tail(T('Railing_Hit_01', 0, .6, s=[.9, .8, 1][v]), .03, .4), -8, .025), (body(v, .85), -5, .02))
@new('spikes-warn', -23, ('hall', -17), 2)
def _(v): return mix((lp(cut(E('Car_Jack', v * 2 + 1, .7, n=8, longest=.6), .45, .2), 5000), 0), (cut(E('CHAINHndl', v + 1, .8, n=8, longest=.5), .4, .2), -7, .05), (grit(v, .4, .8), -13, .1))
@new('blade-pass', -18, ('hall', -15), 2)
def _(v): return mix((whirl(v, .42, .85), 0), (fade(T('Swoosh_Huge', .3, 2.2, al=False, s=1.7), .15, .5), -4), (creak(v + 3, .6, .8), -13), (fade(ring(v, .5, .5), .15, .2), -20, .2))
@new('snare-set', -21, ('hall', -19), 2)
def _(v): return mix((lp(cut(E('Car_Jack', v + 2, .85, n=8, longest=.35), .3, .15), 6000), 0), (creak(v, .25, 1.1), -9, .05), (lp(cut(E('OBJKey', v + 4, .8, n=8, longest=.2), .12, .08), 6000), -4, .34), (cut(helm(v, 1.0), .15, .1), -4, .34), (cut(boxing(v, .9), .12, .08), -6, .34))
@new('snare-shut', -16.5, ('hall', -15), 2)
def _(v): return mix((sat(helm(v + 1, .85), 7), 0), (sat(tail(T('Railing_Hit_02', 0, .7, s=[.85, .75][v]), .03, .4), 3), -4), (E('CU_Sword_Hits', v, .7, n=6), -7), (body(v, .75), -3), (crack(v, .8), -9, .01), (cut(E('CHAINHndl', v, .8, n=8, longest=.6), .5, .35), -13, .06))

# ---------------------------------------------------------------- milestones and small things
@new('denied', -22, ('cell', -24), 2)
def _(v): return mix((lp(cut(E('Door_Lock', v * 2, .8, n=8, longest=.4), .3, .18), 5000), 0), (cut(boxing(v, .8), .2, .14), -4), (cut(axe(v, .7), .15, .1), -11, .13))
@new('clear', -19, ('vault', -9), 1)
def _(v): return mix((bell(2, .62), 0), (low(drum(3, .7), 500), -5), (subhit(0, 100, .7), -10))
@new('victory', -17, ('vault', -10), 1)
def _(v): return mix((drum(2, .8), -4), (drum(4, .75), -2, .5), (T('Timpani', 0, 1.2, s=.7), -4, .5), (bell(2, .8), -2, .52), (drum(2, .72), -4, 1.6), (bell(3, .8), -3, 1.62), (drum(4, .62), 0, 2.7), (T('Timpani', 0, 1.2, s=.6), -2, 2.7), (bell(2, .53), 0, 2.72), (fade(T('Soft_Crash', 0, 4.0, s=.7), .01, 2.5), -9, 2.7))
@new('defeat', -17, ('vault', -10), 1)
def _(v): return mix((bell(1, .4), 0), (low(drum(3, .55), 400), -3), (breath(1, 2.2, .45), -10, .5), (fade(cut(T('G43-02', 12, 16, al=False, s=.5), 4.0, 3.0), .8), -13, .3))
@new('solved', -18, ('vault', -11), 1)
def _(v): return mix((lp(E('OBJKey', 1, .6, n=8, longest=.4), 5000), -9), (sat(T('Battering_ram_bangs', 2.22, 2.8, s=.65, dn=8), 3), -3, .14), (fade(cut(T('Board_Scrape_On', .4, 1.4, al=False, s=.4), .6, .3), .08), -11, .16), (hanging(.5, 2.4), 0, .5), (low(drum(4, .7), 700), -3, .5))
@new('undone', -18, ('vault', -13), 1)
def _(v): return mix((fade(shelf(T('Cool_Spring', 6.9, 8.6, s=.5), 1800, -10), .001, 1.6), -1), (sat(T('Battering_ram_bangs', 5.36, 5.8, s=.6, dn=8), 4), 0, .02), (lp(E('Brick_Drop', 2, .6, n=8), 2500), -7, .22), (rubble(1, 1.0, .7), -12, .15))
@new('puzzle-bell', -18, ('vault', -12), 1)
def _(v): return mix((hanging(.56, 2.8), 0), (cut(boxing(0, 1.0), .1, .07), -14))
@new('drip', -26, ('vault', -10), 4)
def _(v): return hp(cut(T('Bathtub', *[(3.24, 3.53), (24.17, 24.45), (6.46, 6.79), (1.63, 1.89)][v], s=[.9, .8, 1, .85][v], dn=8), .22, .15), 300)
