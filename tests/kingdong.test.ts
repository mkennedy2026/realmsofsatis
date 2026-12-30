/** King Dong: hammer blows, a growing arsenal, and second-half reinforcements. */
import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/sim/data/enemies';
import { strike } from '../src/sim/combat';
import { NO_INPUT, type SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { arena, count, only, type Setting } from './arena';

const [SWING, POUND, RIFT] = [0, 1, 2];
const windup = (move: number) => ENEMIES.kingdong.moves![move].windup;

/** Before his throne, once he has made his entrance. */
function throne(at = { x: 18, y: 14 }, more: Setting = {}) {
  const s = arena({ role: 'hall', at, foes: [['kingdong', 18, 8]], ...more });
  s.sim.state.rooms[s.room].introduced = true;
  const [king] = s.foes;
  Object.assign(king, { targetId: s.me.id, mode: 'chase', cooldown: 99 });
  const make = (move: number) => Object.assign(king, { action: 'attack', actionTime: 0, move, struck: [], facing: Math.atan2(s.me.y - king.y, s.me.x - king.x) });
  const mended = () => {
    for (const p of s.sim.state.players) p.hp = p.maxHp;
  };
  /** Wounds him until he is in this stage, and waits out the roar. */
  const reach = (stage: number) => {
    king.hp = Math.round(king.maxHp * (stage === 2 ? 0.6 : 0.3));
    s.step(stage === 2 ? 1.6 : 3.2, {}, mended);
    king.guns = 99;
    s.sim.state.hazards = [];
  };
  return { ...s, king, make, mended, reach };
}

describe('King Dong', () => {
  it('begins in the first stage of three', () => {
    expect(throne().king.stage).toBe(1);
    expect(arena({ foes: [['skeleton', 18, 8]] }).foes[0].stage).toBe(0);
  });

  it('swings his hammer, which can be parried', () => {
    const s = throne({ x: 18, y: 10 });
    s.make(SWING);
    const events = s.step(1.1, () => ({ aim: -Math.PI / 2, block: windup(SWING) - s.king.actionTime < 0.09 }));
    expect(count(events, 'parry')).toBe(1);
  });

  it('brings it down, and a ring goes out right across the hall', () => {
    const s = throne({ x: 18, y: 16 });
    s.make(POUND);
    const events = s.step(windup(POUND) + 0.1);
    expect(count(events, 'slam')).toBe(1);
    expect(only(events, 'ground')[0]).toMatchObject({ kind: 'shock' });
    expect(only(s.step(1.8), 'hit').map((h) => h.targetId)).toEqual([s.me.id]);
  });

  it('gives someone who has just rolled clear of the hammer time to roll again before the ring', () => {
    const s = throne({ x: 18, y: 11 });
    s.make(POUND);
    let rolls = 0;
    const events = s.step(windup(POUND) + 1.8, () => {
      const left = windup(POUND) - s.king.actionTime;
      const ring = s.sim.state.hazards.find((h) => h.kind === 'shock');
      const away = s.king.action === 'attack' && left > 0 && left < 0.12;
      const through = !!ring && ring.warn <= 0 && Math.hypot(s.me.x - ring.x, s.me.y - ring.y) - ring.r < 1.4;
      const dodge = !s.me.dodgeHeld && s.me.action !== 'roll' && (away || through);
      if (dodge) rolls++;
      return { dodge, moveY: dodge ? (away ? 1 : -1) : 0 };
    });
    expect(count(events, 'slam')).toBe(1);
    expect(rolls).toBeGreaterThan(1);
    expect(count(events, 'hit')).toBe(0);
  });

  it('goes from each stage to the next once, with a roar, even if one blow would have carried him past both', () => {
    const s = throne();
    s.king.hp = Math.round(s.king.maxHp * 0.2);
    s.king.cooldown = 1;
    const events = s.step(20, {}, s.mended);
    expect(only(events, 'stage').map((e) => e.stage)).toEqual([2, 3]);
    expect(count(events, 'enraged')).toBe(1);
    expect([s.king.stage, s.king.enraged]).toEqual([3, true]);
  });

  it('cracks the floor towards every one of them from the second stage on, and they have time to step aside', () => {
    const s = throne({ x: 12, y: 14 });
    const friend = s.sim.addPlayer('p2');
    Object.assign(friend, { x: 24, y: 14 });
    s.reach(2);
    Object.assign(s.me, { x: 12, y: 14 });
    Object.assign(friend, { x: 24, y: 14 });
    Object.assign(s.king, { x: 18, y: 8, kx: 0, ky: 0 });
    s.make(RIFT);
    s.step(windup(RIFT) + 0.05);
    const cracks = s.sim.state.hazards.filter((h) => h.kind === 'fissure');
    expect(cracks).toHaveLength(2);
    for (const c of cracks) expect(c.warn).toBeGreaterThan(0.6);
    const near = (p: { x: number; y: number }) => cracks.some((c) => {
      const [dx, dy] = [c.toX - c.x, c.toY - c.y];
      const k = Math.max(0, Math.min(1, ((p.x - c.x) * dx + (p.y - c.y) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(c.x + dx * k - p.x, c.y + dy * k - p.y) < 0.5;
    });
    expect([near(s.me), near(friend)]).toEqual([true, true]);
    const events = s.step(2, { moveY: 1 });
    const hurt = only(events, 'hit').map((h) => h.targetId);
    expect(hurt).toContain(friend.id);
    expect(hurt).not.toContain(s.me.id);
  });

  it('raises one finite guard wave at half health, then replaces it only after eight seconds without guards', () => {
    const s = throne();
    const guards = () => s.sim.state.enemies.filter(e => e.called);
    s.king.hp = 1 + s.king.maxHp / 2;
    expect(only(s.step(1.4, {}, s.mended), 'rise')).toEqual([]);
    s.king.hp = s.king.maxHp / 2;
    const arrivals = only(s.step(1 / 60), 'rise');
    expect(arrivals.length).toBeGreaterThan(0);
    expect(arrivals.length).toBeLessThanOrEqual(3);
    expect(guards().map(e => e.id)).toEqual(arrivals.map(e => e.actorId));
    expect(guards().every(e => ['furnaceguard', 'sentinelstone'].includes(e.type))).toBe(true);
    expect(arrivals.every(e => Math.hypot(e.x - s.me.x, e.y - s.me.y) >= 2.5)).toBe(true);
    expect(only(s.step(9, {}, s.mended), 'rise')).toEqual([]);
    const old = guards().map(e => e.id);
    const { xp } = s.sim.state;
    const { coins } = s.me;
    for (const guard of guards()) Object.assign(guard, { hp: 1, burn: 0.501, hurtBy: s.me.id });
    const deaths = s.step(0.25, {}, s.mended);
    expect(only(deaths, 'death').map(e => e.actorId)).toEqual(old);
    expect(s.sim.state.xp).toBe(xp);
    expect(s.me.coins).toBe(coins);
    expect(only(deaths, 'relic')).toEqual([]);
    expect(only(s.step(7.5, {}, s.mended), 'rise')).toEqual([]);
    expect(only(s.step(0.45, {}, s.mended), 'rise')).toHaveLength(old.length);
    expect(guards().every(e => !old.includes(e.id))).toBe(true);
    Object.assign(s.king, { hp: 1, burn: 0.501, hurtBy: s.me.id });
    const end = s.step(10, {}, s.mended);
    expect(s.king.action).toBe('dead');
    expect(guards().filter(e => e.action !== 'dead')).toEqual([]);
    expect(only(end, 'rise')).toEqual([]);
    expect(only(end, 'roomCleared')).toContainEqual(expect.objectContaining({ roomId: s.room }));
  });

  it('warns and sends repeatable lava volleys below half health, then clears them on death', () => {
    const play = () => {
      const s = throne();
      const room = s.d.rooms[s.room];
      s.king.hp = s.king.maxHp / 2 + 1;
      const volley = (duration: number) => only(s.step(duration, {}, s.mended), 'kingSpecial').filter(e => e.kind === 'lava');
      const pools = () => s.sim.state.hazards.filter(h => h.by === s.king.id && h.kind === 'cinders');
      expect(volley(1.5)).toEqual([]);
      s.king.hp = s.king.maxHp / 2;
      expect(volley(0.5).map(e => e.phase)).toEqual(['warn']);
      expect(pools()).toEqual([]);
      expect(volley(0.5).map(e => e.phase)).toContain('active');
      const targets = s.sim.state.shells.filter(sh => sh.kingLava).map(({ x, y, r }) => ({ x, y, r }));
      expect(targets).toHaveLength(5);
      expect(targets.every(({ x, y, r }) => x - r >= room.x0 && x + r <= room.x1 + 1 && y - r >= room.y0 && y + r <= room.y1 + 1)).toBe(true);
      expect(pools()).toEqual([]);
      Object.assign(s.me, { x: targets[0].x, y: targets[0].y, kx: 0, ky: 0 });
      expect(only(s.step(0.3, {}, s.mended), 'hit')).toEqual([]);
      const impact = s.step(1.25, {}, s.mended);
      expect(only(impact, 'hit').map(e => e.targetId)).toContain(s.me.id);
      expect(pools()).toHaveLength(5);
      expect(volley(8.5)).toEqual([]);
      expect(pools()).toEqual([]);
      expect(volley(7).map(e => e.phase)).toContain('active');
      expect(pools().length).toBeGreaterThan(0);
      Object.assign(s.king, { hp: 1, burn: 0.501, hurtBy: s.me.id });
      expect(volley(1 / 60)).toEqual([]);
      expect(s.king.action).toBe('dead');
      expect(pools()).toEqual([]);
      expect(s.sim.state.shells.filter(sh => sh.kingLava)).toEqual([]);
      expect(volley(16)).toEqual([]);
      return targets;
    };
    expect(play()).toEqual(play());
  });

  it('is as he was at the start if everyone leaves', () => {
    const s = throne();
    s.reach(3);
    Object.assign(s.me, { x: 18, y: 31 });
    s.step(30);
    expect([s.king.stage, s.king.enraged, s.king.molten, s.king.hp]).toEqual([1, false, false, s.king.maxHp]);
  });
});

describe("the king's molten core", () => {
  it('takes normal damage while his core is alight, without any valves to quench it', () => {
    const cold = throne();
    const hot = throne();
    hot.reach(3);
    hot.king.facing = cold.king.facing = 0;
    expect(hot.king.molten).toBe(true);
    const blow = ({ me, king }: ReturnType<typeof throne>) => {
      const before = king.hp;
      strike(me, king, []);
      return before - king.hp;
    };
    expect(blow(hot)).toBe(blow(cold));
    expect(hot.sim.state.things.filter(t => t.kind === 'lever')).toEqual([]);
  });
});

describe('a party against the king', () => {
  it('gets the same fight from the same seed, even after a save and load in the middle', () => {
    const play = (saveAt: number) => {
      const s = throne();
      s.sim.addPlayer('p2');
      Object.assign(s.sim.state.players[1], { x: 22, y: 14 });
      s.king.cooldown = 0;
      let { sim } = s;
      const events: SimEvent[] = [];
      for (let i = 0; i < 60 * 40; i++) {
        if (i === saveAt) {
          const saved = JSON.parse(JSON.stringify(sim.state));
          sim = new Simulation(s.d, 77);
          sim.restore(saved);
        }
        for (const p of sim.state.players) p.hp = p.maxHp;
        const king = sim.state.enemies.find((e) => e.type === 'kingdong')!;
        if (i === 400) king.hp = 900;
        if (i === 1200) king.hp = 400;
        const input = (k: number) => ({ ...NO_INPUT, moveX: Math.sin(i / 37 + k), moveY: Math.cos(i / 53 + k), use: i % 40 < 3 });
        events.push(...sim.step({ p1: input(0), p2: input(2) }));
      }
      return { state: sim.state, kinds: new Set(events.map((e) => e.type)) };
    };
    const plain = play(-1);
    expect([...plain.kinds]).toEqual(expect.arrayContaining(['ground', 'erupted', 'stage', 'slam']));
    expect(play(1500).state).toEqual(plain.state);
  });
});
