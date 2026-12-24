/**
 * Paints the floors and walls once, into a handful of large textures.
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

export function bakeGround(scene: Phaser.Scene, d: Dungeon): void {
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

  for (let cy = 0; cy * CHUNK < d.height; cy++) {
    for (let cx = 0; cx * CHUNK < d.width; cx++) {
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
      for (let ty = y0 - 1; ty <= y0 + CHUNK + 2; ty++) {
        for (let tx = x0 - 1; tx <= x0 + CHUNK; tx++) wall(ctx, tx, ty);
      }
      const key = `ground_${cx}_${cy}`;
      if (scene.textures.exists(key)) scene.textures.remove(key);
      scene.textures.addCanvas(key, canvas);
      scene.add.image(x0 * TILE, y0 * TILE, key).setOrigin(0).setDepth(DEPTH.ground);
    }
  }
}
