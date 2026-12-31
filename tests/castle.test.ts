import { expect, it } from 'vitest';
import { Mesh, Raycaster, Texture, Vector3 } from 'three';
import { buildDutchesDungeon } from '../src/sim/dungeon/dutches';
import { Castle } from '../src/client/world/castle';
import { isFloor } from '../src/sim/dungeon/types';
import { CollisionMap } from '../src/sim/collision';
import { CameraClearance } from '../src/client/camera/clearance';
import { BEAM_LOW, THRONE_ROOF_SCALE, throneRoomOf, inThroneRoof } from '../src/client/camera/ceiling';

const d = buildDutchesDungeon(7);
it('raises the camera limit only under the Captain’s vault', () => {
  const hall = d.rooms.find(r => r.role === 'hall')!;
  expect(throneRoomOf(d)).toBe(hall);
  const c = new CameraClearance(d), map = new CollisionMap(d);
  const roofs = c.near(map, new Vector3(hall.x0 + 1, 1.47, hall.y0 + 1), 5).filter(b => b.min.y > 4);
  expect(new Set(roofs.map(b => b.min.y))).toEqual(new Set([BEAM_LOW, BEAM_LOW * THRONE_ROOF_SCALE]));
});

it('keeps the vault closed over every floor tile and the candles above the camera envelope', () => {
  const map = new Texture();
  const roof = new Castle(d, { map, normalMap: map, detail: map }, map);
  const hall = throneRoomOf(d)!;
  const ray = new Raycaster();
  const stone = roof.group.children.filter(o => o instanceof Mesh && o.name === 'vault');
  for (let z = 0; z < d.height; z++) for (let x = 0; x < d.width; x++) {
    if (!isFloor(d, x, z)) continue;
    ray.set(new Vector3(x + 0.42, 4.7, z + 0.52), new Vector3(0, 1, 0));
    const h = ray.intersectObjects(stone)[0].point.y / (inThroneRoof(hall, x, z) ? THRONE_ROOF_SCALE : 1);
    expect(h).toBeGreaterThanOrEqual(BEAM_LOW - 0.001);
    expect(h).toBeLessThanOrEqual(5.801);
  }
  expect(roof.candles.length).toBeGreaterThan(0);
  expect(roof.candles.every(f => f.y > BEAM_LOW)).toBe(true);
  expect(roof.candles.some(f => f.y > BEAM_LOW * THRONE_ROOF_SCALE)).toBe(true);
  roof.dispose();
});

it('carries the gate court masonry and arcade feet down to the paving', () => {
  const map = new Texture();
  const castle = new Castle(d, { map, normalMap: map, detail: map }, map);
  const stone = castle.group.children.filter(o => o.name === 'vault');
  const { x0, y0 } = d.rooms[0];
  const face = (offset: number, height: number) => new Raycaster(
    new Vector3(x0 + 1, height, y0 + offset), new Vector3(-1, 0, 0), 0, 1.01,
  ).intersectObjects(stone)[0]?.point.x;
  for (const h of [0.03, 1.6, 2.2, 3]) expect(face(1.5, h)).toBeCloseTo(x0);
  for (const h of [0.03, 1.6, 2.2]) expect(face(0.23, h)).toBeGreaterThan(x0 + 0.1);
  // The sconce plate starts 5 cm proud of the original tile edge.
  const torch = d.lights.find(l => l.kind === 'torch' && Math.floor(l.y) === y0 && l.x >= x0 && l.x <= d.rooms[0].x1)!;
  const mount = new Raycaster(new Vector3(torch.x, 1.22, y0 + 1), new Vector3(0, 0, -1));
  expect(mount.intersectObjects(stone)[0].point.z).toBeGreaterThanOrEqual(y0 + 0.05);
  castle.dispose();
});

it('does not swing through the shaft above a pillar or through a projecting arch', () => {
  const p = d.props.find(p => p.kind === 'pillar')!;
  const c = new CameraClearance(d), map = new CollisionMap(d);
  const pivot = new Vector3(p.x, 3.4, p.y);
  expect(c.near(map, pivot, 3).some(b => b.containsPoint(pivot))).toBe(true);
  const court = d.rooms[0];
  pivot.set(court.x0 + 0.18, 3.2, court.y0 + 2);
  expect(c.near(map, pivot, 3).some(b => b.containsPoint(pivot))).toBe(true);
});