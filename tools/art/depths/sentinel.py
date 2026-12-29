"""A tomb effigy levered out of the wall, split along the blue seam."""
import numpy as np
from claw import masonry
from forge import egg, ring, path, rod, fire, iron, carve, fuse, either, sculpt, fbm, lumps, planish, cord
from guard import Figure, fist


def hewn(field, lo, hi, pitch=0.005):
    m = sculpt(field, lo, hi, pitch)
    return m.push(lambda p,n: 0.012 * (planish(p, 0.071, 3) - 0.45) + 0.013 * fbm(p, 8, 5) + 0.003 * fbm(p, 68, 2))


class Sentinel(Figure):
    hip_h, hip_w, thigh, shin, ankle, spine = 0.92, 0.174, 0.43, 0.39, 0.112, 0.335
    shoulder, neck, upper, fore = (0.022, 0.357, 0.185), (0.122, 0, 0.215), 0.43, 0.437

    def __init__(self):
        super().__init__('sentinelstone')
        slate = masonry('s_slate', (0.103, 0.127, 0.159))
        lime = masonry('s_chalk', (0.25, 0.225, 0.19))
        bronze = iron('s_bronze', tone=0.205, tint=(1,0.62,0.29), rust=0.47, wear=0.9)
        vein = fire('s_vein', (0.045,0.69,1.0), 5.0)
        # A long death mask with a single cracked visor and a comb of raw ore.
        face = fuse(0.035, egg((0,0,0.10), (0.157,0.158,0.202), power=2.8),
                    egg((0.084,0,0), (0.105,0.115,0.146), power=3.1),
                    rod((0.176,0,0.015), (0.13,0,0.19), 0.034,0.05),
                    *[rod((0.145,0,0.134),(0.094,s*0.151,0.171),0.052,0.042) for s in (-1,1)])
        slits = [rod((0.195,0,0.084), (0.11,s*0.156,0.129),0.032,0.024) for s in (-1,1)]
        self.wear('head','idol',lime,hewn(carve(0.004,face,*slits),(-0.19,-0.21,-0.18),(0.23,0.21,0.34),0.0035))
        self.wear('head','gaze',vein,*[cord([(0.164,0,0.081),(0.092,s*0.142,0.117)],0.016) for s in (-1,1)])
        self.wear('head','crest',slate,lumps([(-0.044,i*0.064,0.32-abs(i)*0.031) for i in range(-2,3)],0.07,29,squash=(1.35,0.84,1.85)))
        # The beating geode is cradled by the roots of two deeply carved ribs.
        trunk = fuse(0.076,egg((-0.034,0,0.102),(0.264,0.369,0.262),power=2.7),egg((0,0,-0.132),(0.19,0.227,0.185)))
        self.wear('chest','tor',slate,hewn(carve(0.014,trunk,egg((0.26,0,0.066),(0.16,0.146,0.17))),(-0.34,-0.42,-0.36),(0.29,0.42,0.41)))
        self.wear('chest','geode',vein,lumps([(0.155,0,0.07),(0.18,0.04,0.037),(0.16,-0.038,0.083)],0.095,41,squash=(1.04,0.96,1.32)))
        ribs=[]
        for s in (-1,1):
            for j in range(3):
                z = 0.14 - j*0.105
                ribs.append(path([(0.219,s*0.105,z),(0.2,s*0.2,z+0.021),(0.122,s*0.295,z+0.087),(-0.045,s*0.331,z+0.115)], [0.016,0.038,0.054,0.023]))
        self.wear('chest','ribs',lime,hewn(either(*ribs),(0-0.12,-0.4,-0.122),(0.27,0.4,0.33)))
        self.wear('chest','rim',bronze,sculpt(ring((0.206,0,0.069),(1,0,0),0.137,0.015),(0.18,-0.17,-0.10),(0.24,0.17,0.234),0.003))
        self.wear('pelvis','waist',slate,hewn(egg((0,0,0),(0.199,0.291,0.173),power=2.7),(-0.22,-0.32,-0.20),(0.22,0.32,0.20)))
        self.pair('upper','shoulder',slate,hewn(fuse(0.039,egg((0,0,0.025),(0.212,0.204,0.211),power=2.5),rod((0,0,0.1),(0,0,0.408),0.164,0.094)),(-0.235,-0.236,-0.225),(0.235,0.236,0.53)))
        self.pair('upper','shale',lime,lumps([(0.09,-0.03,-0.135),(0,0.12,-0.107),(-0.102,0,-0.148)],0.141,8,squash=(1.2,1,0.88)))
        self.pair('fore','mallet',slate,hewn(fuse(0.038,rod((0,0,0.026),(0,0,0.327),0.123,0.149),egg((0,0,0.22),(0.174,0.175,0.18),power=3.2)),(-0.204,-0.203,-0.142),(0.204,0.203,0.49)))
        for z,r in [(0.11,0.172),(0.305,0.176)]:
            self.pair('fore','binding',bronze,sculpt(ring((0,0,z),(0,0,1),r,0.021),(-0.21,-0.21,z-0.03),(0.21,0.21,z+0.03),0.003))
        self.pair('fore','seam',vein,sculpt(ring((0,0,0.216),(0,0,1),0.174,0.013),(-0.21,-0.21,0.19),(0.21,0.21,0.24),0.003))
        self.pair('hand','knuckles',lime,fist(2.47, plated=False).warp(lambda p: p[:,[2,1,0]] * np.array([-1,1,1])).push(lambda p,n: 0.008*fbm(p,14,4)))
        self.pair('thigh','haunch',slate,hewn(rod((0,0,0.045),(0,0,0.368),0.156,0.109),(-0.18,-0.18,-0.135),(0.18,0.18,0.5)))
        self.pair('shin','pillar',slate,hewn(rod((0,0,0.014),(0,0,0.315),0.136,0.116),(-0.16,-0.16,-0.15),(0.16,0.16,0.453)))
        self.pair('shin','knee',lime,lumps([(0.081,0,0.007)],0.135,18,squash=(0.76,1,1.14)))
        self.pair('foot','toes',slate,hewn(egg((0.053,0,-0.018),(0.201,0.129,0.096),power=3.4),(-0.17,-0.16,-0.14),(0.29,0.16,0.11)))
