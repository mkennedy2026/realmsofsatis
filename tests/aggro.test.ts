import { describe, expect, it } from 'vitest';
import { harm, strike } from '../src/sim/combat';
import { DungeonBuilder } from '../src/sim/dungeon/builder';
import { NO_INPUT, type EnemyTypeId } from '../src/sim/types';
import { Simulation } from '../src/sim/world';

function fight(type: EnemyTypeId = 'armored', gated = false) {
  const b = new DungeonBuilder(42, 28);
  const hall = b.room('Hall', 4, 4, 19, 19);
  b.room('Annex', 24, 4, 36, 19);
  b.carve(20, 10, 23, 12);
  if (gated) b.barrier('gate', 22, 10, 22, 12, hall);
  b.playerSpawn(13, 11);
  b.playerSpawn(9, 11);
  b.enemy(type, 10, 11, hall, 0);
  const sim = new Simulation(b.build(), 5);
  const first = Object.assign(sim.addPlayer('first', 'knight'), { x: 13, y: 11, hp: 1000, maxHp: 1000 });
  const second = Object.assign(sim.addPlayer('second', 'knight'), { x: 34, y: 15, hp: 1000, maxHp: 1000 });
  const [foe] = sim.state.enemies;
  const tick = (input: Partial<typeof NO_INPUT> = {}) => sim.step({ first: NO_INPUT, second: { ...NO_INPUT, ...input } });
  const wait = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 60); i++) tick(); };
  wait(0.1);
  expect(foe.targetId).toBe(first.id);
  Object.assign(second, { x: 9, y: 11 });
  Object.assign(foe, { cooldown: 99, trick: 99, hp: 1000, maxHp: 1000 });
  return { first, second, foe, sim, tick, wait };
}

describe('co-op aggro', () => {
  it('turns on a second player who lands melee hits from behind', () => {
    const { first, second, foe, tick } = fight();
    expect(foe.targetId).toBe(first.id);
    let landed = false;
    for (let i = 0; i < 120 && foe.targetId !== second.id; i++) {
      const close = Math.hypot(foe.x - second.x, foe.y - second.y) < 1.4;
      const aim = Math.atan2(foe.y - second.y, foe.x - second.x);
      const events = tick({ attack: close, aim, moveX: close ? 0 : Math.cos(aim), moveY: close ? 0 : Math.sin(aim) });
      landed ||= events.some((ev) => ev.type === 'hit' && ev.sourceId === second.id && ev.targetId === foe.id);
    }
    expect(landed).toBe(true);
    expect(foe.targetId).toBe(second.id);
  });

  it('lets a player take aggro back when the other stops attacking', () => {
    const { first, second, foe, wait } = fight();
    harm(foe, 35, second.id, 'cold', []);
    wait(0.6);
    expect(foe.targetId).toBe(second.id);
    wait(4);
    strike(first, foe, []);
    strike(first, foe, []);
    wait(0.7);
    expect(foe.targetId).toBe(first.id);
  });

  it('does not flip back and forth on matched damage', () => {
    const { first, second, foe, wait } = fight();
    for (let i = 0; i < 5; i++) {
      harm(foe, 20, second.id, 'cold', []);
      harm(foe, 20, first.id, 'cold', []);
      wait(0.3);
      expect(foe.targetId).toBe(first.id);
    }
  });

  it('finishes its committed attack before switching to a new attacker', () => {
    const { first, second, foe, wait } = fight();
    Object.assign(foe, { action: 'attack', actionTime: 0, move: 0 });
    harm(foe, 40, second.id, 'cold', []);
    wait(0.1);
    expect(foe.action).toBe('attack');
    expect(foe.targetId).toBe(first.id);
    wait(2);
    expect(foe.targetId).toBe(second.id);
  });

  it('does not switch to someone behind a closed gate', () => {
    const { first, second, foe, sim, wait } = fight('armored', true);
    Object.assign(second, { x: 25, y: 11 });
    expect(sim.map.lineOfSight(foe.x, foe.y, second.x, second.y)).toBe(false);
    harm(foe, 80, second.id, 'cold', []); // lingering damage from the far side
    wait(1.2);
    expect(foe.targetId).toBe(first.id);
  });

  it('lets a boss switch to another attacker in its hall, not one across the threshold', () => {
    const { first, second, foe, wait } = fight('warlord');
    // Let the normal entrance finish before testing active combat.
    wait(7);
    expect(foe.intro).toBe(0);
    Object.assign(second, { x: 25, y: 11 });
    harm(foe, 80, second.id, 'cold', []);
    wait(0.6);
    expect(foe.targetId).toBe(first.id);
    Object.assign(second, { x: 9, y: 11 });
    harm(foe, 25, second.id, 'cold', []);
    wait(0.6);
    expect(foe.targetId).toBe(second.id);
  });
});
