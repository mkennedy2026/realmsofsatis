"""
Poses and clips.  A clip is a list of poses; the client picks frames by phase
(attacks) or by distance walked (walk cycles), so nothing here is tied to time.
"""
import math

from kit import lerp_pose, track


def stride(phase, reach, lift, base_y, wide=0.0):
    """Foot path for one leg: planted while it travels back, lifted while it swings."""
    p = phase % 1.0
    if p < 0.5:
        k = p / 0.5
        x = reach * (1 - 2 * k)
        return (x, base_y, 0.0), (-10 * (1 - k * 3) if k < 0.33 else (38 * (k - 0.62) / 0.38 if k > 0.62 else 0))
    k = (p - 0.5) / 0.5
    e = k * k * (3 - 2 * k)
    x = -reach + 2 * reach * e
    return (x, base_y + math.copysign(wide, base_y) * math.sin(k * math.pi), lift * math.sin(k * math.pi)), 38 * (1 - k) ** 1.5 - 10 * k


def walk(base, n=8, reach=0.33, lift=0.12, bob=0.022, twist=7, lean=9, sway=0.018, arm=0.05, drop=0.05, wind=0.0, half=0.12):
    out = []
    for i in range(n):
        ph = i / n
        fl, tl = stride(ph, reach, lift, half)
        fr, tr = stride(ph + 0.5, reach, lift, -half)
        s = math.cos(math.tau * ph)
        p = dict(base)
        hr, hl = base["handR"], base["handL"]
        p.update(
            footL=fl, footR=fr, toeL=tl, toeR=tr,
            drop=drop + bob * math.cos(math.tau * 2 * ph + 0.5), sway=sway * math.sin(math.tau * ph),
            pelvis_yaw=-twist * s, pelvis_roll=2.2 * math.sin(math.tau * ph),
            chest_yaw=base.get("chest_yaw", 0) + twist * 1.7 * s, chest_pitch=base.get("chest_pitch", 6) + lean,
            head_yaw=-twist * 0.7 * s, head_pitch=base.get("head_pitch", -9) - lean * 0.7,
            handR=(hr[0] + arm * s, hr[1], hr[2] + 0.02 * math.cos(math.tau * 2 * ph)),
            handL=(hl[0] - arm * s, hl[1], hl[2] + 0.02 * math.cos(math.tau * 2 * ph + 1)),
            wind=wind, flap=ph)
        out.append(p)
    return out


def idle(base, n=4, amount=1.0):
    out = []
    for i in range(n):
        s = math.sin(math.tau * i / n)
        c = math.cos(math.tau * i / n)
        p = dict(base)
        hr, hl = base["handR"], base["handL"]
        p.update(drop=base.get("drop", 0.03) + 0.007 * amount * s, chest_pitch=base.get("chest_pitch", 6) + 1.2 * amount * s,
                 handR=(hr[0], hr[1], hr[2] + 0.010 * amount * c), handL=(hl[0], hl[1], hl[2] + 0.010 * amount * c),
                 weapon_pitch=base.get("weapon_pitch", 20) + 1.6 * amount * c, flap=i / n * 0.5, wind=base.get("wind", 0.0))
        out.append(p)
    return out


def sample(keys, times):
    return [track(keys, t) for t in times]


def P(*base, **kw):
    p = {}
    for b in base:
        p.update(b)
    p.update(kw)
    return p


def topple(base, n=7, back=True, spread=0.25):
    """Knees go, then the whole weight of the harness."""
    s = -1 if back else 1
    keys = [
        (0.0, P(base, root=(0, 0, 0), chest_pitch=s * 12, head_pitch=s * 14, handR=(0.30, -0.42, 0.02), handL=(0.30, 0.42, 0.04), drop=0.06)),
        (0.35, P(base, root=(-s * 0.06, 0, 0), root_pitch=s * 16, chest_pitch=s * 6, drop=0.22, footL=(0.16, 0.14, 0), footR=(0.10, -0.15, 0),
                 handR=(0.22, -0.50, 0.08), handL=(0.22, 0.50, 0.08), weapon_pitch=-10, weapon_yaw=-70, head_pitch=s * 10)),
        (0.72, P(base, root=(-s * 0.38, 0, 0.09), root_pitch=s * 66, chest_pitch=s * 4, drop=0.14, footL=(0.12, 0.17, 0.02), footR=(0.02, -0.17, 0.02),
                 handR=(0.05, -0.56, 0.12), handL=(0.05, 0.56, 0.12), weapon_pitch=-6, weapon_yaw=-95, head_pitch=s * 4)),
        (1.0, P(base, root=(-s * 0.62, 0, 0.14), root_pitch=s * 88, chest_pitch=0, chest_roll=3, drop=0.05, footL=(0.05, 0.20, 0.02),
                footR=(-0.10, -0.17, 0.02), handR=(-0.06, -0.52, 0.02), handL=(-0.04, 0.54, 0.10), weapon_pitch=0, weapon_yaw=-112,
                head_pitch=0, head_yaw=24, off_pitch=s * 88, wind=-0.1)),
    ]
    return [track(keys, (i / (n - 1)) ** 1.15) for i in range(n)]


