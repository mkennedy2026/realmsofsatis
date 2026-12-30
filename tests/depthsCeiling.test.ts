import { expect, it } from 'vitest';
import { Box3, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { BEAM_LOW, CEILING_HIGH, CEILING_LOW, DungeonCeiling } from '../src/client/camera/ceiling';
import { CameraClearance } from '../src/client/camera/clearance';
import { CollisionMap } from '../src/sim/collision';
import { buildDongsDepths } from '../src/sim/dungeon/dongs';
import { isFloor, Tile, tileAt } from '../src/sim/dungeon/types';

const d = buildDongsDepths(105);
const material = new MeshBasicMaterial({ side: 2 });
const timber = new MeshBasicMaterial();
const roof = new DungeonCeiling(d, material, timber);
roof.group.updateMatrixWorld(true);
const meshes = roof.group.children as Mesh[];
const hit = (from: Vector3, dir: Vector3) => new Raycaster(from, dir.normalize()).intersectObjects(meshes, false)[0];
const spawn = d.playerSpawns[0];

it('raises the rock 1.25 m over its original range and lowers the timber with it', () => {
  expect(CEILING_LOW).toBeCloseTo(3.85 + 1.25);
  expect(CEILING_HIGH).toBeCloseTo(4.55 + 1.25);
  expect(BEAM_LOW).toBeCloseTo(4.8);
});

it('roofs every walkable tile, above head height', () => {
  let open = 0;
  for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) {
    if (!isFloor(d, x, y) || (x + y * 7) % 11) continue;
    open++;
    const up = hit(new Vector3(x + 0.51, 1.5, y + 0.49), new Vector3(0, 1, 0));
    expect(up, `${x},${y}`).toBeDefined();
    expect(up.point.y).toBeGreaterThanOrEqual(CEILING_LOW - 0.5);
  }
  expect(open).toBeGreaterThan(20);
});

it('closes the gap between the wall tops and the roof', () => {
  let x = Math.floor(spawn.x);
  const y = Math.floor(spawn.y);
  while (tileAt(d, x, y) !== Tile.Wall) x++;
  const across = hit(new Vector3(spawn.x, 3.1, y + 0.5), new Vector3(1, 0, 0));
  expect(across).toBeDefined();
  expect(across.point.x).toBeLessThan(x + 1);
});

it('keeps the camera under the roof and inside the rock walls', () => {
  const clear = new CameraClearance(d);
  const solids = clear.near(new CollisionMap(d), new Vector3(spawn.x, 1.47, spawn.y), 14); // wide enough to take in the camp's wall
  const inside = (p: Vector3) => solids.some((b: Box3) => b.containsPoint(p));
  expect(inside(new Vector3(spawn.x, CEILING_LOW + 0.2, spawn.y))).toBe(true);
  expect(inside(new Vector3(spawn.x, 4.6, spawn.y))).toBe(false);
  let x = Math.floor(spawn.x);
  while (tileAt(d, x, Math.floor(spawn.y)) !== Tile.Wall) x++;
  expect(inside(new Vector3(x + 0.5, 3, Math.floor(spawn.y) + 0.5))).toBe(true);
});

it('props the roof with an occasional timber beam, clear of the camera', () => {
  const wood = meshes.filter((m) => m.material === timber);
  expect(wood.length).toBeGreaterThan(0);
  let lengths = 0;
  for (const m of wood) {
    m.geometry.computeBoundingBox();
    expect([BEAM_LOW, BEAM_LOW * 7 / 6].some(y => Math.abs(y - m.geometry.boundingBox!.min.y) < 1e-5)).toBe(true);
    const positions = m.geometry.getAttribute('position');
    expect(positions.getY(0)).toBeGreaterThanOrEqual(BEAM_LOW - 1e-6);
    expect(m.geometry.getAttribute('color').count).toBe(positions.count);
    lengths += positions.count / 108; // beam and two wedges
  }
  let floors = 0;
  for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) if (isFloor(d, x, y)) floors++;
  expect(lengths).toBeGreaterThan(20);
  expect(lengths).toBeLessThan(floors / 10);
});

it('raises the throne room alone, with raised beams and a sealed join over its gate', () => {
  const hall = d.rooms.find(r => r.role === 'hall')!;
  const gate = d.barriers.find(b => b.kind === 'gate')!;
  const center = (hall.x0 + hall.x1 + 1) / 2;
  const inside = hit(new Vector3(center, 4.81, hall.y0 + 3.37), new Vector3(0, 1, 0))!;
  expect(inside.point.y).toBeGreaterThanOrEqual(BEAM_LOW * 7 / 6 - 1e-6);
  expect(inside.point.y).toBeLessThanOrEqual(CEILING_HIGH * 7 / 6);
  expect(meshes.filter(m => m.material === timber).some(m => m.geometry.boundingBox!.min.y > 5.5)).toBe(true);
  const join = hit(new Vector3((gate.x0 + gate.x1 + 1) / 2, 5.87, hall.y1 + 0.25), new Vector3(0, 0, 1));
  expect(join?.point.z).toBeCloseTo(hall.y1 + 1);
  const model = new CameraClearance(d);
  const map = new CollisionMap(d);
  const pivot = new Vector3(center, 1.47, hall.y1 - 1.5);
  const blocks = model.near(map, pivot, 8);
  expect(blocks.some(b => b.containsPoint(new Vector3(pivot.x, 5.4, pivot.z)))).toBe(false);
  expect(blocks.some(b => b.containsPoint(new Vector3(pivot.x, 5.65, pivot.z)))).toBe(true);
  expect(blocks.some(b => b.containsPoint(new Vector3((gate.x0 + gate.x1 + 1) / 2, 5, hall.y1 + 1.5)))).toBe(true);
});
