"""
More than one way to strike a blow. Every clip here takes the place of the ordinary one of the same length and
timing, so the rules need not know which was chosen: `VARIANTS[figure][clip]` holds the others.
Also the captain's and his sailors' whole repertoire.
"""
from animations import CLIPS, P, idle, sample, topple, walk

CUT = [0.13, 0.24, 0.37, 0.48, 0.61, 0.76, 0.90]
BLOW = [0.12, 0.25, 0.42, 0.53, 0.66, 0.80, 0.92]
HEAVY = [0.16, 0.30, 0.42, 0.53, 0.66, 0.80, 0.92]
GREAT = [0.08, 0.20, 0.34, 0.45, 0.55, 0.66, 0.78, 0.88, 0.95]


def swordsman(ready):
    """Down from the shoulder, up from the hip, and the same two from the other side. The heavy one comes all the way round."""
    fwd = dict(footL=(0.28, 0.13, 0), footR=(-0.24, -0.15, 0))
    back = dict(footL=(-0.18, 0.14, 0), footR=(0.26, -0.15, 0))
    down = [
        (0.00, P(ready)),
        (0.22, P(ready, chest_yaw=-36, pelvis_yaw=-12, chest_pitch=-5, handR=(0.02, -0.34, 0.36), weapon_yaw=-42, weapon_pitch=122, handL=(0.34, 0.20, 0.04), off_yaw=24,
                 footL=(0.20, 0.13, 0), footR=(-0.22, -0.15, 0), drop=0.06, head_yaw=26)),
        (0.36, P(ready, fwd, chest_yaw=-14, pelvis_yaw=-4, chest_pitch=9, handR=(0.30, -0.34, 0.27), weapon_yaw=-34, weapon_pitch=60, handL=(0.24, 0.32, 0.0), off_yaw=50, drop=0.09, shift=0.05, head_yaw=10)),
        (0.48, P(ready, fwd, chest_yaw=14, pelvis_yaw=5, chest_pitch=19, handR=(0.50, -0.10, 0.05), weapon_yaw=10, weapon_pitch=6, handL=(0.10, 0.40, -0.02), off_yaw=72, drop=0.12, shift=0.08, head_yaw=-8)),
        (0.62, P(ready, fwd, chest_yaw=40, pelvis_yaw=14, chest_pitch=23, handR=(0.33, 0.20, -0.17), weapon_yaw=72, weapon_pitch=-34, handL=(0.02, 0.42, -0.04), off_yaw=88, drop=0.12, shift=0.07, head_yaw=-26)),
        (0.80, P(ready, chest_yaw=25, pelvis_yaw=8, chest_pitch=12, handR=(0.30, 0.10, -0.16), weapon_yaw=58, weapon_pitch=-10, handL=(0.10, 0.36, -0.02), off_yaw=66, footL=(0.22, 0.13, 0), footR=(-0.18, -0.14, 0),
                 drop=0.07, shift=0.03, head_yaw=-14)),
        (1.00, P(ready)),
    ]
    up = [
        (0.00, P(ready)),
        (0.22, P(ready, chest_yaw=-46, pelvis_yaw=-14, chest_pitch=17, handR=(-0.04, -0.44, -0.10), weapon_yaw=-124, weapon_pitch=-24, handL=(0.36, 0.18, 0.04), off_yaw=20,
                 footL=(0.20, 0.13, 0), footR=(-0.20, -0.15, 0), drop=0.13, head_yaw=33)),
        (0.36, P(ready, fwd, chest_yaw=-20, pelvis_yaw=-6, chest_pitch=15, handR=(0.26, -0.42, -0.10), weapon_yaw=-66, weapon_pitch=-18, handL=(0.24, 0.32, 0.0), off_yaw=50, drop=0.12, shift=0.05, head_yaw=15)),
        (0.48, P(ready, fwd, chest_yaw=10, pelvis_yaw=4, chest_pitch=9, handR=(0.51, -0.10, 0.08), weapon_yaw=4, weapon_pitch=12, handL=(0.10, 0.40, -0.02), off_yaw=72, drop=0.08, shift=0.08, head_yaw=-6)),
        (0.62, P(ready, fwd, chest_yaw=37, pelvis_yaw=12, chest_pitch=-2, handR=(0.34, 0.17, 0.30), weapon_yaw=70, weapon_pitch=52, handL=(0.02, 0.42, -0.04), off_yaw=88, drop=0.05, shift=0.06, head_yaw=-25, head_pitch=-2)),
        (0.80, P(ready, chest_yaw=24, pelvis_yaw=7, handR=(0.31, 0.10, 0.10), weapon_yaw=56, weapon_pitch=40, handL=(0.10, 0.36, -0.02), off_yaw=66, footL=(0.22, 0.13, 0), footR=(-0.18, -0.14, 0), drop=0.05, shift=0.03, head_yaw=-14)),
        (1.00, P(ready)),
    ]
    down2 = [
        (0.00, P(ready, chest_yaw=14, handR=(0.32, 0.10, -0.06), weapon_yaw=60, weapon_pitch=14)),
        (0.22, P(ready, chest_yaw=40, pelvis_yaw=12, chest_pitch=-3, handR=(0.14, 0.20, 0.35), weapon_yaw=122, weapon_pitch=66, handL=(0.05, 0.42, -0.06), off_yaw=84,
                 footL=(0.06, 0.14, 0), footR=(0.02, -0.15, 0), drop=0.06, head_yaw=-28)),
        (0.36, P(ready, back, chest_yaw=20, pelvis_yaw=6, chest_pitch=10, handR=(0.38, 0.15, 0.24), weapon_yaw=64, weapon_pitch=34, handL=(0.02, 0.42, -0.04), off_yaw=86, drop=0.09, shift=0.05, head_yaw=-15)),
        (0.48, P(ready, back, chest_yaw=-11, pelvis_yaw=-4, chest_pitch=19, handR=(0.52, -0.14, 0.02), weapon_yaw=0, weapon_pitch=-2, handL=(0.10, 0.38, -0.02), off_yaw=70, drop=0.12, shift=0.08, head_yaw=6)),
        (0.62, P(ready, back, chest_yaw=-39, pelvis_yaw=-14, chest_pitch=21, handR=(0.28, -0.46, -0.18), weapon_yaw=-76, weapon_pitch=-34, handL=(0.26, 0.26, 0.0), off_yaw=40, drop=0.12, shift=0.07, head_yaw=28)),
        (0.80, P(ready, chest_yaw=-26, pelvis_yaw=-8, chest_pitch=12, handR=(0.24, -0.40, -0.16), weapon_yaw=-52, weapon_pitch=-8, off_yaw=36, footL=(-0.06, 0.14, 0), footR=(0.12, -0.14, 0), drop=0.07, shift=0.03, head_yaw=15)),
        (1.00, P(ready)),
    ]
    up2 = [
        (0.00, P(ready, chest_yaw=14, handR=(0.32, 0.10, -0.10), weapon_yaw=60, weapon_pitch=-4)),
        (0.22, P(ready, chest_yaw=45, pelvis_yaw=12, chest_pitch=17, handR=(0.18, 0.27, -0.14), weapon_yaw=132, weapon_pitch=-22, handL=(0.04, 0.42, -0.04), off_yaw=84,
                 footL=(0.06, 0.14, 0), footR=(0.02, -0.15, 0), drop=0.12, head_yaw=-31)),
        (0.36, P(ready, back, chest_yaw=22, pelvis_yaw=6, chest_pitch=15, handR=(0.40, 0.15, -0.08), weapon_yaw=74, weapon_pitch=-14, handL=(0.02, 0.42, -0.04), off_yaw=86, drop=0.11, shift=0.05, head_yaw=-16)),
        (0.48, P(ready, back, chest_yaw=-12, pelvis_yaw=-4, chest_pitch=8, handR=(0.52, -0.14, 0.08), weapon_yaw=0, weapon_pitch=10, handL=(0.10, 0.38, -0.02), off_yaw=70, drop=0.08, shift=0.08, head_yaw=6)),
        (0.62, P(ready, back, chest_yaw=-43, pelvis_yaw=-14, chest_pitch=-4, handR=(0.26, -0.47, 0.28), weapon_yaw=-82, weapon_pitch=48, handL=(0.26, 0.26, 0.0), off_yaw=40, drop=0.05, shift=0.06, head_yaw=30, head_pitch=-2)),
        (0.80, P(ready, chest_yaw=-28, pelvis_yaw=-8, handR=(0.24, -0.40, 0.06), weapon_yaw=-52, weapon_pitch=34, off_yaw=36, footL=(-0.06, 0.14, 0), footR=(0.12, -0.14, 0), drop=0.05, shift=0.03, head_yaw=16)),
        (1.00, P(ready)),
    ]
    round_ = [
        (0.00, P(ready)),
        (0.16, P(ready, chest_yaw=-46, pelvis_yaw=-16, chest_pitch=2, handR=(-0.04, -0.42, 0.16), weapon_yaw=-136, weapon_pitch=22, handL=(0.38, 0.18, 0.04), off_yaw=10, footL=(0.24, 0.14, 0), footR=(-0.24, -0.16, 0), drop=0.12, head_yaw=34)),
        (0.30, P(ready, chest_yaw=-62, pelvis_yaw=-20, chest_pitch=6, handR=(-0.10, -0.40, 0.12), weapon_yaw=-166, weapon_pitch=10, handL=(0.40, 0.16, 0.06), off_yaw=4, footL=(0.26, 0.14, 0), footR=(-0.30, -0.16, 0), drop=0.17, head_yaw=48)),
        (0.44, P(ready, chest_yaw=-22, pelvis_yaw=-6, chest_pitch=12, handR=(0.28, -0.42, 0.06), weapon_yaw=-74, weapon_pitch=2, handL=(0.20, 0.34, 0.0), off_yaw=52, footL=(0.38, 0.14, 0), footR=(-0.28, -0.16, 0), drop=0.15, shift=0.09, head_yaw=18)),
        (0.55, P(ready, chest_yaw=20, pelvis_yaw=8, chest_pitch=15, handR=(0.52, -0.06, 0.02), weapon_yaw=10, weapon_pitch=-6, handL=(0.06, 0.40, -0.02), off_yaw=76, footL=(0.40, 0.14, 0), footR=(-0.28, -0.16, 0), drop=0.16, shift=0.13, head_yaw=-12)),
        (0.67, P(ready, chest_yaw=62, pelvis_yaw=22, chest_pitch=14, handR=(0.30, 0.25, -0.02), weapon_yaw=112, weapon_pitch=-6, handL=(-0.02, 0.42, -0.04), off_yaw=96, footL=(0.40, 0.14, 0), footR=(-0.28, -0.16, 0), drop=0.15, shift=0.12, head_yaw=-46)),
        (0.84, P(ready, chest_yaw=36, pelvis_yaw=12, handR=(0.32, 0.14, -0.10), weapon_yaw=74, weapon_pitch=6, footL=(0.28, 0.13, 0), footR=(-0.20, -0.15, 0), drop=0.10, shift=0.06, head_yaw=-24)),
        (1.00, P(ready)),
    ]
    return dict(attack1=[sample(down, CUT), sample(up, CUT)], attack2=[sample(down2, CUT), sample(up2, CUT)], heavy=[sample(round_, HEAVY)])