# --------------------------------------------------------------------------
def knight():
    ready = dict(drop=0.045, chest_pitch=5, chest_yaw=-8, handR=(0.25, -0.31, -0.13), weapon_yaw=-14, weapon_pitch=24,
                 handL=(0.27, 0.23, 0.0), off_yaw=34, off_pitch=4, footL=(0.13, 0.13, 0), footR=(-0.12, -0.14, 0))
    guard = dict(drop=0.085, chest_pitch=9, chest_yaw=-20, handR=(0.02, -0.40, 0.02), weapon_yaw=22, weapon_pitch=38,
                 handL=(0.40, 0.16, 0.10), off_yaw=2, off_pitch=5, footL=(0.19, 0.12, 0), footR=(-0.17, -0.15, 0), head_pitch=2)
    lunge = dict(footL=(0.05, 0.14, 0), footR=(-0.10, -0.15, 0))
    a = [
        (0.00, P(ready)),
        (0.22, P(ready, chest_yaw=-42, pelvis_yaw=-14, chest_pitch=0, handR=(-0.02, -0.42, 0.20), weapon_yaw=-128, weapon_pitch=48,
                 handL=(0.33, 0.20, 0.02), off_yaw=26, footL=(0.20, 0.13, 0), footR=(-0.20, -0.15, 0), drop=0.06, head_yaw=30)),
        (0.36, P(ready, chest_yaw=-20, pelvis_yaw=-6, chest_pitch=8, handR=(0.24, -0.46, 0.10), weapon_yaw=-72, weapon_pitch=16,
                 handL=(0.22, 0.34, 0.0), off_yaw=52, footL=(0.28, 0.13, 0), footR=(-0.24, -0.15, 0), drop=0.09, shift=0.05, head_yaw=16)),
        (0.48, P(ready, chest_yaw=12, pelvis_yaw=4, chest_pitch=13, handR=(0.50, -0.14, 0.02), weapon_yaw=2, weapon_pitch=-4,
                 handL=(0.10, 0.40, -0.02), off_yaw=72, footL=(0.30, 0.13, 0), footR=(-0.26, -0.15, 0), drop=0.10, shift=0.08, head_yaw=-6)),
        (0.62, P(ready, chest_yaw=40, pelvis_yaw=14, chest_pitch=12, handR=(0.36, 0.22, -0.04), weapon_yaw=82, weapon_pitch=-8,
                 handL=(0.02, 0.42, -0.04), off_yaw=88, footL=(0.30, 0.13, 0), footR=(-0.26, -0.15, 0), drop=0.09, shift=0.07, head_yaw=-26)),
        (0.80, P(ready, chest_yaw=26, pelvis_yaw=8, handR=(0.32, 0.12, -0.10), weapon_yaw=64, weapon_pitch=8, handL=(0.10, 0.36, -0.02),
                 off_yaw=66, footL=(0.22, 0.13, 0), footR=(-0.18, -0.14, 0), drop=0.06, shift=0.03, head_yaw=-14)),
        (1.00, P(ready)),
    ]
    b = [
        (0.00, P(ready, chest_yaw=14, handR=(0.32, 0.10, -0.08), weapon_yaw=60, weapon_pitch=10)),
        (0.22, P(ready, chest_yaw=44, pelvis_yaw=12, chest_pitch=2, handR=(0.20, 0.26, 0.16), weapon_yaw=138, weapon_pitch=34,
                 handL=(0.04, 0.42, -0.04), off_yaw=84, footL=(0.06, 0.14, 0), footR=(0.02, -0.15, 0), drop=0.06, head_yaw=-30)),
        (0.36, P(ready, chest_yaw=22, pelvis_yaw=6, chest_pitch=10, handR=(0.40, 0.18, 0.08), weapon_yaw=78, weapon_pitch=10,
                 handL=(0.02, 0.42, -0.04), off_yaw=86, footL=(-0.14, 0.14, 0), footR=(0.20, -0.15, 0), drop=0.09, shift=0.05, head_yaw=-16)),
        (0.48, P(ready, chest_yaw=-12, pelvis_yaw=-4, chest_pitch=13, handR=(0.52, -0.14, 0.02), weapon_yaw=0, weapon_pitch=-4,
                 handL=(0.10, 0.38, -0.02), off_yaw=70, footL=(-0.22, 0.14, 0), footR=(0.28, -0.15, 0), drop=0.10, shift=0.08, head_yaw=6)),
        (0.62, P(ready, chest_yaw=-42, pelvis_yaw=-14, chest_pitch=10, handR=(0.26, -0.50, -0.02), weapon_yaw=-88, weapon_pitch=-6,
                 handL=(0.26, 0.26, 0.0), off_yaw=40, footL=(-0.22, 0.14, 0), footR=(0.28, -0.15, 0), drop=0.09, shift=0.07, head_yaw=30)),
        (0.80, P(ready, chest_yaw=-28, pelvis_yaw=-8, handR=(0.24, -0.42, -0.08), weapon_yaw=-58, weapon_pitch=8, handL=(0.27, 0.23, 0.0),
                 off_yaw=36, footL=(-0.06, 0.14, 0), footR=(0.12, -0.14, 0), drop=0.06, shift=0.03, head_yaw=16)),
        (1.00, P(ready)),
    ]
    cut = [0.13, 0.24, 0.37, 0.48, 0.61, 0.76, 0.90]
    hurt = P(ready, chest_pitch=-14, chest_yaw=16, head_pitch=-20, handR=(0.18, -0.46, -0.02), handL=(0.30, 0.30, 0.06), shift=-0.05,
             footL=(0.10, 0.15, 0), footR=(-0.26, -0.15, 0), drop=0.07, weapon_pitch=40)
    # A forward roll: tucked tight and turned right over, about the middle of the body.
    roll = []
    for turn, tuck in ((28, 0.45), (85, 0.9), (145, 1.0), (205, 1.0), (265, 1.0), (318, 0.75), (352, 0.35)):
        hc, zc = 0.95 - 0.30 * tuck, 0.95 - 0.52 * tuck
        a_ = math.radians(turn)
        roll.append(P(ready, root=(-hc * math.sin(a_), 0, zc - hc * math.cos(a_)), root_pitch=turn, drop=0.05 + 0.26 * tuck,
                      chest_pitch=8 + 56 * tuck, chest_yaw=0, head_pitch=5 + 34 * tuck, footL=(0.20 * tuck, 0.12, 0.30 * tuck), footR=(0.14 * tuck, -0.13, 0.26 * tuck),
                      handR=(0.30, -0.20, -0.14), weapon_yaw=8, weapon_pitch=-20 + 60 * tuck, handL=(0.32, 0.14, -0.06), off_yaw=4, off_pitch=30 * tuck, wind=0.2))
    drink = [
        P(ready, flask=1, handR=(0.26, -0.18, -0.02), handL=(0.10, 0.34, -0.12), off_yaw=70, chest_yaw=6, elbowR=(-0.1, -1.0, -0.4)),
        P(ready, flask=1, handR=(0.215, -0.045, 0.27), handL=(0.06, 0.36, -0.14), off_yaw=78, chest_yaw=10, chest_pitch=-2, head_pitch=-24, elbowR=(0.2, -1.0, 0.1)),
        P(ready, flask=1, handR=(0.205, -0.030, 0.31), handL=(0.06, 0.36, -0.14), off_yaw=78, chest_yaw=10, chest_pitch=-7, head_pitch=-34, elbowR=(0.2, -1.0, 0.2)),
    ]
    # The heavy blow: gathered over the shoulder, then brought down with the whole back.
    h = [
        (0.00, P(ready)),
        (0.16, P(ready, chest_yaw=-30, pelvis_yaw=-10, chest_pitch=-6, handR=(0.02, -0.30, 0.40), weapon_yaw=-24, weapon_pitch=128, handL=(0.38, 0.18, 0.04), off_yaw=14,
                 footL=(0.24, 0.14, 0), footR=(-0.24, -0.16, 0), drop=0.10, head_yaw=20)),
        (0.30, P(ready, chest_yaw=-38, pelvis_yaw=-14, chest_pitch=-12, handR=(-0.06, -0.30, 0.44), weapon_yaw=-30, weapon_pitch=152, handL=(0.40, 0.18, 0.06), off_yaw=10,
                 footL=(0.24, 0.14, 0), footR=(-0.28, -0.16, 0), drop=0.13, head_yaw=26)),
        (0.44, P(ready, chest_yaw=-6, chest_pitch=16, handR=(0.36, -0.20, 0.26), weapon_yaw=-6, weapon_pitch=62, handL=(0.20, 0.34, 0.0), off_yaw=52,
                 footL=(0.36, 0.14, 0), footR=(-0.26, -0.16, 0), drop=0.12, shift=0.09)),
        (0.55, P(ready, chest_yaw=16, pelvis_yaw=6, chest_pitch=30, handR=(0.50, -0.06, 0.0), weapon_yaw=4, weapon_pitch=-4, handL=(0.06, 0.40, -0.02), off_yaw=76,
                 footL=(0.40, 0.14, 0), footR=(-0.28, -0.16, 0), drop=0.18, shift=0.13, head_pitch=-22)),
        (0.67, P(ready, chest_yaw=24, pelvis_yaw=8, chest_pitch=36, handR=(0.44, 0.02, -0.16), weapon_yaw=10, weapon_pitch=-26, handL=(0.02, 0.41, -0.02), off_yaw=82,
                 footL=(0.40, 0.14, 0), footR=(-0.28, -0.16, 0), drop=0.20, shift=0.13, head_pitch=-26)),
        (0.84, P(ready, chest_yaw=14, chest_pitch=22, handR=(0.36, -0.10, -0.16), weapon_yaw=6, weapon_pitch=-10, footL=(0.28, 0.13, 0), footR=(-0.20, -0.15, 0),
                 drop=0.11, shift=0.06)),
        (1.00, P(ready)),
    ]
    parry = [
        P(guard, chest_yaw=-4, chest_pitch=14, handL=(0.50, 0.06, 0.16), off_yaw=-10, off_pitch=-8, footL=(0.30, 0.13, 0), footR=(-0.24, -0.15, 0), drop=0.10, shift=0.06),
        P(guard, chest_yaw=20, pelvis_yaw=8, chest_pitch=12, handL=(0.40, 0.30, 0.20), off_yaw=48, off_pitch=-14, footL=(0.30, 0.13, 0), footR=(-0.24, -0.15, 0), drop=0.09,
          shift=0.06, handR=(0.06, -0.40, 0.06), weapon_pitch=50),
    ]
    return dict(
        idle=idle(ready), walk=walk(ready, reach=0.37, lift=0.13, lean=8, drop=0.06),
        attack1=sample(a, cut), attack2=sample(b, cut), heavy=sample(h, [0.16, 0.30, 0.42, 0.53, 0.66, 0.80, 0.92]),
        roll=roll, drink=drink, parry=parry,
        block=idle(guard, 2, 0.5), blockwalk=walk(guard, reach=0.20, lift=0.06, lean=3, drop=0.09, twist=4, arm=0.015),
        hurt=[hurt], death=topple(ready),
    )


