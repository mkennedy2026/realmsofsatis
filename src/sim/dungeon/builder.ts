/**
 * Carves a Dungeon out of solid rock. The hand-made levels use it, and a
 * random generator can use exactly the same calls.
 */
import type { NoteId } from '../data/notes';
import type { EnemyTypeId } from '../types';
import type { Outline } from './shapes';
import { type Barrier, type ChestSpot, type Dungeon, type EnemySpawn, type LightSource, type PropKind, type PuzzleKind, type PuzzleParams, type PuzzleSpot, type Room, type ThingKind, type ThingSpot, Tile, isFloorTile } from './types';

export const SOLIDS: Record<PropKind, { dx: number; dy: number; r: number }[]> = {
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
  mast: [{ dx: 0, dy: 0, r: 0.36 }],
  ribs: [
    { dx: -0.78, dy: 0.05, r: 0.36 },
    { dx: 0, dy: 0.05, r: 0.36 },
    { dx: 0.78, dy: 0.05, r: 0.36 },
  ],
  ropecoil: [],
  lantern: [{ dx: 0, dy: 0, r: 0.2 }],
  anchor: [{ dx: 0, dy: 0, r: 0.42 }],
  cannon: [
    { dx: -0.25, dy: 0, r: 0.4 },
    { dx: 0.4, dy: 0, r: 0.36 },
  ],
  wreckage: [],
  trader: [{ dx: 0, dy: 0, r: 0.45 }],
  keeper: [{ dx: 0, dy: 0, r: 0.38 }],
  helm: [
    { dx: -0.4, dy: -0.05, r: 0.5 },
    { dx: 0.4, dy: -0.05, r: 0.5 },
  ],
};

export class DungeonBuilder {
  private readonly d: Dungeon;
  private readonly secrets: (() => void)[] = [];

  constructor(width: number, height: number, seed = 0) {
    this.d = {
      seed,
      width,
      height,
      tiles: new Array<Tile>(width * height).fill(Tile.Void),
      rooms: [],
      props: [],
      lights: [],
      playerSpawns: [],
      enemySpawns: [],
      barriers: [],
      chestSpots: [],
      traps: [],
      things: [],
      puzzles: [],
      forks: [],
      notes: [],
      exit: null,
      veiled: null,
      secretRooms: [],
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

  /** A named room: it announces itself, holds enemies and can be cleared. Without an outline it fills its rectangle. */
  room(name: string, x0: number, y0: number, x1: number, y1: number, floor = Tile.Flagstone, shape?: Outline, more: Pick<Room, 'role' | 'mod' | 'depth'> = {}): number {
    const id = this.d.rooms.length;
    this.d.rooms.push({ id, name, x0, y0, x1, y1, ...more } satisfies Room);
    if (!shape) this.fill(x0, y0, x1, y1, floor);
    else for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (shape.floor[(y - y0) * shape.w + x - x0]) this.fill(x, y, x, y, floor);
    return id;
  }

  tile(x: number, y: number): Tile {
    return x < 0 || y < 0 || x >= this.d.width || y >= this.d.height ? Tile.Void : this.d.tiles[y * this.d.width + x];
  }

  /** Floods one tile of floor. */
  wet(x: number, y: number): void {
    if (isFloorTile(this.tile(x, y))) this.d.tiles[y * this.d.width + x] = Tile.Water;
  }

  /** Floor with no name: corridors, doorways, alcoves. */
  carve(x0: number, y0: number, x1: number, y1: number, floor = Tile.Flagstone): void {
    this.fill(x0, y0, x1, y1, floor);
  }

  /** Floods whatever floor lies inside the rectangle. */
  water(x0: number, y0: number, x1: number, y1: number): void {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (isFloorTile(this.d.tiles[y * this.d.width + x])) this.d.tiles[y * this.d.width + x] = Tile.Water;
      }
    }
  }

  barrier(kind: Barrier['kind'], x0: number, y0: number, x1: number, y1: number, roomId?: number): void {
    this.d.barriers.push({ id: this.d.barriers.length, kind, x0, y0, x1, y1, roomId });
  }

  chest(x: number, y: number, roomId: number, use: ChestSpot['use'] = 'any'): void {
    this.d.chestSpots.push({ x, y, roomId, use });
  }

  note(id: NoteId, x: number, y: number): void {
    this.d.notes.push({ id, x, y });
  }

  spikes(x0: number, y0: number, x1: number, y1: number, phase = 0, period = 3.2): void {
    this.d.traps.push({ id: this.d.traps.length, kind: 'spikes', x0, y0, x1, y1, period, phase });
  }

  /** A blade swinging east and west along the line at y. */
  blade(x0: number, x1: number, y: number, phase = 0, period = 2.6): void {
    this.d.traps.push({ id: this.d.traps.length, kind: 'blade', x0, y0: y, x1, y1: y, period, phase });
  }

  thing(kind: ThingKind, x: number, y: number, roomId: number, mark = 0): void {
    this.d.things.push({ kind, x, y, roomId, mark });
  }

  puzzle(kind: PuzzleKind, roomId: number, x: number, y: number, more: Partial<PuzzleParams> & Pick<PuzzleSpot, 'ways'> = {}): number {
    const id = this.d.puzzles.length;
    this.d.puzzles.push({ id, roomId, kind, x, y, seconds: 0, order: [], grid: null, links: [], path: [], reach: 0, pace: 0, ...more });
    return id;
  }

  /** The number of the puzzle of this kind, or -1. */
  puzzleOf(kind: PuzzleKind): number {
    return this.d.puzzles.findIndex((p) => p.kind === kind);
  }

  /** Puts pieces of a puzzle about in other rooms: each difficulty takes as many of them as it asks for. */
  strew(puzzle: number, things: readonly ThingSpot[]): void {
    for (const way of this.d.puzzles[puzzle].ways ?? []) way.things.push(...things.slice(0, way.params.order![0]));
  }

  /** Two rooms with bars at their doors, only one of which can be had. */
  fork(a: number, b: number): void {
    this.d.forks.push([a, b]);
  }

  exit(x: number, y: number): void {
    this.d.exit = { x, y };
  }

  /** Something dug only after the rest: the map is drawn without it until its wall comes down. */
  secret(dig: () => void): void {
    this.secrets.push(dig);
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
    if (kind === 'lantern') this.d.lights.push({ x: x + 0.28, y: y + 0.12, h: 1, kind: 'lantern' });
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

  enemy(type: EnemyTypeId, x: number, y: number, roomId: number, facing = Math.PI / 2, more: Pick<EnemySpawn, 'beat' | 'wave' | 'elite'> = {}): void {
    this.d.enemySpawns.push({ type, x, y, roomId, facing, ...more });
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
    if (this.secrets.length) {
      const before = [...this.d.tiles];
      const known = this.d.rooms.length;
      for (const dig of this.secrets) dig();
      this.wallIn(before);
      this.d.veiled = before;
      this.d.secretRooms = this.d.rooms.slice(known).map((r) => r.id);
    }
    this.wallIn(this.d.tiles);
    this.snug();
    return this.d;
  }

  /** Rock within two tiles of a floor becomes wall. Everything further off stays dark. */
  private wallIn(tiles: Tile[]): void {
    const { width, height } = this.d;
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
  }
}
