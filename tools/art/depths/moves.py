"""How everyone in the Black Foundry moves. Poses as in animations.py: degrees and metres, x forwards, y to the left; hands in the chest's space.

The number of poses in wind-up, blow and recovery must agree with SWING and TRICK in src/client/world/figure.ts.
"""
import lab  # noqa: F401  (finds kit and animations)
import animations
from animations import P, idle, topple


class Walk(list):
    asked = None


def walk(base, n=8, **kw):
    """Remembers what it was asked for: the browser takes its steps by the same numbers."""
    out = Walk(animations.walk(base, n, **kw))
    out.asked = kw
    return out


def miner():
    """Starved, bent and quick for his size. The drill hangs from him until it is wanted; then he hangs from the drill."""
    ready = dict(drop=0.075, footL=(0.17, 0.20, 0.0), footR=(-0.14, -0.20, 0.0), splayL=16, splayR=-38, pelvis_yaw=-10, pelvis_pitch=6, chest_yaw=12, chest_pitch=18, chest_roll=3, head_yaw=-8, head_pitch=-14, head_roll=4,
                 handR=(0.30, -0.47, -0.21), handL=(0.44, 0.36, -0.26), elbowL=(-0.5, 0.8, -0.35), elbowR=(-0.5, -0.55, -0.9), weapon_yaw=-72, weapon_pitch=64, weapon_roll=74, wind=0.0)
    wide = dict(footL=(0.30, 0.20, 0), footR=(-0.30, -0.22, 0))
    sweep = [
        P(ready, chest_yaw=-20, chest_pitch=12, handR=(0.14, -0.48, 0.10), weapon_yaw=-98, weapon_pitch=46, weapon_roll=40, handL=(0.50, 0.26, -0.12), **wide),
        P(ready, chest_yaw=-42, chest_pitch=6, handR=(0.00, -0.46, 0.24), weapon_yaw=-138, weapon_pitch=44, weapon_roll=14, handL=(0.54, 0.16, 0.00), head_yaw=30, drop=0.11, **wide),
        P(ready, chest_yaw=-52, chest_pitch=4, handR=(-0.05, -0.44, 0.27), weapon_yaw=-156, weapon_pitch=34, weapon_roll=0, handL=(0.54, 0.14, 0.02), head_yaw=38, drop=0.14, shift=-0.05, **wide),
        P(ready, chest_yaw=-6, chest_pitch=22, handR=(0.46, -0.28, 0.06), weapon_yaw=-46, weapon_pitch=8, weapon_roll=0, handL=(0.30, 0.44, -0.16), head_yaw=4, drop=0.13, shift=0.06, wind=0.4, **wide),
        P(ready, chest_yaw=26, chest_pitch=28, handR=(0.54, -0.04, -0.02), weapon_yaw=22, weapon_pitch=-8, weapon_roll=0, handL=(0.10, 0.52, -0.14), head_yaw=-18, drop=0.17, shift=0.10, wind=0.5, **wide),
        P(ready, chest_yaw=48, chest_pitch=28, handR=(0.42, 0.14, -0.06), weapon_yaw=92, weapon_pitch=-8, weapon_roll=-10, handL=(-0.02, 0.50, -0.12), head_yaw=-34, drop=0.18, shift=0.09, wind=0.3, **wide),
        P(ready, chest_yaw=52, chest_pitch=28, handR=(0.38, 0.16, -0.10), weapon_yaw=112, weapon_pitch=-4, weapon_roll=-10, handL=(0.02, 0.50, -0.16), head_yaw=-36, drop=0.17, shift=0.06, **wide),
        P(ready, chest_yaw=34, chest_pitch=24, handR=(0.38, -0.14, -0.14), weapon_yaw=40, weapon_pitch=26, weapon_roll=20, handL=(0.24, 0.46, -0.24), head_yaw=-22, drop=0.12),
        P(ready, chest_yaw=20, chest_pitch=20, handR=(0.34, -0.38, -0.18), weapon_yaw=-30, weapon_pitch=52, weapon_roll=56),
    ]
    # The way he broke rock for forty years
    hew = [
        P(ready, chest_yaw=-16, chest_pitch=4, handR=(0.20, -0.42, 0.22), weapon_yaw=-70, weapon_pitch=86, weapon_roll=70, handL=(0.46, 0.30, -0.06), **wide),
        P(ready, chest_yaw=-28, chest_pitch=-8, handR=(0.06, -0.30, 0.56), weapon_yaw=-60, weapon_pitch=122, weapon_roll=60, handL=(0.52, 0.20, 0.06), head_yaw=22, head_pitch=0, **wide),
        P(ready, chest_yaw=-32, chest_pitch=-12, handR=(0.00, -0.28, 0.60), weapon_yaw=-60, weapon_pitch=146, weapon_roll=60, handL=(0.52, 0.18, 0.08), head_yaw=26, head_pitch=2, drop=0.05, shift=-0.06, **wide),
        P(ready, chest_yaw=-4, chest_pitch=20, handR=(0.50, -0.20, 0.26), weapon_yaw=-24, weapon_pitch=40, weapon_roll=66, handL=(0.24, 0.46, -0.10), drop=0.12, shift=0.08, wind=0.45, **wide),
        P(ready, chest_yaw=20, chest_pitch=38, handR=(0.54, -0.06, 0.00), weapon_yaw=14, weapon_pitch=-14, weapon_roll=60, handL=(0.08, 0.50, -0.14), drop=0.21, shift=0.12, wind=0.5, head_pitch=-26, **wide),
        P(ready, chest_yaw=38, chest_pitch=44, handR=(0.42, 0.10, -0.06), weapon_yaw=52, weapon_pitch=-30, weapon_roll=40, handL=(0.00, 0.50, -0.12), drop=0.25, shift=0.11, wind=0.2, head_pitch=-30, **wide),
        P(ready, chest_yaw=38, chest_pitch=42, handR=(0.40, 0.10, -0.08), weapon_yaw=56, weapon_pitch=-30, weapon_roll=40, handL=(0.04, 0.50, -0.16), drop=0.24, shift=0.09, head_pitch=-28, **wide),
        P(ready, chest_yaw=28, chest_pitch=30, handR=(0.38, -0.12, -0.12), weapon_yaw=26, weapon_pitch=14, weapon_roll=50, handL=(0.24, 0.46, -0.24), drop=0.15, head_pitch=-20),
        P(ready, chest_yaw=18, chest_pitch=22, handR=(0.34, -0.38, -0.18), weapon_yaw=-34, weapon_pitch=50, weapon_roll=62),
    ]
    # The drill out before him, and all of him behind it
    bore = P(ready, chest_yaw=-16, chest_pitch=27, chest_roll=0, head_yaw=12, head_pitch=-22, handL=(0.56, 0.17, 0.36), elbowL=(-0.3, 0.9, -0.5), handR=(-0.14, -0.46, -0.04), weapon_yaw=-168, weapon_pitch=16, weapon_roll=0, elbowR=(-0.9, -0.4, 0.2))
    run = walk(bore, n=4, reach=0.42, lift=0.18, lean=12, drop=0.15, twist=8, bob=0.03, arm=0.0, wind=0.7, half=0.15)
    charge = [
        P(ready, chest_yaw=34, chest_pitch=4, head_yaw=-28, head_pitch=-6, handL=(0.02, 0.50, 0.02), elbowL=(-0.9, 0.4, 0.1), handR=(0.44, -0.36, -0.02), weapon_yaw=-30, weapon_pitch=50, drop=0.12, shift=-0.05, **wide),
        P(ready, chest_yaw=20, chest_pitch=22, head_yaw=-14, head_pitch=-18, handL=(0.26, 0.38, 0.14), elbowL=(-0.8, 0.6, -0.1), handR=(0.06, -0.50, 0.00), weapon_yaw=-130, weapon_pitch=30, drop=0.25, shift=-0.08, footL=(0.32, 0.20, 0), footR=(-0.40, -0.22, 0)),
        *run,
        P(ready, chest_yaw=8, chest_pitch=-6, head_pitch=-6, handL=(0.42, 0.40, 0.10), handR=(0.10, -0.52, 0.08), weapon_yaw=-100, weapon_pitch=40, footL=(0.44, 0.18, 0), footR=(-0.18, -0.20, 0), drop=0.18, shift=-0.07, wind=0.4),
        P(ready, footL=(0.30, 0.19, 0), drop=0.12, chest_pitch=22),
    ]
    # Fast in the wall to the housing: he sets a boot and hauls
    lodged = P(ready, chest_yaw=-20, chest_pitch=24, head_yaw=14, head_pitch=-10, handL=(0.52, 0.18, 0.30), elbowL=(-0.4, 0.9, -0.4), handR=(0.22, -0.44, -0.24), weapon_yaw=-60, weapon_pitch=-20, weapon_roll=0, footL=(0.34, 0.18, 0), footR=(-0.26, -0.22, 0), drop=0.14, shift=0.06)
    stuck = [lodged, P(lodged, chest_pitch=6, chest_yaw=-8, chest_roll=-6, handL=(0.62, 0.22, 0.16), head_pitch=-22, drop=0.20, shift=-0.10), P(lodged, chest_pitch=16, chest_yaw=-18, chest_roll=7, handL=(0.57, 0.20, 0.24), head_pitch=-4, head_yaw=-6, drop=0.15, shift=-0.02),
             P(ready, chest_pitch=-8, chest_yaw=26, head_pitch=-6, handL=(0.24, 0.48, 0.02), handR=(0.20, -0.50, -0.12), weapon_yaw=-96, weapon_pitch=20, drop=0.12, shift=-0.10, footR=(-0.36, -0.22, 0))]
    # Up through the floor behind the drill, and down again before it
    erupt = [P(ready, chest_yaw=-10, chest_pitch=-4, chest_roll=-4, head_pitch=-26, head_yaw=0, handL=(0.10, 0.20, 0.77), elbowL=(-0.4, 0.9, 0.2), handR=(0.16, -0.38, -0.32), weapon_yaw=-60, weapon_pitch=-64, weapon_roll=0, footL=(0.04, 0.13, 0), footR=(-0.06, -0.13, 0), drop=0.02)]
    delve = [P(ready, chest_yaw=6, chest_pitch=36, head_pitch=6, handL=(0.40, 0.08, -0.46), elbowL=(-0.5, 0.9, 0.3), handR=(0.06, -0.52, 0.10), weapon_yaw=-120, weapon_pitch=40, footL=(0.06, 0.18, 0), footR=(-0.16, -0.20, 0), drop=0.26)]
    brandish = [P(ready, chest_yaw=-8, chest_pitch=-12, head_pitch=-14, handR=(0.14, -0.34, 0.60), weapon_yaw=-40, weapon_pitch=84, weapon_roll=40, handL=(0.36, 0.50, 0.12), wind=0.3, drop=0.05, **wide)]
    hurt = [P(ready, chest_pitch=-10, chest_yaw=24, chest_roll=8, head_pitch=-20, head_roll=12, handR=(0.16, -0.54, -0.08), weapon_yaw=-104, weapon_pitch=40, handL=(0.26, 0.52, -0.10), drop=0.12, shift=-0.08, footR=(-0.32, -0.23, 0))]
    return dict(idle=idle(ready, 4, 1.5), walk=walk(P(ready, handL=(0.40, 0.42, -0.24)), reach=0.33, lift=0.10, lean=7, drop=0.09, twist=8, bob=0.024, arm=0.035, wind=0.10, half=0.16), attack1=sweep, attack3=charge, stuck=stuck,
                erupt=erupt, delve=delve, brandish=brandish, hurt=hurt, death=topple(P(ready, weapon_yaw=-60), back=False, spread=0.2)), dict(attack1=[hew])


