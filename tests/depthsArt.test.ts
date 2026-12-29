import * as THREE from 'three';
import { expect, it } from 'vitest';
import { type Kit, Level } from '../src/client/world/level';
import { DungeonBuilder } from '../src/sim/dungeon/builder';
import { buildDongsDepths } from '../src/sim/dungeon/dongs';
import { Tile } from '../src/sim/dungeon/types';

// No image loaders or WebGL required to assemble the real Level scene graph.
function kit(): Kit {
  const skin = { map: new THREE.Texture(), normalMap: new THREE.Texture(), detail: new THREE.Texture() };
  const material = new THREE.MeshStandardMaterial();
  const model = { parts: {}, meta: { proud: 0 }, geometry: () => new THREE.BoxGeometry() };
  return {
    walls: model, sheets: { hall: model, ship: model, wild: model, relics: model },
    stuff: { walls: material, hall: material, ship: material, wild: material, relics: material },
    floors: { flagstone: skin, planks: skin, earth: skin, cap: skin },
    dyed: () => Object.assign(new THREE.MeshStandardMaterial(), { thin: { value: 0 } }),
  };
}

const view = { x0: 0, y0: 0, x1: 26, y1: 26 };
function parts(level: Level) {
  const meshes: THREE.InstancedMesh[] = [];
  level.group.traverseVisible(o => { if (o instanceof THREE.InstancedMesh) meshes.push(o); });
  return meshes.map(m => m.geometry.name);
}

it('builds the mine only in the Depths, with instanced basalt and winding gear culled outside the view', () => {
  const b = new DungeonBuilder(28, 24);
  b.room('Mine', 5, 6, 21, 18, Tile.Earth);
  const d = b.build();
  const assets = kit();
  const mine = new Level({ ...d, realm: 'depths' }, assets);
  mine.update(view);
  expect(parts(mine)).toEqual(expect.arrayContaining(['basalt', 'pithead', 'track']));
  // Both the animated windlass and its stationary supports must reach the GPU in the same batch.
  const head = mine.group.getObjectByProperty('isInstancedMesh', true);
  expect(head).toBeDefined();
  let rotating = 0, fixed = 0;
  mine.group.traverseVisible(o => {
    if (!(o instanceof THREE.InstancedMesh) || o.geometry.name !== 'pithead') return;
    const finish = o.geometry.getAttribute('finish');
    for (let i = 0; i < finish.count; i++) if (finish.getZ(i) < 0) rotating++; else fixed++;
  });
  expect(Math.min(rotating, fixed)).toBeGreaterThan(0);
  expect(mine.lamps.some(l => l.colour[0] > l.colour[2])).toBe(true);
  mine.update({ x0: 48, y0: 48, x1: 64, y1: 64 });
  expect(parts(mine)).toEqual([]);
  mine.dispose();
  const keep = new Level(d, assets);
  keep.update(view);
  expect(parts(keep)).not.toContain('basalt');
  expect(keep.lamps).toEqual([]);
  keep.dispose();
});
it('leaves the arch off a doorway that has a spike trap behind it, so the tines are not hidden', () => {
  const b = new DungeonBuilder(28, 24);
  b.room('Mine', 5, 10, 21, 18, Tile.Earth);
  b.carve(10, 4, 12, 9, Tile.Earth);
  const d = { ...b.build(), realm: 'depths' as const };
  const arches = (traps: typeof d.traps) => {
    const level = new Level({ ...d, traps }, kit());
    level.update(view);
    const found = parts(level).includes('arch');
    level.dispose();
    return found;
  };
  expect(arches([])).toBe(true);
  expect(arches([{ kind: 'spikes', id: 0, x0: 10, y0: 6, x1: 12, y1: 7, period: 4, phase: 0 }])).toBe(false);
});
it('hangs chains only on full walls and lays the loose shackles flat at the litter spot', () => {
  const b = new DungeonBuilder(28, 24);
  b.room('Mine', 5, 6, 21, 18, Tile.Earth);
  b.hang('chains', 8, 5);
  b.prop('chains', 14.35, 12.67);
  const assets = kit();
  // Local bounds of hall/chains0 before standing it upright.
  const chains = new THREE.BoxGeometry(0.58, 0.144, 1.047).translate(0, -0.072, 1.0815);
  assets.sheets.hall.geometry = name => name === 'chains0' ? chains : new THREE.BoxGeometry();
  const level = new Level({ ...b.build(), realm: 'depths' }, assets);
  level.update(view);
  const boxes: THREE.Box3[] = [];
  level.group.traverseVisible(o => {
    if (!(o instanceof THREE.InstancedMesh) || o.geometry !== chains) return;
    for (let i = 0; i < o.count; i++) {
      const at = new THREE.Matrix4();
      o.getMatrixAt(i, at);
      boxes.push(new THREE.Box3().setFromBufferAttribute(chains.getAttribute('position') as THREE.BufferAttribute).applyMatrix4(at));
    }
  });
  expect(boxes).toHaveLength(2);
  const [wall, floor] = boxes.sort((a, b) => a.min.x - b.min.x);
  expect(wall.max.y).toBeCloseTo(1.605);
  expect(wall.min.z).toBeCloseTo(6.06);
  expect(floor.min.y).toBeCloseTo(0, 1);
  expect(floor.max.y).toBeLessThan(0.1);
  expect(floor.getCenter(new THREE.Vector3()).z).toBeCloseTo(12.67, 1);
  level.dispose();
});

