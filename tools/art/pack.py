"""
Turn the rendered frames into what the game loads (public/assets).

    python3 pack.py             # everything
    python3 pack.py knight      # only these characters, with all they can hold
    python3 pack.py knight_maul # only one thing in one character's hands
    python3 pack.py writings    # only the scrolls and notes

Sprites are packed into Phaser "multiatlas" files. Every frame of a sheet shares
one virtual canvas with the feet at the same spot, so the game sets a sprite's
origin once and it never jitters.
"""
import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

HERE = pathlib.Path(__file__).parent
OUT = HERE / "out"
ASSETS = HERE.parent.parent / "public" / "assets"
PAGE = 2048
PAD = 2
VIRTUAL = (512, 512)
FEET = (256, 384)

# Rendered a touch brighter than they should sit beside the floor.
TONE = {"pine0": 1.35, "pine1": 1.35, "pine2": 1.35, "deadtree0": 1.2, "pillar": 0.74, "sarcophagus0": 0.72, "sarcophagus1": 0.72, "rubble0": 0.62, "rubble1": 0.62, "rock0": 0.46,
        "rock1": 0.46, "throne0": 0.85, "campfire0": 0.85}


def lift(im, gamma):
    """Raise the shadows, so that dark figures still read against dark floors."""
    r, g, b, a = im.split()
    lut = [int(round(255 * (i / 255) ** gamma)) for i in range(256)]
    return Image.merge("RGBA", (r.point(lut), g.point(lut), b.point(lut), a))


def shade(im, factor):
    r, g, b, a = im.split()
    lut = [min(255, int(i * factor)) for i in range(256)]
    return Image.merge("RGBA", (r.point(lut), g.point(lut), b.point(lut), a))


def pack(name, frames, quality=90, **more):
    """frames: {key: (image, offset_x, offset_y)} with offsets measured from the feet. `more` goes into the json as it is."""
    order = sorted(frames, key=lambda k: (-frames[k][0].height, -frames[k][0].width, k))
    pages = []          # each: list of (key, x, y)
    x = y = shelf = 0
    pages.append([])
    for key in order:
        w, h = frames[key][0].size
        if x + w + PAD > PAGE:
            x, y, shelf = 0, y + shelf + PAD, 0
        if y + h + PAD > PAGE:
            pages.append([])
            x = y = shelf = 0
        pages[-1].append((key, x, y))
        x += w + PAD
        shelf = max(shelf, h)

    textures = []
    for i, placed in enumerate(pages):
        height = max(y + frames[k][0].height for k, _, y in placed)
        height = min(PAGE, (height + 3) // 4 * 4)
        sheet = Image.new("RGBA", (PAGE, height), (0, 0, 0, 0))
        entries = []
        for key, px, py in placed:
            im, ox, oy = frames[key]
            sheet.paste(im, (px, py))
            entries.append({
                "filename": key, "rotated": False, "trimmed": True,
                "frame": {"x": px, "y": py, "w": im.width, "h": im.height},
                "spriteSourceSize": {"x": FEET[0] + ox, "y": FEET[1] + oy, "w": im.width, "h": im.height},
                "sourceSize": {"w": VIRTUAL[0], "h": VIRTUAL[1]},
            })
        file = f"{name}-{i}.webp"
        sheet.save(ASSETS / file, "WEBP", quality=quality, alpha_quality=100, method=5)
        textures.append({"image": file, "format": "RGBA8888", "size": {"w": PAGE, "h": height}, "scale": 1,
                         "frames": sorted(entries, key=lambda e: e["filename"])})
    for left in ASSETS.glob(f"{name}-*.webp"):       # from when it took more pages
        if left.name not in [t["image"] for t in textures]:
            left.unlink()
    (ASSETS / f"{name}.json").write_text(json.dumps({"textures": textures, **more}, separators=(",", ":")))
    size = sum((ASSETS / f"{name}-{i}.webp").stat().st_size for i in range(len(pages)))
    print(f"{name}: {len(frames)} frames, {len(pages)} page(s), {size / 1024:.0f} KB")


def characters(only=()):
    for folder in sorted((OUT / "frames").iterdir()):
        if only and folder.name not in only and folder.name.partition("_")[0] not in only:
            continue
        index = json.loads((folder / "index.json").read_text())
        frames = {}
        for key, (ox, oy, _, _) in index.items():
            im = Image.open(folder / f"{key}.png").convert("RGBA")
            if folder.name.partition("_")[0] in ("bandit", "crossbow"):
                im = shade(im, 1.12)
            if folder.name.partition("_")[0] in ("armored", "warlord"):
                im = shade(im, 1.1)
            frames[key] = (lift(im, 0.84), ox, oy)
        front = folder / "front.json"
        pack(folder.name, frames, **({"front": json.loads(front.read_text())} if front.exists() else {}))


WRITINGS = ("scroll0", "note0")


def scenery(name="props", wanted=lambda key: key not in WRITINGS):
    index = json.loads((OUT / "env" / "props" / "index.json").read_text())
    frames = {}
    for key, (ox, oy, _, _) in index.items():
        if not wanted(key):
            continue
        im = Image.open(OUT / "env" / "props" / f"{key}.png").convert("RGBA")
        if key in TONE:
            im = shade(im, TONE[key])
        frames[key] = (im, ox, oy)
    pack(name, frames)


def surfaces():
    env = OUT / "env"
    for name in ("floor_flagstone", "floor_planks", "floor_earth", "wall_cap"):
        im = Image.open(env / f"{name}.png").convert("RGB")
        if name == "wall_cap":
            im = ImageEnhance.Brightness(im).enhance(0.62)
        if name == "floor_earth":
            # Pebbles catch too much light and read as litter; flatten the highlights.
            im = im.point([i if i < 68 else int(68 + (i - 68) * 0.42) for i in range(256)] * 3)
        im.save(ASSETS / f"{name}.webp", "WEBP", quality=86, method=5)
    face = Image.open(env / "wall_face.png").convert("RGBA")
    backed = Image.new("RGBA", face.size, (22, 19, 16, 255))
    backed.alpha_composite(face)
    backed.convert("RGB").save(ASSETS / "wall_face.webp", "WEBP", quality=90, method=5)


# ------------------------------------------------------------------ effects
def flames(frames=10, w=56, h=88):
    """A licking torch flame, drawn from drifting noise so that it loops."""
    rnd = np.random.default_rng(4)

    def noise(n, scale):
        a = rnd.standard_normal((n, n))
        f = np.fft.fft2(a)
        k = np.hypot(*np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n))
        f *= np.exp(-(k / scale) ** 2)
        a = np.real(np.fft.ifft2(f))
        return a / np.abs(a).max()

    big, small = noise(128, 7), noise(128, 16)
    strip = Image.new("RGBA", (w * frames, h), (0, 0, 0, 0))
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    for i in range(frames):
        rise = int(128 * i / frames)
        warp = big[(yy.astype(int) + rise) % 128, xx.astype(int) % 128]
        lick = small[(yy.astype(int) + rise * 2) % 128, (xx.astype(int) + 40) % 128]
        t = np.clip((h - 8 - yy) / (h - 14), 0, 1)                     # 0 at the base, 1 at the tip
        x = (xx - w / 2 + warp * 13 * t + lick * 5 * t) / (w * 0.27)
        width = np.clip(np.sin(np.pi * np.clip(t * 0.78 + 0.2, 0, 1)), 0, 1) * (1 - t * 0.45)
        body = 1 - np.abs(x) / np.maximum(width, 1e-3)
        heat = np.clip(body * 1.5 + lick * 0.45 * t - t * 0.55 + 0.12, 0, 1)
        heat *= np.clip((h - 4 - yy) / 8, 0, 1) * (body > -0.2)
        stops = np.array([0.0, 0.18, 0.45, 0.75, 1.0])
        cols = np.array([(120, 20, 5), (190, 48, 8), (240, 120, 24), (255, 196, 82), (255, 240, 196)], np.float32)
        rgb = np.stack([np.interp(heat, stops, cols[:, c]) for c in range(3)], -1)
        alpha = np.clip(heat * 2.6, 0, 1) * 255
        frame = Image.fromarray(np.dstack([rgb, alpha]).astype(np.uint8), "RGBA")
        strip.paste(frame.filter(ImageFilter.GaussianBlur(0.6)), (i * w, 0))
    strip.save(ASSETS / "flame.webp", "WEBP", quality=92, alpha_quality=100)


