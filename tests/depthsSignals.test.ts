import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { WorldView } from '../src/client/world/view';
import { distanceFor } from '../src/client/world/stage';
import { shock, spoil } from '../src/sim/ground';
import { arena } from './arena';
import { castFromDisk } from './casts';
import { DIFFICULTIES } from '../src/sim/data/difficulty';
import { ENEMIES } from '../src/sim/data/enemies';

castFromDisk('minerboss', 'kingdong', 'magmahound');

// Exercise the live frame path with a recording decal pass instead of a WebGL canvas.
function hall(type: 'minerboss' | 'kingdong' | 'magmahound' = 'kingdong') {
  const { sim, me, foes: [king] } = arena({ role: 'hall', foes: [[type, 18, 8]] });
  const { state } = sim;
  const marks = {
    begin() {}, end() {}, shining() { return this; }, gleam() {}, health() {},
    ring: vi.fn(), lane: vi.fn(), disc: vi.fn(), burning: vi.fn(), band: vi.fn(),
    streak: vi.fn(), halo: vi.fn(), drop: vi.fn(), slice: vi.fn(),
  };
  const stage = { height: 900, scene: new THREE.Scene(), env: new THREE.Texture(), camera: new THREE.Camera(), update: vi.fn(), view: () => ({ x0: 0, x1: 32, y0: 0, y1: 24 }) };
  const pass = { update() {}, flames: [], lights: [], inWater: () => false };
  const lava = { update: vi.fn() };
  const view = Object.assign(Object.create(WorldView.prototype), {
    dungeon: sim.map.dungeon, stage, marks, over: marks, seconds: 0, traders: [], figures: new Map(),
    effects: { update: () => [], watch() {}, ribbons: { end() {}, cut() {} }, specks: { burst() {} } },
    fixtures: pass, pieces: pass, bolts: pass, flames: pass, phials: pass, laid: pass, lava,
  });
  const draw = () => view.update({ state, me, at: (e: unknown) => e, lead: { x: 0, y: 0 }, late: 0 }, 1 / 60);
  return { king, marks, lava, state, draw, stage, me };
}

it('says nothing of attack marks in the difficulty descriptions', () => {
  for (const d of Object.values(DIFFICULTIES)) expect(d.note).not.toMatch(/\bmark/i);
});

it.each(['squire', 'knight', 'lord'] as const)('draws no danger areas on %s, only fire that is really burning', difficulty => {
  for (const type of ['magmahound', 'minerboss', 'kingdong'] as const) {
    const { king, marks, lava, state, draw } = hall(type);
    state.difficulty = difficulty;
    const ctx = { state, events: [] };
    const spec = { x: 12, y: 8, r: 0.5, warn: 0.25, left: 3, damage: 8 };
    for (const warn of [0.25, 0]) {
      state.hazards.length = 0;
      spoil(king, { ...spec, warn, kind: 'fissure', toX: 15, toY: 12 }, ctx);
      spoil(king, { ...spec, warn, kind: 'tremor', x: 14, r: 1.7 }, ctx);
      spoil(king, { ...spec, warn, kind: 'cinders', x: 20, r: 0.95 }, ctx);
      const crest = shock(king, 16, 12, 7, 20, ctx);
      Object.assign(crest, { r: 3, warn });
      const before = JSON.stringify(state);
      const moves = ENEMIES[type].moves ?? [ENEMIES[type].attack];
      for (let move = 0; move < moves.length; move++) {
        for (const actionTime of [0.1, moves[move].windup + 0.01]) {
          Object.assign(king, { action: 'attack', move, actionTime, facing: 0 });
          draw();
        }
      }
      Object.assign(king, { action: 'idle', move: 0, actionTime: 0 });
      state.hazards.forEach(h => expect(h.warn).toBe(warn));
      expect(JSON.stringify(state.hazards)).toBe(JSON.stringify(JSON.parse(before).hazards));
    }
    for (const drawn of [marks.disc, marks.lane, marks.band, marks.slice, marks.streak]) expect(drawn).not.toHaveBeenCalled();
    // The king's water valves are the only rings in the hall.
    expect(marks.ring.mock.calls.filter(call => call[2] !== 0.74 && call[2] !== 6)).toEqual([]);
    const pools = lava.update.mock.calls.flatMap(call => call[0]);
    expect(pools.length).toBeGreaterThan(0);
    expect(pools).toEqual(expect.arrayContaining([expect.objectContaining({ x: 20, y: 8, r: 0.95 }),
      expect.objectContaining({ x: 12, y: 8, toX: 15, toY: 12, r: 0.5 })]));
    expect(marks.burning).not.toHaveBeenCalled();
  }
});
it('keeps the king’s phase tint below hit-flash brightness so the armour stays readable', () => {
  const { king, stage, draw } = hall();
  king.stage = 3;
  king.molten = true;
  draw();
  const body = stage.scene.getObjectByName('kingdong')!.getObjectByProperty('isSkinnedMesh', true) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  // Flat emission lifts the darkest facets too: reserve the bright accents for the core and trim.
  expect(body.material.emissive.r).toBeLessThan(0.15);
  king.molten = false;
  king.exposed = 5;
  draw();
  expect(body.material.emissive.b).toBeLessThan(0.15);
});

