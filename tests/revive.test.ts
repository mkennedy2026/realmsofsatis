import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/sim/dungeon/levels';
import { PER_ALLY, RITE_REST, RITE_TIME } from '../src/sim/revive';
import type { PlayerInput, PlayerState, SimEvent } from '../src/sim/types';
import { Simulation, TICK } from '../src/sim/world';
import { CollisionMap } from '../src/sim/collision';

const idle: PlayerInput = { moveX: 0, moveY: 0, aim: 0, attack: false, block: false, dodge: false, drink: false, ability: false, use: false, choose: -1, order: null };
const hold: PlayerInput = { ...idle, use: true };
const built = LEVELS[0].build!(777);

function party(classId: 'knight' | 'paladin' = 'knight', perks: ('rite')[] = []) {
  const sim = new Simulation(built, 5);
  const a = sim.addPlayer("a", classId, {}, { perks });
  const b = sim.addPlayer('b');
  sim.setParty(2);
  return { sim, a, b };
}
const fell = (p: PlayerState) => Object.assign(p, { hp: 0, action: 'dead' });
const run = (sim: Simulation, seconds: number, a: PlayerInput): SimEvent[] => {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / TICK); i++) events.push(...sim.step({ a, b: idle }));
  return events;
};

describe('a body beside something', () => {
  it('does not keep anyone from it when there is no raising them', () => {
    const { sim, a, b } = party();
    const chest = sim.state.chests.find((c) => !c.open && c.kind !== 'mimic' && !sim.state.enemies.some((e) => e.roomId === c.roomId) && !built.puzzles.some((q) => q.roomId === c.roomId))!;
    Object.assign(a, { x: chest.x, y: chest.y + 0.9 });
    Object.assign(fell(b), { x: a.x + 0.2, y: a.y + 0.3 });
    sim.state.stones = 0;
    run(sim, 0.1, idle);
    const events = run(sim, 0.5, hold);
    expect(events.some((e) => e.type === 'denied' && e.why === 'stone')).toBe(false);
    expect(chest.open).toBe(true);
  });
});

describe('foes and the size of a party', () => {
  it('leaves one alone as it always was, and hardens every foe for more', () => {
    const alone = new Simulation(built, 5);
    const five = new Simulation(built, 5);
    five.setParty(5);
    alone.setParty(1);
    expect(alone.state.enemies.length).toBeGreaterThan(20);
    five.state.enemies.forEach((e, i) => {
      expect(e.maxHp).toBe(Math.round(alone.state.enemies[i].maxHp * (1 + PER_ALLY * 4)));
      expect(e.hp).toBe(e.maxHp);
    });
  });

  it('keeps the share of health a foe has lost when someone leaves', () => {
    const { sim } = party();
    const foe = sim.state.enemies[0];
    foe.hp = Math.round(foe.maxHp / 2);
    sim.setParty(1);
    expect(foe.hp / foe.maxHp).toBeCloseTo(0.5, 1);
  });

  it('puts out one revival stone for a party, none for one alone, and never a second', () => {
    const stones = (s: Simulation) => s.state.things.filter((t) => t.kind === 'revival');
    const sim = new Simulation(built, 5);
    sim.addPlayer('a');
    sim.setParty(1);
    expect(stones(sim)).toHaveLength(0);
    sim.setParty(3);
    expect(stones(sim)).toHaveLength(1);
    sim.setParty(1);
    sim.setParty(4);
    expect(stones(sim)).toHaveLength(1);
  });

  it('puts the stone where it can be walked to', { timeout: 30_000 }, () => {
    for (let seed = 1; seed <= 25; seed++) {
      const d = LEVELS[0].build!(seed);
      const sim = new Simulation(d, seed);
      sim.setParty(2);
      const stone = sim.state.things.find((t) => t.kind === 'revival')!;
      expect(stone, `seed ${seed}`).toBeDefined();
      expect(new CollisionMap(d).isFree(stone.x, stone.y, 0.3), `seed ${seed}`).toBe(true);
    }
  });

  it('is picked up by using it, and is then carried', () => {
    const { sim, a } = party();
    const stone = sim.state.things.find((t) => t.kind === 'revival')!;
    Object.assign(a, { x: stone.x, y: stone.y });
    const events = run(sim, 0.2, hold);
    expect(sim.state.stones).toBe(1);
    expect(events.some((e) => e.type === 'stone')).toBe(true);
    expect(sim.state.things.some((t) => t.kind === 'revival')).toBe(false);
  });
});

describe('bringing back the fallen', () => {
  const ready = (classId: 'knight' | 'paladin' = 'knight', perks: ('rite')[] = []) => {
    const t = party(classId, perks);
    fell(t.b);
    Object.assign(t.b, { x: t.a.x + 0.8, y: t.a.y });
    return t;
  };

  it('takes a stone and a few seconds', () => {
    const { sim, a, b } = ready();
    sim.state.stones = 1;
    run(sim, RITE_TIME - 0.3, hold);
    expect(b.action).toBe('dead');
    expect(a.raising?.time).toBeGreaterThan(3);
    const events = run(sim, 0.6, hold);
    expect(b.action).toBe('idle');
    expect(b.hp).toBeGreaterThan(0);
    expect(b.hp).toBeLessThan(b.maxHp / 2);
    expect(sim.state.stones).toBe(0);
    expect(events.some((e) => e.type === 'revived')).toBe(true);
  });

  it('cannot be done with nothing', () => {
    const { sim, b } = ready();
    const events = run(sim, RITE_TIME + 1, hold);
    expect(b.action).toBe('dead');
    expect(events.filter((e) => e.type === 'denied')).toHaveLength(1);
  });

  it.each([['moving', { ...hold, moveX: 1 }], ['striking', { ...hold, attack: true }], ['letting go', idle]])('is lost by %s', (_, input) => {
    const { sim, a, b } = ready();
    sim.state.stones = 1;
    run(sim, RITE_TIME - 0.5, hold);
    run(sim, 0.1, input);
    expect(a.raising).toBeNull();
    expect(b.action).toBe('dead');
    expect(sim.state.stones).toBe(1);
  });

  it('starts over after a blow', () => {
    const { sim, a, b } = ready();
    sim.state.stones = 1;
    run(sim, RITE_TIME - 0.5, hold);
    a.hp -= 5;
    run(sim, 1, hold);
    expect(b.action).toBe('dead');
    expect(a.raising!.time).toBeLessThan(1.2);
  });

  it('needs no stone for a paladin with the rite, which then has to come back', () => {
    const { sim, a, b } = ready('paladin', ['rite']);
    run(sim, RITE_TIME + 0.2, hold);
    expect(b.action).toBe('idle');
    expect(a.riteRest).toBeGreaterThan(RITE_REST - 1);
    run(sim, 0.1, idle);
    fell(b);
    Object.assign(b, { x: a.x + 0.8, y: a.y });
    run(sim, RITE_TIME + 0.2, hold);
    expect(b.action).toBe('dead');
  });

  it('is not the paladin\'s without having bought it', () => {
    const { sim, b } = ready('paladin');
    run(sim, RITE_TIME + 0.2, hold);
    expect(b.action).toBe('dead');
  });
});
