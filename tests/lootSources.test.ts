/** One purse per kill, and one flask if there is any. Only lair bosses and chests share what they give. */
import { describe, expect, it } from 'vitest';
import { CHEST_COINS, PURSE } from '../src/sim/data/coins';
import { PUZZLE_XP } from '../src/sim/data/xp';
import { GIFT_CHESTS } from '../src/sim/loot';
import { arena, only } from './arena';

/** Luck with which an ordinary foe has its purse and nothing more, and with which an elite has a flask. */
const NOTHING = 11;
const FLASK = 7;

it('shares a puzzle prize’s bonus flask, reserving overflow for the player at capacity', () => {
  const { sim, me, press, step } = arena({ role: 'puzzle', build: (b, room) => {
    b.puzzle('lamps', room, 18, 12, { seconds: 6 });
    b.thing('lamp', 19.2, 13, room, 0);
    b.chest(18, 12, room, 'prize');
  } });
  const ally = sim.addPlayer('p2');
  const distant = Object.assign(sim.addPlayer('p3'), { flasks: 0 });
  me.flasks = 0;
  ally.flasks = ally.flaskCap;
  const [prize] = sim.state.chests;
  for (let i = 1; i <= GIFT_CHESTS; i++) sim.state.chests.push({ ...prize, roomId: 0, id: i, x: 12 + i, y: 29, open: true });
  expect(only(press({ use: true }), 'denied')).toMatchObject([{ why: 'sealed' }]);
  const solved = press({ attack: true, aim: 0 });
  expect(only(solved, 'xp')).toMatchObject([{ amount: PUZZLE_XP }]);
  sim.state.fortune = 7; // Bonus flask in a coin chest.
  const events = press({ use: true });
  expect(only(events, 'chestOpened')).toHaveLength(1);
  expect([me.coins, ally.coins]).toEqual([2 * CHEST_COINS, 2 * CHEST_COINS]);
  expect([me.flasks, distant.flasks]).toEqual([1, 1]);
  expect(sim.state.phials).toMatchObject([{ for: ally.id }]);
  ally.flasks--;
  Object.assign(ally, { x: 18, y: 12.8 });
  step(0.5);
  expect([me.flasks, ally.flasks, sim.state.phials.length]).toEqual([1, ally.flaskCap, 0]);
});

it.each(['bandit', 'deepminer'] as const)('leaves a single flask from an elite %s that a teammate can claim just once', (type) => {
  const { sim, me, foes: [foe], step, press } = arena({ foes: [[type, 19.2, 13, { elite: 'stout' }]], still: true });
  const ally = sim.addPlayer('p2');
  me.flasks = ally.flasks = 0;
  foe.hp = 1;
  sim.state.fortune = FLASK;
  Object.assign(ally, { x: foe.x, y: foe.y + 0.5 });
  const events = press({ attack: true, aim: 0 }, 0.3);
  expect(only(events, 'death')).toHaveLength(1);
  Object.assign(ally, { x: foe.x, y: foe.y });
  events.push(...step(1));
  expect(only(events, 'flask')).toMatchObject([{ actorId: ally.id }]);
  expect([me.flasks, ally.flasks, sim.state.phials]).toEqual([0, 1, []]);
});

describe.each(['warlord', 'bonecaller', 'twin', 'minerboss'] as const)('the %s in a lair', (type) => {
  function lair() {
    const s = arena({ role: 'lair', foes: [[type, 19.2, 13]], still: true });
    s.sim.state.rooms[s.room].introduced = true;
    const ally = s.sim.addPlayer('p2', 'archer');
    const fallen = Object.assign(s.sim.addPlayer('p3'), { hp: 0, action: 'dead' });
    Object.assign(s.foes[0], { hp: 1, action: 'stagger', staggerFor: 2, targetId: s.me.id, mode: 'chase' });
    const kill = () => s.press({ attack: true, aim: 0 });
    return { ...s, ally, fallen, kill };
  }

  it('pays the standing party once, like a chest', () => {
    const { me, ally, fallen, kill } = lair();
    const events = kill();
    expect(only(events, 'death')).toHaveLength(1);
    expect([me.coins, ally.coins, fallen.coins]).toEqual([PURSE[type], PURSE[type], 0]);
    expect(only(events, 'coins')).toMatchObject([{ actorId: -1, amount: PURSE[type] }]);
  });

  it('gives each a flask, reserving just the one that did not fit', () => {
    const { sim, me, ally, fallen, kill } = lair();
    for (const p of [me, fallen]) p.flasks = 0;
    ally.flasks = ally.flaskCap;
    const events = kill();
    expect(only(events, 'flask').map((e) => e.actorId)).toEqual([me.id, fallen.id]);
    expect([me.flasks, ally.flasks, fallen.flasks]).toEqual([1, ally.flaskCap, 1]);
    expect(sim.state.phials).toMatchObject([{ for: ally.id }]);
  });
});

describe('personal purses', () => {
  it('pays only the caster for a crate smashed by a fireball blast', () => {
    const { sim, me, step } = arena({ classId: 'mage', foes: [['armored', 22, 13]], still: true, build: (b) => b.prop('crate', 21.7, 14) });
    const ally = Object.assign(sim.addPlayer('p2'), { x: 21.7, y: 15 });
    sim.state.fortune = 7; // Coins in the crate.
    const events = step(2.2, (t) => ({ attack: t < 1, aim: 0 }));
    expect(only(events, 'smashed')).toMatchObject([{ found: 'coins' }]);
    expect(me.coins).toBeGreaterThan(0);
    expect(ally.coins).toBe(0);
    expect(only(events, 'coins')).toMatchObject([{ actorId: me.id }]);
  });

  it('credits a bound skeleton’s kill to its warlock, not a nearer ally', () => {
    const { sim, me, foes: [foe], press } = arena({ classId: 'warlock', foes: [['bandit', 22, 13]], still: true });
    const ally = Object.assign(sim.addPlayer('p2'), { x: 22, y: 14 });
    foe.hp = 1;
    sim.state.fortune = NOTHING;
    const events = press({ block: true, aim: 0 }, 5);
    expect(only(events, 'death')).toMatchObject([{ actorId: foe.id, by: sim.state.servants[0].id }]);
    expect([me.coins, ally.coins]).toEqual([PURSE.bandit, 0]);
  });

  it('gives an unclaimed kill to just the nearest standing player', () => {
    const { sim, me, foes: [foe], step } = arena({ foes: [['deepminer', 23, 13]], still: true });
    const near = Object.assign(sim.addPlayer('p2'), { x: 21, y: 13 });
    const fallen = Object.assign(sim.addPlayer('p3'), { x: 22, y: 13, hp: 0, action: 'dead' });
    foe.hp = 1;
    sim.state.fortune = NOTHING;
    sim.state.shells.push({ id: sim.state.nextId++, x: foe.x, y: foe.y, r: 1, left: 0, total: 1, body: false });
    const events = step(0);
    expect(only(events, 'death')).toMatchObject([{ actorId: foe.id, by: -1 }]);
    expect([me.coins, near.coins, fallen.coins]).toEqual([0, PURSE.deepminer, 0]);
    expect(only(events, 'coins')).toMatchObject([{ actorId: near.id }]);
  });
});