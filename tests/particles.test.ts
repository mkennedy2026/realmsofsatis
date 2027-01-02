import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { PARTICLES, readSettings, settings } from '../src/client/settings';
import { Effects } from '../src/client/world/effects';
import { Specks, type Speck } from '../src/client/world/specks';
import type { ClassId, EnemyTypeId, Element, SimEvent, WorldState } from '../src/sim/types';
import { arena, only } from './arena';

afterEach(() => void (settings.particles = 'ultra'));

/** What one blow throws, by kind. */
function struck(type: EnemyTypeId, by: ClassId = 'knight', element?: Element): Partial<Record<Speck, number>> {
  const fx = new Effects(new THREE.Scene(), new THREE.Texture(), () => false);
  const state = { players: [{ id: 1, kind: 'player', classId: by }], enemies: [{ id: 2, kind: 'enemy', type }], servants: [] } as unknown as WorldState;
  const ev: SimEvent = { type: 'hit', targetId: 2, sourceId: 1, damage: 5, x: 3, y: 3, dir: 0, armored: false, how: 'strike', ...(element ? { element } : {}) };
  fx.handle(ev, state);
  return fx.specks.tally();
}
const kinds = (t: Partial<Record<Speck, number>>): string[] => Object.keys(t).sort();

describe('what a blow throws', () => {
  it('is what the foe is made of', () => {
    for (const t of ['skeleton', 'bonecaller'] as const) expect(kinds(struck(t)), t).toEqual(['bigbone', 'bone', 'puff']);
    for (const t of ['bandit', 'thief', 'crossbow', 'sailor', 'dutchman', 'deepminer', 'minerboss', 'magmahound'] as const) expect(kinds(struck(t)), t).toEqual(['gore', 'mist', 'splats']);
    for (const t of ['armored', 'twin', 'warlord', 'furnaceguard', 'kingdong'] as const) expect(kinds(struck(t)), t).toEqual(['flash', 'steel']);
    expect(kinds(struck('sentinelstone'))).toEqual(['dust', 'stones']);
    expect(kinds(struck('crystalcrawler'))).toEqual(['dust', 'shards']);
    expect(kinds(struck('mimic'))).toEqual(['dust', 'splinters']);
  });

  it('keeps Warlock shadow distinct from the Mage’s flames', () => {
    for (const t of ['skeleton', 'bandit', 'kingdong'] as const) expect(kinds(struck(t, 'warlock'))).toEqual(['arcane', 'nova']);
    expect(kinds(struck('bandit', 'mage', 'fire'))).toEqual(['embers', 'flare', 'soot']);
  });

  it('is as much as was asked for', () => {
    const at = (p: keyof typeof PARTICLES) => ((settings.particles = p), struck('bandit').gore ?? 0);
    expect([at('off'), at('low'), at('medium'), at('high'), at('ultra')]).toEqual([0, 25, 46, 70, 133]);
  });
});

describe('particles from live combat', () => {
  const makeEffects = () => new Effects(new THREE.Scene(), new THREE.Texture(), () => false);

  it('shows rising embers where a real Mage bolt hits, even without an element tag', () => {
    const s = arena({ classId: 'mage', foes: [['skeleton', 21, 13]], still: true });
    const hit = only(s.press({ attack: true, aim: 0 }, 1), 'hit');
    expect(hit).toMatchObject([{ targetId: s.foes[0].id, how: 'strike' }]);
    const fx = makeEffects();
    fx.handle(hit[0], s.sim.state);
    expect(kinds(fx.specks.tally())).toEqual(['embers', 'flare', 'soot']);
  });

  it('catches the actual burn and chill applications from untagged weapon hits', () => {
    const s = arena({ foes: [['skeleton', 19.3, 13], ['skeleton', 23, 13]], boons: ['pitch', 'bite'], still: true });
    const [hit, untouched] = s.foes;
    hit.hp = hit.maxHp = 200;
    const fx = makeEffects();
    s.press({ attack: true, aim: 0 });
    expect(hit.burn).toBeGreaterThan(0);
    expect(hit.chill).toBeGreaterThan(0);
    fx.watch(untouched);
    expect(fx.specks.tally()).toEqual({});
    fx.watch(hit);
    const emitted = fx.specks.tally();
    expect(kinds(emitted)).toEqual(['blaze', 'embers', 'icechips', 'rime']);
    fx.watch(hit);
    expect(fx.specks.tally()).toEqual(emitted);
  });

  it('shows cold damage as ice fragments and pale vapor, not a reskinned staff flash', () => {
    expect(kinds(struck('bandit', 'mage', 'cold'))).toEqual(['frost', 'icechips', 'rime']);
  });

  it('shows a different particle cue at full draw and a charged release, but not a tap', () => {
    const s = arena({ classId: 'archer' });
    const fx = makeEffects();
    const tap = only(s.press({ attack: true, aim: 0 }, 1), 'shot');
    expect(tap).toMatchObject([{ heavy: false }]);
    fx.handle(tap[0], s.sim.state);
    expect(fx.specks.tally()).toEqual({});
    const ready = only(s.step(1.3, { attack: true, aim: 0 }), 'charged');
    expect(ready).toHaveLength(1);
    fx.handle(ready[0], s.sim.state);
    expect(kinds(fx.specks.tally())).toEqual(['flash', 'steel']);
    fx.clear();
    const shot = only(s.step(0.2), 'shot');
    expect(shot).toMatchObject([{ heavy: true }]);
    fx.handle(shot[0], s.sim.state);
    expect(kinds(fx.specks.tally())).toEqual(['puff', 'steel']);
  });
});

describe('the Particles setting', () => {
  it('is Ultra for saves that have none, and is kept', () => {
    for (const raw of [{}, { volume: 0.3 }, { particles: 'lots' }, { particles: 'constructor' }]) expect(readSettings(raw).particles).toBe('ultra');
    expect(readSettings({ particles: 'off' }).particles).toBe('off');
  });

  it('caps every particle, at once when turned down', () => {
    expect(Object.values(PARTICLES).map((p) => p.most)).toEqual([0, 250, 500, 900, 1800]);
    const specks = new Specks(new THREE.Scene());
    const total = () => Object.values(specks.tally()).reduce((a, b) => a + b, 0);
    for (const p of ['ultra', 'high', 'medium', 'low', 'off'] as const) {
      settings.particles = p;
      specks.update(1 / 60);
      expect(total()).toBeLessThanOrEqual(PARTICLES[p].most);
      specks.burst('stones', 3000, 0, 1, 0);
      expect(total()).toBe(PARTICLES[p].most);
    }
  });
});