def spellcaster(ready):
    """A sweep of the staff across, and an upward flick, besides the thrust."""
    fwd = dict(footL=(0.30, 0.12, 0), footR=(-0.22, -0.14, 0))
    across = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-42, pelvis_yaw=-12, handR=(0.04, -0.42, 0.04), weapon_yaw=-84, weapon_pitch=52, handL=(0.38, 0.14, 0.06), footL=(0.18, 0.12, 0), footR=(-0.18, -0.14, 0), head_yaw=32)),
        (0.45, P(ready, fwd, chest_yaw=6, chest_pitch=11, handR=(0.46, -0.18, 0.08), weapon_yaw=-4, weapon_pitch=34, handL=(0.16, 0.34, -0.06), drop=0.08, shift=0.06)),
        (0.62, P(ready, fwd, chest_yaw=32, pelvis_yaw=10, chest_pitch=12, handR=(0.40, 0.10, 0.04), weapon_yaw=48, weapon_pitch=34, handL=(0.04, 0.40, -0.06), drop=0.08, shift=0.06, wind=0.12, head_yaw=-22)),
        (1.00, P(ready)),
    ]
    flick = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-26, pelvis_yaw=-6, chest_pitch=16, handR=(0.14, -0.38, -0.12), weapon_yaw=-24, weapon_pitch=30, handL=(0.32, 0.22, 0.0), footL=(0.18, 0.12, 0), footR=(-0.18, -0.14, 0), drop=0.10, head_yaw=20)),
        (0.45, P(ready, fwd, chest_yaw=6, chest_pitch=4, handR=(0.44, -0.18, 0.22), weapon_yaw=0, weapon_pitch=56, handL=(0.18, 0.34, -0.02), drop=0.05, shift=0.06)),
        (0.62, P(ready, fwd, chest_yaw=10, chest_pitch=-2, handR=(0.40, -0.16, 0.34), weapon_yaw=4, weapon_pitch=78, handL=(0.10, 0.38, -0.04), drop=0.04, shift=0.05, wind=0.1, head_pitch=-10)),
        (1.00, P(ready)),
    ]
    t = [0.12, 0.25, 0.38, 0.50, 0.62, 0.76, 0.90]
    return dict(attack1=[sample(across, t), sample(flick, t)])


