import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { followCamera } from '../src/client/camera/shoulder';
import { CameraClearance } from '../src/client/camera/clearance';
import { CollisionMap } from '../src/sim/collision';
import { buildDongsDepths } from '../src/sim/dungeon/dongs';
import { isFloor, Tile, tileAt } from '../src/sim/dungeon/types';
import { heightOf, WALL_TOP } from '../src/client/world/field';

const d = buildDongsDepths(105);

it('clears the art projecting past a real dungeon wall edge', () => {
  const map = new CollisionMap(d);
  const clearance = new CameraClearance(d);
  // At least one of the seeded full-height basalt caps protrudes into this dungeon's walkable space.
  const found = d.tiles.some((tile, i) => {
    if (tile !== Tile.Wall) return false;
    const x = i % d.width, y = Math.floor(i / d.width);
    if (heightOf(d, x, y) !== WALL_TOP || !isFloor(d, x, y + 1)) return false;
    const pivot = new Vector3(x + 0.5, 1.47, y + 2.15);
    const solids = clearance.near(map, pivot, 3.5);
    return solids.some(b => b.min.y < pivot.y && b.max.y > pivot.y && b.min.z < y + 1 && b.max.z > y + 1.1 &&
      b.min.x < x + 0.5 && b.max.x > x + 0.5) &&
      followCamera(pivot, Math.PI, 0, 3.5, solids).position.z > y + 1.36;
  });
  expect(found).toBe(true);
});

it('drops clearance for real gate tiles when the authoritative collision map opens them', () => {
  const gate = d.barriers.find(b => b.kind === 'gate')!;
  const x = Math.floor((gate.x0 + gate.x1) / 2), y = gate.y1;
  const map = new CollisionMap(d);
  const clearance = new CameraClearance(d);
  const pivot = new Vector3(x + 0.5, 1.47, y + 0.62);
  expect(isFloor(d, x, y)).toBe(true);
  map.setOpenings([y * d.width + x], []);
  expect(clearance.near(map, pivot, 3.5).some(b => b.containsPoint(pivot))).toBe(true);
  map.setOpenings([], []);
  expect(clearance.near(map, pivot, 3.5).some(b => b.containsPoint(pivot))).toBe(false);
});

it('stops at the actual floor and at the rock roof', () => {
  const { x, y: z } = d.playerSpawns[0];
  const pivot = new Vector3(x, 1.47, z);
  expect(tileAt(d, Math.floor(x), Math.floor(z))).not.toBe(Tile.Wall);
  const solids = new CameraClearance(d).near(new CollisionMap(d), pivot, 5.5);
  expect(followCamera(pivot, 0, 1.12, 5.5, solids).position.y).toBeGreaterThanOrEqual(0.26);
  expect(solids[1].min.y).toBeCloseTo(4.8);
  expect(followCamera(pivot, 0, -1.12, 5.5, solids).position.y).toBeLessThan(4.8);
});

it('uses the visible dungeon tiles, including stone veiling secret passages', () => {
  const i = d.tiles.findIndex((t, i) => t !== Tile.Wall && d.veiled?.[i] === Tile.Wall);
  const x = i % d.width, y = Math.floor(i / d.width);
  const map = new CollisionMap(d);
  const pivot = new Vector3(x + 0.5, 0.2, y + 0.5);
  expect(isFloor(d, x, y)).toBe(true);
  const covers = (solids: ReturnType<CameraClearance['near']>) => solids.some(b => b.containsPoint(pivot));
  expect(covers(new CameraClearance({ ...d, tiles: d.veiled! }).near(map, pivot, 3.5))).toBe(true);
  expect(covers(new CameraClearance(d).near(map, pivot, 3.5))).toBe(false);
});
