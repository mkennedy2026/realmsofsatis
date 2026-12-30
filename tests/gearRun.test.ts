/** A run in which nothing to wear or hold is ever found: what chests, foes and the merchant give instead, and to whom. */
import { describe, expect, it } from 'vitest';
import { BOONS } from '../src/sim/data/boons';
import { ARMS_COINS, CHEST_COINS, CURSED_COINS, ELITE_PURSE, EXPLORED, PRICES, PURSE, SPOILS, VAULT_COINS } from '../src/sim/data/coins';
import { LEVELS } from '../src/sim/dungeon/levels';
import type { DungeonBuilder } from '../src/sim/dungeon/builder';
import { inReach, plunder } from '../src/sim/loot';
import { NO_INPUT, type Chest, type EnemyTypeId, type PlayerInput, type PlayerState, type SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { arena, count, only, type Setting } from './arena';
import { broken } from './invariants';
import { makeBot } from './bot';

function table(kind: Chest['kind'], party = 2, fortune?: number) {
  const { sim, me, room } = arena({ at: { x: 18, y: 13 } });
  const all = [me];
  for (let i = 2; i <= party; i++) all.push(Object.assign(sim.addPlayer(`p${i}`, 'knight'), { x: 18 + (i - 1) * 2, y: 16 }));
  for (const p of all) p.flasks = 0;
  sim.state.chests = [{ id: 0, x: 18, y: 12, roomId: room, kind, open: false, curse: kind === 'cursed' ? 'thirst' : null }];
  if (fortune !== undefined) sim.state.fortune = fortune;
  const step = (inputs: Record<string, Partial<PlayerInput>> = {}) => {
    const events = sim.step(Object.fromEntries(all.map((p) => [p.playerId, { ...NO_INPUT, aim: p.facing, ...inputs[p.playerId] }])));
    expect(broken(sim, events)).toBeNull();
    return events;
  };
  const press = (p: PlayerState, input: Partial<PlayerInput> = { use: true }) => [...step({ [p.playerId]: input }), ...step()];
  return { sim, all, step, press };
}
/** Whether opening one with this luck brings a power. */
const brings = (fortune: number) => {
  const { sim, all: [me], press } = table('arms', 1, fortune);
  press(me);
  return sim.state.things.some((t) => t.kind === 'relic');
};
const lucks = Array.from({ length: 200 }, (_, i) => i * 7919 + 1);
const POWER = lucks.find(brings)!;
const PLAIN = lucks.find((f) => !brings(f))!;

describe('a chest that used to hold arms', () => {
  it('holds a power about one time in three, and otherwise coins and a flask', () => {
    const share = lucks.filter(brings).length / lucks.length;
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.5);
  });

  it('gives each of a party their own choice of power, once', () => {
    const { sim, all, press } = table('arms', 3, POWER);
    const events = press(all[0]);
    expect(only(events, 'coins')).toMatchObject([{ actorId: -1, amount: CHEST_COINS }]);
    for (const p of all) {
      const relic = sim.state.things.find((t) => t.kind === 'relic')!;
      Object.assign(p, { x: relic.x, y: relic.y + 0.4 });
      press(p);
      expect(p.offer!.every((id) => BOONS[id].kind === 'power')).toBe(true);
      press(p, { choose: 0 });
      expect(p.boons).toHaveLength(1);
    }
    expect(sim.state.things).toEqual([]);
  });

  it('or pays everyone once and gives each a flask, the fallen too', () => {
    const { sim, all, press } = table('arms', 3, PLAIN);
    const [a, b, c] = all;
    b.flasks = b.flaskCap;
    Object.assign(c, { hp: 0, action: 'dead' });
    const events = press(a);
    expect(only(events, 'coins')).toMatchObject([{ actorId: -1, amount: CHEST_COINS + ARMS_COINS }]);
    expect([a.coins, b.coins, c.coins]).toEqual([CHEST_COINS + ARMS_COINS, CHEST_COINS + ARMS_COINS, 0]);
    expect([a.flasks, b.flasks, c.flasks]).toEqual([1, b.flaskCap, 1]);
    expect(sim.state.phials).toMatchObject([{ for: b.id }]);
  });

  it('in the vault beside the relic is always flasks and a good many coins, or there would be no choosing', () => {
    for (const fortune of [POWER, PLAIN]) {
      const s = arena({
        at: { x: 34, y: 16.4 },
        build: (b: DungeonBuilder) => {
          const [one, two] = [b.room('One', 33, 6, 36, 10, undefined, undefined, { role: 'vault' }), b.room('Two', 33, 14, 36, 18, undefined, undefined, { role: 'vault' })];
          b.chest(35, 8, one, 'power');
          b.chest(35, 16, two, 'arms');
          b.fork(one, two);
        },
      });
      s.sim.state.fortune = fortune;
      s.me.flasks = 0;
      s.press({ use: true });
      expect(s.me.coins).toBe(CHEST_COINS + VAULT_COINS);
      expect(s.me.flasks + s.sim.state.phials.length).toBe(2);
      expect(s.sim.state.things).toEqual([]);
    }
  });
});

