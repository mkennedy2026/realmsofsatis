import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { Bolts } from '../src/client/world/bolts';
import type { Arms } from '../src/client/world/cast';
import { Effects } from '../src/client/world/effects';
import { Fixtures } from '../src/client/world/fixtures';
import { Ribbons } from '../src/client/world/ribbons';
import { BOLT_HIGH } from '../src/sim/data/silhouettes';
import { Tile } from '../src/sim/dungeon/types';
import type { Bolt } from '../src/sim/types';
import type { Kit } from '../src/client/world/level';
import { Marks } from '../src/client/world/marks';
import { Specks } from '../src/client/world/specks';
import { Pieces } from '../src/client/world/things';
import { DungeonBuilder } from '../src/sim/dungeon/builder';
import { bladeAt } from '../src/sim/traps';
import { Simulation } from '../src/sim/world';
import { thing } from '../src/sim/things';
import { castFromDisk } from './casts';
import { Figure } from '../src/client/world/figure';
import { anchorAt, attackOf } from '../src/sim/combat';
import { THROW } from '../src/sim/data/enemies';

const view = { x0: 0, x1: 20, y0: 0, y1: 20 };

function rig() {
  const b = new DungeonBuilder(20, 20, 1);
  const room = b.room('hall', 1, 1, 18, 18);
  b.blade(7, 11, 9, 0);
  b.spikes(3, 3, 4, 4, 0);
  b.puzzle('bells', room, 9, 11, { order: [0] });
  b.thing('tablet', 8, 11, room);
  b.thing('bell', 10, 11, room);
  b.thing('lamp', 8, 12, room);
  b.thing('scrap', 10, 12, room);
  const beam = b.puzzle('beam', room, 9, 14);
  b.thing('lens', 8, 14, room);
  b.thing('eye', 11, 14, room);
  b.carve(6, 13, 12, 13, Tile.Water);
  b.enemy('dutchman', 8, 9, room, 0);
  b.enemy('sailor', 9, 13, room, 0);
  const dungeon = b.build();
  for (const t of dungeon.things) if (t.kind === 'lens' || t.kind === 'eye') t.of = beam;
  const simulation = new Simulation(dungeon);
  const scene = new THREE.Scene();
  const iron = new THREE.MeshStandardMaterial();
  const ship = { geometry: (part: string) => part === 'pendulum' ? new THREE.BoxGeometry(0.05, 0.05, 2.315).translate(0, 0, -1.1325) : new THREE.BoxGeometry(0.1, 0.1, 0.61).translate(0, 0, 0.305) };
  const kit = { sheets: { ship, relics: ship, hall: ship }, stuff: { ship: iron, relics: iron, hall: iron } } as unknown as Kit;
  const specks = new Specks(scene);
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} }) }) });
  const marks = new Marks(scene), overlay = new Marks(scene, true);
  vi.unstubAllGlobals();
  const meshes = scene.children.slice(-2) as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>[];
  const { state, map } = simulation;
  const fixtures = new Fixtures(dungeon, kit, specks, () => iron.clone());
  const pieces = new Pieces(dungeon, kit, specks);
  const draw = (dt = 0, shoulder = true, inView = true) => {
    marks.begin(state.tick / 60);
    overlay.begin(state.tick / 60);
    fixtures.update(state, state.tick / 60, dt, inView ? state.enemies.map(e => ({ e, x: e.x, y: e.y, figure: null })) : [], view, marks, overlay);
    pieces.update(state, state.tick / 60, dt, view, 0, marks, overlay, shoulder ? map : undefined);
    marks.end();
    overlay.end();
    fixtures.group.updateMatrixWorld(true);
  };
  return { dungeon, state, fixtures, pieces, meshes, draw, kit, specks, scene, marks, overlay };
}

it('shows the gathering stone above a pedestal and removes it after the encounter', () => {
  const { state, pieces, draw } = rig();
  const stone = thing(state, 'gatherstone', 7, 8, 0);
  state.things.push(stone);
  draw();
  const marker = pieces.group.getObjectByName('gathering stone');
  const pedestal = pieces.group.getObjectByName('gathering stone pedestal');
  expect(pedestal?.visible).toBe(true);
  expect(marker?.position.y).toBeGreaterThan(0.7);
  expect(marker?.parent?.position.toArray()).toEqual([7, 0, 8]);
  state.things = state.things.filter(t => t !== stone);
  draw();
  expect(pieces.group.getObjectByName('gathering stone')).toBeUndefined();
});