def skeleton():
    ready = dict(drop=0.05, chest_pitch=13, head_pitch=-14, handR=(0.22, -0.30, -0.14), weapon_yaw=-24, weapon_pitch=8,
                 handL=(0.20, 0.28, -0.12), footL=(0.08, 0.12, 0), footR=(-0.08, -0.12, 0), head_roll=6)
    a = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-22, chest_pitch=-2, handR=(-0.02, -0.30, 0.36), weapon_yaw=-10, weapon_pitch=138, handL=(0.34, 0.24, 0.02),
                 footL=(0.18, 0.12, 0), footR=(-0.16, -0.13, 0), head_pitch=-8)),
        (0.42, P(ready, chest_yaw=-6, chest_pitch=12, handR=(0.30, -0.24, 0.26), weapon_yaw=-8, weapon_pitch=72, handL=(0.24, 0.32, -0.02),
                 footL=(0.28, 0.12, 0), footR=(-0.20, -0.13, 0), drop=0.08, shift=0.05)),
        (0.54, P(ready, chest_yaw=12, chest_pitch=24, handR=(0.48, -0.10, 0.02), weapon_yaw=4, weapon_pitch=4, handL=(0.08, 0.38, -0.06),
                 footL=(0.32, 0.12, 0), footR=(-0.22, -0.13, 0), drop=0.12, shift=0.09, head_pitch=-24)),
        (0.66, P(ready, chest_yaw=24, chest_pitch=30, handR=(0.40, 0.04, -0.18), weapon_yaw=22, weapon_pitch=-30, handL=(0.00, 0.40, -0.06),
                 footL=(0.32, 0.12, 0), footR=(-0.22, -0.13, 0), drop=0.13, shift=0.09, head_pitch=-28)),
        (0.84, P(ready, chest_yaw=12, chest_pitch=22, handR=(0.32, -0.08, -0.18), weapon_yaw=8, weapon_pitch=-16, footL=(0.20, 0.12, 0),
                 footR=(-0.14, -0.12, 0), drop=0.09, shift=0.04)),
        (1.00, P(ready)),
    ]
    hurt = P(ready, chest_pitch=-16, chest_yaw=20, head_pitch=-26, head_roll=16, handR=(0.10, -0.42, 0.04), handL=(0.20, 0.42, 0.06),
             shift=-0.05, footR=(-0.26, -0.13, 0), weapon_pitch=40)
    return dict(
        idle=idle(ready, 4, 1.4), walk=walk(ready, reach=0.27, lift=0.07, lean=6, drop=0.06, twist=10, bob=0.028, arm=0.07),
        attack1=sample(a, [0.12, 0.25, 0.42, 0.53, 0.66, 0.80, 0.92]), hurt=[hurt],
        death=[("collapse", t) for t in (0.18, 0.34, 0.50, 0.66, 0.82, 1.0)],
    )


def bandit():
    ready = dict(drop=0.075, chest_pitch=13, chest_yaw=-12, handR=(0.24, -0.27, 0.0), weapon_yaw=-14, weapon_pitch=52,
                 handL=(0.36, 0.18, -0.02), off_yaw=-6, off_pitch=-4, footL=(0.16, 0.14, 0), footR=(-0.15, -0.15, 0), head_pitch=-12)
    a = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-40, pelvis_yaw=-10, chest_pitch=4, handR=(-0.02, -0.38, 0.30), weapon_yaw=-60, weapon_pitch=104,
                 handL=(0.40, 0.16, 0.02), footL=(0.12, 0.14, 0), footR=(-0.22, -0.15, 0), drop=0.10, head_yaw=26)),
        (0.42, P(ready, chest_yaw=-10, chest_pitch=16, handR=(0.32, -0.30, 0.22), weapon_yaw=-26, weapon_pitch=52, handL=(0.26, 0.30, 0.0),
                 footL=(0.34, 0.13, 0), footR=(-0.24, -0.15, 0), drop=0.11, shift=0.09, head_yaw=8, wind=0.25)),
        (0.54, P(ready, chest_yaw=20, pelvis_yaw=8, chest_pitch=22, handR=(0.50, -0.04, 0.0), weapon_yaw=22, weapon_pitch=-2,
                 handL=(0.10, 0.36, 0.0), footL=(0.38, 0.13, 0), footR=(-0.26, -0.15, 0), drop=0.14, shift=0.13, head_yaw=-14, wind=0.35)),
        (0.66, P(ready, chest_yaw=42, pelvis_yaw=12, chest_pitch=22, handR=(0.34, 0.20, -0.14), weapon_yaw=76, weapon_pitch=-24,
                 handL=(0.02, 0.38, 0.0), footL=(0.38, 0.13, 0), footR=(-0.26, -0.15, 0), drop=0.14, shift=0.12, head_yaw=-30, wind=0.2)),
        (0.84, P(ready, chest_yaw=18, handR=(0.28, 0.0, -0.08), weapon_yaw=30, weapon_pitch=16, footL=(0.26, 0.13, 0), footR=(-0.18, -0.15, 0),
                 drop=0.10, shift=0.06)),
        (1.00, P(ready)),
    ]
    hurt = P(ready, chest_pitch=-12, chest_yaw=18, head_pitch=-22, handR=(0.16, -0.44, 0.02), handL=(0.28, 0.36, 0.06), shift=-0.06,
             footR=(-0.28, -0.15, 0), weapon_pitch=80)
    return dict(
        idle=idle(ready), walk=walk(ready, reach=0.37, lift=0.14, lean=11, drop=0.09, twist=9, arm=0.06, wind=0.22),
        attack1=sample(a, [0.12, 0.25, 0.42, 0.53, 0.66, 0.80, 0.92]), hurt=[hurt],
        death=topple(P(ready), back=False),
    )


