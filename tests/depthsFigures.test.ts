import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { WorldView } from '../src/client/world/view';

import { existsSync, readFileSync } from 'node:fs';
import { castFromDisk } from './casts';
import { Figure } from '../src/client/world/figure';
import { type Raw, toPose } from '../src/client/world/rig';
import { arena } from './arena';
import { ENEMIES } from '../src/sim/data/enemies';
import type { EnemyState } from '../src/sim/types';

const depths = ['deepminer', 'magmahound', 'crystalcrawler', 'furnaceguard', 'sentinelstone', 'minerboss', 'kingdong'] as const;

const baked = depths;
castFromDisk(...baked);

it('preloads the entire Depths roster without requesting missing model or skin files', async () => {
  const view = Object.assign(Object.create(WorldView.prototype), { stage: { env: new THREE.Texture() } });
  await expect(view.fetch(depths)).resolves.toBeUndefined();
  for (const type of baked) {
    const { cloth } = JSON.parse(readFileSync(`public/assets/${type}.json`, 'utf8'));
    for (const skin of cloth?.length ? [type, `${type}_cloth`] : [type]) for (const k of 'cnr') expect(existsSync(`public/assets/${skin}_${k}.webp`), `${skin}_${k}`).toBe(true);
  }
});
/** Skinned meshes measured as they are posed. */
function boundsOf(group: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  group.updateMatrixWorld(true);
  group.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const n = part.geometry.attributes.position.count;
    if (part instanceof THREE.SkinnedMesh) part.skeleton.update();
    for (let i = 0; i < n; i += 5) box.expandByPoint(part.getVertexPosition(i, v).applyMatrix4(part.matrixWorld));
  });
  return box;
}

// Run the same lazy creation path as WorldView.update without a WebGL context.
function spawn(e: EnemyState) {
  const scene = new THREE.Scene();
  const view = Object.assign(Object.create(WorldView.prototype), { stage: { scene, env: new THREE.Texture() }, figures: new Map() });
  const figure = view.figureOf(e);
  expect(scene.children).toHaveLength(1);
  const group = scene.children[0];
  const pose = (time: number) => {
    figure.update(e, { x: e.x, y: e.y, wet: false }, time, 1 / 60, 0);
    group.updateMatrixWorld(true);
    const joints: number[] = [];
    group.traverse((part) => {
      if (part instanceof THREE.Mesh || part instanceof THREE.Bone) joints.push(...part.matrixWorld.elements);
    });
    expect(joints.every(Number.isFinite)).toBe(true);
    return joints;
  };
  return { group, pose, figure, scene };
}

it('renders seven different articulated silhouettes, walking and striking from real combat timings', () => {
  const shapes = new Set<string>();
  for (const type of depths) {
    const [e] = arena({ foes: [[type, 16, 11]] }).foes;
    const { group, pose, figure, scene } = spawn(e);
    const idle = pose(0);
    const bounds = boundsOf(group);
    expect(bounds.min.y).toBeCloseTo(0, 0);
    expect(Math.abs(bounds.max.y - figure.tall)).toBeLessThan(0.5);
    const parts: number[] = [];
    group.traverse((part) => { if (part instanceof THREE.Mesh) parts.push(part.geometry.attributes.position.count); });
    expect(parts.length).toBeGreaterThanOrEqual(2);
    expect(parts.length).toBeLessThanOrEqual(12);
    shapes.add(parts.join(','));
    Object.assign(e, { action: 'move', moving: true, walked: 0.3 });
    expect(pose(0)).not.toEqual(idle);
    Object.assign(e, { action: 'attack', moving: false });
    for (const [move, def] of (ENEMIES[type].moves ?? [ENEMIES[type].attack]).entries()) {
      e.move = move;
      e.actionTime = def.windup * 0.85;
      const raised = pose(0);
      e.actionTime = def.windup + def.active * 0.5;
      expect(pose(0)).not.toEqual(raised);
    }
    e.action = 'sunk'; pose(0);
    expect(group.visible).toBe(false);
    e.action = 'dead'; e.actionTime = 2;
    for (let i = 0; i < 20; i++) pose(0); // it goes over to the new pose; it does not jump
    expect(boundsOf(group).max.y).toBeLessThan(bounds.max.y);
    figure.dispose();
    expect(scene.children).toHaveLength(0);
  }
  expect(shapes.size).toBe(depths.length);
});

