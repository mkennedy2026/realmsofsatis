/** How a boss makes his entrance: once, for everyone at the same time, and with nobody the worse for it. */
import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/sim/data/enemies';
import { buildDutchesDungeon } from '../src/sim/dungeon/dutches';
import { NO_INPUT, type EnemyState, type EnemyTypeId, type PlayerState, type SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { arena, count, only } from './arena';
import { buildKeep } from './keep';

const LAIR = { role: 'lair', at: { x: 18, y: 15 } } as const;

describe('a boss makes his entrance', () => {
  it('as soon as someone walks in, and the time left of it is in the state', () => {
    const s = arena({ ...LAIR, foes: [['warlord', 18, 8]] });
    const [boss] = s.foes;
    const [ev] = only(s.step(0.1), 'bossIntro');
    expect(ev).toMatchObject({ roomId: s.room, actorId: boss.id, seconds: ENEMIES.warlord.intro });
    expect(boss.action).toBe('intro');
    const left = boss.intro;
    expect(left).toBeGreaterThan(2);
    s.step(1);
    expect(left - boss.intro).toBeCloseTo(1, 1);
    s.step(left);
    expect(boss.intro).toBe(0);
    expect(boss.action).not.toBe('intro');
  });

  it('for two of them at once, as one', () => {
    const s = arena({ ...LAIR, foes: [['twin', 14, 9], ['twin', 22, 9]] });
    expect(count(s.step(1), 'bossIntro')).toBe(1);
    expect(s.foes.map((e) => e.action)).toEqual(['intro', 'intro']);
    expect(s.foes[0].intro).toBe(s.foes[1].intro);
  });

  it('with a name to be called by, and long enough to be seen', () => {
    const bosses = Object.values(ENEMIES).filter((d) => d.boss);
    for (const d of bosses) {
      expect(d.epithet, d.id).toBeTruthy();
      expect(d.intro, d.id).toBeGreaterThanOrEqual(3);
      expect(d.intro, d.id).toBeLessThanOrEqual(5);
    }
    expect(new Set(bosses.map((d) => d.epithet)).size).toBe(bosses.length);
  });

  it('and then he fights', () => {
    const s = arena({ ...LAIR, foes: [['warlord', 18, 8]] });
    s.step(ENEMIES.warlord.intro! + 0.2);
    expect(s.foes[0].targetId).toBe(s.me.id);
    const events = s.step(8);
    expect(count(events, 'hit')).toBeGreaterThan(0);
  });
});

describe('while he makes it', () => {
  it('nothing in the room can hurt anyone, whatever is already on its way', () => {
    const s = arena({ ...LAIR, foes: [['warlord', 18, 8]] });
    const other = s.sim.addPlayer('p2');
    Object.assign(other, { x: 14, y: 14 });
    s.step(0.1);
    for (const p of [s.me, other]) s.sim.state.shells.push({ id: s.sim.state.nextId++, x: p.x, y: p.y, r: 1.2, left: 0.5, total: 0.5, body: false });
    s.sim.state.bolts.push({ id: s.sim.state.nextId++, kind: 'bolt', heavy: false, might: 1, bounce: 0, struck: [], ownerId: s.foes[0].id, fromPlayer: false, x: 18, y: 12, vx: 0, vy: 9, life: 2 });
    const events = s.step(2);
    expect(count(events, 'slam')).toBe(2);
    expect([count(events, 'hit'), count(events, 'block')]).toEqual([0, 0]);
    expect([s.me.hp, other.hp]).toEqual([s.me.maxHp, other.maxHp]);
  });

  it('those who stand by him hold still as well, and wake when he does', () => {
    const s = arena({ ...LAIR, foes: [['warlord', 18, 8], ['bandit', 14, 12], ['crossbow', 23, 12]] });
    s.step(0.5);
    const at = s.foes.map((e) => [e.x, e.y]);
    const events = s.step(2);
    expect(s.foes.map((e) => [e.x, e.y])).toEqual(at);
    expect(count(events, 'shot')).toBe(0);
    s.step(3);
    expect(s.foes[1].targetId).toBe(s.me.id);
  });

  it('blows all but bounce off him, so that nobody wins the fight before it starts', () => {
    const s = arena({ ...LAIR, foes: [['bonecaller', 18, 8]] });
    s.step(0.1);
    const [boss] = s.foes;
    Object.assign(s.me, { x: boss.x - 1.1, y: boss.y });
    const [hit] = only(s.press({ aim: 0, attack: true }), 'hit');
    expect(hit.damage).toBeLessThanOrEqual(3);
    boss.poise = 1e6;
    s.press({ aim: 0, attack: true });
    expect(boss.action, 'nor can he be staggered out of it').toBe('intro');
  });

  it('a body is still a body, and is not walked through', () => {
    const s = arena({ ...LAIR, foes: [['warlord', 18, 8]] });
    s.step(0.1);
    Object.assign(s.me, { x: 18, y: 10 });
    s.step(1, { moveY: -1 });
    expect(Math.hypot(s.me.x - s.foes[0].x, s.me.y - s.foes[0].y)).toBeGreaterThan(s.me.radius + s.foes[0].radius - 0.1);
  });
});

describe('he makes it once', () => {
  const later = (s: ReturnType<typeof arena>) => {
    s.step(5);
    Object.assign(s.me, { x: 18, y: 31, hp: s.me.maxHp });
    s.step(12);
    Object.assign(s.me, { x: 18, y: 15 });
    return s.step(1);
  };

  it('and not again for someone who runs and comes back', () => {
    const s = arena({ ...LAIR, foes: [['warlord', 18, 8]] });
    expect(count(later(s), 'bossIntro')).toBe(0);
    expect(s.sim.state.rooms[s.room].introduced).toBe(true);
  });

  it('nor for a second player, nor for one who drops out and joins again', () => {
    const s = arena({ ...LAIR, foes: [['warlord', 18, 8]] });
    s.step(1);
    const left = s.foes[0].intro;
    const friend = s.sim.addPlayer('p2');
    Object.assign(friend, { x: 16, y: 15 });
    const events = s.step(0.5);
    s.sim.removePlayer('p2');
    events.push(...s.step(0.1));
    s.sim.state.players.push({ ...friend, playerId: 'p3' });
    events.push(...s.step(0.5));
    expect(count(events, 'bossIntro')).toBe(0);
    expect(left - s.foes[0].intro).toBeCloseTo(1.1, 1);
  });

  it('and goes on from where it was after a save and load', () => {
    const s = arena({ ...LAIR, foes: [['warlord', 18, 8]] });
    s.step(1);
    const again = new Simulation(s.d, 99);
    again.restore(JSON.parse(JSON.stringify(s.sim.state)));
    const events: SimEvent[] = [];
    for (let i = 0; i < 60 * 6; i++) {
      const input = { p1: { ...NO_INPUT, moveX: i % 90 < 45 ? 1 : -1 } };
      s.sim.step(input);
      events.push(...again.step(input));
    }
    expect(count(events, 'bossIntro')).toBe(0);
    expect(again.state).toEqual(s.sim.state);
  });

  it('and never in the middle of a fight that is already under way', () => {
    const s = arena({ ...LAIR, foes: [['warlord', 18, 11]] });
    Object.assign(s.foes[0], { action: 'attack', actionTime: 0, targetId: s.me.id });
    expect(count(s.step(0.2), 'bossIntro')).toBe(0);
    expect(s.foes[0].action).toBe('attack');
  });

  it('is brought on as well by a shot from outside the door', () => {
    const s = arena({ ...LAIR, foes: [['warlord', 18, 8]], at: { x: 18, y: 25 } });
    s.step(0.2);
    expect(s.foes[0].intro).toBe(0);
    s.foes[0].targetId = s.me.id;
    expect(count(s.step(0.1), 'bossIntro')).toBe(1);
  });
});

describe('in Dutches Dungeon', () => {
  const meet = (sim: Simulation, boss: EnemyState, me: PlayerState) => {
    const spot = [2, -2, 3, -3].flatMap((d) => [[0, d], [d, 0]]).find(([dx, dy]) => sim.map.isFree(boss.x + dx, boss.y + dy, me.radius))!;
    Object.assign(me, { x: boss.x + spot[0], y: boss.y + spot[1], hp: me.maxHp });
    return sim.step({});
  };

  it('the Dutchman and whoever keeps the den each have theirs', () => {
    const met = new Set<EnemyTypeId>();
    for (let seed = 1; seed <= 12; seed++) {
      const sim = new Simulation(buildDutchesDungeon(seed), seed);
      const me = sim.addPlayer('p1');
      const rooms = new Set<number>();
      for (const boss of sim.state.enemies.filter((e) => ENEMIES[e.type].boss)) {
        if (rooms.has(boss.roomId)) continue;
        rooms.add(boss.roomId);
        expect(count(meet(sim, boss, me), 'bossIntro'), `${boss.type} of ${seed}`).toBe(1);
        met.add(boss.type);
      }
    }
    expect([...met].sort()).toEqual(['bonecaller', 'dutchman', 'twin', 'warlord']);
  }, 20_000);

  it('is the same for everyone who sees it', () => {
    const run = () => {
      const sim = new Simulation(buildKeep(), 4);
      for (const id of ['a', 'b', 'c']) Object.assign(sim.addPlayer(id), { x: 29 + sim.state.players.length, y: 13 });
      for (let i = 0; i < 400; i++) sim.step({ a: { ...NO_INPUT, moveX: 1 } });
      return sim.state;
    };
    expect(run()).toEqual(run());
  });
});