def armored():
    ready = dict(drop=0.04, chest_pitch=5, chest_yaw=-16, handR=(0.27, -0.17, -0.13), handL=(0.20, 0.08, -0.20), weapon_yaw=30, weapon_pitch=48, two_handed=1.0,
                 grip2=0.21, footL=(0.14, 0.15, 0), footR=(-0.13, -0.17, 0), elbowL=(-0.2, 0.8, -0.6))
    a = [
        (0.00, P(ready)),
        (0.16, P(ready, chest_yaw=-36, pelvis_yaw=-12, handR=(0.18, -0.30, -0.02), weapon_yaw=-30, weapon_pitch=70, head_yaw=26,
                 footR=(-0.22, -0.17, 0), drop=0.06)),
        (0.34, P(ready, chest_yaw=-62, pelvis_yaw=-20, chest_pitch=2, handR=(0.10, -0.34, 0.06), weapon_yaw=-142, weapon_pitch=26, head_yaw=48,
                 footL=(0.18, 0.15, 0), footR=(-0.28, -0.18, 0), drop=0.10)),
        (0.46, P(ready, chest_yaw=-34, pelvis_yaw=-10, chest_pitch=9, handR=(0.36, -0.26, 0.02), weapon_yaw=-74, weapon_pitch=6, head_yaw=26,
                 footL=(0.34, 0.15, 0), footR=(-0.28, -0.18, 0), drop=0.12, shift=0.07, wind=0.15)),
        (0.55, P(ready, chest_yaw=6, pelvis_yaw=4, chest_pitch=14, handR=(0.48, -0.04, -0.02), weapon_yaw=6, weapon_pitch=-5, head_yaw=-2,
                 footL=(0.40, 0.15, 0), footR=(-0.28, -0.18, 0), drop=0.14, shift=0.12, wind=0.3)),
        (0.66, P(ready, chest_yaw=48, pelvis_yaw=16, chest_pitch=13, handR=(0.40, 0.14, -0.06), weapon_yaw=92, weapon_pitch=-8, head_yaw=-36,
                 footL=(0.40, 0.15, 0), footR=(-0.28, -0.18, 0), drop=0.13, shift=0.11, wind=0.25)),
        (0.80, P(ready, chest_yaw=42, pelvis_yaw=12, chest_pitch=16, handR=(0.36, 0.10, -0.16), weapon_yaw=84, weapon_pitch=-20, head_yaw=-26,
                 footL=(0.36, 0.15, 0), footR=(-0.24, -0.18, 0), drop=0.12, shift=0.08)),
        (1.00, P(ready)),
    ]
    hurt = P(ready, chest_pitch=-6, chest_yaw=0, head_pitch=-14, shift=-0.03, footR=(-0.22, -0.17, 0))
    return dict(
        idle=idle(ready), walk=walk(ready, reach=0.27, lift=0.08, lean=4, drop=0.05, twist=5, bob=0.018, arm=0.02, wind=0.10, half=0.15),
        attack1=sample(a, [0.08, 0.20, 0.34, 0.45, 0.55, 0.66, 0.78, 0.88, 0.95]), hurt=[hurt], death=topple(ready),
    )


def crossbow():
    ready = dict(drop=0.06, chest_pitch=9, chest_yaw=-24, handR=(0.20, -0.16, -0.16), handL=(0.3, 0.1, -0.1), two_handed=1.0, grip2=-0.24,
                 weapon_yaw=24, weapon_pitch=-22, footL=(0.15, 0.13, 0), footR=(-0.14, -0.15, 0), head_pitch=-10, elbowR=(-0.4, -0.9, -0.4))
    aim_ = P(ready, chest_yaw=-34, chest_pitch=6, handR=(0.18, -0.10, 0.16), weapon_yaw=0, weapon_pitch=-1, head_yaw=30, head_pitch=-4, head_roll=-8,
             footL=(0.24, 0.13, 0), footR=(-0.22, -0.16, 0), drop=0.09)
    a = [
        (0.00, P(ready)),
        (0.22, P(ready, chest_yaw=-30, handR=(0.19, -0.13, 0.04), weapon_yaw=8, weapon_pitch=-9, head_yaw=16)),
        (0.36, aim_),
        (0.46, P(aim_, chest_pitch=-2, shift=-0.05, weapon_pitch=9)),
        (0.58, P(aim_, chest_pitch=3, shift=-0.02, weapon_pitch=3)),
        # Foot in the stirrup, back bent, string drawn up
        (0.76, P(ready, chest_yaw=0, chest_pitch=46, drop=0.16, handR=(0.26, -0.10, -0.06), weapon_yaw=0, weapon_pitch=-82, head_pitch=-10, footL=(0.24, 0.10, 0.03),
                 grip2=-0.05)),
        (0.90, P(ready, chest_yaw=-8, chest_pitch=30, drop=0.10, handR=(0.24, -0.12, 0.02), weapon_yaw=6, weapon_pitch=-64, grip2=-0.12)),
        (1.00, P(ready)),
    ]
    hurt = P(ready, chest_pitch=-12, chest_yaw=8, head_pitch=-22, shift=-0.06, footR=(-0.28, -0.15, 0), weapon_pitch=14)
    return dict(
        idle=idle(ready), walk=walk(ready, reach=0.35, lift=0.13, lean=8, drop=0.08, twist=6, arm=0.02, wind=0.2),
        attack1=sample(a, [0.22, 0.36, 0.46, 0.58, 0.70, 0.78, 0.90]), hurt=[hurt], death=topple(P(ready, two_handed=0.0), back=True),
    )