it('suspends the blade from stone while its visible edge tracks the sim through a complete swing', () => {
  const { dungeon, state, fixtures, draw } = rig();
  const pivot = fixtures.group.getObjectByName('blade pivot')!;
  expect(pivot?.position.y).toBeCloseTo(5.1);
  const mesh = pivot.getObjectByName('pendulum blade')!;
  for (const tick of [0, 20, 40, 60, 90, 120, 180, 210]) {
    state.tick = tick;
    draw();
    const edge = mesh.localToWorld(new THREE.Vector3(0, -2.265, 0));
    expect(edge.x).toBeCloseTo(bladeAt(dungeon.traps[0], tick / 60).x, 4);
    expect(edge.y).toBeGreaterThan(0);
    expect(edge.y).toBeLessThan(0.7);
  }
});

it('shows pale vibrating spike tips in warning and solid tines while the trap can hurt', () => {
  const { dungeon, state, fixtures, draw } = rig();
  const t = dungeon.traps[1];
  const spikes = fixtures.group.getObjectByName('spikes') as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  expect(spikes).toBeDefined();
  state.tick = 0;
  draw();
  expect(spikes.visible).toBe(false);
  state.tick = Math.ceil((t.period - 0.5 - 0.2) * 60);
  draw();
  expect(spikes.visible).toBe(true);
  expect(spikes.position.y).toBeGreaterThan(-0.54);
  expect(spikes.material.emissive.b).toBeGreaterThan(0);
  state.tick = Math.ceil((t.period - 0.5 + 0.04) * 60);
  draw();
  expect(spikes.position.y).toBeGreaterThan(-0.03);
});

it('uses the blade and spike mechanisms, not red or orange floor warnings', () => {
  const { state, draw, meshes } = rig();
  for (let tick = 0; tick < 192; tick += 3) {
    state.tick = tick;
    draw();
    for (const { geometry: g } of meshes) {
      const tint = g.getAttribute('tint'), at = g.getAttribute('at');
      for (let i = 0; i < g.instanceCount; i++) {
        expect(at.getY(i) < 0.15 && tint.getX(i) > 0.6 && tint.getZ(i) < 0.45, `tick ${tick}`).toBe(false);
      }
    }
  }
});

it('raises the puzzle hints and bell signs to eye level and never projects the tablet through walls', () => {
  const { state, pieces, meshes: [world, over], draw } = rig();
  state.puzzles[0].known = true;
  state.things.find(t => t.kind === 'lamp')!.on = true;
  draw();
  expect(world.material.depthTest).toBe(true);
  expect(over.geometry.instanceCount).toBe(0);
  expect(pieces.lights).toHaveLength(0);
  const at = world.geometry.getAttribute('at');
  const kind = world.geometry.getAttribute('size');
  const heights = Array.from({ length: world.geometry.instanceCount }, (_, i) => kind.getZ(i) === 10 && at.getY(i));
  expect(heights.filter(h => h && h > 0.7)).toHaveLength(2);
  expect(pieces.group.getObjectByName('puzzle hint lectern')?.position.y).toBeGreaterThan(0);
  draw(0, false);
  expect(over.geometry.getAttribute('size').getZ(0)).toBe(10);
  expect(pieces.lights).toHaveLength(2);
});

it('draws the lens ray in two planes so it does not vanish side-on at lens height', () => {
  const { draw, meshes: [world] } = rig();
  draw();
  const at = world.geometry.getAttribute('at'), size = world.geometry.getAttribute('size');
  const planes = Array.from({ length: world.geometry.instanceCount }, (_, i) => i)
    .filter(i => size.getZ(i) === 4 && Math.abs(at.getY(i) - 1.05) < 1e-5)
    .map(i => size.getW(i));
  expect(planes).toContain(0);
  expect(planes).toContain(2);
});