def bowman(clip):
    """The same shot from a low stance with the bow canted, and one leant into."""
    low = dict(drop=0.17, chest_pitch=8, off_roll=26)
    lean = dict(chest_pitch=11, drop=0.09, off_roll=-4)
    def change(p, k): return P(p, **{a: (p.get(a, 0) * 0.3 + b if a == 'drop' else p.get(a, 0) * 0.4 + b) for a, b in k.items()}) if p.get('draw') is not None and p.get('nock') is not None else p
    return dict(attack1=[[change(p, low) for p in clip], [change(p, lean) for p in clip]])


def dead_swordsman(ready):
    side = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-40, pelvis_yaw=-10, chest_pitch=4, handR=(-0.06, -0.42, 0.10), weapon_yaw=-140, weapon_pitch=24, handL=(0.34, 0.22, 0.0), footL=(0.18, 0.12, 0), footR=(-0.18, -0.13, 0), head_yaw=28)),
        (0.42, P(ready, chest_yaw=-12, chest_pitch=12, handR=(0.28, -0.42, 0.04), weapon_yaw=-66, weapon_pitch=6, handL=(0.24, 0.32, -0.02), footL=(0.28, 0.12, 0), footR=(-0.20, -0.13, 0), drop=0.08, shift=0.05)),
        (0.54, P(ready, chest_yaw=16, chest_pitch=19, handR=(0.50, -0.06, 0.0), weapon_yaw=8, weapon_pitch=-4, handL=(0.08, 0.38, -0.06), footL=(0.32, 0.12, 0), footR=(-0.22, -0.13, 0), drop=0.11, shift=0.09, head_pitch=-20)),
        (0.66, P(ready, chest_yaw=43, pelvis_yaw=10, chest_pitch=19, handR=(0.34, 0.18, -0.08), weapon_yaw=86, weapon_pitch=-12, handL=(0.0, 0.40, -0.06), footL=(0.32, 0.12, 0), footR=(-0.22, -0.13, 0), drop=0.11, shift=0.09, head_yaw=-28)),
        (0.84, P(ready, chest_yaw=20, handR=(0.30, 0.04, -0.12), weapon_yaw=40, weapon_pitch=0, footL=(0.20, 0.12, 0), footR=(-0.14, -0.12, 0), drop=0.08, shift=0.04)),
        (1.00, P(ready)),
    ]
    backhand = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=36, pelvis_yaw=10, chest_pitch=2, handR=(0.14, 0.22, 0.26), weapon_yaw=128, weapon_pitch=52, handL=(0.10, 0.40, -0.04), footL=(0.04, 0.12, 0), footR=(0.04, -0.13, 0), head_yaw=-26)),
        (0.42, P(ready, chest_yaw=14, chest_pitch=12, handR=(0.38, 0.13, 0.16), weapon_yaw=66, weapon_pitch=22, footL=(-0.12, 0.12, 0), footR=(0.24, -0.13, 0), drop=0.08, shift=0.05)),
        (0.54, P(ready, chest_yaw=-14, chest_pitch=20, handR=(0.50, -0.16, 0.0), weapon_yaw=-6, weapon_pitch=-4, footL=(-0.18, 0.12, 0), footR=(0.30, -0.13, 0), drop=0.11, shift=0.09, head_pitch=-20)),
        (0.66, P(ready, chest_yaw=-42, pelvis_yaw=-10, chest_pitch=19, handR=(0.24, -0.46, -0.12), weapon_yaw=-88, weapon_pitch=-18, footL=(-0.18, 0.12, 0), footR=(0.30, -0.13, 0), drop=0.11, shift=0.08, head_yaw=28)),
        (0.84, P(ready, chest_yaw=-20, handR=(0.20, -0.38, -0.14), weapon_yaw=-50, weapon_pitch=2, footL=(-0.04, 0.12, 0), footR=(0.10, -0.12, 0), drop=0.08, shift=0.03)),
        (1.00, P(ready)),
    ]
    return dict(attack1=[sample(side, BLOW), sample(backhand, BLOW)])