def warlord():
    clips = armored()
    ready = dict(drop=0.05, chest_pitch=8, chest_yaw=-18, handR=(0.27, -0.18, -0.12), handL=(0.20, 0.08, -0.20), weapon_yaw=34, weapon_pitch=56, two_handed=1.0,
                 grip2=0.30, footL=(0.17, 0.17, 0), footR=(-0.16, -0.19, 0), elbowL=(-0.2, 0.8, -0.6))
    slam = [
        (0.00, P(ready)),
        (0.18, P(ready, chest_yaw=-20, chest_pitch=-4, handR=(0.18, -0.20, 0.24), weapon_yaw=-8, weapon_pitch=100, footL=(0.22, 0.17, 0), footR=(-0.24, -0.19, 0))),
        (0.34, P(ready, chest_yaw=-10, chest_pitch=-16, handR=(0.10, -0.10, 0.46), weapon_yaw=-4, weapon_pitch=140, footL=(0.26, 0.17, 0), footR=(-0.28, -0.19, 0),
                 drop=0.03, head_pitch=4)),
        (0.45, P(ready, chest_yaw=0, chest_pitch=14, handR=(0.40, -0.08, 0.28), weapon_yaw=0, weapon_pitch=58, footL=(0.38, 0.17, 0), footR=(-0.28, -0.19, 0), drop=0.10,
                 shift=0.08, wind=0.3)),
        (0.55, P(ready, chest_yaw=2, chest_pitch=38, handR=(0.48, -0.04, -0.02), weapon_yaw=0, weapon_pitch=-14, footL=(0.42, 0.17, 0), footR=(-0.30, -0.19, 0), drop=0.22,
                 shift=0.13, head_pitch=-26, wind=0.35)),
        (0.66, P(ready, chest_yaw=2, chest_pitch=46, handR=(0.44, -0.04, -0.12), weapon_yaw=0, weapon_pitch=-24, footL=(0.42, 0.17, 0), footR=(-0.30, -0.19, 0), drop=0.27,
                 shift=0.13, head_pitch=-30, wind=0.15)),
        (0.82, P(ready, chest_yaw=0, chest_pitch=38, handR=(0.42, -0.06, -0.12), weapon_yaw=4, weapon_pitch=-18, footL=(0.38, 0.17, 0), footR=(-0.26, -0.19, 0), drop=0.20,
                 shift=0.10, head_pitch=-26)),
        (1.00, P(ready)),
    ]
    low = P(ready, chest_yaw=26, chest_pitch=22, handR=(0.10, -0.38, -0.10), weapon_yaw=-128, weapon_pitch=18, drop=0.14, head_yaw=-18, head_pitch=-16)
    run = walk(low, n=4, reach=0.42, lift=0.18, lean=14, drop=0.13, twist=8, bob=0.03, arm=0.0, wind=0.55, half=0.15)
    charge = [
        P(low, footL=(0.26, 0.17, 0), footR=(-0.30, -0.19, 0), drop=0.16),
        P(low, footL=(0.28, 0.17, 0), footR=(-0.36, -0.19, 0), drop=0.24, chest_pitch=30, shift=-0.06),
        *run,
        P(ready, chest_pitch=-6, chest_yaw=10, footL=(0.42, 0.17, 0), footR=(-0.20, -0.19, 0), drop=0.16, shift=-0.05, wind=0.3, weapon_yaw=60, weapon_pitch=30),
        P(ready, footL=(0.30, 0.17, 0), drop=0.09),
    ]
    clips.update(idle=idle(ready), walk=walk(ready, reach=0.29, lift=0.09, lean=5, drop=0.06, twist=6, bob=0.022, arm=0.02, wind=0.14, half=0.17),
                 attack2=sample(slam, [0.10, 0.22, 0.34, 0.45, 0.55, 0.66, 0.78, 0.88, 0.95]), attack3=charge)
    return clips


def paladin():
    """The knight's drill with a mace, and a prayer on one knee where he would drink."""
    clips = knight()
    ready = clips["idle"][0]
    kneel = P(ready, drop=0.44, chest_yaw=0, chest_pitch=10, footL=(0.30, 0.13, 0), footR=(-0.36, -0.15, 0), toeR=52, handR=(0.36, -0.10, 0.02),
              weapon_yaw=0, weapon_pitch=-84, handL=(0.24, 0.30, -0.04), off_yaw=46, off_pitch=8, elbowR=(-0.2, -1.0, -0.2))
    clips["drink"] = [
        P(kneel, drop=0.26, chest_pitch=8, footR=(-0.26, -0.15, 0), toeR=30, head_pitch=4),
        P(kneel, head_pitch=26),
        P(kneel, head_pitch=20, chest_pitch=7, handR=(0.36, -0.10, 0.035)),
    ]
    return clips


def mage():
    ready = dict(drop=0.035, chest_pitch=6, chest_yaw=-10, handR=(0.30, -0.27, -0.02), weapon_yaw=0, weapon_pitch=80, handL=(0.22, 0.24, -0.16),
                 footL=(0.10, 0.12, 0), footR=(-0.08, -0.13, 0), head_pitch=-6)
    # The staff swept back, then thrust out over the front foot.
    a = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-34, pelvis_yaw=-10, handR=(0.10, -0.36, 0.10), weapon_yaw=-30, weapon_pitch=104, handL=(0.36, 0.18, 0.04),
                 footL=(0.18, 0.12, 0), footR=(-0.18, -0.14, 0), head_yaw=26)),
        (0.45, P(ready, chest_yaw=8, chest_pitch=14, handR=(0.46, -0.18, 0.10), weapon_yaw=0, weapon_pitch=38, handL=(0.16, 0.34, -0.06),
                 footL=(0.30, 0.12, 0), footR=(-0.22, -0.14, 0), drop=0.08, shift=0.06)),
        (0.62, P(ready, chest_yaw=14, chest_pitch=16, handR=(0.48, -0.14, 0.06), weapon_yaw=4, weapon_pitch=26, handL=(0.10, 0.36, -0.06),
                 footL=(0.30, 0.12, 0), footR=(-0.22, -0.14, 0), drop=0.09, shift=0.06, wind=0.1)),
        (1.00, P(ready)),
    ]
    # The great working: the staff held high in both hands, then brought down towards its mark.
    h = [
        (0.00, P(ready)),
        (0.20, P(ready, chest_pitch=-4, handR=(0.24, -0.16, 0.34), weapon_pitch=86, handL=(0.26, 0.18, 0.30), head_pitch=-14, footL=(0.16, 0.13, 0), footR=(-0.14, -0.14, 0))),
        (0.32, P(ready, chest_pitch=-10, handR=(0.16, -0.12, 0.44), weapon_pitch=98, handL=(0.20, 0.20, 0.42), head_pitch=-20, footL=(0.18, 0.13, 0),
                 footR=(-0.18, -0.14, 0), wind=0.15)),
        (0.50, P(ready, chest_pitch=18, handR=(0.48, -0.14, 0.18), weapon_pitch=34, handL=(0.44, 0.14, 0.12), footL=(0.34, 0.13, 0), footR=(-0.22, -0.14, 0),
                 drop=0.10, shift=0.09)),
        (0.68, P(ready, chest_pitch=24, handR=(0.48, -0.14, 0.02), weapon_pitch=12, handL=(0.40, 0.18, 0.0), footL=(0.34, 0.13, 0), footR=(-0.22, -0.14, 0),
                 drop=0.13, shift=0.09)),
        (1.00, P(ready)),
    ]
    # The ward: the staff's shoe struck on the floor.
    ward = [
        P(ready, handR=(0.34, -0.10, 0.22), weapon_pitch=88, handL=(0.34, 0.12, 0.02), chest_yaw=0, drop=0.02, chest_pitch=0),
        P(ready, handR=(0.36, -0.08, -0.02), weapon_pitch=90, handL=(0.34, 0.10, -0.14), chest_yaw=0, chest_pitch=20, drop=0.16, head_pitch=6, footL=(0.18, 0.15, 0),
          footR=(-0.14, -0.16, 0)),
        P(ready, handR=(0.36, -0.10, -0.02), weapon_pitch=90, handL=(0.26, 0.42, 0.04), chest_yaw=0, chest_pitch=16, drop=0.15, footL=(0.18, 0.15, 0),
          footR=(-0.14, -0.16, 0), wind=0.25),
        P(ready, chest_yaw=-4, chest_pitch=9, drop=0.07),
    ]
    drink = [
        P(ready, flask=1, handL=(0.26, 0.18, -0.02), elbowL=(-0.1, 1.0, -0.4)),
        P(ready, flask=1, handL=(0.215, 0.045, 0.27), chest_pitch=-2, head_pitch=-24, elbowL=(0.2, 1.0, 0.1)),
        P(ready, flask=1, handL=(0.205, 0.030, 0.31), chest_pitch=-7, head_pitch=-34, elbowL=(0.2, 1.0, 0.2)),
    ]
    hurt = P(ready, chest_pitch=-14, chest_yaw=14, head_pitch=-18, handR=(0.18, -0.42, 0.02), weapon_pitch=60, weapon_yaw=-30, handL=(0.30, 0.32, 0.08), shift=-0.05,
             footR=(-0.24, -0.14, 0), drop=0.06)
    return dict(
        idle=idle(ready), walk=walk(ready, reach=0.33, lift=0.09, lean=6, drop=0.05, arm=0.025, wind=0.0),
        attack1=sample(a, [0.12, 0.25, 0.38, 0.50, 0.62, 0.76, 0.90]), heavy=sample(h, [0.20, 0.32, 0.43, 0.53, 0.66, 0.80, 0.92]),
        skill=ward, drink=drink, hurt=[hurt], death=topple(ready),
    )