it('keeps cannonballs below the vaulted roof during descent with one soft shadow at the impact radius', () => {
  const { state, fixtures, meshes: [world], draw } = rig();
  const s = { id: 1, x: 12, y: 12, left: 0.48, total: 1.15, r: 1.25, body: false };
  state.shells.push(s);
  draw();
  const balls = fixtures.group.getObjectByName('falling cannonballs') as THREE.InstancedMesh;
  expect(balls?.count).toBe(1);
  const matrix = new THREE.Matrix4();
  balls.getMatrixAt(0, matrix);
  expect(matrix.elements[13]).toBeLessThan(5.1);
  s.left = 0.001;
  draw();
  const at = world.geometry.getAttribute('at');
  const size = world.geometry.getAttribute('size');
  const tint = world.geometry.getAttribute('tint');
  const shadow = Array.from({ length: world.geometry.instanceCount }, (_, i) => i).filter(i => at.getX(i) === 12 && at.getZ(i) === 12 && at.getY(i) < 0.05);
  expect(shadow).toHaveLength(1);
  expect(size.getZ(shadow[0])).toBe(14); // soft falloff, not a solid disc
  expect(size.getX(shadow[0])).toBeCloseTo(s.r, 2);
  expect(tint.getW(shadow[0])).toBeLessThan(0.75);
});

it('keeps a mage meteor distinct from the Dutchman’s cannonball under the same roof', () => {
  const { state, fixtures, draw, meshes: [world] } = rig();
  state.shells.push({ id: 1, x: 12, y: 12, left: 0.2, total: 0.55, r: 2.2, body: false, meteor: { by: 1, origin: { x: 8, y: 9 } } });
  draw();
  const balls = fixtures.group.getObjectByName('falling cannonballs') as THREE.InstancedMesh;
  expect(balls.count).toBe(0);
  const at = world.geometry.getAttribute('at'), tint = world.geometry.getAttribute('tint');
  const warm = Array.from({ length: world.geometry.instanceCount }, (_, i) => i).find(i =>
    at.getX(i) === 12 && at.getZ(i) === 12 && tint.getX(i) > tint.getZ(i));
  expect(warm).toBeDefined();
  expect(at.getY(warm!)).toBeGreaterThan(0.2);
  expect(at.getY(warm!)).toBeLessThan(5.1);
});

it('ties a cursed chest cue to the chest instead of a red warning paint on the floor', () => {
  const { kit, state, fixtures, draw, meshes: [world] } = rig();
  kit.dyed = () => Object.assign(kit.stuff.ship.clone(), { thin: { value: 0 } });
  state.chests.push({ id: 17, x: 13, y: 12, roomId: 0, kind: 'cursed', open: false, curse: null });
  draw();
  expect(fixtures.lights).toHaveLength(0);
  const at = world.geometry.getAttribute('at'), tint = world.geometry.getAttribute('tint');
  const heights = Array.from({ length: world.geometry.instanceCount }, (_, i) => i)
    .filter(i => at.getX(i) === 13 && tint.getX(i) > 0.4 && tint.getY(i) < 0.2)
    .map(i => at.getY(i));
  expect(heights.length).toBeGreaterThan(0);
  expect(heights.every(h => h > 0.3)).toBe(true);
});

it('keeps an emerging drowned sailor readable at the surface even before he moves', () => {
  const { state, fixtures, draw, meshes: [world] } = rig();
  const sailor = state.enemies.find(e => e.type === 'sailor')!;
  Object.assign(sailor, { x: 9.5, y: 13.5, action: 'rise', actionTime: 0.05, moving: false });
  expect(fixtures.inWater(sailor)).toBe(true);
  draw(0.05);
  const at = world.geometry.getAttribute('at'), size = world.geometry.getAttribute('size');
  expect(Array.from({ length: world.geometry.instanceCount }, (_, i) => i).some(i =>
    size.getZ(i) === 1 && at.getX(i) === sailor.x && at.getZ(i) === sailor.y && at.getY(i) > 0.09)).toBe(true);
});