def guard():
    """All weight and no hurry. The maul rests head down by his foot until he means it."""
    ready = dict(drop=0.045, footL=(0.12, 0.20, 0.0), footR=(-0.10, -0.21, 0.0), splayL=20, splayR=-34, pelvis_yaw=-6, chest_yaw=10, chest_pitch=9, chest_roll=-2, head_yaw=-4, head_pitch=2,
                 handR=(0.26, -0.44, -0.245), handL=(0.20, 0.47, -0.30), elbowL=(-0.6, 0.75, -0.2), elbowR=(-0.7, -0.7, 0.0), weapon_yaw=-28, weapon_pitch=-70, weapon_roll=-38, grip2=0.17)
    haul = P(ready, handR=(0.24, -0.44, -0.16), weapon_yaw=-34, weapon_pitch=-46, chest_pitch=11)
    wide = dict(footL=(0.26, 0.20, 0), footR=(-0.24, -0.22, 0))
    sweep = [
        P(ready, chest_yaw=-22, chest_pitch=6, handR=(0.16, -0.42, -0.10), weapon_yaw=-88, weapon_pitch=-24, two_handed=0.6, **wide),
        P(ready, chest_yaw=-40, chest_pitch=3, handR=(0.24, -0.27, 0.04), weapon_yaw=-138, weapon_pitch=12, two_handed=1, drop=0.08, head_yaw=30, **wide),
        P(ready, chest_yaw=-50, chest_pitch=1, handR=(0.22, -0.24, 0.10), weapon_yaw=-160, weapon_pitch=24, two_handed=1, drop=0.11, head_yaw=38, shift=-0.05, **wide),
        P(ready, chest_yaw=-8, chest_pitch=14, handR=(0.40, -0.22, -0.02), weapon_yaw=-56, weapon_pitch=2, two_handed=1, drop=0.10, shift=0.05, wind=0.3, head_yaw=6, **wide),
        P(ready, chest_yaw=20, chest_pitch=20, handR=(0.46, -0.06, -0.10), weapon_yaw=8, weapon_pitch=-10, two_handed=1, drop=0.13, shift=0.09, wind=0.4, head_yaw=-14, **wide),
        P(ready, chest_yaw=42, chest_pitch=20, handR=(0.40, 0.08, -0.12), weapon_yaw=66, weapon_pitch=-12, two_handed=1, drop=0.14, shift=0.08, wind=0.3, head_yaw=-28, **wide),
        P(ready, chest_yaw=48, chest_pitch=21, handR=(0.36, 0.10, -0.16), weapon_yaw=88, weapon_pitch=-22, two_handed=1, drop=0.13, shift=0.05, head_yaw=-30, **wide),
        P(ready, chest_yaw=32, chest_pitch=17, handR=(0.36, -0.12, -0.20), weapon_yaw=40, weapon_pitch=-46, two_handed=0.8, drop=0.09, head_yaw=-18),
        P(ready, chest_yaw=16, chest_pitch=12, handR=(0.30, -0.36, -0.22), weapon_yaw=-8, weapon_pitch=-62, two_handed=0.2),
    ]
    # Up over the shoulder, and down across everything in front of him
    cleave = [
        P(ready, chest_yaw=-18, chest_pitch=2, handR=(0.22, -0.36, 0.05), weapon_yaw=-60, weapon_pitch=10, two_handed=0.7, **wide),
        P(ready, chest_yaw=-30, chest_pitch=-10, handR=(0.12, -0.26, 0.36), weapon_yaw=-60, weapon_pitch=100, two_handed=1, head_pitch=8, head_yaw=20, **wide),
        P(ready, chest_yaw=-34, chest_pitch=-14, handR=(0.08, -0.24, 0.42), weapon_yaw=-64, weapon_pitch=128, two_handed=1, head_pitch=10, head_yaw=24, drop=0.07, shift=-0.05, **wide),
        P(ready, chest_yaw=-6, chest_pitch=12, handR=(0.42, -0.16, 0.18), weapon_yaw=-30, weapon_pitch=44, two_handed=1, drop=0.09, shift=0.06, wind=0.35, **wide),
        P(ready, chest_yaw=18, chest_pitch=28, handR=(0.48, -0.04, -0.06), weapon_yaw=8, weapon_pitch=-14, two_handed=1, drop=0.17, shift=0.10, head_pitch=-14, wind=0.4, **wide),
        P(ready, chest_yaw=36, chest_pitch=32, handR=(0.40, 0.08, -0.16), weapon_yaw=50, weapon_pitch=-32, two_handed=1, drop=0.19, shift=0.09, head_pitch=-16, wind=0.2, **wide),
        P(ready, chest_yaw=38, chest_pitch=30, handR=(0.38, 0.08, -0.18), weapon_yaw=58, weapon_pitch=-36, two_handed=1, drop=0.17, head_pitch=-14, **wide),
        P(ready, chest_yaw=26, chest_pitch=20, handR=(0.36, -0.14, -0.20), weapon_yaw=28, weapon_pitch=-50, two_handed=0.8, drop=0.10),
        P(ready, chest_yaw=14, chest_pitch=12, handR=(0.30, -0.36, -0.22), weapon_yaw=-10, weapon_pitch=-63, two_handed=0.2),
    ]
    # He takes hold of his own door, hunches over it as it swells, and throws it open. Then he has to shut it again.
    vent = [
        P(ready, chest_pitch=16, chest_yaw=4, handL=(0.34, 0.10, -0.06), elbowL=(-0.2, 1, -0.2), handR=(0.20, -0.46, -0.20), head_pitch=10, drop=0.08),
        P(ready, chest_pitch=27, chest_yaw=-6, handL=(0.35, 0.09, -0.05), elbowL=(-0.2, 1, -0.2), handR=(0.18, -0.46, -0.18), head_pitch=16, drop=0.17, **wide),
        P(ready, chest_pitch=-10, chest_yaw=2, handL=(0.18, 0.58, 0.06), handR=(0.12, -0.54, -0.10), weapon_yaw=-60, weapon_pitch=-56, head_pitch=-14, drop=0.05, wind=0.9, **wide),
        P(ready, chest_pitch=-14, chest_yaw=0, handL=(0.10, 0.62, 0.10), handR=(0.08, -0.56, -0.08), weapon_yaw=-66, weapon_pitch=-52, head_pitch=-18, drop=0.06, wind=1.0, **wide),
        P(ready, chest_pitch=4, handL=(0.16, 0.54, -0.18), handR=(0.20, -0.48, -0.20), weapon_pitch=-64, head_pitch=4, drop=0.09, wind=0.4, **wide),
        P(ready, chest_pitch=17, handL=(0.22, 0.44, -0.28), head_pitch=12, drop=0.10, **wide),
        P(ready, chest_pitch=14, handL=(0.35, 0.16, -0.04), elbowL=(-0.2, 1, -0.2), head_pitch=8, drop=0.07),
    ]
    hurt = [P(ready, chest_pitch=-11, chest_yaw=20, chest_roll=5, head_pitch=-12, head_roll=8, handR=(0.18, -0.50, -0.14), handL=(0.12, 0.54, -0.14), weapon_yaw=-52, weapon_pitch=-54, drop=0.09, shift=-0.06, footR=(-0.28, -0.24, 0))]
    return dict(idle=idle(ready), walk=walk(haul, reach=0.30, lift=0.09, lean=5, drop=0.06, twist=5, bob=0.026, arm=0.025, wind=0.10, half=0.17), attack1=sweep, trick=vent, hurt=hurt,
                death=topple(P(ready, weapon_yaw=-60), back=False, spread=0.2)), dict(attack1=[cleave])