describe('a cursed chest', () => {
  it('holds a power, a flask for each and the coins once, and curses only whoever opened it', () => {
    const { sim, all, press } = table('cursed');
    const [a, b] = all;
    const events = press(a);
    expect(only(events, 'coins')).toMatchObject([{ actorId: -1, amount: CURSED_COINS }]);
    expect([a.flasks, b.flasks]).toEqual([1, 1]);
    expect(sim.state.things.map((t) => t.kind)).toEqual(['relic']);
    expect([a.curse?.id, b.curse]).toEqual(['thirst', null]);
  });
});

const slay = (type: EnemyTypeId, more: Setting = {}, found = 0, party = 1, fortune = 1) => {
  const s = arena({ foes: [[type, 20, 13]], still: true, ...more });
  const others = Array.from({ length: party - 1 }, (_, i) => s.sim.addPlayer(`p${i + 2}`));
  s.sim.state.fortune = fortune;
  const events: SimEvent[] = [];
  plunder(s.sim.state, s.d, s.foes[0], events, s.me.id, found);
  return { ...s, others, events };
};

describe('what a foe leaves', () => {
  it('is coins for whoever felled it, and now and then a flask or more coins', () => {
    const kills = lucks.map((f) => slay('bandit', {}, 0, 2, f));
    for (const { me, others, events } of kills) {
      expect(only(events, 'coins'), 'one purse').toHaveLength(1);
      expect([PURSE.bandit, PURSE.bandit * 3]).toContain(me.coins);
      expect(others[0].coins).toBe(0);
    }
    const flasks = kills.filter((k) => k.sim.state.phials.length).length;
    const purses = kills.filter((k) => k.me.coins > PURSE.bandit).length;
    expect(Math.min(flasks, purses)).toBeGreaterThan(5);
    expect((flasks + purses) / kills.length).toBeGreaterThan(SPOILS.bandit - 0.12);
    expect((flasks + purses) / kills.length).toBeLessThan(SPOILS.bandit + 0.12);
  });

  it('is always something more from an elite or a mimic, and a single flask that anyone may pick up', () => {
    for (const [type, more, purse] of [['bandit', { foes: [['bandit', 20, 13, { elite: 'stout' }]] }, PURSE.bandit * ELITE_PURSE], ['mimic', {}, PURSE.mimic]] as [EnemyTypeId, Setting, number][]) {
      for (const f of lucks.slice(0, 30)) {
        const { sim, me, others } = slay(type, more, 0, 3, f);
        expect(me.coins > purse || sim.state.phials.length === 1, type).toBe(true);
        expect(sim.state.phials.every((o) => o.for === undefined)).toBe(true);
        expect(sim.state.things).toEqual([]);
        expect(others.map((p) => p.coins)).toEqual([0, 0]);
      }
    }
  });

  it.each(['warlord', 'bonecaller', 'twin', 'minerboss'] as const)('is shared if it was the %s in a lair: coins once and a flask each', (type) => {
    const s = slay(type, { role: 'lair' }, 0, 2);
    const [other] = s.others;
    expect(only(s.events, 'coins')).toMatchObject([{ actorId: -1, amount: PURSE[type] }]);
    expect([s.me.coins, other.coins]).toEqual([PURSE[type], PURSE[type]]);
    expect(s.sim.state.phials.map((o) => o.for).sort()).toEqual([s.me.id, other.id].sort());
  });

  it.each(['dutchman', 'kingdong'] as const)('is one power for the first to take it if it was the %s, and more coins the more was explored', (type) => {
    const s = slay(type, {}, 1, 2);
    const [other] = s.others;
    expect([s.me.coins, other.coins]).toEqual([PURSE[type] + EXPLORED, 0]);
    expect(slay(type, {}, 0.5).me.coins).toBe(PURSE[type] + EXPLORED / 2);
    expect(only(s.events, 'relic')).toHaveLength(1);
    const relic = s.sim.state.things.find((t) => t.kind === 'relic')!;
    Object.assign(other, { x: relic.x, y: relic.y });
    Object.assign(s.me, { x: relic.x - 0.5, y: relic.y });
    s.foes[0].hp = 0;
    s.foes[0].action = 'dead';
    expect(inReach(s.sim.state, s.d, s.me)).toHaveProperty('thing');
    s.sim.step({ p2: { ...NO_INPUT, use: true } });
    expect(other.offer).toHaveLength(3);
    expect(s.sim.state.things).not.toContain(relic);
    expect(inReach(s.sim.state, s.d, s.me)).toBeNull();
  });
});

