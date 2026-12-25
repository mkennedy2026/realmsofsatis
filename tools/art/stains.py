"""What a fight leaves on the floor: five splashes of blood, a pool, a scorch, and cracks. Eight squares, four to a row.

    python stains.py        writes public/assets/stains.webp
"""
import os

import numpy as np
from PIL import Image, ImageFilter

SIDE = 256
OUT = os.path.join(os.path.dirname(__file__), "../../public/assets/stains.webp")


def noise(rng, cells, side=SIDE):
    """Smooth noise from 0 to 1, with so many cells across."""
    grid = Image.fromarray((rng.random((cells + 1, cells + 1)) * 255).astype(np.uint8))
    return np.asarray(grid.resize((side, side), Image.BICUBIC), np.float32) / 255


def field():
    v = (np.arange(SIDE, dtype=np.float32) + 0.5) / SIDE * 2 - 1
    return np.meshgrid(v, v)


def splash(seed, pool=False):
    """Thrown to the right: a body, and drops drawn out along the way they flew."""
    rng = np.random.default_rng(seed)
    x, y = field()
    warp = (noise(rng, 9) - 0.5) * 0.16 + (noise(rng, 22) - 0.5) * 0.07
    thick = np.zeros_like(x)
    drops = [(-0.35 + 0.35 * pool, 0, 0.30 + 0.22 * pool, 0)]
    for _ in range(9):
        a = rng.uniform(0, 2 * np.pi)
        drops.append((-0.35 + 0.35 * pool + np.cos(a) * 0.24, np.sin(a) * 0.22, rng.uniform(0.08, 0.2), 0))
    for _ in range(0 if pool else 46):
        a = rng.normal(0, 0.42)
        d = rng.uniform(0.25, 1.25) ** 1.2
        drops.append((-0.35 + np.cos(a) * d, np.sin(a) * d, rng.uniform(0.008, 0.05) * (1.35 - d * 0.7), a))
    for cx, cy, r, a in drops:
        u, v = (x - cx) * np.cos(a) + (y - cy) * np.sin(a), -(x - cx) * np.sin(a) + (y - cy) * np.cos(a)
        long = 1.0 if r > 0.07 else 2.3
        d = np.hypot(u / long, v) + (warp if r > 0.07 else 0)
        thick = np.maximum(thick, np.clip((r - d) / max(r * 0.55, 0.02), 0, 1.2))
    edge = np.clip(1 - np.maximum(np.abs(x), np.abs(y)), 0, 0.04) / 0.04
    alpha = np.clip(thick * 2.6, 0, 1) * edge
    deep = np.clip(thick, 0, 1)[..., None]
    colour = np.array([0.36, 0.035, 0.022]) * (1 - deep) + np.array([0.17, 0.012, 0.010]) * deep
    return colour, alpha * 0.96


def scorch(seed):
    rng = np.random.default_rng(seed)
    x, y = field()
    d = np.hypot(x, y) + (noise(rng, 8) - 0.5) * 0.4 + (noise(rng, 30) - 0.5) * 0.18
    alpha = np.clip(1.15 - d * 1.35, 0, 1) ** 0.8 * (0.72 + 0.28 * noise(rng, 40)) * np.clip((1 - np.hypot(x, y)) * 6, 0, 1)
    ash = noise(rng, 26)[..., None] ** 3
    return np.array([0.035, 0.028, 0.024]) * (1 - ash) + np.array([0.20, 0.18, 0.16]) * ash, alpha * 0.85


def cracks(seed):
    """Cracks running out from where something heavy came down."""
    rng = np.random.default_rng(seed)
    img = Image.new("L", (SIDE * 4, SIDE * 4), 0)
    from PIL import ImageDraw
    pen = ImageDraw.Draw(img)

    def run(px, py, a, left, wide):
        while left > 0 and wide > 0.7:
            step = rng.uniform(14, 34)
            nx, ny = px + np.cos(a) * step, py + np.sin(a) * step
            pen.line([px, py, nx, ny], fill=255, width=max(1, round(wide)))
            if rng.random() < 0.24:
                run(nx, ny, a + rng.choice([-1, 1]) * rng.uniform(0.5, 1.0), left * 0.5, wide * 0.6)
            px, py, a, left, wide = nx, ny, a + rng.normal(0, 0.26), left - step, wide * 0.93

    n = 11
    for i in range(n):
        a = (i + rng.uniform(-0.3, 0.3)) / n * 2 * np.pi
        run(SIDE * 2 + np.cos(a) * 30, SIDE * 2 + np.sin(a) * 30, a, rng.uniform(260, 470), 13)
    line = np.asarray(img.resize((SIDE, SIDE), Image.LANCZOS), np.float32) / 255
    x, y = field()
    d = np.hypot(x, y)
    crushed = np.clip(0.36 - d - (noise(rng, 16) - 0.5) * 0.3, 0, 0.2) / 0.2 * (0.35 + 0.65 * noise(rng, 36))
    alpha = np.clip(np.maximum(line, crushed * 0.7), 0, 1) * np.clip((1 - d) * 5, 0, 1)
    return np.full((SIDE, SIDE, 3), 0.02) + crushed[..., None] * 0.1, alpha


def main():
    sheet = np.zeros((SIDE * 2, SIDE * 4, 4), np.float32)
    cells = [splash(3), splash(11), splash(19), splash(27), splash(42), splash(5, pool=True), scorch(8), cracks(2)]
    for i, (colour, alpha) in enumerate(cells):
        at = np.s_[(i // 4) * SIDE:(i // 4 + 1) * SIDE, (i % 4) * SIDE:(i % 4 + 1) * SIDE]
        sheet[at][..., :3] = np.clip(colour, 0, 1) ** (1 / 2.2)
        sheet[at][..., 3] = alpha
    img = Image.fromarray((np.clip(sheet, 0, 1) * 255).astype(np.uint8), "RGBA")
    img.save(OUT, quality=88, method=6, exact=True)
    print("stains", img.size, os.path.getsize(OUT) // 1024, "KB")
    return img


if __name__ == "__main__":
    main()