it('draws spell bolts on the flight plane, not as light cast through walls or a warning beneath them', () => {
  const { kit, specks, scene, marks, meshes: [world] } = rig();
  const arms = { model: kit.sheets.ship } as unknown as Arms;
  const ribbons = new Ribbons(scene);
  const bolts = new Bolts(kit, arms, kit.stuff.ship, specks, ribbons);
  const bolt = { id: 1, kind: 'hex', x: 10, y: 12, vx: 8, vy: 0, heavy: false } as Bolt;
  marks.begin(0);
  ribbons.begin(new THREE.Vector3(5, 1.75, 10));
  bolts.update([bolt, { ...bolt, id: 2, kind: 'ember', x: 11 }], b => b, 0, 0, marks);
  marks.end();
  expect(bolts.lights).toHaveLength(0);
  const at = world.geometry.getAttribute('at');
  expect(world.geometry.instanceCount).toBeGreaterThan(0);
  for (let i = 0; i < world.geometry.instanceCount; i++) expect(at.getY(i)).toBeCloseTo(BOLT_HIGH);
});

it('puts the real thrown anchor at its collision point and takes it down when the Dutchman is culled', () => {
  castFromDisk('dutchman');
  const { state, fixtures, draw } = rig();
  const captain = state.enemies.find(e => e.type === 'dutchman')!;
  Object.assign(captain, { action: 'attack', move: THROW, facing: 0.2 });
  const move = attackOf(captain);
  captain.actionTime = move.windup + move.active * 0.6;
  const point = anchorAt(captain, move, captain.actionTime)!;
  draw();
  const anchor = fixtures.group.children.find(o => o instanceof THREE.Mesh && o.position.y === 0.72)!;
  expect(anchor?.visible).toBe(true);
  expect(anchor.position.x).toBeCloseTo(point.x);
  expect(anchor.position.z).toBeCloseTo(point.y);
  draw(0, true, false);
  expect(anchor.visible).toBe(false);
});

it('leaves head and body onscreen for tall Dutches foes from two metres away at eye level', () => {
  const casts = castFromDisk('dutchman', 'bonecaller', 'warlord', 'twin');
  const b = new DungeonBuilder(20, 20, 1);
  const room = b.room('hall', 1, 1, 18, 18);
  for (const cast of casts) if (cast.name === 'dutchman' || cast.name === 'bonecaller' || cast.name === 'warlord' || cast.name === 'twin') b.enemy(cast.name, 9, 9, room, 0);
  const sim = new Simulation(b.build());
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.065, 55);
  camera.position.set(9.45, 1.58, 11.25);
  camera.lookAt(9, 1.25, 9);
  camera.updateMatrixWorld();
  for (const e of sim.state.enemies) {
    const figure = new Figure(casts.find(c => c.name === e.type)!, null, e);
    figure.update(e, { x: e.x, y: e.y, wet: false }, 0, 1 / 60);
    const eyes = figure.spot('head', 0, 0, 0.18);
    expect(eyes.y, e.type).toBeGreaterThan(1.6);
    expect(eyes.project(camera).y, e.type).toBeLessThan(1);
    expect(new THREE.Vector3(e.x, 0.85, e.y).project(camera).y, e.type).toBeGreaterThan(-1);
    figure.dispose();
  }
});

it('shows the Dutchman taking shape and firing his guns with raised, world-occluded FX, and splashes on a water rise', () => {
  const { state, scene, marks, overlay, meshes: [world, over] } = rig();
  const who = state.enemies.find(e => e.type === 'dutchman')!;
  const effects = new Effects(scene, new THREE.Texture(), p => p.y === 13);
  const burst = vi.spyOn(effects.specks, 'burst');
  marks.begin(0);
  overlay.begin(0);
  effects.handle({ type: 'appear', actorId: who.id, x: who.x, y: who.y }, state);
  effects.handle({ type: 'broadside', actorId: who.id }, state);
  effects.handle({ type: 'rise', actorId: who.id, x: who.x, y: 13 }, state);
  const lights = effects.update(0.05, marks, overlay, new THREE.Vector3(5, 1.75, 10));
  marks.end();
  overlay.end();
  expect(burst.mock.calls.some(([kind, , , h]) => kind === 'water' && h < 0.3)).toBe(true);
  expect(burst.mock.calls.some(([kind, , , h]) => kind === 'fog' && h > 1.4)).toBe(true);
  expect(lights).toHaveLength(0);
  expect(over.geometry.instanceCount).toBe(0);
  expect(world.geometry.instanceCount).toBeGreaterThanOrEqual(2);
  const at = world.geometry.getAttribute('at');
  for (let i = 0; i < world.geometry.instanceCount; i++) expect(at.getY(i)).toBeGreaterThan(0.7);
});
