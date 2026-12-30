/** Experience: what gives it, that nothing gives it twice, and that none is lost on the way home. */
import { describe, expect, it } from 'vitest';
import { cleanCharacters, teach, xpOf, type Character } from '../src/meta/characters';
import { carry, cleanProfile, finish, fresh, fromCode, setOut, settle, toCode } from '../src/meta/profile';
import { FOE_XP, LEVEL_CAP, PUZZLE_XP, ROOM_XP, WIN_XP, levelCost, standing } from '../src/sim/data/xp';
import { buildDutchesDungeon } from '../src/sim/dungeon/dutches';
import { learn } from '../src/sim/experience';
import type { EnemyTypeId, SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { arena } from './arena';

const TOP = Array.from({ length: LEVEL_CAP - 1 }, (_, i) => levelCost(i + 1)).reduce((a, b) => a + b);

/** Nothing learned. */
const bare = { learned: [], ability: null };

describe('levels', () => {
  it('come out of the total, and stop at the highest', () => {
    expect(standing(0)).toEqual({ level: 1, into: 0, next: 190 });
    expect(standing(189)).toEqual({ level: 1, into: 189, next: 190 });
    expect(standing(190)).toEqual({ level: 2, into: 0, next: 230 });
    expect(TOP).toBe(10450);
    expect(standing(TOP - 1).level).toBe(LEVEL_CAP - 1);
    expect(standing(TOP)).toEqual({ level: LEVEL_CAP, into: 0, next: 0 });
    expect(standing(9e9).level).toBe(LEVEL_CAP);
    expect(standing(-5).level).toBe(1);
  });
});

/** Puts a foe down as a blow would, and lets the world take notice. */
const fell = (type: EnemyTypeId, more: { elite?: 'warding'; called?: boolean } = {}) => {
  const { sim, foes, step } = arena({ still: true, foes: [[type, 10, 8, more.elite ? { elite: more.elite } : {}], ['skeleton', 26, 18]], at: { x: 24, y: 8 } });
  if (more.called) foes[0].called = true;
  step(0.1);
  const before = sim.state.xp;
  const ev: SimEvent = { type: 'death', actorId: foes[0].id, by: -1, x: 10, y: 8, dir: 0 };
  learn(sim.state, sim.dungeon, [ev]);
  return sim.state.xp - before;
};

describe('experience in a run', () => {
  it('is what each foe is worth, three times over for an elite, and nothing for the called', () => {
    for (const type of Object.keys(FOE_XP) as EnemyTypeId[]) expect(fell(type), type).toBe(FOE_XP[type]);
    expect(fell('bandit', { elite: 'warding' })).toBe(FOE_XP.bandit * 3);
    expect(fell('skeleton', { called: true })).toBe(0);
  });

  it('comes once from a foe that is really fought, and never again from its body', () => {
    const { sim, me, foes, step } = arena({ foes: [['skeleton', 18, 11.6]], at: { x: 18, y: 13 } });
    step(0.1);
    const before = sim.state.xp;
    foes[0].hp = 1;
    me.facing = -Math.PI / 2;
    const events = step(3, (t) => ({ aim: -Math.PI / 2, attack: Math.floor(t * 4) % 2 === 0 }));
    expect(events.filter((e) => e.type === 'death')).toHaveLength(1);
    expect(sim.state.xp - before).toBe(FOE_XP.skeleton);
    // And the number that goes up over it is the number that was given.
    expect(events.filter((e) => e.type === 'xp').map((e) => 'amount' in e && e.amount)).toEqual([FOE_XP.skeleton]);
    step(2);
    expect(sim.state.xp - before).toBe(FOE_XP.skeleton);
  });

  it('comes from each room once, but not from the one they set out in', () => {
    const plan = buildDutchesDungeon(7);
    const sim = new Simulation(plan, 7);
    const me = sim.addPlayer('p1', 'knight', {}, {});
    sim.step({});
    expect(sim.state.rooms.filter((r) => r.entered)).toHaveLength(1);
    expect(sim.state.xp).toBe(0);
    const quiet = plan.rooms.find((r) => !sim.state.rooms[r.id].entered && !sim.state.enemies.some((e) => e.roomId === r.id))!;
    const start = { x: me.x, y: me.y };
    for (let i = 0; i < 3; i++) {
      Object.assign(me, { x: (quiet.x0 + quiet.x1 + 1) / 2, y: (quiet.y0 + quiet.y1 + 1) / 2 });
      sim.step({});
      Object.assign(me, start);
      sim.step({});
    }
    expect(sim.state.xp).toBe(ROOM_XP);
  });

  it('comes from puzzles and from winning, and counts for more on Lord than on Squire', () => {
    const { sim } = arena();
    sim.state.xp = 0;
    learn(sim.state, sim.dungeon, [{ type: 'solved', puzzle: 0, x: 0, y: 0 }, { type: 'victory' }, { type: 'coins', amount: 5, x: 0, y: 0 } as SimEvent]);
    expect(sim.state.xp).toBe(PUZZLE_XP + WIN_XP);
    const at = (difficulty: 'squire' | 'knight' | 'lord') => {
      const state = { ...sim.state, difficulty, xp: 0 };
      learn(state, sim.dungeon, [{ type: 'solved', puzzle: 0, x: 0, y: 0 }, { type: 'victory' }]);
      return state.xp;
    };
    expect([at('squire'), at('knight'), at('lord')]).toEqual([100, 125, 163]);
  });
});

describe('what each class has learned', () => {
  it('stays, whether the run was won, lost or broken off, and is counted once', () => {
    const p = fresh();
    setOut(p, false, 'mage');
    carry(p, 10, 40);
    carry(p, 12, 90);
    finish(p, 12, false, 100);
    expect(p.characters).toMatchObject([{ classId: 'mage', xp: 100, ...bare }]);
    expect([settle(p), xpOf(p.characters, 'mage')]).toEqual([0, 100]);
    setOut(p, false, 'mage');
    carry(p, 3, 25);
    settle(p);
    setOut(p, false, 'knight');
    finish(p, 0, true, 7);
    expect(p.characters).toMatchObject([{ classId: 'mage', xp: 125, ...bare }, { classId: 'knight', xp: 7, ...bare }]);
    expect([p.coins, p.runs, p.wins]).toEqual([115, 2, 1]);
  });

  it('is still there when the page was closed in the middle of a run', () => {
    const p = fresh();
    setOut(p, false, 'archer');
    carry(p, 20, 60);
    const back = cleanProfile(JSON.parse(JSON.stringify(p)));
    settle(back);
    expect(back.coins).toBe(20);
    expect(back.characters).toMatchObject([{ classId: 'archer', xp: 60, ...bare }]);
  });

  it('begins at nothing for whoever played before there were levels, with all else as it was', () => {
    const old = { coins: 40, earned: 90, runs: 3, wins: 1, owned: ['class:archer'], kept: null, run: { coins: 7, brought: null } };
    const p = cleanProfile(old);
    expect(settle(p)).toBe(7);
    expect([p.coins, p.earned, p.owned, p.characters]).toEqual([47, 97, ['class:archer'], []]);
  });

  it('is made sound, whatever was saved', () => {
    const count = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0);
    expect(cleanCharacters([{ classId: 'mage', xp: 5.5 }, { classId: 'mage', xp: 3 }, { classId: 'god', xp: 9 }, null, 4, { classId: 'knight', xp: 'x' }], count)).toEqual([{ classId: 'mage', xp: 5, ...bare }]);
    expect(cleanCharacters('no', count)).toEqual([]);
    const all: Character[] = [];
    teach(all, 'knight', 0);
    teach(all, 'knight', -4);
    expect(all).toEqual([]);
  });

  it('travels in a code, with or without something in the strongbox', () => {
    const p = { ...fresh(), coins: 9, characters: [{ classId: 'knight' as const, xp: 1234, ...bare }, { classId: 'warlock' as const, xp: 5, ...bare }] };
    expect(fromCode(toCode(p))).toEqual(p);
    // A run under way counts as if it stopped here.
    setOut(p, false, 'knight');
    carry(p, 1, 6);
    expect(xpOf(fromCode(toCode(p))!.characters, 'knight')).toBe(1240);
  });

  it('is nothing in a code from before there were levels', () => {
    const p = fromCode('SATIS1-WzUwMCwwLDAsMCwiZmZmZmZmZmZmZmJmZiJd.1r9wx59')!;
    // The strongbox and two books that are no longer sold have been paid back: 400, and 70 for each.
    expect([p.coins, p.characters, p.owned.length > 40]).toEqual([500 + 540, [], true]);
  });
});