def warlock():
    """Stooped, the free hand held out like a claw. He casts as the mage does, and raises the dead by dragging them up."""
    ready = dict(drop=0.050, chest_pitch=11, chest_yaw=-14, handR=(0.29, -0.28, -0.04), weapon_yaw=-4, weapon_pitch=82, handL=(0.34, 0.22, -0.06),
                 footL=(0.11, 0.13, 0), footR=(-0.09, -0.14, 0), head_pitch=-12)
    # Reaching down into the earth, then hauling up what lies there.
    raising = [
        P(ready, chest_pitch=24, chest_yaw=4, handL=(0.42, 0.22, -0.30), handR=(0.26, -0.34, 0.04), head_pitch=2, drop=0.16, footL=(0.20, 0.15, 0), footR=(-0.16, -0.16, 0)),
        P(ready, chest_pitch=30, chest_yaw=6, handL=(0.46, 0.14, -0.40), handR=(0.24, -0.36, 0.08), head_pitch=6, drop=0.21, footL=(0.22, 0.15, 0), footR=(-0.18, -0.16, 0), wind=0.1),
        P(ready, chest_pitch=-12, chest_yaw=2, handL=(0.30, 0.30, 0.40), handR=(0.18, -0.40, 0.24), weapon_pitch=94, head_pitch=-26, drop=0.02,
          footL=(0.20, 0.15, 0), footR=(-0.16, -0.16, 0), wind=0.35),
        P(ready, chest_pitch=2, handL=(0.34, 0.26, 0.12), head_pitch=-14, drop=0.05, wind=0.15),
    ]
    cast = mage()
    return dict(cast, idle=idle(ready, 4, 1.4), walk=walk(ready, reach=0.31, lift=0.08, lean=8, drop=0.07, arm=0.02, wind=0.05), skill=raising)


def archer():
    ready = dict(drop=0.055, chest_pitch=8, chest_yaw=-20, handR=(0.22, -0.24, -0.12), handL=(0.30, 0.26, -0.06), off_yaw=14, off_pitch=22, off_roll=10,
                 footL=(0.14, 0.13, 0), footR=(-0.12, -0.14, 0), head_yaw=12, weapon_pitch=20)
    # Side on to the mark, shoulders along the shot: bow arm straight at it, string hand at the chin and the
    # draw elbow high behind. Hands and elbows are measured from the chest, which is turned a right angle and more.
    drawn = P(ready, chest_yaw=-66, pelvis_yaw=-34, chest_pitch=3, head_yaw=94, head_pitch=-4, handL=(-0.06, 0.74, 0.21), handR=(0.082, -0.006, 0.22), off_yaw=0, off_pitch=0,
              off_roll=6, elbowR=(0.62, -0.65, 0.45), elbowL=(-0.3, 0.2, -0.9), footL=(0.22, 0.10, 0), footR=(-0.22, -0.12, 0), splayR=-62, drop=0.07, draw=1.0, nock=1)
    nocked = P(drawn, chest_yaw=-48, handL=(0.17, 0.50, 0.08), handR=(0.15, 0.33, 0.12), head_yaw=74, off_pitch=8)
    loosed = P(drawn, handR=(0.107, -0.144, 0.23), draw=0.0, nock=0)
    after = P(drawn, chest_yaw=-50, handL=(0.0, 0.66, 0.10), handR=(0.035, -0.197, 0.12), head_yaw=70, draw=0.0, nock=0, off_pitch=8)
    reach_ = P(ready, handR=(-0.02, -0.22, 0.34), elbowR=(0.2, -0.9, 0.5), chest_yaw=-30, head_yaw=24, draw=0.0, nock=0)
    shoot = [nocked, drawn, loosed, P(loosed, handR=(0.12, -0.17, 0.22)), after, reach_, P(ready)]
    # Held at full draw: the back goes into it and the bow comes up a little.
    full = P(drawn, chest_pitch=-3, handR=(0.095, -0.02, 0.23), handL=(-0.07, 0.76, 0.23), footL=(0.28, 0.10, 0), footR=(-0.30, -0.12, 0), drop=0.11)
    heavy = [drawn, full, P(full, handR=(0.12, -0.17, 0.24), draw=0.0, nock=0, chest_pitch=-6), P(full, handR=(0.13, -0.19, 0.21), draw=0.0, nock=0), after, reach_, P(ready)]
    kick = [
        P(ready, chest_pitch=-2, footR=(0.18, -0.09, 0.42), footL=(0.02, 0.12, 0), toeR=-20, handR=(0.12, -0.42, 0.04), handL=(0.14, 0.46, 0.02), drop=0.04),
        P(ready, chest_pitch=-20, pelvis_pitch=-10, footR=(0.78, -0.06, 0.62), footL=(-0.04, 0.12, 0), toeR=-55, handR=(0.06, -0.46, 0.06), handL=(0.10, 0.50, 0.04), drop=0.06,
          head_pitch=8, shift=0.02),
        P(ready, chest_pitch=-10, footR=(0.44, -0.08, 0.40), footL=(-0.02, 0.12, 0), toeR=-20, handR=(0.12, -0.40, 0.0), handL=(0.18, 0.42, 0.0), drop=0.05),
        P(ready, footR=(0.16, -0.13, 0.04), drop=0.08),
    ]
    roll = []
    for turn, tuck in ((28, 0.45), (85, 0.9), (145, 1.0), (205, 1.0), (265, 1.0), (318, 0.75), (352, 0.35)):
        hc, zc = 0.95 - 0.30 * tuck, 0.95 - 0.52 * tuck
        a_ = math.radians(turn)
        roll.append(P(ready, root=(-hc * math.sin(a_), 0, zc - hc * math.cos(a_)), root_pitch=turn, drop=0.05 + 0.26 * tuck,
                      chest_pitch=8 + 56 * tuck, chest_yaw=0, head_yaw=0, head_pitch=5 + 34 * tuck, footL=(0.20 * tuck, 0.12, 0.30 * tuck), footR=(0.14 * tuck, -0.13, 0.26 * tuck),
                      handR=(0.30, -0.16, -0.14), handL=(0.32, 0.22, -0.06), off_yaw=80, off_pitch=0, off_roll=70, wind=0.2))
    drink = [
        P(ready, flask=1, handR=(0.26, -0.18, -0.02), handL=(0.16, 0.34, -0.14), chest_yaw=-4, elbowR=(-0.1, -1.0, -0.4)),
        P(ready, flask=1, handR=(0.215, -0.045, 0.27), handL=(0.14, 0.35, -0.16), chest_yaw=0, head_yaw=0, chest_pitch=-2, head_pitch=-24, elbowR=(0.2, -1.0, 0.1)),
        P(ready, flask=1, handR=(0.205, -0.030, 0.31), handL=(0.14, 0.35, -0.16), chest_yaw=0, head_yaw=0, chest_pitch=-7, head_pitch=-34, elbowR=(0.2, -1.0, 0.2)),
    ]
    hurt = P(ready, chest_pitch=-14, chest_yaw=12, head_pitch=-20, handR=(0.14, -0.44, 0.02), handL=(0.28, 0.38, 0.06), shift=-0.06, footR=(-0.28, -0.15, 0))
    return dict(
        idle=idle(ready), walk=walk(ready, reach=0.38, lift=0.14, lean=9, drop=0.07, twist=7, arm=0.05, wind=0.15),
        attack1=shoot, heavy=heavy, skill=kick, roll=roll, drink=drink, hurt=[hurt], death=topple(ready),
    )