it('matches the Champion summon’s visual height to its larger body', () => {
  const [e] = arena({ foes: [['skeleton', 16, 11]] }).foes;
  const regular = original(e).figure;
  const champion = original({ ...e, champion: true }).figure;
  expect(champion.tall).toBeCloseTo(regular.tall * 1.55);
  regular.dispose();
  champion.dispose();
});

// Read the actual joints and poses, omitting only the textures and surfaces that need a browser.
function original(e: EnemyState) {
  const data = JSON.parse(readFileSync(`public/assets/${e.type}.json`, 'utf8'));
  const clips = Object.fromEntries(Object.keys(data.clips).map(k => [k, data.clips[k].filter((r: Raw | number) => typeof r !== 'number').map((r: Raw) => toPose(r, data.base))]));
  const tex = new THREE.Texture();
  const figure = new Figure({ ...data, name: e.type, clips, cloth: null, body: new THREE.BufferGeometry(), low: new THREE.BufferGeometry(), skin: { map: tex, normalMap: tex, detail: tex }, env: tex }, null, e);
  return { figure, pose(time: number) {
    figure.update(e, { x: e.x, y: e.y, wet: false }, time, 1 / 60);
    return ['head', 'weapon', 'handL'].flatMap(k => figure.spot(k, 0, 0, 0.35).toArray());
  } };
}

it.each(['twin', 'warlord', 'bonecaller', 'dutchman', 'minerboss', 'kingdong'] as const)('%s entrance is driven by remaining simulation time, including a late join', (type) => {
  const [e] = arena({ foes: [[type, 16, 11]] }).foes;
  const make = type === 'kingdong' || type === 'minerboss' ? spawn : original;
  e.action = 'intro';
  e.intro = ENEMIES[type].intro! * 0.86;
  const a = make(e), b = make(e);
  const start = a.pose(0);
  e.intro = ENEMIES[type].intro! * 0.43;
  const halfway = a.pose(0);
  expect(halfway).not.toEqual(start);
  expect(halfway.every(Number.isFinite)).toBe(true);
  expect(b.pose(30)).toEqual(halfway);
  a.figure.dispose(); b.figure.dispose();
});

it('keeps both casts planted during entrances with reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  try {
    for (const type of ['dutchman', 'minerboss', 'kingdong'] as const) {
      const [e] = arena({ foes: [[type, 16, 11]] }).foes;
      const actor = type === 'dutchman' ? original(e) : spawn(e);
      e.action = 'intro';
      e.intro = ENEMIES[type].intro!;
      const start = actor.pose(0);
      e.intro *= 0.4;
      expect(actor.pose(0)).toEqual(start);
      expect(actor.figure.group.position.y).toEqual(0);
      actor.figure.dispose();
    }
  } finally { vi.unstubAllGlobals(); }
});


it('keeps every baked foe of the Depths within the weight of the largest figure the game already had', () => {
  for (const type of baked) {
    const { parts } = JSON.parse(readFileSync(`public/assets/${type}.json`, 'utf8'));
    expect(parts.body.idx[2] / 3, type).toBeLessThan(32_000);
    expect(parts.low.idx[2] / 3, type).toBeLessThan(6_000);
  }
});

it('throws the furnace door open on the blast, stands there with it open, and has it shut before he fights on', () => {
  const [e] = arena({ foes: [['furnaceguard', 16, 11]] }).foes;
  const { pose, figure } = spawn(e);
  pose(0);
  const { windup, active, recovery } = ENEMIES.furnaceguard.moves![1];
  Object.assign(e, { action: 'attack', move: 1 });
  const door = (t: number) => { e.actionTime = t; pose(0); return (figure as Figure).rig.door; };
  expect(door(windup * 0.8)).toBe(0);
  expect(door(windup + active)).toBeGreaterThan(90);
  expect(door(windup + active + recovery * 0.5)).toBeGreaterThan(90);
  expect(door(windup + active + recovery * 0.99)).toBeLessThan(5);
  const heat = (figure as Figure).glaze.heat!;
  Object.assign(e, { action: 'dead', actionTime: 2 });
  pose(0);
  expect(heat.value).toBeLessThan(0.01);
});

