"""Finish a fresh bake at gameplay resolution; never resample a finished pack."""
import sys
from pathlib import Path
from PIL import Image
for name in sys.argv[1:]:
    files = Path('public/assets')
    for suffix, height in [('', 1024), ('_cloth', 256), ('_head', 768)]:
        for channel in 'cnr':
            path = files / f'{name}{suffix}_{channel}.webp'
            with Image.open(path) as src:
                if src.height <= height: continue
                out = src.convert('RGB').resize((round(src.width*height/src.height),height), Image.Resampling.LANCZOS)
            out.save(path, quality=87 if channel=='c' else 83, method=6)
    print(name, sum(p.stat().st_size for p in files.glob(name+'*')))