it('keeps crystal outcrops and their blue light veiled until revealed, even after rebuilding', () => {
  const b = new DungeonBuilder(28, 24);
  b.secret(() => {
    b.room('Crystal Grotto', 5, 6, 21, 18, Tile.Earth, undefined, { depth: 0.75 });
    b.prop('rock', 12, 10);
  });
  const level = new Level({ ...b.build(), realm: 'depths' }, kit());
  const blue = () => level.lamps.filter(l => l.colour[2] > l.colour[0]);
  for (const open of [false, true, false, true]) {
    level.reveal(open);
    level.update(view);
    expect(parts(level).includes('geode')).toBe(open);
    expect(blue().length > 0).toBe(open);
    expect(parts(level)).not.toContain('pithead');
  }
  level.dispose();
});
it('replaces the hall throne with a bronze crown, furnace arches and hot spill light', () => {
  const b = new DungeonBuilder(28, 24);
  b.room('Hall', 5, 6, 21, 18, Tile.Flagstone, undefined, { role: 'hall', depth: 1 });
  b.prop('throne', 13.5, 7.4);
  const level = new Level({ ...b.build(), realm: 'depths' }, kit());
  level.update(view);
  expect(parts(level)).toEqual(expect.arrayContaining(['throne', 'furnace']));
  expect(parts(level)).not.toContain('pithead');
  expect(level.lamps.some(l => l.colour[0] > l.colour[2] * 10)).toBe(true);
  expect(level.blocks().some(b => b.x === 13.5 && b.y === 7.4)).toBe(true);
  level.dispose();
});
it('runs molten currents below the void only and releases both animated effects with the level', () => {
  const b = new DungeonBuilder(33, 30);
  b.room('Hall', 7, 8, 24, 21, Tile.Flagstone, undefined, { role: 'hall' });
  b.wet(11, 10);
  const d = b.build();
  const level = new Level({ ...d, realm: 'depths' }, kit());
  level.update(view);
  const lava = level.group.getObjectByName('lava') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  const sparks = level.group.getObjectByName('embers') as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  expect(lava).toBeInstanceOf(THREE.Mesh);
  expect(sparks).toBeInstanceOf(THREE.Points);
  expect(sparks.geometry.getAttribute('position').count).toBeGreaterThan(0);
  expect(lava.material.uniforms.clock).toBe(sparks.material.uniforms.clock);
  const p = lava.geometry.getAttribute('position');
  const indices = lava.geometry.getIndex()!;
  expect(indices.count).toBeGreaterThan(0);
  for (let i = 0; i < indices.count; i += 3) {
    const ids = [i, i + 1, i + 2].map(n => indices.getX(n));
    const tx = Math.floor(ids.reduce((sum, j) => sum + p.getX(j), 0) / 3);
    const ty = Math.floor(ids.reduce((sum, j) => sum + p.getZ(j), 0) / 3);
    expect(d.tiles[ty * d.width + tx]).toBe(Tile.Void);
    expect(p.getY(ids[0])).toBeLessThan(0);
  }
  let disposed = 0;
  for (const m of [lava, sparks]) {
    m.material.addEventListener('dispose', () => disposed++);
    m.geometry.addEventListener('dispose', () => disposed++);
  }
  level.dispose();
  expect(disposed).toBe(4);
});
it('dresses the generated campaign layout from camp to hall without adding collision or changing the map', () => {
  const d = buildDongsDepths(1);
  const original = JSON.stringify(d);
  const level = new Level(d, kit());
  const camp = d.playerSpawns[0];
  level.update({ x0: camp.x - 12, y0: camp.y - 11, x1: camp.x + 12, y1: camp.y + 7 });
  expect(parts(level)).toContain('arch');
  level.update({ x0: 0, y0: 0, x1: d.width, y1: d.height });
  expect(parts(level)).toEqual(expect.arrayContaining(['pithead', 'trestle', 'geode', 'furnace', 'obelisk', 'throne', 'seal']));
  expect(parts(level).filter(Boolean).length).toBeLessThanOrEqual(14);
  expect(JSON.stringify(d)).toBe(original);
  level.dispose();
});
it('carries the room palette into the ground mesh without tinting the shared keep textures', () => {
  const b = new DungeonBuilder(52, 24);
  b.room('Workings', 4, 5, 19, 18, Tile.Earth);
  b.room('Deep', 29, 5, 45, 18, Tile.Earth, undefined, { depth: 0.9 });
  const assets = kit(), d = b.build();
  const ground = (level: Level, x: number) => {
    const mesh = level.group.getObjectByName('earth') as THREE.Mesh;
    const p = mesh.geometry.getAttribute('position'), c = mesh.geometry.getAttribute('color');
    for (let i = 0; i < p.count; i++) if (p.getX(i) === x && p.getZ(i) === 11) return c.getX(i) - c.getZ(i);
    throw new Error('missing floor');
  };
  const level = new Level({ ...d, realm: 'depths' }, assets);
  expect(ground(level, 12)).toBeGreaterThan(0);
  expect(ground(level, 35)).toBeLessThan(0);
  level.dispose();
  const keep = new Level(d, assets);
  expect(ground(keep, 35)).toBe(0);
  keep.dispose();
});
it('extends the visible cliff down into atmospheric ledges, never placing them on playable tiles', () => {
  const b = new DungeonBuilder(32, 32);
  b.room('Camp', 9, 10, 23, 21, Tile.Earth);
  const d = b.build();
  const level = new Level({ ...d, realm: 'depths' }, kit());
  level.update(view);
  expect(level.group.getObjectByName('abyss')).toBeInstanceOf(THREE.Mesh);
  const ledges: number[] = [];
  level.group.traverseVisible(o => {
    if (!(o instanceof THREE.InstancedMesh) || o.geometry.name !== 'ledge') return;
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, matrix);
      const p = new THREE.Vector3().setFromMatrixPosition(matrix);
      expect(d.tiles[Math.floor(p.z) * d.width + Math.floor(p.x)]).toBe(Tile.Void);
      ledges.push(p.y);
    }
  });
  expect(ledges.length).toBeGreaterThan(10);
  expect(Math.min(...ledges)).toBeLessThan(-1.5);
  level.dispose();
});
it('composes a landmark and separate scree and contact layers in the seeded deep rooms', () => {
  const d = buildDongsDepths(42);
  const level = new Level(d, kit());
  for (const [name, landmark] of [['The Crystal Grotto', 'heart'], ['The Smelting Floor', 'crucible']]) {
    const r = d.rooms.find(room => room.name === name)!;
    level.update(r);
    expect(parts(level)).toEqual(expect.arrayContaining([landmark, 'scree']));
  }
  const contact = level.group.getObjectByName('contact') as THREE.Mesh;
  expect(contact).toBeInstanceOf(THREE.Mesh);
  expect(contact.geometry.getAttribute('position').count).toBeGreaterThan(0);
  level.dispose();
});