def leap():
    """A skeleton's running jump: gathered, flung through the air with the blade overhead, and down on whoever is under it."""
    ready = skeleton()["idle"][0]
    up = P(ready, chest_yaw=-14, chest_pitch=-4, handR=(0.02, -0.26, 0.40), weapon_yaw=-6, weapon_pitch=142, handL=(0.36, 0.26, 0.10), head_pitch=-8)
    return [
        P(ready, drop=0.14, chest_pitch=24, handR=(0.04, -0.36, 0.02), weapon_yaw=-30, weapon_pitch=70, handL=(0.26, 0.30, -0.04), head_pitch=-26),
        P(ready, drop=0.25, chest_pitch=34, chest_yaw=-20, handR=(-0.10, -0.40, 0.08), weapon_yaw=-34, weapon_pitch=104, handL=(0.30, 0.30, -0.02),
          footL=(0.14, 0.13, 0), footR=(-0.22, -0.13, 0), toeR=26, head_pitch=-34),
        P(up, footL=(0.26, 0.12, 0.16), footR=(-0.34, -0.12, 0.06), toeL=-12, toeR=44, drop=0.02, shift=0.06),
        P(up, footL=(0.30, 0.12, 0.22), footR=(-0.24, -0.13, 0.20), toeL=-16, toeR=40, drop=0.02, shift=0.08, chest_pitch=6, weapon_pitch=128),
        P(ready, chest_yaw=8, chest_pitch=22, handR=(0.42, -0.16, 0.16), weapon_yaw=0, weapon_pitch=34, handL=(0.12, 0.38, 0.04), footL=(0.36, 0.12, 0.08), footR=(-0.26, -0.13, 0.12),
          drop=0.06, shift=0.09, head_pitch=-22),
        P(ready, chest_yaw=16, chest_pitch=38, handR=(0.46, -0.04, -0.12), weapon_yaw=10, weapon_pitch=-24, handL=(0.04, 0.40, 0.02), footL=(0.36, 0.13, 0), footR=(-0.24, -0.14, 0),
          toeR=30, drop=0.26, shift=0.10, head_pitch=-34),
        P(ready, chest_yaw=8, chest_pitch=24, handR=(0.34, -0.12, -0.18), weapon_yaw=6, weapon_pitch=-14, footL=(0.22, 0.12, 0), footR=(-0.16, -0.12, 0), drop=0.13, shift=0.05, head_pitch=-22),
    ]


def hurl():
    """A bandit throwing a hatchet overarm."""
    ready = bandit()["idle"][0]
    return [
        P(ready, chest_yaw=-34, pelvis_yaw=-8, chest_pitch=4, handR=(0.04, -0.40, 0.22), weapon_yaw=-30, weapon_pitch=96, handL=(0.44, 0.10, 0.10), head_yaw=24),
        P(ready, chest_yaw=-52, pelvis_yaw=-16, chest_pitch=-8, handR=(-0.16, -0.36, 0.36), weapon_yaw=-30, weapon_pitch=140, handL=(0.50, 0.06, 0.12), footL=(0.26, 0.13, 0),
          footR=(-0.26, -0.15, 0), drop=0.11, head_yaw=38, shift=-0.04),
        P(ready, chest_yaw=10, pelvis_yaw=6, chest_pitch=20, handR=(0.50, -0.14, 0.20), weapon_yaw=0, weapon_pitch=24, handL=(0.12, 0.36, 0.0), footL=(0.38, 0.13, 0),
          footR=(-0.28, -0.15, 0), toeR=30, drop=0.13, shift=0.11, head_yaw=-8, wind=0.35),
        P(ready, chest_yaw=32, pelvis_yaw=10, chest_pitch=30, handR=(0.42, 0.06, -0.10), weapon_yaw=26, weapon_pitch=-26, handL=(0.04, 0.38, 0.0), footL=(0.38, 0.13, 0),
          footR=(-0.26, -0.15, 0), toeR=34, drop=0.16, shift=0.12, head_yaw=-24, wind=0.25),
        P(ready, chest_yaw=12, chest_pitch=18, handR=(0.30, -0.10, -0.08), weapon_yaw=10, weapon_pitch=16, footL=(0.26, 0.13, 0), footR=(-0.18, -0.15, 0), drop=0.10, shift=0.05),
    ]


def shoulder():
    """An armoured knight with his head down and his shoulder first, the greatsword trailing."""
    ready = armored()["idle"][0]
    low = P(ready, chest_yaw=34, chest_pitch=24, handR=(0.08, -0.34, -0.12), weapon_yaw=-134, weapon_pitch=14, drop=0.12, head_yaw=-26, head_pitch=-18)
    run = walk(low, n=4, reach=0.38, lift=0.15, lean=12, drop=0.12, twist=6, bob=0.03, arm=0.0, wind=0.45, half=0.15)
    return [
        P(low, footL=(0.22, 0.15, 0), footR=(-0.26, -0.17, 0), drop=0.12, chest_pitch=16),
        P(low, footL=(0.24, 0.15, 0), footR=(-0.34, -0.17, 0), drop=0.21, chest_pitch=30, shift=-0.05),
        *run,
        P(ready, chest_pitch=-5, chest_yaw=8, footL=(0.38, 0.15, 0), footR=(-0.18, -0.17, 0), drop=0.13, shift=-0.04, wind=0.25, weapon_yaw=52, weapon_pitch=26),
        P(ready, footL=(0.26, 0.15, 0), drop=0.08),
    ]