def axeman(ready):
    backhand = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=34, pelvis_yaw=8, chest_pitch=4, handR=(0.16, 0.20, 0.30), weapon_yaw=112, weapon_pitch=72, handL=(0.28, 0.34, 0.02), footL=(0.08, 0.14, 0), footR=(0.0, -0.15, 0), drop=0.10, head_yaw=-24)),
        (0.42, P(ready, chest_yaw=12, chest_pitch=14, handR=(0.40, 0.10, 0.20), weapon_yaw=50, weapon_pitch=34, handL=(0.14, 0.38, 0.0), footL=(-0.10, 0.14, 0), footR=(0.28, -0.15, 0), drop=0.11, shift=0.09, wind=0.25)),
        (0.54, P(ready, chest_yaw=-18, pelvis_yaw=-6, chest_pitch=21, handR=(0.50, -0.16, 0.02), weapon_yaw=-10, weapon_pitch=-4, handL=(0.20, 0.34, 0.0), footL=(-0.18, 0.14, 0), footR=(0.36, -0.15, 0), drop=0.14, shift=0.13, head_yaw=10, wind=0.35)),
        (0.66, P(ready, chest_yaw=-44, pelvis_yaw=-12, chest_pitch=21, handR=(0.26, -0.44, -0.12), weapon_yaw=-78, weapon_pitch=-22, handL=(0.34, 0.20, 0.02), footL=(-0.18, 0.14, 0), footR=(0.36, -0.15, 0), drop=0.14, shift=0.12, head_yaw=30, wind=0.2)),
        (0.84, P(ready, chest_yaw=-26, handR=(0.22, -0.34, -0.04), weapon_yaw=-40, weapon_pitch=22, footL=(0.02, 0.14, 0), footR=(0.12, -0.15, 0), drop=0.10, shift=0.05)),
        (1.00, P(ready)),
    ]
    low = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-46, pelvis_yaw=-12, chest_pitch=22, handR=(-0.06, -0.44, -0.04), weapon_yaw=-128, weapon_pitch=2, handL=(0.42, 0.12, 0.04), footL=(0.14, 0.14, 0), footR=(-0.24, -0.15, 0), drop=0.17, head_yaw=34, head_pitch=-22)),
        (0.42, P(ready, chest_yaw=-14, chest_pitch=22, handR=(0.28, -0.40, -0.06), weapon_yaw=-62, weapon_pitch=-4, handL=(0.26, 0.30, 0.0), footL=(0.34, 0.13, 0), footR=(-0.24, -0.15, 0), drop=0.17, shift=0.09, head_yaw=10, wind=0.25)),
        (0.54, P(ready, chest_yaw=20, pelvis_yaw=8, chest_pitch=20, handR=(0.50, -0.04, 0.02), weapon_yaw=20, weapon_pitch=6, handL=(0.10, 0.36, 0.0), footL=(0.38, 0.13, 0), footR=(-0.26, -0.15, 0), drop=0.14, shift=0.13, head_yaw=-14, wind=0.35)),
        (0.66, P(ready, chest_yaw=44, pelvis_yaw=12, chest_pitch=12, handR=(0.32, 0.20, 0.18), weapon_yaw=80, weapon_pitch=38, handL=(0.02, 0.38, 0.0), footL=(0.38, 0.13, 0), footR=(-0.26, -0.15, 0), drop=0.11, shift=0.11, head_yaw=-32, wind=0.2)),
        (0.84, P(ready, chest_yaw=20, handR=(0.28, 0.02, 0.06), weapon_yaw=34, weapon_pitch=48, footL=(0.26, 0.13, 0), footR=(-0.18, -0.15, 0), drop=0.09, shift=0.06)),
        (1.00, P(ready)),
    ]
    return dict(attack1=[sample(backhand, BLOW), sample(low, BLOW)])


