import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Figure } from '../src/client/world/figure';
import { type Raw, toPose } from '../src/client/world/rig';
import { CLASS_IDS } from '../src/sim/data/classes';
import type { ClassId } from '../src/sim/types';
import { arena } from './arena';

// Real class bones and clips, no WebGL or weapon assets needed to sample foot contacts.
function player(classId: ClassId, remote = false) {
  const { sim, me } = arena({ classId });
  const p = remote ? sim.addPlayer('other', classId) : me;
  const data = JSON.parse(readFileSync(`public/assets/${classId}.json`, 'utf8'));
  const clips = Object.fromEntries(Object.keys(data.clips).map(k => [k, data.clips[k].filter((x: Raw | number) => typeof x !== 'number').map((x: Raw) => toPose(x, data.base))]));
  const tex = new THREE.Texture();
  const walk = clips.walk[0].map((_: number, i: number) => clips.walk.reduce((total: number, pose: Float32Array) => total + pose[i], 0) / clips.walk.length);
  const f = new Figure({ ...data, name: classId, clips, alts: {}, carriage: { walk }, body: new THREE.BufferGeometry(), low: new THREE.BufferGeometry(), cloth: null, skin: { map: tex, normalMap: tex, detail: tex }, env: tex }, null, p);
  let x = p.x, seconds = 0;
  const step = (speed: number, aim: number, dt = 1 / 60, moving = speed !== 0) => {
    x += speed * dt;
    seconds += dt;
    p.moving = moving;
    p.facing = aim;
    f.update(p, { x, y: p.y, wet: false }, seconds, dt);
    return f.facing;
  };
  return { p, f, step };
}
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

describe.each(CLASS_IDS)('%s movement on the rendered figure', (id) => {
  it('starts on interpolated positions without losing a foot on the first stride', () => {
    const { f, step } = player(id);
    const landed = new Set<number>();
    for (let i = 0; i < 45; i++) {
      step(Math.min(3.6, i * 0.9), 0, 1 / 60, true);
      for (const foot of f.gait.feet) expect(Math.hypot(foot.x - f.group.position.x, foot.y - f.group.position.z)).toBeLessThan(0.85);
      for (const foot of f.steps) landed.add(foot.side);
    }
    expect(landed.size).toBe(2);
    f.dispose();
  });

  it('eases into a reversal, takes the short arc, and yields to combat on the same frame', () => {
    const { p, f, step } = player(id);
    for (let i = 0; i < 45; i++) step(3.6, 0);
    const first = step(-3.6, Math.PI);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.35);
    expect(p.facing).toBe(Math.PI);
    for (let i = 0; i < 11; i++) step(-3.6, Math.PI);
    expect(Math.abs(angle(f.facing - Math.PI))).toBeLessThan(0.1);
    const before = f.facing;
    expect(step(-3.6, -Math.PI + 0.3) - before).toBeGreaterThan(0);
    p.action = 'attack';
    expect(angle(step(0, 0.2) - 0.2)).toBeCloseTo(0, 6);
    f.dispose();
  });

  it('keeps the cadence and feet continuous through rapid strafes and a stop', () => {
    const { f, step } = player(id, true);
    let far = 0, low = 1, contacts = 0, previous: THREE.Vector3[] = [];
    for (let i = 0; i < 234; i++) {
      const speed = i >= 190 ? 0 : Math.floor(i / 18) % 2 ? -3.7 : 3.7;
      step(speed, 0);
      const feet = ['footL', 'footR'].map(bone => f.spot(bone, 0, 0, 0));
      if (i > 15 && i < 190) low = Math.min(low, f.gait.pace);
      for (const [j, old] of previous.entries()) far = Math.max(far, feet[j].distanceTo(old));
      previous = feet;
      for (const foot of f.steps) {
        expect(foot.up).toBe(false);
        contacts++;
      }
      if (i > 220) expect(f.steps).toHaveLength(0);
    }
    expect(far).toBeLessThan(0.25);
    expect(low).toBeGreaterThan(0.9);
    expect(contacts).toBeGreaterThan(6);
    expect(f.gait.feet.every(foot => !foot.up)).toBe(true);
    expect(f.gait.pace).toBeLessThan(0.01);
    f.dispose();
  });
});

it('does not restart the stride or double the body sway on a one-frame input gap', () => {
  const { f, step } = player('knight');
  for (let i = 0; i < 40; i++) step(3.7, 0);
  const phase = f.gait.phase;
  step(0, 0);
  step(-3.7, 0);
  expect((f.gait.phase - phase + 1) % 1).toBeLessThan(0.08);
  for (let i = 0; i < 40; i++) {
    step(i % 2 ? 0 : 3.7, 0);
    expect(f.spot('head', 0, 0, 0).y).toBeGreaterThan(1.2);
  }
  f.dispose();
});