it('spins the Forgotten Miner’s auger for the drill run and hauls it out on a crash', () => {
  const [e] = arena({ foes: [['minerboss', 16, 11]] }).foes;
  const { figure, pose } = spawn(e);
  expect(figure).toBeInstanceOf(Figure);
  const miner = figure as Figure;
  Object.assign(e, { action: 'attack', move: 1, actionTime: 1.1 });
  pose(0);
  expect(miner.clip).toBe('attack3');
  const turn = miner.rig.drill;
  e.actionTime += 0.08; pose(0);
  expect(miner.rig.drill).not.toEqual(turn);
  Object.assign(e, { action: 'stagger', staggerFor: 2.2, actionTime: 0.5 }); pose(0);
  expect(miner.clip).toBe('stuck');
  Object.assign(e, { action: 'vanish', actionTime: 1.2 }); pose(0);
  expect(miner.sunk).toBeGreaterThan(miner.tall);
  figure.dispose();
});
it('gives the crowned king his own greatsword blows, summons and phase change', () => {
  const [e] = arena({ foes: [['kingdong', 16, 11]] }).foes;
  const { figure, pose } = spawn(e);
  expect(figure).toBeInstanceOf(Figure);
  const king = figure as Figure;
  for (const [move, clip] of ['attack1', 'pound', 'rift'].entries()) {
    Object.assign(e, { action: 'attack', move, actionTime: ENEMIES.kingdong.moves![move].windup });
    pose(0);
    expect(king.clip.startsWith(clip)).toBe(true);
  }
  for (const action of ['call', 'roar']) {
    Object.assign(e, { action, actionTime: 0.3 });
    pose(0);
    expect(king.clip).toBe(action);
  }
  Object.assign(e, { action: 'idle', molten: true }); pose(0);
  const heat = king.glaze.heat!.value;
  Object.assign(e, { molten: false, exposed: 1 }); pose(0);
  expect(king.glaze.heat!.value).toBeLessThan(heat / 5);
  figure.dispose();
});
it('carries the powder in the left hand until release, without a drill', () => {
  const [e] = arena({ foes: [['deepminer', 16, 11]] }).foes;
  const { figure, pose } = spawn(e);
  expect(figure).toBeInstanceOf(Figure);
  const miner = figure as Figure;
  expect(miner.cast.bones).not.toContain('drill');
  Object.assign(e, { action: 'attack', move: 1, actionTime: 0.52 }); pose(0);
  expect(miner.clip).toBe('trick');
  expect(miner.rig.bone('off').determinant()).toBeCloseTo(1);
  e.actionTime = 0.64; pose(0);
  expect(miner.rig.bone('off').determinant()).toBeLessThan(0.001);
  figure.dispose();
});
it('lands both of the Sentinel’s fists together at the shock beat', () => {
  const [e] = arena({ foes: [['sentinelstone', 16, 11]] }).foes;
  const { figure, pose } = spawn(e);
  expect(figure).toBeInstanceOf(Figure);
  const stone = figure as Figure;
  const { windup, active } = ENEMIES.sentinelstone.attack;
  Object.assign(e, { action: 'attack', actionTime: windup * 0.85 }); pose(0);
  for (const hand of ['handL', 'handR']) expect(stone.spot(hand, 0, 0, 0).y).toBeGreaterThan(1.8);
  e.actionTime = windup + active * 0.65; pose(0);
  for (const hand of ['handL', 'handR']) expect(stone.spot(hand, 0, 0, 0).y).toBeLessThan(0.48);
  figure.dispose();
});
it('opens the baked hound’s jaw on a pounce and lands again', () => {
  const [e] = arena({ foes: [['magmahound', 16, 11]] }).foes;
  const { figure, group, pose } = spawn(e);
  pose(0);
  const jaw = group.getObjectByName('mandible');
  expect(jaw).toBeInstanceOf(THREE.Bone);
  const rest = jaw!.rotation.y;
  Object.assign(e, { action: 'attack', move: 1, actionTime: 0.62 }); pose(0);
  expect(figure.lift).toBeGreaterThan(0.5);
  expect(jaw!.rotation.y).toBeGreaterThan(rest + 0.24);
  e.actionTime = 1.1; pose(0);
  expect(figure.lift).toBe(0);
  figure.dispose();
});
it('articulates six legs, flares the crawler’s spines and vanishes under the rock', () => {
  const [e] = arena({ foes: [['crystalcrawler', 16, 11]] }).foes;
  const { figure, group, pose } = spawn(e);
  pose(0);
  for (const leg of ['front', 'middle', 'rear']) for (const side of ['L', 'R']) {
    expect(group.getObjectByName(leg + side + 'Paw')).toBeInstanceOf(THREE.Bone);
  }
  Object.assign(e, { action: 'attack', actionTime: 0.68 }); pose(0);
  expect(Math.abs(group.getObjectByName('spineL')!.rotation.x)).toBeGreaterThan(0.25);
  e.action = 'sunk'; pose(0);
  expect(group.visible).toBe(false);
  figure.dispose();
});