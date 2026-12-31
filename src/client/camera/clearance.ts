import { Box3, Matrix4, Vector3, type BufferAttribute } from 'three';
import type { CollisionMap } from '../../sim/collision';
import { type Barrier, type Dungeon, Tile, inSecret, isFloor, tileAt } from '../../sim/dungeon/types';
import { forge } from '../world/depthsForge';
import { heightOf, WALL_TOP } from '../world/field';
import { hash } from '../world/level';
import { CAMERA_CLEARANCE } from './shoulder';
import { BEAM_LOW, CEILING_HIGH, THRONE_ROOF_SCALE, throneRoomOf } from './ceiling';

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
  new Box3(new Vector3(x0, y0, z0), new Vector3(x1, y1, z1));
let basalt: BufferAttribute | undefined;

function basaltBounds(x: number, z: number, yaw: number, w: number, h: number, d: number): Box3 {
  if (!basalt) basalt = forge('basalt').getAttribute('position') as BufferAttribute;
  const transform = new Matrix4().makeRotationY(yaw).scale(new Vector3(w, h, d)).setPosition(x, 0, z);
  const bounds = new Box3(), point = new Vector3();
  for (let i = 0; i < basalt.count; i++) bounds.expandByPoint(point.fromBufferAttribute(basalt, i).applyMatrix4(transform));
  return bounds;
}

/** Camera-only proxies. The collision map and the authored environment are never changed. */
export class CameraClearance {
  private readonly walls = new Map<number, Box3[]>();
  private readonly doors = new Map<number, Barrier>();
  private readonly fixtures: Box3[] = [];
  private readonly hall: ReturnType<typeof throneRoomOf>;

  constructor(readonly visible: Dungeon) {
    this.hall = throneRoomOf(visible);
    const { width, props, barriers, tiles, veiled } = visible;
    for (const b of barriers) {
      for (let z = b.y0; z <= b.y1; z++) for (let x = b.x0; x <= b.x1; x++) this.doors.set(z * width + x, b);
    }
    for (const p of props) {
      // Dongs Depths replaces these solid props with forged pillars and its
      // tall-backed throne. Low crates, chests and scree are not pillars.
      if (p.kind !== 'pillar' && p.kind !== 'throne' && !(visible.realm !== 'depths' && p.kind === 'mast')) continue;
      if (!isFloor(visible, Math.floor(p.x), Math.floor(p.y)) || (tiles === veiled && inSecret(visible, p.x, p.y))) continue;
      for (const s of p.solids) {
        const x = p.x + s.dx, z = p.y + s.dy;
        const span = s.r + 0.08;
        const top = p.kind === 'mast' ? 2.06 : p.kind === 'throne' ? 3.7 : visible.realm === 'depths' ? 2.68 : CEILING_HIGH;
        this.fixtures.push(box(x - span, 0, z - span, x + span, top, z + span));
      }
    }
  }

  private wall(x: number, z: number, key: number, door: Barrier | undefined): Box3[] {
    const cached = this.walls.get(key);
    if (cached) return cached;
    const d = this.visible, h = heightOf(d, x, z);
    // The rock face above the wall runs all the way to the roof.
    const hall = this.hall;
    const raised = hall && x >= hall.x0 - 1 && x <= hall.x1 + 1 && z >= hall.y0 - 1 && z <= hall.y1 + 1;
    // The arcade piers project all the way down to the paving.
    const pad = d.realm === 'depths' ? 0.05 : 0.22;
    const bounds = [box(x - pad, 0, z - pad, x + 1 + pad, CEILING_HIGH * (raised ? THRONE_ROOF_SCALE : 1), z + 1 + pad)];
    if (door?.kind !== 'cracked' && d.realm === 'depths') {
      // Match the primary and secondary basalt transforms in Depths.build.
      // Nominal wall heights alone miss the tilted rock nose above the coping.
      const n = hash(x, z, d.seed), k = hash(x, z, 51);
      const tall = h * (0.94 + 0.45 * k);
      bounds.push(basaltBounds(x + 0.4 + 0.2 * n, z + 0.5, n * 6, 0.87 + k * 0.53, tall, 0.94 + n * 0.34));
      if (isFloor(d, x, z + 1) && n > 0.28) bounds.push(basaltBounds(x + 0.24, z + 0.88, k * 6, 0.54, tall * (0.64 + n * 0.46), 0.49));
    }
    this.walls.set(key, bounds);
    return bounds;
  }

  near(map: CollisionMap, pivot: Vector3, distance: number): Box3[] {
    const d = this.visible;
    // Include neighbours whose art can extend into the sweep from their tile.
    const reach = distance + CAMERA_CLEARANCE + 1.25;
    const x0 = Math.floor(pivot.x - reach), x1 = Math.floor(pivot.x + reach);
    const z0 = Math.floor(pivot.z - reach), z1 = Math.floor(pivot.z + reach);
    // Conservatively duck the timbers, even in gaps between individual beams.
    const bounds = [box(x0, -distance - 1, z0, x1 + 1, 0, z1 + 1)];
    const roof = (a: number, b: number, c: number, e: number, scale = 1): void => {
      if (a < c && b < e) bounds.push(box(a, BEAM_LOW * scale, b, c, CEILING_HIGH * scale + distance, e));
    };
    const hall = this.hall;
    const hx0 = Math.max(x0, hall?.x0 ?? Infinity), hx1 = Math.min(x1 + 1, (hall?.x1 ?? -Infinity) + 1);
    const hz0 = Math.max(z0, hall?.y0 ?? Infinity), hz1 = Math.min(z1 + 1, (hall?.y1 ?? -Infinity) + 1);
    if (hx0 < hx1 && hz0 < hz1) {
      roof(x0, z0, x1 + 1, hz0);
      roof(x0, hz1, x1 + 1, z1 + 1);
      roof(x0, hz0, hx0, hz1);
      roof(hx1, hz0, x1 + 1, hz1);
      roof(hx0, hz0, hx1, hz1, THRONE_ROOF_SCALE);
    } else roof(x0, z0, x1 + 1, z1 + 1);
    for (let z = Math.max(z0, 0); z <= Math.min(z1, d.height - 1); z++) {
      for (let x = Math.max(x0, 0); x <= Math.min(x1, d.width - 1); x++) {
        const key = z * d.width + x;
        const door = this.doors.get(key);
        const closed = !map.isOpen(x, z);
        if (tileAt(d, x, z) === Tile.Wall) {
          if (door?.kind !== 'cracked' || closed) bounds.push(...this.wall(x, z, key, door));
        } else if (door && closed) {
          // Centre the physical slab where Fixtures hangs it. The collision
          // map decides per-door whether gates, encounter bars or cracks block.
          const across = door.kind !== 'bars' || door.x1 > door.x0;
          const middle = door.kind === 'gate' ? 0.62 : 0.5;
          bounds.push(across ? box(x, 0, z + middle - 0.2, x + 1, WALL_TOP, z + middle + 0.2)
            : box(x + 0.3, 0, z, x + 0.7, WALL_TOP, z + 1));
        }
      }
    }
    for (const b of this.fixtures) {
      if (b.min.x <= x1 + 1 && b.max.x >= x0 && b.min.z <= z1 + 1 && b.max.z >= z0) bounds.push(b);
    }
    return bounds;
  }
}