def king():
    """Same drill as the guard for the horizontal cut; break the floor with point and edge."""
    clips, variants = guard()
    cleave = variants['attack1'][0]
    base = P(clips['idle'][0], chest_pitch=2, weapon_pitch=48, weapon_yaw=-57, weapon_roll=12, handR=(0.26,-0.46,-0.14), head_pitch=9)
    clips['idle'] = idle(base)
    clips['walk'] = walk(P(base, weapon_pitch=36), reach=0.36, lift=0.11, lean=5, drop=0.06, twist=6, bob=0.028, arm=0.029, wind=0.17, half=0.18)
    del clips['trick']
    clips['pound'] = [P(p, weapon_roll=0) for p in cleave]
    for i, angle in enumerate([32, 3, -35, -37], 3):
        clips['pound'][i] = P(cleave[i], weapon_yaw=-12, chest_yaw=12, weapon_pitch=angle, weapon_roll=0)
    clips['rift'] = [P(p, weapon_roll=86) for p in clips['pound']]
    for i in range(3):
        clips['rift'][i] = P(clips['rift'][i], weapon_pitch=22+i*19, chest_roll=-10, head_yaw=8)
    clips['rift'][5] = P(clips['pound'][5], weapon_pitch=-39, chest_roll=8, wind=0.72)
    clips['kneel'] = [P(base, chest_pitch=31, head_pitch=22, drop=0.31, footR=(-0.46,-0.2,0), handR=(0.33,-0.32,0.11), weapon_pitch=-39)]
    clips['call'] = [P(base, handL=(0.26,0.54,z), head_yaw=24, chest_roll=-7, weapon_pitch=63, wind=0.4) for z in (0.17,0.53)]
    clips['roar'] = [P(base, handL=(0.17,0.72,0.18), handR=(0.18,-0.64,0.23), chest_pitch=a, head_pitch=-14, weapon_pitch=66, wind=0.8) for a in (-15,-5)]
    return clips, {}

