import { describe, expect, it } from 'vitest';
import { attackDuration, attackOf } from '../src/sim/combat';
import { CUT, THROW, WHIRL } from '../src/sim/data/enemies';
import { buildDutchesDungeon } from '../src/sim/dungeon/dutches';
import { angleDiff } from '../src/sim/math';
import { Simulation } from '../src/sim/world';

function captainAt(gap: number) {
  const sim = new Simulation(buildDutchesDungeon(1), 1);
  const captain = sim.state.enemies.find(e => e.type === 'dutchman')!;
  const hero = sim.addPlayer('hero');
  Object.assign(hero, { x: captain.x, y: captain.y + gap, hp: 10000, maxHp: 10000 });
  expect(sim.map.clearShot(captain.x, captain.y, hero.x, hero.y, 0.4)).toBe(true);
  sim.state.enemies = [captain];
  sim.state.rooms[captain.roomId].introduced = true;
  Object.assign(captain, { targetId: hero.id, mode: 'chase', facing: Math.PI / 2, cooldown: 0 });
  const step = (ticks: number) => Array.from({ length: ticks }, () => sim.step({})).flat();
  return { sim, captain, hero, step };
}

describe('the Flying Dutchman above half health', () => {
  it('closes ground and wheels toward a player at the far end of the hall', () => {
    const { captain, step } = captainAt(15);
    captain.facing = 0;
    const from = captain.y;
    step(12);
    expect(captain.y - from, 'metres closed in 200ms').toBeGreaterThan(0.60);
    expect(Math.abs(angleDiff(Math.PI / 2, captain.facing)), 'radians left to turn after 200ms').toBeLessThan(0.5);
  });

  it('uses a clear midrange anchor opportunity without waiting for another AI roll', () => {
    const { captain, step, sim } = captainAt(6);
    captain.think = 0.7;
    step(1);
    expect(captain).toMatchObject({ action: 'attack', move: THROW, actionTime: 0 });
    const by = attackOf(captain);
    step(33);
    expect(captain.actionTime).toBeLessThan(by.windup);

    // After the throw, close the gap instead of throwing the anchor twice in a row.
    Object.assign(captain, { actionTime: attackDuration(by) - 1 / 120 });
    sim.state.rng = 1;
    step(1);
    captain.cooldown = 0;
    captain.think = 0;
    const start = captain.y;
    step(8);
    expect(captain.action).toBe('move');
    expect(captain.y).toBeGreaterThan(start);
  });

  it('keeps the anchor punish window but spends less time circling once recovered', () => {
    const { captain, step, sim } = captainAt(2);
    Object.assign(captain, { action: 'attack', move: WHIRL, actionTime: 2.2 });
    step(45); // 0.75 s into the existing 0.8 s recovery
    expect(captain.action).toBe('attack');
    sim.state.rng = 1;
    step(4);
    expect(captain.action).not.toBe('attack');
    expect(captain.cooldown, 'seconds of extra idle/strafe time on Knight').toBeLessThan(1.15);
    expect(captain.cooldown).toBeGreaterThan(0.6);
  });

  it('does not repeat the anchor whirl even when the next close-range roll favors it', () => {
    const { captain, step, sim } = captainAt(2);
    captain.move = WHIRL;
    sim.state.rng = 1; // next roll is in the close-range whirl band
    step(1);
    expect(captain).toMatchObject({ action: 'attack', move: CUT });
  });

  it('can use the fog to close long range, then shows a full cutlass windup on reappearance', () => {
    const { captain, step, sim } = captainAt(11);
    captain.think = 0;
    sim.state.rng = 4; // favors the fog over continuing to pursue
    expect(step(1).some(e => e.type === 'vanished')).toBe(true);
    expect(step(48).some(e => e.type === 'appear')).toBe(false);
    expect(step(12).some(e => e.type === 'appear')).toBe(true);
    expect(captain).toMatchObject({ action: 'attack', move: CUT });
    expect(captain.actionTime).toBeLessThan(0.10);
  });
});

function armoredAt(gap: number) {
  const sim = new Simulation(buildDutchesDungeon(1), 1);
  const armored = sim.state.enemies.find(e => e.type === 'armored')!;
  const hallSpawn = sim.state.enemies.find(e => e.type === 'dutchman')!;
  const hero = sim.addPlayer('hero');
  const { x, y, roomId } = hallSpawn;
  sim.state.enemies = [armored];
  Object.assign(armored, { x, y, roomId, targetId: hero.id, mode: 'chase', cooldown: 0 });
  Object.assign(hero, { x, y: y + gap });
  const step = (ticks: number) => { for (let i = 0; i < ticks; i++) sim.step({}); };
  return { armored, hero, step };
}

describe('Dutches armored knights', () => {
  it('close more than 2.4 metres in a second on clear ground', () => {
    const { armored, step } = armoredAt(7);
    armored.facing = Math.PI / 2;
    const from = armored.y;
    step(60);
    expect(armored.y - from).toBeGreaterThan(2.4);
  });

  it('turn to threaten a hero behind them in under two-thirds of a second', () => {
    const { armored, hero, step } = armoredAt(1.55);
    armored.facing = -Math.PI / 2;
    step(39);
    expect(armored).toMatchObject({ action: 'attack', move: 0 });
    expect(attackOf(armored).windup).toBeGreaterThan(0.7);
    expect(hero.hp).toBe(hero.maxHp);
  });
});
