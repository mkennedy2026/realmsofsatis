"""Poses of a foe in the real game, in Chrome at 1440x900. Start first, from the project folder:
  npx vite --host 127.0.0.1 --port 4190 --strictPort
  chrome.exe --remote-debugging-port=9333 --user-data-dir=<scratch>/chrome --window-size=1460,1010 --mute-audio about:blank
Then: python look.py furnaceguard   (needs pillow; writes <scratch>/shots/NAME.png and NAME_full.png)"""
import json
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image

HERE, SHOTS = Path(__file__).parent, Path("C:/Users/sense/AppData/Local/hermes/cache/scratch/shots")
SHOTS.mkdir(parents=True, exist_ok=True)
foe = sys.argv[1]
hit = lambda t, move=0: dict(action="attack", move=move, actionTime=t)
shots = [["idle", dict(action="idle")], ["side", dict(action="idle", facing=0.9)], ["back", dict(action="idle", facing=-1.2)], ["walk", dict(action="move", moving=True, wait=1300)], ["wind", hit(0.5)], ["blow", hit(0.85)],
         ["move1 wind", hit(0.7, 1)], ["move1 blow", hit(1.0, 1)], ["hurt", dict(action="stagger", actionTime=0.12, staggerFor=0.55)], ["dead", dict(action="dead", actionTime=1.2)]]
run = lambda js, **env: print(subprocess.run(["node", HERE / "drive.mjs", HERE / js], env={**os.environ, **env}, capture_output=True, text=True).stdout[-400:])
run("enter.js", SEED="12345")
run("sheet.js", CFG=json.dumps(dict(name=foe, foe=foe, shots=shots, size=[240, 260], zoom=1.5, clear=True, full=True)))
ims = [Image.open(SHOTS / f"{foe}_{n}.png").convert("RGB") for n, _ in shots]
w, h = ims[0].size
out = Image.new("RGB", (w * 5, h * 2))
for i, im in enumerate(ims):
    out.paste(im, (i % 5 * w, i // 5 * h))
out.save(SHOTS / f"{foe}.png")
