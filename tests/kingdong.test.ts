/** King Dong: a hammer and its rings; then cracks full of fire and men called up; and then a core that has to be broken open. */
import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/sim/data/enemies';
import { strike } from '../src/sim/combat';
import { buildDongsDepths } from '../src/sim/dungeon/dongs';
import { inReach } from '../src/sim/loot';
import { NO_INPUT, type SimEvent, type Thing } from '../src/sim/types';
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

  it('calls up men of the mine, never more than a few at a time', () => {
    const s = throne();
    s.reach(2);
    let most = 0;
    s.king.cooldown = 0;
    s.step(90, {}, () => {
      s.mended();
      s.king.guns = Math.min(s.king.guns, 1);
      most = Math.max(most, s.sim.state.enemies.filter((e) => e.called && e.action !== 'dead').length);
    });
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(3);
    expect(s.sim.state.enemies.filter((e) => e.called).every((e) => e.type === 'deepminer' || e.type === 'magmahound')).toBe(true);
  });

  describe('with his guards about him', () => {
    const guarded = () => throne({ x: 18, y: 14 }, { foes: [['kingdong', 18, 8], ['furnaceguard', 9, 12], ['furnaceguard', 27, 12], ['sentinelstone', 15, 17], ['sentinelstone', 21, 17]] });
    const awake = (s: ReturnType<typeof guarded>) => s.sim.state.enemies.filter((e) => e.roomId === s.room && e !== s.king && e.action !== 'dead' && e.mode !== 'idle');

    it('has them stand at their posts until he calls', () => {
      const s = guarded();
      s.king.cooldown = 0;
      s.step(12, {}, s.mended);
      expect(awake(s)).toEqual([]);
      expect(s.foes[3]).toMatchObject({ x: 15, y: 17 });
    });

    it('lets one of them answer for himself if he is struck', () => {
      const s = guarded();
      s.step(1);
      strike(s.me, s.foes[1], []);
      s.step(1);
      expect(awake(s)).toEqual([s.foes[1]]);
    });

    it('calls on them before anyone else, and on no more at once than there are to fight them', () => {
      const s = guarded();
      const friend = s.sim.addPlayer('p2');
      Object.assign(friend, { x: 20, y: 14 });
      s.reach(2);
      Object.assign(s.king, { guns: 0, cooldown: 0 });
      let most = 0;
      s.step(60, {}, () => {
        s.mended();
        s.king.guns = Math.min(s.king.guns, 1);
        most = Math.max(most, awake(s).length);
      });
      expect(most).toBe(2);
      expect(s.sim.state.enemies.some((e) => e.called)).toBe(false);
    });
  });

  it('takes those he called, and his fires, with him when he falls, but not his guards', () => {
    const s = throne({ x: 18, y: 14 }, { foes: [['kingdong', 18, 8], ['furnaceguard', 8, 7]] });
    s.reach(2);
    s.foes[1].mode = 'hold';
    s.sim.addPlayer('p2');
    Object.assign(s.sim.state.players[1], { x: 24, y: 16 });
    Object.assign(s.king, { guns: 0, cooldown: 0 });
    s.step(4, {}, s.mended);
    expect(s.sim.state.enemies.some((e) => e.called)).toBe(true);
    Object.assign(s.king, { hp: 1, action: 'stagger', actionTime: 0, staggerFor: 9, poise: 0 });
    Object.assign(s.me, { x: s.king.x, y: s.king.y + 1.5, action: 'idle', actionTime: 0, stamina: s.me.maxStamina });
    s.press({ aim: -Math.PI / 2, attack: true });
    expect(s.king.action).toBe('dead');
    expect(s.sim.state.enemies.filter((e) => e.called && e.action !== 'dead')).toEqual([]);
    expect(s.sim.state.hazards.filter((h) => h.by === s.king.id)).toEqual([]);
    expect(s.foes[1].action).not.toBe('dead');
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
  const molten = (more: Setting = {}) => {
    const s = throne(undefined, more);
    s.reach(3);
    s.king.cooldown = 99;
    const valves = s.sim.state.things.filter((t) => t.kind === 'lever');
    const stand = (v: Thing, p = s.me) => {
      const spot = [[0, 0.9], [0, -0.9], [0.9, 0], [-0.9, 0]].map(([dx, dy]) => ({ x: v.x + dx, y: v.y + dy })).find((at) => s.sim.map.isFree(at.x, at.y, p.radius))!;
      Object.assign(p, spot, { kx: 0, ky: 0, action: 'idle', actionTime: 0 });
    };
    /** Brings him to it, and pulls. */
    const lure = (v: Thing) => {
      stand(v);
      Object.assign(s.king, { x: Math.max(8, Math.min(27, v.x + (v.x < 18 ? 3 : -3))), y: v.y, action: 'idle', actionTime: 0, kx: 0, ky: 0 });
      return s.press({ use: true }, 0.1);
    };
    return { ...s, valves, stand, lure };
  };
  const blow = (s: { me: Parameters<typeof strike>[0]; king: Parameters<typeof strike>[1] }) => {
    const before = s.king.hp;
    strike(s.me, s.king, []);
    return before - s.king.hp;
  };

  it('has two valves in his hall, on either side of it, and no other room has any', () => {
    const { valves } = molten();
    expect(valves).toHaveLength(2);
    expect(Math.abs(valves[0].x - valves[1].x)).toBeGreaterThan(10);
    expect(arena({ foes: [['warlord', 18, 8]] }).sim.state.things).toEqual([]);
  });

  it('turns nearly everything aside while it is alight', () => {
    const cold = throne();
    const hot = molten();
    hot.king.facing = cold.king.facing = 0;
    cold.king.hp--;
    expect(hot.king.molten).toBe(true);
    const through = blow(hot);
    expect(through).toBeGreaterThan(0);
    expect(through).toBeLessThan(blow(cold) * 0.35);
  });

  it('is quenched by a valve he has been brought to, and stands open for a while', () => {
    const s = molten();
    const events = s.lure(s.valves[0]);
    expect(only(events, 'vented')).toEqual([expect.objectContaining({ actorId: s.me.id, thing: s.valves[0].id, hit: true })]);
    expect([s.king.molten, s.king.action]).toEqual([false, 'stagger']);
    expect(s.king.exposed).toBeGreaterThan(4);
    const cold = throne();
    cold.king.hp--;
    s.king.facing = cold.king.facing = 0;
    cold.king.action = 'stagger';
    expect(blow(s)).toBeGreaterThan(blow(cold));
  });

  it('is not cut short by a blow that would have staggered him', () => {
    const s = molten();
    s.lure(s.valves[0]);
    s.king.poise = 1e6;
    blow(s);
    Object.assign(s.king, { hp: 400 });
    s.step(3);
    expect(s.king.action).toBe('stagger');
    // Nor by a snare, which has a stagger of its own.
    Object.assign(s.king, { action: 'stagger', actionTime: 0, staggerFor: 0.1 });
    s.step(0.4);
    expect(s.king.action).toBe('stagger');
  });

  it('lights again, with a roar, and can be quenched again at the other valve', () => {
    const s = molten();
    s.lure(s.valves[0]);
    s.step(s.king.exposed + 0.3, {}, s.mended);
    expect([s.king.molten, s.king.action]).toEqual([true, 'roar']);
    s.step(1.5, {}, s.mended);
    expect(only(s.lure(s.valves[1]), 'vented')[0].hit).toBe(true);
  });

  it('is not touched by a valve pulled too far from him, which then has to fill', () => {
    const s = molten();
    const [v] = s.valves;
    s.stand(v);
    Object.assign(s.king, { x: 26, y: 18 });
    expect(only(s.press({ use: true }, 0.1), 'vented')[0].hit).toBe(false);
    expect([s.king.molten, v.on]).toEqual([true, true]);
    expect(v.left).toBeGreaterThan(5);
    expect(count(s.press({ use: true }, 0.1), 'vented')).toBe(0);
    s.king.action = 'idle';
    s.step(v.left + 0.1, {}, () => {
      s.mended();
      s.king.cooldown = 99;
    });
    expect([v.on, v.left]).toEqual([false, 0]);
    expect(only(s.lure(v), 'vented')[0].hit).toBe(true);
  });

  it('is opened once when two of them pull at the same moment', () => {
    const s = molten();
    const friend = s.sim.addPlayer('p2');
    s.stand(s.valves[0]);
    s.stand(s.valves[0], friend);
    Object.assign(s.king, { x: s.valves[0].x + 3, y: s.valves[0].y });
    const pull = { ...NO_INPUT, use: true };
    const events = s.sim.step({ p1: pull, p2: pull });
    expect(count(events, 'vented')).toBe(1);
  });

  it('has nothing to do with a valve before it is alight', () => {
    const s = throne();
    const [v] = s.sim.state.things.filter((t) => t.kind === 'lever');
    Object.assign(s.me, { x: v.x, y: v.y + 0.9 });
    expect(inReach(s.sim.state, s.d, s.me)).toBeNull();
  });
});

describe('in the hall that Dongs Depths gives him', () => {
  it('both valves can be walked to, clear of everything that stands there, whatever the seed', { timeout: 60_000 }, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const d = buildDongsDepths(seed * 31);
      const sim = new Simulation(d, seed, 'knight', 2);
      const hall = d.rooms.find((r) => r.role === 'hall')!;
      const valves = sim.state.things.filter((t) => t.kind === 'lever' && t.of < 0);
      expect(valves.map((v) => v.roomId), `${seed}`).toEqual([hall.id, hall.id]);
      const mid = { x: (hall.x0 + hall.x1 + 1) / 2, y: (hall.y0 + hall.y1 + 1) / 2 };
      for (const v of valves) {
        const open = [[0, 0.9], [0, -0.9], [0.9, 0], [-0.9, 0]].some(([dx, dy]) => sim.map.isFree(v.x + dx, v.y + dy, 0.34) && sim.map.lineOfSight(mid.x, mid.y, v.x + dx, v.y + dy));
        expect(open, `${seed}`).toBe(true);
        for (const o of [...sim.state.enemies, ...sim.state.chests, d.exit!]) expect(Math.hypot(o.x - v.x, o.y - v.y)).toBeGreaterThan(1.2);
      }
    }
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