it('marks ready valves with a raised water drop and a reach ring, then switches the king from molten to quenched', () => {
  const { king, marks, draw, state, me, stage } = hall();
  const valve = state.things.find(t => t.kind === 'lever' && t.of < 0)!;
  me.x = valve.x; me.y = valve.y + 1;
  king.stage = 3;
  king.molten = true;
  draw();
  expect(marks.drop.mock.calls.map(a => [a[0], a[2]])).toContainEqual([valve.x, valve.y]);
  expect(marks.ring.mock.calls.map(a => a.slice(0, 3))).toContainEqual([valve.x, valve.y, 6]);
  const body = stage.scene.getObjectByName('kingdong')!.getObjectByProperty('isSkinnedMesh', true) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  const hot = body.material.emissive.clone();
  expect(hot.r).toBeGreaterThan(hot.b);
  valve.on = true; valve.left = 7;
  king.molten = false; king.exposed = 5;
  marks.drop.mockClear();
  draw();
  expect(marks.drop).not.toHaveBeenCalled();
  expect(body.material.emissive.b).toBeGreaterThan(body.material.emissive.r);
});

it('separates live magma hounds from the black floor with ember light that follows the pounce', () => {
  const { king: hound, draw, stage } = hall('magmahound');
  draw();
  const [rest] = stage.update.mock.lastCall![2];
  expect(rest).toBeDefined();
  expect(rest.colour[0]).toBeGreaterThan(rest.colour[2]);
  Object.assign(hound, { action: 'attack', move: 1, actionTime: 0.62 });
  draw();
  expect(stage.update.mock.lastCall![2][0].h).toBeGreaterThan(rest.h);
  hound.action = 'dead';
  draw();
  expect(stage.update.mock.lastCall![2]).toHaveLength(0);
});

it.each(['minerboss', 'kingdong'] as const)('lights %s while the camera is away from the player’s lamp', type => {
  const { king, draw, me, stage } = hall(type);
  me.y = 20;
  king.action = 'intro';
  king.intro = 1.8;
  draw();
  const lamps = stage.update.mock.lastCall![2];
  expect(lamps).toHaveLength(1);
  expect(Math.hypot(lamps[0].x - king.x, lamps[0].y - king.y)).toBeLessThan(lamps[0].reach);
  king.action = 'idle';
  draw();
  expect(stage.update.mock.lastCall![2]).toHaveLength(type === 'minerboss' ? 1 : 0);
  king.action = 'dead';
  draw();
  expect(stage.update.mock.lastCall![2]).toHaveLength(0);
});

it.each([
  ['minerboss', 1440, 900, 346], ['kingdong', 1440, 900, 346],
  ['minerboss', 740, 360, 172], ['kingdong', 740, 360, 172],
] as const)('keeps the raised %s weapon below the title at %i×%i', (type, width, height, cardBottom) => {
  const { king, draw, me, stage } = hall(type);
  stage.height = height;
  me.y = 20;
  Object.assign(king, { action: 'intro', intro: type === 'minerboss' ? 1.32 : 2.02, facing: type === 'minerboss' ? 2.11 : 1.6 });
  draw();
  // Project the articulated mesh at the settled target against measured HUD bounds.
  const lead = stage.update.mock.lastCall![1];
  const target = new THREE.Vector3(me.x + lead.x, 0, me.y + lead.y - 0.55);
  const camera = new THREE.PerspectiveCamera(28, width / height, 1.5, 90);
  const pitch = THREE.MathUtils.degToRad(47.5);
  camera.position.set(0, Math.sin(pitch), Math.cos(pitch)).multiplyScalar(distanceFor(0.5, width, height)).add(target);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  let top = Infinity;
  stage.scene.getObjectByName(type)!.traverse(part => {
    if (!(part instanceof THREE.Mesh)) return;
    const points = part.geometry.attributes.position;
    const point = new THREE.Vector3();
    for (let i = 0; i < points.count; i++) {
      part.getVertexPosition(i, point).applyMatrix4(part.matrixWorld).project(camera);
      top = Math.min(top, (1 - point.y) * height / 2);
    }
  });
  expect(top).toBeGreaterThan(cardBottom + height * 0.01);
});

it('frames distant entrances for the attending player, not for others, and gives the camera back before combat', () => {
  const { king, draw, me, stage } = hall();
  king.action = 'intro'; king.intro = 2.1;
  me.y = 20;
  const lead = () => { draw(); return stage.update.mock.lastCall![1].y; };
  expect(lead()).toBeLessThan(-9);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  try { expect(lead()).toBeLessThan(-9); } finally { vi.unstubAllGlobals(); }
  Object.assign(me, { x: king.x, y: king.y + 25.9 });
  expect(lead()).toBeLessThan(-9);
  me.y = king.y + 26.1;
  expect(lead()).toBe(0);
  me.y = 20; king.intro = 0.2;
  expect(lead()).toBe(0);
});

it.each(['shock', 'tremor', 'fissure'] as const)('draws physical %s stones from the live state and clears them when it ends', kind => {
  const { king, state, stage, draw } = hall();
  const spec = { kind, x: 14, y: 12, toX: kind === 'fissure' ? 21 : 14, toY: 12, r: 2, warn: kind === 'shock' ? 0 : 0.3, left: 2, damage: 5 };
  spoil(king, spec, { state, events: [] });
  draw();
  const stones = stage.scene.getObjectByName('heaved flagstones') as THREE.InstancedMesh;
  expect(stones?.count).toBeGreaterThan(0);
  state.hazards = [];
  draw();
  expect(stones.count).toBe(0);
});