describe('the merchant', () => {
  const shop = (more: Setting = {}) => {
    const s = arena({ role: 'merchant', build: (b, room) => [0, 1, 2, 3].forEach((mark) => b.thing('ware', 12 + mark * 4, 10, room, mark)), ...more });
    s.step(0.1);
    return { ...s, wares: s.sim.state.things.map((t) => t.ware) };
  };

  it('sells flasks, gifts and powers, no two alike, at one price for each kind', () => {
    for (let seed = 1; seed < 40; seed++) {
      const { wares } = shop({ seed, classId: 'archer', perks: ['ware'] });
      expect(wares.map((w) => w?.kind)).toEqual(['flask', 'boon', 'boon', 'boon']);
      const ids = wares.flatMap((w) => (w?.kind === 'boon' ? [w.id] : []));
      expect(new Set(ids).size).toBe(3);
      for (const w of wares) if (w?.kind === 'boon') expect(w.price).toBe(PRICES[BOONS[w.id].kind]);
    }
  });

  it('does not sell anyone what is of no use to them', () => {
    const { sim, step } = shop({ perks: ['ware'] });
    const other = sim.addPlayer('p2', 'mage');
    const ware = sim.state.things[3];
    ware.ware = { kind: 'boon', id: 'whirl', price: 1 };
    Object.assign(other, { x: ware.x, y: ware.y + 1.1, coins: 50 });
    const events = sim.step({ p2: { ...NO_INPUT, use: true } });
    expect(only(events, 'denied')).toMatchObject([{ actorId: other.id }]);
    expect([other.coins, other.boons]).toEqual([50, []]);
    step(0.1);
  });
});

describe('a whole run', () => {
  it('never puts a thing to hold in anyone\'s way, and leaves them with what they set out with', { timeout: 120_000 }, () => {
    for (const { build, number } of LEVELS) {
      if (!build) continue;
      const seed = number === 2 ? 2 : 3;
      const sim = new Simulation(build(seed), seed, 'squire', number);
      const me = sim.addPlayer('p', 'knight', {}, { worn: { suit: 'bastionplate', marks: {} } });
      const was = JSON.stringify([me.gear, me.worn]);
      const bot = makeBot(sim, 'p', { explore: true });
      const seen: SimEvent[] = [];
      for (let t = 0; t < 60 * 100 && sim.state.phase === 'playing'; t++) {
        me.hp = me.action === 'dead' ? 0 : me.maxHp;
        const events = sim.step({ p: bot() });
        expect(broken(sim, events)).toBeNull();
        seen.push(...events);
      }
      expect(count(seen, 'death')).toBeGreaterThan(5);
      expect(count(seen, 'chestOpened')).toBeGreaterThan(0);
      for (const type of ['spoils', 'taken', 'equipped', 'discarded'] as string[]) expect(seen.some((e) => e.type === type), type).toBe(false);
      expect(JSON.stringify([me.gear, me.worn])).toBe(was);
    }
  });
});