def powder():
    clips, alts = miner()
    for key in ('attack3', 'stuck', 'brandish', 'delve', 'erupt'):
        del clips[key]
    base = P(clips['idle'][0], handL=(0.20,0.40,-0.29), chest_pitch=9, weapon_pitch=22, weapon_yaw=-40)
    clips['idle'] = idle(base)
    clips['walk'] = walk(base, reach=0.34, lift=0.10, lean=9, drop=0.08, twist=9, bob=0.026, arm=0.073, wind=0.10, half=0.15)
    clips['trick'] = [
        P(base, handL=(0.20,0.22,-0.24), chest_yaw=18, chest_pitch=25, head_pitch=12),
        P(base, handL=(0.21,0.45,0.33), chest_yaw=36, head_yaw=-30, chest_pitch=1),
        P(base, handL=(-0.10,0.47,0.51), chest_yaw=48, head_yaw=-39, chest_pitch=-14, weapon_pitch=-32),
        P(base, handL=(0.49,0.28,0.48), chest_yaw=-7, head_yaw=6, chest_pitch=13, drop=0.11),
        P(base, handL=(0.57,0.18,0.18), chest_yaw=-28, head_yaw=17, chest_pitch=25, drop=0.155),
        P(base, handL=(0.42,0.08,-0.20), chest_yaw=-39, head_yaw=22, chest_pitch=30, drop=0.17),
        P(base, handL=(0.26,0.26,-0.30), chest_yaw=-8, head_yaw=9, chest_pitch=21),
        base]
    return clips, alts