def two_hander(ready):
    """The same great cut from the other side."""
    other = [
        (0.00, P(ready)),
        (0.16, P(ready, chest_yaw=18, pelvis_yaw=6, handR=(0.26, 0.02, -0.02), weapon_yaw=82, weapon_pitch=62, head_yaw=-14, footR=(-0.22, -0.17, 0), drop=0.06)),
        (0.34, P(ready, chest_yaw=52, pelvis_yaw=16, chest_pitch=2, handR=(0.18, 0.14, 0.08), weapon_yaw=146, weapon_pitch=28, head_yaw=-42, footL=(0.10, 0.15, 0), footR=(-0.20, -0.18, 0), drop=0.10)),
        (0.46, P(ready, chest_yaw=28, pelvis_yaw=8, chest_pitch=9, handR=(0.38, 0.08, 0.02), weapon_yaw=78, weapon_pitch=6, head_yaw=-22, footL=(-0.12, 0.16, 0), footR=(0.24, -0.18, 0), drop=0.12, shift=0.07, wind=0.15)),
        (0.55, P(ready, chest_yaw=-8, pelvis_yaw=-3, chest_pitch=14, handR=(0.48, -0.10, -0.02), weapon_yaw=-4, weapon_pitch=-5, head_yaw=4, footL=(-0.20, 0.16, 0), footR=(0.36, -0.18, 0), drop=0.14, shift=0.12, wind=0.3)),
        (0.66, P(ready, chest_yaw=-46, pelvis_yaw=-15, chest_pitch=13, handR=(0.32, -0.34, -0.04), weapon_yaw=-88, weapon_pitch=-8, head_yaw=34, footL=(-0.20, 0.16, 0), footR=(0.36, -0.18, 0), drop=0.13, shift=0.11, wind=0.25)),
        (0.80, P(ready, chest_yaw=-40, pelvis_yaw=-12, chest_pitch=14, handR=(0.28, -0.32, -0.12), weapon_yaw=-78, weapon_pitch=-12, head_yaw=26, footL=(-0.12, 0.16, 0), footR=(0.26, -0.18, 0), drop=0.12, shift=0.08)),
        (1.00, P(ready)),
    ]
    return dict(attack1=[sample(other, GREAT)])


