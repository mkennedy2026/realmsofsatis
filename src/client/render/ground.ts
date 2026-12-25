/**
 * Paints the floors, water and walls once, into a handful of large textures.
 *
 * Walls are a height field seen from the south: a cap raised off the ground, and
 * a stone face wherever open ground lies just below.
 */
import Phaser from 'phaser';
import { type Dungeon, Tile, isFloor, isFloorTile, tileAt } from '../../sim/dungeon/types';
import { ART_SCALE, DEPTH, TILE, WALL_H, WALL_LOW } from '../config';

const CHUNK = 16; // tiles
const PX = CHUNK * TILE;

export function isOpen(d: Dungeon, x: number, y: number): boolean {
  const t = tileAt(d, x, y);
  return isFloorTile(t) || t === Tile.Forest;
}

/** Height of the wall on this tile, in pixels; 0 for anything that is not a wall. */
export function wallHeight(d: Dungeon, x: number, y: number): number {
  if (tileAt(d, x, y) !== Tile.Wall) return 0;
  // Drawn low where a tall wall would hide the floor behind it.
  if (isFloor(d, x, y - 1)) return WALL_LOW;
  if (isFloor(d, x, y - 2)) return TILE + WALL_LOW;
  return WALL_H;
}

/** The map as it looks before its secrets are found. */
export const veiled = (d: Dungeon): Dungeon => (d.veiled ? { ...d, tiles: d.veiled } : d);

export interface Ground {
  /** Shows or hides what lies behind the cracked walls. */
  reveal(on: boolean): void;
}

export function bakeGround(scene: Phaser.Scene, d: Dungeon): Ground {
  const before = bakeLayer(scene, veiled(d), 'ground');
  if (!d.veiled) return { reveal: () => {} };
  // Only the chunks that a secret changes are painted a second time.
  const after = bakeLayer(scene, d, 'opened', (cx, cy) => {
    const old = veiled(d);
    for (let ty = cy * CHUNK - 3; ty < (cy + 1) * CHUNK + 3; ty++) {
      for (let tx = cx * CHUNK - 3; tx < (cx + 1) * CHUNK + 3; tx++) if (tileAt(d, tx, ty) !== tileAt(old, tx, ty)) return true;
    }
    return false;
  });
  const reveal = (on: boolean) => {
    for (const [key, image] of after) {
      image.setVisible(on);
      before.get(key)?.setVisible(!on);
    }
  };
  reveal(false);
  return { reveal };
}