def stone():
    stance = dict(footL=(0.094,0.242,0), footR=(-0.074,-0.243,0), splayL=21,splayR=-26,
                  elbowL=(-0.65,0.88,-0.15), elbowR=(-0.65,-0.88,-0.15), head_pitch=-6)
    def pose(x,y,z,pitch,drop,**kw):
        return P(stance, handL=(x,y,z), handR=(x,-y,z), chest_pitch=pitch, drop=drop, **kw)
    base = pose(0.22,0.51,-0.56,13,0.05)
    press = pose(0.72,0.27,-0.285,62,0.29,head_pitch=-38,shift=0.14)
    strike = [pose(0.1,0.61,-0.47,24,0.148),pose(0.48,0.53,0.44,6,0.10),pose(0.24,0.25,0.95,-17,0.036),
              pose(0.74,0.29,0.49,21,0.121),press,press,pose(0.68,0.28,-0.29,58,0.28),pose(0.59,0.395,-0.39,38,0.17),base]
    return dict(idle=idle(base), walk=walk(base,reach=0.26,lift=0.083,lean=4,drop=0.06,twist=7,bob=0.041,arm=0.074,wind=0,half=0.22),
                attack1=strike, hurt=[pose(0.13,0.59,-0.45,-19,0.17,head_roll=13)],death=topple(base,back=True,spread=0.29))
