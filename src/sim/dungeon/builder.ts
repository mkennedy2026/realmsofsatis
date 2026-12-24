/**
 * Carves a Dungeon out of solid rock. The hand-made map in keep.ts uses it, and a
 * random generator can use exactly the same calls.
 */
import type { EnemyTypeId } from '../types';
import { type Dungeon, type LightSource, type PropKind, type Room, Tile, isFloorTile } from './types';

const SOLIDS: Record<PropKind, { dx: number; dy: number; r: number }[]> = {
  pillar: [{ dx: 0, dy: 0, r: 0.46 }],
  barrel: [{ dx: 0, dy: 0, r: 0.34 }],
  crate: [{ dx: 0, dy: 0, r: 0.42 }],
  table: [
    { dx: -0.42, dy: 0, r: 0.44 },
    { dx: 0.42, dy: 0, r: 0.44 },
  ],
  bench: [
    { dx: -0.46, dy: 0, r: 0.22 },
    { dx: 0, dy: 0, r: 0.22 },
    { dx: 0.46, dy: 0, r: 0.22 },
  ],
  sarcophagus: [
    { dx: -0.6, dy: 0, r: 0.52 },
    { dx: 0, dy: 0, r: 0.52 },
    { dx: 0.6, dy: 0, r: 0.52 },
  ],
  bones: [],
  rubble: [],
  weaponrack: [
    { dx: -0.45, dy: 0, r: 0.26 },
    { dx: 0, dy: 0, r: 0.26 },
    { dx: 0.45, dy: 0, r: 0.26 },
  ],
  brazier: [{ dx: 0, dy: 0, r: 0.34 }],
  campfire: [{ dx: 0, dy: 0, r: 0.42 }],
  bedroll: [],
  throne: [{ dx: 0, dy: 0, r: 0.62 }],
  banner: [],
  chains: [],
  pine: [{ dx: 0, dy: 0, r: 0.4 }],
  deadtree: [{ dx: 0, dy: 0, r: 0.3 }],
  rock: [{ dx: 0, dy: 0, r: 0.5 }],
};

export class DungeonBuilder {
  private readonly d: Dungeon;

  constructor(width: number, height: number) {
    this.d = {
      width,
      height,
      tiles: new Array<Tile>(width * height).fill(Tile.Void),
      rooms: [],
      props: [],
      lights: [],
      playerSpawns: [],
      enemySpawns: [],
    };
  }

  private fill(x0: number, y0: number, x1: number, y1: number, tile: Tile): void {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || y < 0 || x >= this.d.width || y >= this.d.height) {
          throw new Error(`Tile ${x},${y} is outside the map`);
        }
        this.d.tiles[y * this.d.width + x] = tile;
      }
    }
  }

  /** A named room: it announces itself, holds enemies and can be cleared. */
  room(name: string, x0: number, y0: number, x1: number, y1: number, floor = Tile.Flagstone): number {
    const id = this.d.rooms.length;
    this.d.rooms.push({ id, name, x0, y0, x1, y1 } satisfies Room);
    this.fill(x0, y0, x1, y1, floor);
    return id;
  }

  /** Floor with no name: corridors, doorways, alcoves. */
  carve(x0: number, y0: number, x1: number, y1: number, floor = Tile.Flagstone): void {
    this.fill(x0, y0, x1, y1, floor);
  }

  /** Solid woodland. Only turns untouched rock into forest. */
  forest(x0: number, y0: number, x1: number, y1: number): void {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || y < 0 || x >= this.d.width || y >= this.d.height) continue;
        if (this.d.tiles[y * this.d.width + x] === Tile.Void) this.d.tiles[y * this.d.width + x] = Tile.Forest;
      }
    }
  }

  prop(kind: PropKind, x: number, y: number, variant = 0): void {
    this.d.props.push({ kind, x, y, variant, solids: SOLIDS[kind] });
    if (kind === 'brazier') this.d.lights.push({ x, y, h: 1.05, kind: 'brazier' });
    if (kind === 'campfire') this.d.lights.push({ x, y, h: 0.6, kind: 'campfire' });
  }

  /** A torch on the south face of the wall tile at (tx, ty). */
  torch(tx: number, ty: number): void {
    this.d.lights.push({ x: tx + 0.5, y: ty + 1.14, h: 1.75, kind: 'torch' });
  }

  /** A banner or chains hung on the south face of the wall tile at (tx, ty). */
  hang(kind: 'banner' | 'chains', tx: number, ty: number): void {
    this.d.props.push({ kind, x: tx + 0.5, y: ty + 1.02, variant: 0, solids: [] });
  }

  light(light: LightSource): void {
    this.d.lights.push(light);
  }

  enemy(type: EnemyTypeId, x: number, y: number, roomId: number, facing = Math.PI / 2): void {
    this.d.enemySpawns.push({ type, x, y, roomId, facing });
  }

  playerSpawn(x: number, y: number): void {
    this.d.playerSpawns.push({ x, y });
  }

  /**
   * Furniture that nearly touches a wall is pushed flush against it. A gap too
   * narrow to walk through only gives bodies somewhere to get wedged.
   */
  private snug(): void {
    const floor = (x: number, y: number) => {
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      return tx >= 0 && ty >= 0 && tx < this.d.width && ty < this.d.height && isFloorTile(this.d.tiles[ty * this.d.width + tx]);
    };
    const NARROW = 0.72;
    for (const prop of this.d.props) {
      const move = { x: 0, y: 0 };
      for (const axis of ['x', 'y'] as const) {
        for (const side of [-1, 1]) {
          let gap = Infinity;
          for (const s of prop.solids) {
            const cx = prop.x + s.dx;
            const cy = prop.y + s.dy;
            const edge = (axis === 'x' ? cx : cy) + side * s.r;
            const probe = edge + side * NARROW;
            if (floor(axis === 'x' ? probe : cx, axis === 'y' ? probe : cy)) continue;
            const wall = side < 0 ? Math.floor(probe) + 1 : Math.floor(probe);
            gap = Math.min(gap, (wall - edge) * side);
          }
          if (gap > 0 && gap < NARROW && !move[axis]) move[axis] = side * gap;
        }
      }
      prop.x += move.x;
      prop.y += move.y;
      // A fire's light travels with it.
      for (const light of this.d.lights) {
        if (light.kind === prop.kind && light.x === prop.x - move.x && light.y === prop.y - move.y) {
          light.x = prop.x;
          light.y = prop.y;
        }
      }
    }
  }

  build(): Dungeon {
    const { width, height, tiles } = this.d;
    // Rock within two tiles of a floor becomes wall. Everything further off stays dark.
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (tiles[y * width + x] !== Tile.Void) continue;
        let near = false;
        for (let dy = -2; dy <= 3 && !near; dy++) {
          for (let dx = -1; dx <= 1 && !near; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < width && ny < height && isFloorTile(tiles[ny * width + nx])) near = true;
          }
        }
        if (near) tiles[y * width + x] = Tile.Wall;
      }
    }
    this.snug();
    return this.d;
  }
}