function bakeLayer(scene: Phaser.Scene, d: Dungeon, prefix: string, only?: (cx: number, cy: number) => boolean): Map<string, Phaser.GameObjects.Image> {
  const images = new Map<string, Phaser.GameObjects.Image>();
  const source = (key: string) => scene.textures.get(key).getSourceImage() as HTMLImageElement;
  const face = source('wall_face');
  const patterns = new Map<string, CanvasPattern>();

  const pattern = (ctx: CanvasRenderingContext2D, key: string): CanvasPattern => {
    let p = patterns.get(key);
    if (!p) {
      p = ctx.createPattern(source(key), 'repeat')!;
      p.setTransform(new DOMMatrix().scale(1 / ART_SCALE));
      patterns.set(key, p);
    }
    return p;
  };

  const floorKey = (t: Tile) =>
    t === Tile.Planks ? 'floor_planks' : t === Tile.Flagstone ? 'floor_flagstone' : 'floor_earth';

  const shade = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, from: 'top' | 'left' | 'right' | 'bottom', alpha: number) => {
    const g =
      from === 'top'
        ? ctx.createLinearGradient(0, y, 0, y + h)
        : from === 'bottom'
          ? ctx.createLinearGradient(0, y + h, 0, y)
          : from === 'left'
            ? ctx.createLinearGradient(x, 0, x + w, 0)
            : ctx.createLinearGradient(x + w, 0, x, 0);
    g.addColorStop(0, `rgba(0,0,0,${alpha})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  };

  const floor = (ctx: CanvasRenderingContext2D, tx: number, ty: number) => {
    const t = tileAt(d, tx, ty);
    if (!isFloorTile(t) && t !== Tile.Forest) return;
    const x = tx * TILE;
    const y = ty * TILE;
    ctx.fillStyle = pattern(ctx, floorKey(t));
    ctx.fillRect(x, y, TILE, TILE);
    // Grime and shadow gather at the foot of the walls.
    const wall = (dx: number, dy: number) => tileAt(d, tx + dx, ty + dy) === Tile.Wall;
    if (wall(0, -1)) shade(ctx, x, y, TILE, 26, 'top', 0.62);
    if (wall(-1, 0)) shade(ctx, x, y, 18, TILE, 'left', 0.5);
    if (wall(1, 0)) shade(ctx, x + TILE - 18, y, 18, TILE, 'right', 0.5);
    if (wall(0, 1)) shade(ctx, x, y + TILE - WALL_LOW - 10, TILE, 10, 'bottom', 0.45);
  };

  const wall = (ctx: CanvasRenderingContext2D, tx: number, ty: number) => {
    const h = wallHeight(d, tx, ty);
    if (!h) return;
    const x = tx * TILE;
    const y = ty * TILE - h;
    ctx.fillStyle = pattern(ctx, 'wall_cap');
    ctx.fillRect(x, y, TILE, TILE + 2);
    // Wall tops are kept well below the floor in tone, so the two never read alike.
    ctx.fillStyle = 'rgba(5,4,6,0.42)';
    ctx.fillRect(x, y, TILE, TILE + 2);

    // The further into the rock, the darker, until it is simply night.
    let reach = 3;
    for (let r = 1; r <= 2 && reach === 3; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) if (isOpen(d, tx + dx, ty + dy)) reach = r;
      }
    }
    if (reach > 1) {
      ctx.fillStyle = reach === 2 ? 'rgba(4,3,3,0.55)' : 'rgba(4,3,3,0.85)';
      ctx.fillRect(x, y, TILE, TILE + 2);
    }

    const open = isOpen(d, tx, ty + 1);
    // Coping stones: the pale line that says where the wall ends and you stop.
    const lip = 'rgba(186,170,142,0.5)';
    const edge = 'rgba(0,0,0,0.75)';
    if (open) {
      const top = (ty + 1) * TILE - h;
      const sw = TILE * ART_SCALE;
      const sx = (((tx % 4) + 4) % 4) * sw;
      ctx.drawImage(face, sx, 0, sw, face.height, x, top, TILE, h);
      shade(ctx, x, top + h * 0.55, TILE, h * 0.45, 'bottom', 0.55);
      shade(ctx, x, top, TILE, 12, 'top', 0.5);
      ctx.fillStyle = edge;
      ctx.fillRect(x, top, TILE, 2);
      ctx.fillStyle = lip;
      ctx.fillRect(x, top - 4, TILE, 4);
      if (!isOpen(d, tx - 1, ty + 1)) shade(ctx, x, top, 12, h, 'left', 0.55);
      if (!isOpen(d, tx + 1, ty + 1)) shade(ctx, x + TILE - 12, top, 12, h, 'right', 0.55);
    }
    if (isFloor(d, tx, ty - 1)) {
      ctx.fillStyle = lip;
      ctx.fillRect(x, y, TILE, 5);
      ctx.fillStyle = edge;
      ctx.fillRect(x, y - 3, TILE, 3);
    }
    for (const side of [-1, 1]) {
      if (!isOpen(d, tx + side, ty)) continue;
      const ex = side < 0 ? x : x + TILE - 5;
      ctx.fillStyle = lip;
      ctx.fillRect(ex, y, 5, TILE);
      ctx.fillStyle = edge;
      ctx.fillRect(side < 0 ? x - 3 : x + TILE, y, 3, TILE);
    }
  };

  // The dark of the wood, one pixel per tile. Stretched over the ground it blends
  // smoothly from the open road into the trees, and from the trees into nothing.
  const dusk = document.createElement('canvas');
  dusk.width = d.width;
  dusk.height = d.height;
  const duskCtx = dusk.getContext('2d')!;
  const duskPixels = duskCtx.createImageData(d.width, d.height);
  for (let ty = 0; ty < d.height; ty++) {
    for (let tx = 0; tx < d.width; tx++) {
      const t = tileAt(d, tx, ty);
      const at = (ty * d.width + tx) * 4;
      duskPixels.data.set([2, 9, 6, t === Tile.Forest ? 150 : t === Tile.Void ? 255 : 0], at);
    }
  }
  duskCtx.putImageData(duskPixels, 0, 0);

  const nightfall = (ctx: CanvasRenderingContext2D, x0: number, y0: number) => {
    ctx.save();
    ctx.beginPath();
    for (let ty = y0 - 1; ty <= y0 + CHUNK; ty++) {
      for (let tx = x0 - 1; tx <= x0 + CHUNK; tx++) {
        const t = tileAt(d, tx, ty);
        if (t === Tile.Earth || t === Tile.Forest) ctx.rect(tx * TILE, ty * TILE, TILE, TILE);
      }
    }
    ctx.clip();
    ctx.drawImage(dusk, x0 - 1, y0 - 1, CHUNK + 2, CHUNK + 2, (x0 - 1) * TILE, (y0 - 1) * TILE, (CHUNK + 2) * TILE, (CHUNK + 2) * TILE);
    ctx.restore();
  };

  // Where the water lies, eight pixels to a tile, with its edge wandering so that it does not follow the grid.
  const FINE = 8;
  const pool = document.createElement('canvas');
  pool.width = d.width * FINE;
  pool.height = d.height * FINE;
  const poolCtx = pool.getContext('2d')!;
  const poolPixels = poolCtx.createImageData(pool.width, pool.height);
  // Walls beside water count as wet, so that it runs right up to them.
  const isWet = (tx: number, ty: number) => {
    const t = tileAt(d, tx, ty);
    if (t !== Tile.Wall) return t === Tile.Water;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (tileAt(d, tx + dx, ty + dy) === Tile.Water) return true;
    return false;
  };
  const wet = Array.from(d.tiles, (_, i) => isWet(i % d.width, Math.floor(i / d.width)));
  const anyWater = wet.includes(true);
  const wander = (a: number, b: number) => 0.2 * Math.sin(a * 2.3 + b * 1.1) + 0.13 * Math.sin(a * 5.1 - b * 3.7 + 1) + 0.07 * Math.sin(a * 11.3 + b * 9.1);
  for (let py = 0; anyWater && py < pool.height; py++) {
    for (let px = 0; px < pool.width; px++) {
      const x = (px + 0.5) / FINE;
      const y = (py + 0.5) / FINE;
      const tx = Math.floor(x + wander(y, x));
      const ty = Math.floor(y + wander(x + 7, y));
      if (wet[ty * d.width + tx]) poolPixels.data.set([255, 255, 255, 255], (py * pool.width + px) * 4);
    }
  }
  poolCtx.putImageData(poolPixels, 0, 0);

  const water = (ctx: CanvasRenderingContext2D, x0: number, y0: number) => {
    const span = CHUNK + 2;
    let here = false;
    for (let ty = y0 - 1; ty < y0 + span; ty++) for (let tx = x0 - 1; tx < x0 + span; tx++) here ||= tileAt(d, tx, ty) === Tile.Water;
    if (!anyWater || !here) return;
    const layer = document.createElement('canvas');
    layer.width = layer.height = span * TILE;
    const l = layer.getContext('2d')!;
    const tint = (color: string, times: number, alpha: number) => {
      l.globalCompositeOperation = 'source-over';
      l.clearRect(0, 0, layer.width, layer.height);
      l.imageSmoothingQuality = 'high';
      for (let i = 0; i < times; i++) {
        l.drawImage(pool, (x0 - 1) * FINE, (y0 - 1) * FINE, span * FINE, span * FINE, 0, 0, layer.width, layer.height);
      }
      l.globalCompositeOperation = 'source-in';
      l.filter = 'none';
      l.fillStyle = color;
      l.fillRect(0, 0, layer.width, layer.height);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (let ty = y0 - 1; ty < y0 + span - 1; ty++) {
        for (let tx = x0 - 1; tx < x0 + span - 1; tx++) if (tileAt(d, tx, ty) !== Tile.Wall) ctx.rect(tx * TILE, ty * TILE, TILE, TILE);
      }
      ctx.clip();
      ctx.drawImage(layer, (x0 - 1) * TILE, (y0 - 1) * TILE);
      ctx.restore();
    };
    // Damp stone round the edge, then the water, then the deeper middle of it.
    l.filter = 'blur(9px)';
    tint('#04090b', 3, 0.5);
    l.filter = 'blur(2px)';
    tint('#0d272b', 1, 0.7);
    l.filter = 'blur(12px)';
    tint('#113238', 1, 0.42);
  };

  for (let cy = 0; cy * CHUNK < d.height; cy++) {
    for (let cx = 0; cx * CHUNK < d.width; cx++) {
      if (only && !only(cx, cy)) continue;
      const x0 = cx * CHUNK;
      const y0 = cy * CHUNK;
      let used = false;
      for (let ty = y0; ty < y0 + CHUNK + 2 && !used; ty++) {
        for (let tx = x0; tx < x0 + CHUNK; tx++) if (tileAt(d, tx, ty) !== Tile.Void) used = true;
      }
      if (!used) continue;

      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = PX;
      const ctx = canvas.getContext('2d')!;
      ctx.translate(-x0 * TILE, -y0 * TILE);
      patterns.clear();
      // One extra tile all round, so shadows and raised caps meet across chunks.
      for (let ty = y0 - 1; ty <= y0 + CHUNK; ty++) {
        for (let tx = x0 - 1; tx <= x0 + CHUNK; tx++) floor(ctx, tx, ty);
      }
      nightfall(ctx, x0, y0);
      water(ctx, x0, y0);
      for (let ty = y0 - 1; ty <= y0 + CHUNK + 2; ty++) {
        for (let tx = x0 - 1; tx <= x0 + CHUNK; tx++) wall(ctx, tx, ty);
      }
      const key = `${prefix}_${cx}_${cy}`;
      if (scene.textures.exists(key)) scene.textures.remove(key);
      scene.textures.addCanvas(key, canvas);
      images.set(`${cx}_${cy}`, scene.add.image(x0 * TILE, y0 * TILE, key).setOrigin(0).setDepth(DEPTH.ground));
    }
  }
  return images;
}