def dutchman():
    ready = dict(drop=0.03, chest_pitch=4, chest_yaw=-8, handR=(0.22, -0.36, -0.15), weapon_yaw=-12, weapon_pitch=20, handL=(0.07, 0.46, -0.02), elbowL=(-0.5, 0.7, -0.4), off_yaw=0,
                 footL=(0.11, 0.15, 0), footR=(-0.11, -0.16, 0), head_pitch=-5)
    fwd = dict(footL=(0.36, 0.15, 0), footR=(-0.27, -0.17, 0))
    cut = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-46, pelvis_yaw=-12, chest_pitch=0, handR=(-0.06, -0.46, 0.24), weapon_yaw=-126, weapon_pitch=46, footL=(0.18, 0.15, 0), footR=(-0.22, -0.17, 0), head_yaw=34, drop=0.06)),
        (0.42, P(ready, fwd, chest_yaw=-14, pelvis_yaw=-4, chest_pitch=10, handR=(0.28, -0.44, 0.12), weapon_yaw=-66, weapon_pitch=14, head_yaw=10, drop=0.10, shift=0.07, wind=0.3)),
        (0.54, P(ready, fwd, chest_yaw=18, pelvis_yaw=6, chest_pitch=16, handR=(0.52, -0.08, 0.02), weapon_yaw=8, weapon_pitch=-6, head_yaw=-10, drop=0.12, shift=0.12, wind=0.38)),
        (0.66, P(ready, fwd, chest_yaw=46, pelvis_yaw=14, chest_pitch=15, handR=(0.34, 0.20, -0.08), weapon_yaw=90, weapon_pitch=-12, head_yaw=-32, drop=0.12, shift=0.11, wind=0.25)),
        (0.84, P(ready, chest_yaw=22, chest_pitch=9, handR=(0.30, 0.02, -0.12), weapon_yaw=50, weapon_pitch=4, footL=(0.24, 0.15, 0), footR=(-0.18, -0.16, 0), drop=0.07, shift=0.05)),
        (1.00, P(ready)),
    ]
    other = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=42, pelvis_yaw=12, chest_pitch=0, handR=(0.16, 0.20, 0.28), weapon_yaw=130, weapon_pitch=50, footL=(0.04, 0.15, 0), footR=(0.02, -0.17, 0), head_yaw=-30, drop=0.06)),
        (0.42, P(ready, chest_yaw=18, pelvis_yaw=5, chest_pitch=10, handR=(0.40, 0.14, 0.14), weapon_yaw=68, weapon_pitch=16, footL=(-0.14, 0.15, 0), footR=(0.28, -0.17, 0), drop=0.10, shift=0.07, wind=0.3)),
        (0.54, P(ready, chest_yaw=-14, pelvis_yaw=-5, chest_pitch=16, handR=(0.52, -0.16, 0.02), weapon_yaw=-6, weapon_pitch=-6, footL=(-0.22, 0.15, 0), footR=(0.36, -0.17, 0), drop=0.12, shift=0.12, wind=0.38, head_yaw=6)),
        (0.66, P(ready, chest_yaw=-44, pelvis_yaw=-14, chest_pitch=14, handR=(0.22, -0.50, -0.06), weapon_yaw=-92, weapon_pitch=-12, footL=(-0.22, 0.15, 0), footR=(0.36, -0.17, 0), drop=0.12, shift=0.11, wind=0.25, head_yaw=30)),
        (0.84, P(ready, chest_yaw=-24, handR=(0.20, -0.44, -0.12), weapon_yaw=-50, weapon_pitch=6, footL=(0.0, 0.15, 0), footR=(0.12, -0.16, 0), drop=0.07, shift=0.05)),
        (1.00, P(ready)),
    ]
    high = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-26, chest_pitch=-8, handR=(0.0, -0.30, 0.44), weapon_yaw=-20, weapon_pitch=128, footL=(0.20, 0.15, 0), footR=(-0.22, -0.17, 0), head_yaw=16, drop=0.05)),
        (0.42, P(ready, fwd, chest_yaw=-8, chest_pitch=12, handR=(0.34, -0.28, 0.30), weapon_yaw=-24, weapon_pitch=58, drop=0.10, shift=0.07, wind=0.3)),
        (0.54, P(ready, fwd, chest_yaw=16, pelvis_yaw=5, chest_pitch=24, handR=(0.52, -0.06, 0.02), weapon_yaw=10, weapon_pitch=2, head_yaw=-8, drop=0.15, shift=0.12, wind=0.38)),
        (0.66, P(ready, fwd, chest_yaw=40, pelvis_yaw=12, chest_pitch=28, handR=(0.34, 0.18, -0.18), weapon_yaw=70, weapon_pitch=-32, head_yaw=-26, drop=0.16, shift=0.11, wind=0.25)),
        (0.84, P(ready, chest_yaw=20, chest_pitch=14, handR=(0.30, 0.02, -0.16), weapon_yaw=44, weapon_pitch=-6, footL=(0.24, 0.15, 0), footR=(-0.18, -0.16, 0), drop=0.08, shift=0.05)),
        (1.00, P(ready)),
    ]
    throw = [
        P(ready, chest_yaw=30, pelvis_yaw=8, chest_pitch=2, handL=(-0.20, 0.42, 0.20), handR=(0.28, -0.24, -0.10), footL=(-0.12, 0.15, 0), footR=(0.18, -0.16, 0), head_yaw=-22, drop=0.07),
        P(ready, chest_yaw=50, pelvis_yaw=14, chest_pitch=-7, handL=(-0.28, 0.32, 0.42), handR=(0.32, -0.16, -0.06), weapon_yaw=24, weapon_pitch=10, footL=(-0.18, 0.15, 0), footR=(0.24, -0.16, 0), head_yaw=-38, drop=0.10, shift=-0.05),
        P(ready, fwd, chest_yaw=-26, pelvis_yaw=-8, chest_pitch=21, handL=(0.54, 0.10, 0.16), handR=(0.02, -0.44, -0.02), weapon_yaw=-60, weapon_pitch=6, head_yaw=18, drop=0.13, shift=0.11, wind=0.4),
        P(ready, fwd, chest_yaw=-4, chest_pitch=-10, handL=(0.40, 0.12, 0.02), handR=(0.30, -0.08, -0.04), weapon_yaw=20, weapon_pitch=40, drop=0.12, shift=-0.06, wind=0.1),
        P(ready, chest_yaw=4, chest_pitch=-2, handL=(0.14, 0.32, -0.04), handR=(0.24, -0.26, -0.10), footL=(0.24, 0.15, 0), footR=(-0.18, -0.16, 0), drop=0.08, shift=-0.02),
    ]
    call = P(ready, chest_pitch=-11, head_pitch=-20, handR=(0.05, -0.26, 0.50), weapon_yaw=0, weapon_pitch=86, elbowR=(0.1, -1.0, 0.0), footL=(0.12, 0.17, 0), footR=(-0.10, -0.18, 0), wind=0.25)
    # Leant back against the weight of it while it goes round him.
    spin = P(ready, chest_pitch=2, chest_roll=-9, pelvis_roll=-4, handL=(0.06, 0.55, 0.13), handR=(0.02, -0.50, 0.04), weapon_yaw=-104, weapon_pitch=-6, footL=(0.12, 0.20, 0), footR=(-0.12, -0.20, 0), drop=0.11, sway=-0.05, wind=0.55, head_yaw=20)
    hurt = P(ready, chest_pitch=-13, chest_yaw=16, head_pitch=-20, handR=(0.14, -0.46, 0.0), handL=(0.10, 0.48, 0.06), shift=-0.05, footR=(-0.28, -0.17, 0), weapon_pitch=44, drop=0.07)
    times = BLOW
    return dict(
        idle=idle(ready, 4, 1.3), walk=walk(ready, reach=0.33, lift=0.08, lean=4, drop=0.04, twist=5, bob=0.018, arm=0.02, wind=0.22, half=0.14), attack1=sample(cut, times),
        throw=throw, call=[call, P(call, handR=(0.04, -0.28, 0.54), chest_pitch=-14, head_pitch=-24, wind=0.45)], spin=[spin], hurt=[hurt], death=topple(ready),
    ), dict(attack1=[sample(other, times), sample(high, times)])


