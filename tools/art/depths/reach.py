"""Which two-handed poses the left arm cannot reach: python reach.py furnaceguard. Reads the baked json, so run bake_depths.py NAME mesh first."""
import json
import sys

import lab
import kit
import bake

d = json.loads((bake.OUT / f"{sys.argv[1]}.json").read_text())
rig = kit.Rig("reach")
for k, v in d["rig"].items():
    setattr(rig, k, v)
for c, sets in {**{k: [v] for k, v in d["clips"].items()}, **d["alts"]}.items():
    for ps in sets:
        for i, p in enumerate(ps):
            q = {**d["base"], **p}
            if q.get("two_handed", 0) < 0.9:
                continue
            rig.pose(**q)
            w = rig.M["weapon"]
            want = w.translation - w.to_3x3().col[2] * q["grip2"]
            off = (rig.M["handL"].translation - want).length
            right = (w.translation - rig.M["chest"] @ kit.Vector(q["handR"])).length
            print(c, i, "left misses by", round(off, 3), "right by", round(right, 3), "" if off < 0.03 and right < 0.05 else "  <<<<")
