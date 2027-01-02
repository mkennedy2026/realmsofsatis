import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { Fixtures } from '../src/client/world/fixtures';
import type { Kit } from '../src/client/world/level';
import { Marks } from '../src/client/world/marks';
import { Specks } from '../src/client/world/specks';
import { Pieces } from '../src/client/world/things';
import type { DepthsMachine } from '../src/sim/dungeon/dongs';
import { Tile } from '../src/sim/dungeon/types';
import { Simulation } from '../src/sim/world';
import { arena, ROOM } from './arena';
import { modelFrom } from './casts';

// No WebGL or image loaders. Only the unrelated chalk alphabet needs a canvas.
function rig(machine: Partial<DepthsMachine>, exit?: { x: number; y: number }) {
  const { d } = arena();
  const m: DepthsMachine = { kind: 'orecart', id: 0, roomId: null, axis: 'y', x0: 10, x1: 10, y0: 8, y1: 14,
    period: 7, phase: 0, warn: 1.2, active: 1.8, ...machine };
  const scene = new THREE.Scene();
  const stuff = new THREE.MeshStandardMaterial();
  const name = m.kind === 'crusher' ? 'claw' : m.kind;
  const kit = { machines: { [name]: { model: modelFrom(name), make: () => stuff.clone() } }, sheets: { ship: { geometry: () => new THREE.BoxGeometry() } }, stuff: { ship: stuff, hall: stuff },
    floors: { earth: { map: new THREE.Texture(), normalMap: new THREE.Texture() } } } as unknown as Kit;
  const plan = { ...d, realm: 'depths' as const, machinery: [m], exit: exit ?? null };
  const sim = new Simulation(plan);
  const fixtures = new Fixtures(plan, kit, new Specks(scene), () => stuff);
  scene.add(fixtures.group);
  const warnings: boolean[] = [];
  fixtures.onWarn = (_, on) => warnings.push(on);
  const pen = { beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
  const marks = new Marks(scene);
  vi.unstubAllGlobals();
  const draw = (tick: number, view = ROOM) => {
    sim.state.tick = tick;
    marks.begin(0);
    fixtures.update(sim.state, 0, 0, [], view, marks, marks);
    marks.end();
    scene.updateMatrixWorld();
  };
  const sprites = (scene.children.at(-1) as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry;
  return { draw, fixtures, warnings, sprites, sim, state: sim.state, part: (name: string) => fixtures.group.getObjectByName(name) as THREE.Mesh };
}

it('leaves the king’s slam zone clear until the exit opens, including on a snapshot reset', () => {
  const { draw, fixtures, state } = rig({}, { x: 18, y: 10 });
  const hatchVisible = () => {
    fixtures.reset(state);
    draw(1);
    const pieces: THREE.Object3D[] = [];
    fixtures.group.traverseVisible(o => {
      if (o instanceof THREE.Mesh && o.getWorldPosition(new THREE.Vector3()).x === 18) pieces.push(o);
    });
    return pieces.length;
  };
  expect(hatchVisible()).toBe(0);
  state.exitOpen = true;
  expect(hatchVisible()).toBe(2);
  state.exitOpen = false;
  expect(hatchVisible()).toBe(0);
  fixtures.dispose();
});

it('shows only the dark shadow of falling charges and rocks, above the rails', () => {
  const { state, draw, sprites, fixtures } = rig({});
  state.shells.push(
    { id: 1, x: 10.5, y: 9, r: 1.3, left: 0.85, total: 1.1, body: false, damage: 17 },
    { id: 2, x: 15, y: 11, r: 1.15, left: 1.25, total: 1.45, body: false, damage: 20 },
  );
  draw(270);
  const at = sprites.getAttribute('at'), tint = sprites.getAttribute('tint');
  expect(areas(sprites)).toEqual([]);
  for (const s of state.shells) {
    const i = Array.from({ length: sprites.instanceCount }, (_, i) => i).find(i => at.getX(i) === s.x && at.getZ(i) === s.y)!;
    expect([tint.getX(i), tint.getY(i), tint.getZ(i)]).toEqual([0, 0, 0]);
    expect(at.getY(i)).toBeGreaterThan(0.09);
  }
  fixtures.dispose();
});

it('renders the loaded cart and track at simulation time, warning before departure and parking at alternate buffers', () => {
  const { draw, fixtures, part, warnings } = rig({});
  draw(36);
  const cart = part('orecart');
  expect(cart).toBeInstanceOf(THREE.Mesh);
  expect(part('track')).toBeInstanceOf(THREE.InstancedMesh);
  const at = () => cart.getWorldPosition(new THREE.Vector3());
  expect(at().z).toBeCloseTo(8.5);
  expect(fixtures.lights.length).toBeGreaterThan(0);
  draw(126);
  expect(at().x).toBeCloseTo(10.5);
  const wheels = cart.getObjectsByProperty('name', 'wheel');
  expect(wheels).toHaveLength(4);
  const rotation = wheels[0].rotation.z;
  expect(at().z).toBeCloseTo(11.5);
  draw(180);
  expect(at().z).toBeCloseTo(14.5);
  expect(wheels[0].rotation.z).not.toBeCloseTo(rotation);
  const parked = wheels[0].rotation.z;
  draw(260);
  expect(wheels[0].rotation.z).toBe(parked);
  expect(fixtures.lights).toHaveLength(0);
  expect(warnings).toEqual([true, false, false, false]);
  draw(519);
  expect(at().z).toBeCloseTo(13);
  draw(36, { x0: 60, x1: 80, y0: 60, y1: 80 });
  const visible: string[] = [];
  fixtures.group.traverseVisible(o => visible.push(o.name));
  expect(visible).not.toContain('orecart');
  expect(fixtures.lights).toHaveLength(0);
  let released = 0;
  for (const g of [cart.geometry, part('track').geometry, cart.material as THREE.Material]) g.addEventListener('dispose', () => released++);
  fixtures.dispose();
  expect(released).toBe(3);
});

it.each(['x', 'y'] as const)('the cart blocks at its rendered rim on %s, including both stops and the return journey', axis => {
  const { draw, part, sim, fixtures } = rig(axis === 'x' ? { axis, x1: 16, y1: 8, active: 1.3 } : { axis, active: 1.3 });
  for (const tick of [0, 111, 150, 511, 570, 0]) {
    draw(tick);
    const bounds = new THREE.Box3().setFromObject(part('orecart'));
    const { x, z: y } = bounds.getCenter(new THREE.Vector3());
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const body = { x: x - dx * 2, y: y - dy * 2, radius: 0.34 };
      sim.map.move(body, dx * 4, dy * 4);
      const edge = dx ? (dx > 0 ? bounds.min.x : bounds.max.x) : (dy > 0 ? bounds.min.z : bounds.max.z);
      expect((dx ? body.x : body.y) + (dx || dy) * body.radius).toBeCloseTo(edge, 1);
      expect(sim.map.isFree(body.x, body.y, body.radius)).toBe(true);
    }
    expect(sim.map.isFree(x, y, 0.34)).toBe(false);
    expect(sim.map.isFree(x + (axis === 'y' ? 1 : 0), y + (axis === 'x' ? 1 : 0), 0.34)).toBe(true);
  }
  fixtures.dispose();
});

it.each(['x', 'y'] as const)('both visible jaws stop a body on %s but the retracted centre lane is passable', axis => {
  const { draw, sim, fixtures } = rig({ kind: 'crusher', axis, x1: axis === 'x' ? 11 : 13, y1: axis === 'x' ? 10 : 9,
    period: 4.2, warn: 0.9, active: 0.3 });
  const x = axis === 'x' ? 11 : 12, y = axis === 'x' ? 9.5 : 9;
  for (const tick of [0, 36, 54, 56, 60, 72, 74, 82, 130]) {
    draw(tick);
    const closed = [60, 72, 74].includes(tick);
    const jaws = fixtures.group.getObjectsByProperty('name', 'jaw');
    expect(jaws).toHaveLength(2);
    const chains = fixtures.group.getObjectsByProperty('name', 'chain');
    const frames = fixtures.group.getObjectsByProperty('name', 'frame');
    expect(chains).toHaveLength(2);
    for (const chain of chains) {
      const links = new THREE.Box3().setFromObject(chain);
      for (const ends of [frames, jaws]) expect(ends.some(end => links.intersectsBox(new THREE.Box3().setFromObject(end)))).toBe(true);
    }
    if (tick === 60) {
      // The solid area behind each shut jaw must visibly connect to the end of the slide.
      const rams = fixtures.group.getObjectsByProperty('name', 'ram');
      expect(rams).toHaveLength(2);
      const span = axis === 'x' ? 'z' : 'x';
      const slide = new THREE.Box3().setFromObject(fixtures.group.getObjectByName('slide')!);
      const backs = rams.map(r => new THREE.Box3().setFromObject(r)).sort((a, b) => a.min[span] - b.min[span]);
      expect(backs[0].min[span]).toBeCloseTo(slide.min[span], 1);
      expect(backs[1].max[span]).toBeCloseTo(slide.max[span], 1);
      for (const back of backs) expect(jaws.some(j => back.intersectsBox(new THREE.Box3().setFromObject(j)))).toBe(true);
    }
    for (const jaw of jaws) {
      const pos = jaw.getWorldPosition(new THREE.Vector3());
      expect(sim.map.isFree(pos.x, pos.z, 0.34)).toBe(false);
      const bounds = new THREE.Box3().setFromObject(jaw);
      const body = { x, y, radius: 0.34 };
      if (closed) continue;
      const dx = Math.sign(pos.x - x), dy = Math.sign(pos.z - y);
      sim.map.move(body, dx * 2, dy * 2);
      const tooth = dx ? (dx > 0 ? bounds.min.x : bounds.max.x) : (dy > 0 ? bounds.min.z : bounds.max.z);
      expect((dx ? body.x : body.y) + (dx || dy) * body.radius).toBeCloseTo(tooth, 1);
    }
    const body = { x, y, radius: 0.34 };
    body[axis] -= 2;
    sim.map.move(body, axis === 'x' ? 4 : 0, axis === 'y' ? 4 : 0);
    expect(body[axis]).toBeCloseTo((axis === 'x' ? x : y) + (closed ? -1.34 : 2), 1);
  }
  fixtures.dispose();
});

it('brings the jaws together across the passage exactly on the strike and retracts when safe', () => {
  const { draw, part, fixtures, warnings } = rig({ kind: 'crusher', x1: 13, y1: 9, period: 4.2, warn: 0.9, active: 0.6 });
  draw(8);
  const jaw = part('jaw');
  expect(jaw).toBeInstanceOf(THREE.Mesh);
  const gap = () => Math.abs(jaw.getWorldPosition(new THREE.Vector3()).x - 12);
  expect(gap()).toBeGreaterThan(1.4);
  draw(54);
  expect(gap()).toBeGreaterThan(1.4);
  draw(57);
  expect(gap()).toBeLessThan(1.4);
  expect(gap()).toBeGreaterThan(0.4);
  draw(60);
  expect(gap()).toBeLessThan(0.4);
  expect(fixtures.lights.length).toBeGreaterThan(0);
  draw(130);
  expect(gap()).toBeGreaterThan(1.4);
  expect(warnings).toEqual([true, false, false, false, false]);
  expect(fixtures.lights).toHaveLength(0);
  fixtures.dispose();
});

it('keeps the four baked vent collars within the static vent triangle budget', () => {
  const vent = modelFrom('steamvent').geometry('steamvent');
  expect(vent.index!.count / 3).toBeLessThanOrEqual(8000);
});

it('contains an advecting lava surface inside the exact timed sluice footprint', () => {
  const { draw, fixtures, part } = rig({ kind: 'lavaflow', axis: 'y', x1: 11, y1: 11, warn: 1, active: 2 });
  draw(59);
  const frame = new THREE.Box3().setFromObject(part('lavaflow'));
  expect(frame.min.x).toBeCloseTo(10, 1);
  expect(frame.max.x).toBeCloseTo(12, 1);
  expect(frame.min.z).toBeCloseTo(8, 1);
  expect(frame.max.z).toBeCloseTo(12, 1);
  const melt = part('melt') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  expect(melt.visible).toBe(false);
  draw(60);
  expect(melt.visible).toBe(true);
  expect(melt.material).toBeInstanceOf(THREE.ShaderMaterial);
  expect(melt.material.uniforms.flowTime.value).toBe(0);
  const bounds = new THREE.Box3().setFromObject(melt);
  expect(frame.containsBox(bounds)).toBe(true);
  expect(bounds.max.z - bounds.min.z).toBeGreaterThan(3);
  draw(90);
  expect(melt.material.uniforms.flowTime.value).toBeCloseTo(1);
  draw(179);
  expect(melt.visible).toBe(true);
  draw(180);
  expect(melt.visible).toBe(false);
  fixtures.dispose();
});

it('steam wisps rise and renew in 0.3 seconds even with a longer burst window', () => {
  const { draw, sprites, fixtures } = rig({ kind: 'steamvent', x1: 11, y1: 9, warn: 1, active: 2 });
  const height = () => sprites.getAttribute('at').getY(2); // first nozzle's first wisp
  draw(60);
  const start = height();
  draw(66);
  expect(height()).toBeGreaterThan(start + 0.45);
  draw(78);
  expect(height()).toBeCloseTo(start);
  fixtures.dispose();
});

/** Flat red, orange or gold shapes on the floor: discs, rings, lanes, streaks, tiles and bands. */
const areas = (g: THREE.InstancedBufferGeometry) => {
  const found: number[][] = [];
  for (let i = 0; i < g.instanceCount; i++) {
    const kind = g.getAttribute('size').getZ(i), tint = g.getAttribute('tint');
    if ([0, 1, 3, 4, 9, 11].includes(kind) && tint.getX(i) > 0.9 && tint.getZ(i) < 0.6) found.push([kind, tint.getX(i), tint.getY(i)]);
  }
  return found;
};

it.each(['steamvent', 'lavaflow', 'crusher', 'orecart'] as const)('%s paints no red or orange floor area at any point in its cycle', kind => {
  const { draw, fixtures, sprites } = rig({ kind, axis: 'x', x1: kind === 'steamvent' ? 11 : 13, y1: 9, period: 8, warn: 1.5, active: 3 });
  for (let tick = 0; tick < 480; tick += 5) {
    draw(tick);
    expect(areas(sprites), `tick ${tick}`).toEqual([]);
  }
  fixtures.dispose();
});

it.each(['steamvent', 'lavaflow'] as const)('%s builds pressure, erupts in motion, then goes dark on the first safe tick', kind => {
  const { draw, fixtures, part, warnings, sprites } = rig({ kind, axis: 'x', x1: kind === 'steamvent' ? 11 : 12, y1: 9,
    period: 8, warn: 1.5, active: 3 });
  draw(89);
  expect(part(kind)).toBeInstanceOf(THREE.Mesh);
  const relief = kind === 'steamvent' ? part('relief') : undefined;
  if (kind === 'steamvent') expect(relief).toBeInstanceOf(THREE.Mesh);
  const before = relief?.position.y;
  const count = sprites.instanceCount;
  // Before the melt comes there is only its glow: nothing is painted on the sluice.
  if (kind === 'lavaflow') expect([count, fixtures.lights.length, part('melt').visible]).toEqual([0, 1, false]);
  else expect(count).toBeGreaterThan(0);
  draw(90);
  expect(sprites.instanceCount).toBeGreaterThan(count);
  expect(fixtures.lights.length).toBe(1);
  if (kind === 'lavaflow') expect(part('melt').visible).toBe(true);
  const start = sprites.getAttribute('at').array.slice(0, sprites.instanceCount * 4);
  draw(125);
  if (relief) expect(relief.position.y).not.toBeCloseTo(before!);
  expect(sprites.getAttribute('at').array.slice(0, sprites.instanceCount * 4)).not.toEqual(start);
  draw(270);
  expect(warnings).toEqual([true, false, false, false]);
  expect(sprites.instanceCount).toBe(0);
  expect(fixtures.lights).toHaveLength(0);
  if (kind === 'lavaflow') expect(part('melt').visible).toBe(false);
  fixtures.dispose();
});
it('works the passage spikes from the Depths bake, raising their tips before they strike, with no floor paint', () => {
  const { d } = arena();
  const model = modelFrom('spikeworks');
  const stuff = new THREE.MeshStandardMaterial();
  const kit = { machines: { spikeworks: { model, make: () => new THREE.MeshStandardMaterial() } }, sheets: { ship: { geometry: () => new THREE.BoxGeometry() } }, stuff: { ship: stuff, hall: stuff } } as unknown as Kit;
  const plan = { ...d, realm: 'depths' as const, machinery: [], exit: null, traps: [{ kind: 'spikes' as const, id: 0, roomId: null, x0: 10, y0: 8, x1: 11, y1: 9, period: 4, phase: 0 }] };
  const scene = new THREE.Scene();
  const fixtures = new Fixtures(plan, kit, new Specks(scene), () => stuff);
  const pen = { beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
  const marks = new Marks(scene);
  vi.unstubAllGlobals();
  const sim = new Simulation(plan);
  const [plate, spikes] = ['plate', 'spikes'].map(n => fixtures.group.getObjectByName(n) as THREE.InstancedMesh);
  expect(plate.geometry).toBe(model.geometry('plate'));
  expect(spikes.geometry).toBe(model.geometry('spikes'));
  // Instanced for every lethal tile: keep each one cheap.
  for (const g of [plate.geometry, spikes.geometry]) expect(g.index!.count / 3).toBeLessThanOrEqual(2600);
  plate.geometry.computeBoundingBox();
  spikes.geometry.computeBoundingBox();
  expect(plate.geometry.boundingBox!.max.x - plate.geometry.boundingBox!.min.x).toBeCloseTo(0.98, 1);
  expect(spikes.geometry.boundingBox!.max.y).toBeGreaterThan(0.54);
  const draw = (seconds: number) => {
    sim.state.tick = Math.round(seconds * 60);
    marks.begin(0);
    fixtures.update(sim.state, 0, 0, [], ROOM, marks, marks);
    marks.end();
    return (scene.children.at(-1) as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry.instanceCount;
  };
  const safe = draw(0.5);
  expect(spikes.visible).toBe(false);
  // Raised tines must stand out from their plate in a dark doorway.
  const [iron, tine] = [plate.material, spikes.material] as THREE.MeshStandardMaterial[];
  expect(tine.color.r).toBeGreaterThan(iron.color.r * 2);
  expect(tine.emissive.r).toBeGreaterThan(0.1);
  let warned = -1, up = -1, struck = -1;
  for (let t = 0; t < 4; t += 0.05) {
    const n = draw(t);
    if (spikes.visible && spikes.position.y > -0.01) struck = n;
    if (spikes.visible && spikes.position.y < -0.4) warned = n;
    if (spikes.position.y > -0.01) up = t;
  }
  expect(warned).toBe(safe);
  expect(up).toBeGreaterThan(0);
  // The raised spikes speak for themselves: nothing is painted round them.
  expect(struck).toBe(safe);
  fixtures.dispose();
});

it('depth-tests the lens gallery beam and keeps its lights from spilling through walls in shoulder view', () => {
  const { d } = arena();
  const plan = { ...d, puzzles: [{ id: 0, kind: 'beam', x: 9, y: 9 }], things: [
    { kind: 'lens', x: 9.5, y: 9.5, mark: 0, of: 0 }, { kind: 'mirror', x: 11.5, y: 9.5, mark: 0, of: 0 },
      ], tiles: d.tiles.slice() } as typeof d;
      plan.tiles[8 * d.width + 11] = Tile.Wall;
  const scene = new THREE.Scene();
  const stuff = new THREE.MeshStandardMaterial();
  const kit = { sheets: { relics: { geometry: () => new THREE.BoxGeometry() } }, stuff: { relics: stuff } } as unknown as Kit;
  const pieces = new Pieces(plan, kit, new Specks(scene));
  const { state, map } = new Simulation(plan);
  const ctx = { beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  const tested = new Marks(scene), overlay = new Marks(scene, true);
  vi.unstubAllGlobals();
  const [world, over] = scene.children.slice(-2) as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>[];
  const draw = (shoulder: boolean) => {
    tested.begin(0);
    overlay.begin(0);
    pieces.update(state, 0, 0, ROOM, 1, tested, overlay, shoulder ? map : undefined);
    tested.end();
    overlay.end();
  };
  draw(false);
  expect(over.geometry.instanceCount).toBeGreaterThan(0);
  expect(pieces.lights).toHaveLength(1);
  draw(true);
  expect(world.material.depthTest).toBe(true);
  expect(over.geometry.instanceCount).toBe(0);
  expect(world.geometry.instanceCount).toBeGreaterThan(2);
  const at = world.geometry.getAttribute('at');
  const size = world.geometry.getAttribute('size');
  for (let i = 0; i < world.geometry.instanceCount; i++) {
    if (at.getY(i) < 1) continue; // Contact shadows are on the floor.
    // The outgoing beam runs north into a one-tile wall, not past it.
    const alongZ = size.getZ(i) === 4 ? Math.abs(Math.sin(at.getW(i))) * size.getX(i) : 0;
    expect(at.getZ(i) - alongZ).toBeGreaterThanOrEqual(9);
  }
  expect(pieces.lights).toHaveLength(0);
  expect(pieces.flames).toHaveLength(1);
});

it('uses the same bake under the Depths puzzle floors', () => {
  const { d } = arena();
  const model = modelFrom('spikeworks');
  const made: THREE.MeshStandardMaterial[] = [];
  const make = () => made[made.push(new THREE.MeshStandardMaterial()) - 1];
  const stuff = new THREE.MeshStandardMaterial();
  const kit = { machines: { spikeworks: { model, make } }, sheets: { ship: { geometry: () => new THREE.BoxGeometry() }, relics: { geometry: () => new THREE.BoxGeometry() } }, stuff: { ship: stuff, relics: stuff } } as unknown as Kit;
  const puzzles = [{ grid: { x0: 4, y0: 4, x1: 5, y1: 5, path: [] } }] as unknown as typeof d.puzzles;
  const pieces = new Pieces({ ...d, realm: 'depths', puzzles }, kit, new Specks(new THREE.Scene()));
  for (const n of ['plate', 'spikes']) {
    const mesh = pieces.group.getObjectByName(n) as THREE.InstancedMesh;
    expect(mesh.geometry).toBe(model.geometry(n));
    expect(mesh.count).toBe(4);
  }
  const [iron, tine] = ['plate', 'spikes'].map(n => (pieces.group.getObjectByName(n) as THREE.InstancedMesh).material as THREE.MeshStandardMaterial);
  expect(made).toEqual([iron, tine]);
  expect(tine.color.r).toBeGreaterThan(iron.color.r * 2);
  let released = 0;
  for (const m of made) m.addEventListener('dispose', () => released++);
  pieces.dispose();
  expect(released).toBe(2);
});

it('grows the shadow under a falling charge until it lands', () => {
  const { state, draw, sprites, fixtures } = rig({});
  const size = (left: number) => {
    state.shells.length = 0;
    state.shells.push({ id: 1, x: 10.5, y: 9, r: 1.3, left, total: 1.2, body: false, damage: 17 });
    draw(270);
    const at = sprites.getAttribute('at'), big = sprites.getAttribute('size');
    const mine = Array.from({ length: sprites.instanceCount }, (_, i) => i).filter(i => at.getX(i) === 10.5 && at.getZ(i) === 9);
    return Math.max(...mine.map(i => big.getX(i)));
  };
  const [early, half, late] = [size(1.19), size(0.6), size(0.01)];
  expect(early).toBeLessThan(half);
  expect(half).toBeLessThan(late);
  expect(late).toBeCloseTo(1.3, 1);
  fixtures.dispose();
});

it('draws lava away from its launch point in flight, with a shadow at the future pool', () => {
  const { state, draw, sprites, fixtures } = rig({});
  state.shells.push({ id: 1, x: 12, y: 8, r: 1.22, left: 0.5, total: 1, body: false, kingLava: { by: 2, x: 8, y: 6 } });
  draw(270);
  const at = sprites.getAttribute('at');
  const drawn = Array.from({ length: sprites.instanceCount }, (_, i) => [at.getX(i), at.getY(i), at.getZ(i)]);
  expect(drawn.some(([x, h, y]) => x === 10 && h > 3 && y === 7)).toBe(true);
  expect(drawn.some(([x, h, y]) => x === 12 && h < 0.2 && y === 8)).toBe(true);
  fixtures.dispose();
});