def bonecaller():
    """He leans on the sickle's haft, reaps with it in a wide arc, flings a fistful of bones, and lifts both arms to call the dead."""
    ready = dict(drop=0.05, chest_pitch=16, head_pitch=-18, handR=(0.26, -0.28, 0.02), weapon_yaw=10, weapon_pitch=84, handL=(0.24, 0.26, -0.06),
                 footL=(0.10, 0.12, 0), footR=(-0.08, -0.12, 0), head_roll=5)
    reap = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=-48, pelvis_yaw=-12, chest_pitch=8, handR=(0.02, -0.42, 0.10), weapon_yaw=-120, weapon_pitch=16, handL=(0.36, 0.10, 0.02), footL=(0.18, 0.13, 0),
                 footR=(-0.20, -0.14, 0), head_yaw=30, drop=0.08)),
        (0.42, P(ready, chest_yaw=-16, chest_pitch=16, handR=(0.36, -0.30, 0.04), weapon_yaw=-52, weapon_pitch=6, handL=(0.28, 0.28, 0.0), footL=(0.30, 0.13, 0), footR=(-0.22, -0.14, 0),
                 head_yaw=10, drop=0.11, shift=0.06, wind=0.25)),
        (0.54, P(ready, chest_yaw=20, pelvis_yaw=8, chest_pitch=22, handR=(0.48, -0.02, 0.0), weapon_yaw=26, weapon_pitch=0, handL=(0.08, 0.38, 0.02), footL=(0.34, 0.13, 0),
                 footR=(-0.24, -0.14, 0), head_yaw=-12, drop=0.13, shift=0.10, wind=0.4)),
        (0.66, P(ready, chest_yaw=50, pelvis_yaw=14, chest_pitch=22, handR=(0.34, 0.20, -0.04), weapon_yaw=104, weapon_pitch=4, handL=(0.0, 0.40, 0.02), footL=(0.34, 0.13, 0),
                 footR=(-0.24, -0.14, 0), head_yaw=-34, drop=0.13, shift=0.09, wind=0.25)),
        (0.84, P(ready, chest_yaw=22, chest_pitch=18, handR=(0.32, 0.02, 0.0), weapon_yaw=60, weapon_pitch=46, footL=(0.22, 0.12, 0), footR=(-0.14, -0.13, 0), drop=0.09, shift=0.04)),
        (1.00, P(ready)),
    ]
    fling = [
        (0.00, P(ready)),
        (0.25, P(ready, chest_yaw=34, chest_pitch=6, handL=(-0.14, 0.40, 0.20), handR=(0.32, -0.24, 0.04), footL=(-0.10, 0.13, 0), footR=(0.16, -0.12, 0), head_yaw=-22, drop=0.09)),
        (0.42, P(ready, chest_yaw=0, chest_pitch=18, handL=(0.30, 0.34, 0.22), handR=(0.20, -0.32, 0.04), footL=(0.10, 0.13, 0), footR=(-0.06, -0.12, 0), drop=0.09, shift=0.05)),
        (0.54, P(ready, chest_yaw=-24, chest_pitch=28, handL=(0.52, 0.10, 0.08), handR=(0.08, -0.38, 0.04), footL=(0.26, 0.13, 0), footR=(-0.18, -0.13, 0), head_yaw=16, drop=0.12, shift=0.09, wind=0.3)),
        (0.70, P(ready, chest_yaw=-30, chest_pitch=28, handL=(0.42, -0.06, -0.10), handR=(0.08, -0.38, 0.02), footL=(0.26, 0.13, 0), footR=(-0.18, -0.13, 0), head_yaw=20, drop=0.12, shift=0.08)),
        (1.00, P(ready)),
    ]
    call = P(ready, chest_pitch=-10, head_pitch=-30, handR=(0.16, -0.42, 0.42), weapon_yaw=-10, weapon_pitch=92, handL=(0.18, 0.44, 0.44), footL=(0.12, 0.16, 0), footR=(-0.10, -0.16, 0), drop=0.02, wind=0.2)
    hurt = P(ready, chest_pitch=-14, chest_yaw=18, head_pitch=-26, head_roll=14, handR=(0.14, -0.42, 0.06), handL=(0.18, 0.42, 0.08), shift=-0.05, footR=(-0.26, -0.13, 0))
    times = [0.12, 0.25, 0.42, 0.53, 0.66, 0.80, 0.92]
    return dict(
        idle=idle(ready, 4, 1.2), walk=walk(ready, reach=0.27, lift=0.07, lean=6, drop=0.06, twist=7, bob=0.022, arm=0.04, wind=0.12), attack1=sample(reap, times), attack2=sample(fling, times),
        call=[call, P(call, handR=(0.14, -0.44, 0.47), handL=(0.16, 0.46, 0.49), head_pitch=-34, chest_pitch=-14, wind=0.35)], hurt=[hurt],
        death=[("collapse", t) for t in (0.18, 0.34, 0.50, 0.66, 0.82, 1.0)],
    )


def thief():
    """Bent under a sack. He has a knife and no wish to use it."""
    ready = dict(drop=0.10, chest_pitch=24, chest_yaw=6, handR=(0.26, -0.24, -0.06), weapon_yaw=-10, weapon_pitch=30, handL=(0.22, 0.12, 0.02), footL=(0.12, 0.13, 0), footR=(-0.12, -0.14, 0), head_pitch=-22)
    hurt = P(ready, chest_pitch=0, chest_yaw=18, head_pitch=-22, handR=(0.16, -0.44, 0.02), handL=(0.28, 0.36, 0.06), shift=-0.06, footR=(-0.28, -0.15, 0))
    return dict(idle=idle(ready, 4, 2.2), walk=walk(ready, reach=0.41, lift=0.17, lean=14, drop=0.11, twist=10, arm=0.09, wind=0.3), hurt=[hurt], death=topple(P(ready), back=False))


# What a foe does when you will not come to it. Each has a sheet of its own (skeleton_trick), so that the first need not be rendered again.
TRICKS = {"skeleton": leap, "bandit": hurl, "armored": shoulder, "twin": shoulder}

CLIPS = {"paladin": paladin, "mage": mage, "warlock": warlock, "archer": archer, "crossbow": crossbow, "warlord": warlord, "knight": knight, "skeleton": skeleton, "bandit": bandit, "armored": armored,
         "bonecaller": bonecaller, "twin": armored, "thief": thief}
# How many frames of each attack belong to wind-up / strike / recovery.
ATTACK_PHASES = {"paladin": (2, 3, 2), "mage": (2, 2, 3), "warlock": (2, 2, 3), "archer": (2, 2, 3), "knight": (2, 3, 2), "skeleton": (2, 3, 2), "bandit": (2, 3, 2), "armored": (3, 3, 3), "crossbow": (2, 2, 3), "warlord": (3, 3, 3), "bonecaller": (2, 3, 2), "twin": (3, 3, 3)}
# Metres covered by one full walk cycle (4 x reach); the client advances the cycle by distance, so feet never slide.
REACH = {"paladin": (0.37, 0.20), "mage": (0.33, 0), "warlock": (0.31, 0), "archer": (0.38, 0), "knight": (0.37, 0.20), "skeleton": (0.27, 0), "bandit": (0.37, 0), "armored": (0.27, 0), "crossbow": (0.35, 0), "warlord": (0.29, 0), "bonecaller": (0.27, 0), "twin": (0.27, 0), "thief": (0.41, 0)}
# Size in the world relative to a 1.8 m man.
SCALE = {"paladin": 1.02, "mage": 1.0, "warlock": 1.01, "archer": 0.98, "knight": 1.0, "skeleton": 0.98, "bandit": 0.98, "armored": 1.12, "crossbow": 0.98, "warlord": 1.36, "bonecaller": 1.24, "twin": 1.18, "thief": 0.97}