def sailor():
    ready = dict(drop=0.11, chest_pitch=21, head_pitch=-24, chest_yaw=-10, handR=(0.24, -0.26, -0.12), weapon_yaw=-6, weapon_pitch=26, handL=(0.30, 0.30, -0.08), footL=(0.14, 0.14, 0), footR=(-0.12, -0.15, 0), head_roll=5)
    fwd = dict(footL=(0.34, 0.14, 0), footR=(-0.23, -0.15, 0))
    down = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-20, chest_pitch=-4, handR=(-0.02, -0.30, 0.38), weapon_yaw=-6, weapon_pitch=98, handL=(0.34, 0.24, 0.06), footL=(0.18, 0.14, 0), footR=(-0.18, -0.15, 0), head_pitch=-12, drop=0.07)),
        (0.42, P(ready, fwd, chest_yaw=-4, chest_pitch=16, handR=(0.30, -0.22, 0.30), weapon_yaw=-2, weapon_pitch=52, handL=(0.24, 0.32, 0.0), drop=0.11, shift=0.05)),
        (0.54, P(ready, fwd, chest_yaw=10, chest_pitch=31, handR=(0.46, -0.10, 0.0), weapon_yaw=2, weapon_pitch=-10, handL=(0.10, 0.38, -0.02), drop=0.16, shift=0.09, head_pitch=-32)),
        (0.66, P(ready, fwd, chest_yaw=14, chest_pitch=35, handR=(0.38, -0.06, -0.14), weapon_yaw=2, weapon_pitch=-24, handL=(0.06, 0.40, -0.02), drop=0.17, shift=0.08, head_pitch=-34)),
        (0.84, P(ready, chest_yaw=-8, chest_pitch=20, handR=(0.14, -0.26, -0.12), weapon_yaw=0, weapon_pitch=-8, footL=(0.22, 0.14, 0), footR=(-0.18, -0.15, 0), drop=0.13, shift=-0.02)),
        (1.00, P(ready)),
    ]
    thrust = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-38, pelvis_yaw=-10, chest_pitch=16, handR=(-0.18, -0.36, 0.02), weapon_yaw=4, weapon_pitch=6, handL=(0.38, 0.10, 0.02), footL=(0.16, 0.14, 0), footR=(-0.22, -0.15, 0), head_yaw=28, drop=0.13)),
        (0.42, P(ready, fwd, chest_yaw=-8, chest_pitch=22, handR=(0.18, -0.26, 0.04), weapon_yaw=2, weapon_pitch=1, handL=(0.26, 0.30, 0.0), drop=0.14, shift=0.05, head_yaw=6)),
        (0.54, P(ready, fwd, chest_yaw=18, pelvis_yaw=6, chest_pitch=26, handR=(0.51, -0.10, 0.04), weapon_yaw=0, weapon_pitch=-5, handL=(0.04, 0.40, 0.0), drop=0.16, shift=0.11, head_yaw=-12, head_pitch=-28)),
        (0.66, P(ready, fwd, chest_yaw=12, chest_pitch=24, handR=(0.42, -0.12, 0.0), weapon_yaw=-12, weapon_pitch=-8, handL=(0.08, 0.40, 0.0), drop=0.16, shift=0.08, head_pitch=-28)),
        (0.84, P(ready, chest_yaw=-24, chest_pitch=16, handR=(0.02, -0.32, -0.06), weapon_yaw=-4, weapon_pitch=4, footL=(0.22, 0.14, 0), footR=(-0.20, -0.15, 0), drop=0.13, shift=-0.04)),
        (1.00, P(ready)),
    ]
    hurt = P(ready, chest_pitch=-10, chest_yaw=18, head_pitch=-24, head_roll=16, handR=(0.12, -0.42, 0.02), handL=(0.18, 0.46, 0.14), shift=-0.05, footR=(-0.26, -0.15, 0), weapon_pitch=44)
    return dict(
        idle=idle(ready, 4, 1.6), walk=walk(ready, reach=0.26, lift=0.07, lean=5, drop=0.12, twist=9, bob=0.028, arm=0.05, half=0.14), attack1=sample(down, BLOW), hurt=[hurt], death=topple(P(ready, chest_pitch=8), back=False),
    ), dict(attack1=[sample(thrust, BLOW)])


CAPTAIN, SAILOR = dutchman(), sailor()
CLIPS.update(dutchman=lambda: CAPTAIN[0], sailor=lambda: SAILOR[0])
first = lambda name: CLIPS[name]()["idle"][0]
VARIANTS = {
    "knight": swordsman(first("knight")), "paladin": swordsman(first("paladin")), "mage": spellcaster(first("mage")), "warlock": spellcaster(first("warlock")), "archer": bowman(CLIPS["archer"]()["attack1"]),
    "skeleton": dead_swordsman(first("skeleton")), "bandit": axeman(first("bandit")), "armored": two_hander(first("armored")), "twin": two_hander(first("twin")), "warlord": two_hander(first("warlord")),
    "dutchman": CAPTAIN[1], "sailor": SAILOR[1],
}
SCALE = {"dutchman": 1.25, "sailor": 0.98}