def blood(variants=6, size=128):
    """Splats that trail towards +x, so the game can turn them the way the blow went."""
    rnd = np.random.default_rng(17)
    strip = Image.new("RGBA", (size * variants, size), (0, 0, 0, 0))
    for v in range(variants):
        s = size * 4
        mask = Image.new("L", (s, s), 0)
        d = ImageDraw.Draw(mask)
        cx, cy = s * 0.38, s * 0.5

        def dot(x, y, r, a):
            d.ellipse((x - r, y - r * 0.8, x + r, y + r * 0.8), fill=int(a))

        for _ in range(16):
            dot(cx + rnd.normal(0, s * 0.045), cy + rnd.normal(0, s * 0.045), rnd.uniform(s * 0.02, s * 0.075), rnd.uniform(170, 235))
        for _ in range(70):
            a = rnd.normal(0, 0.5)
            r = rnd.uniform(s * 0.08, s * 0.5) * rnd.uniform(0.5, 1)
            x, y = cx + np.cos(a) * r, cy + np.sin(a) * r
            dot(x, y, max(3, rnd.uniform(3, s * 0.022) * (1 - r / s)), rnd.uniform(130, 230))
        mask = mask.filter(ImageFilter.GaussianBlur(3))
        mask = mask.point(lambda p: 0 if p < 60 else min(230, int((p - 60) * 2.4))).resize((size, size), Image.LANCZOS)
        shade_ = Image.new("RGB", (size, size), (62, 5, 3))
        splat = shade_.convert("RGBA")
        splat.putalpha(ImageChops.multiply(mask, Image.new("L", (size, size), 225)))
        strip.paste(splat, (v * size, 0))
    strip.save(ASSETS / "blood.webp", "WEBP", quality=90, alpha_quality=100)


if __name__ == "__main__":
    ASSETS.mkdir(parents=True, exist_ok=True)
    if sys.argv[1:] == ["writings"]:
        scenery("writings", lambda key: key in WRITINGS)
        sys.exit()
    if sys.argv[1:]:
        characters(sys.argv[1:])
        sys.exit()
    surfaces()
    flames()
    blood()
    scenery()
    scenery("writings", lambda key: key in WRITINGS)
    characters()
    print("total", sum(f.stat().st_size for f in ASSETS.iterdir()) // 1024, "KB")
