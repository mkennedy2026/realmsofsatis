/** The four classes: what each can do that the others cannot. */
import { describe, expect, it } from 'vitest';
import { untouchable } from '../src/sim/combat';
import { CLASSES, CLASS_IDS } from '../src/sim/data/classes';
import { ENEMIES } from '../src/sim/data/enemies';
import { buildKeep } from './keep';
import { NO_INPUT, type ClassId, type EnemyState, type EnemyTypeId, type PlayerInput, type SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { makeBot } from './bot';
import { broken } from './invariants';

const d = buildKeep();
const EAST: PlayerInput = { ...NO_INPUT, aim: 0 };
/** Open floor on the road, with nothing on it for eight metres to the east. */
const SPOT = { x: 28, y: 55.4 };

/** One player on open ground and, if asked, foes of these kinds at these distances to the east, who do nothing. */
function arena(classId: ClassId, foes: [EnemyTypeId, number, number?][] = []) {
  const sim = new Simulation(d, 3);
  const p = sim.addPlayer('p1', classId);
  const all = sim.state.enemies;
  const placed = foes.map(([type, dx, dy = 0]) => {
    const e = all.find((o) => o.type === type && !taken.has(o))!;
    taken.add(e);
    return Object.assign(e, { roomId: 0, x: SPOT.x + dx, y: SPOT.y + dy, facing: Math.PI, hp: 500, maxHp: 500, action: 'idle' as const, cooldown: 1e9, homeX: SPOT.x + dx, homeY: SPOT.y + dy });
  });
  sim.state.enemies = placed;
  sim.state.chests = [];
  Object.assign(p, SPOT, { facing: 0 });
  return { sim, p, foes: placed };
}
const taken = new Set<EnemyState>();
/** So that they stand where they were put until something moves them. */
const freeze = (foes: EnemyState[]) => foes.forEach((e) => Object.assign(e, { action: 'stagger', staggerFor: 1e9 }));

function run(sim: Simulation, seconds: number, input: (t: number) => Partial<PlayerInput> = () => ({})): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    for (const e of sim.state.enemies) e.cooldown = 1e9;
    events.push(...sim.step({ p1: { ...EAST, ...input(i / 60) } }));
  }
  return events;
}
const tap = (what: Partial<PlayerInput>) => (t: number) => (t < 0.03 ? what : {});
const of = <T extends SimEvent['type']>(events: SimEvent[], type: T) => events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);
const charged = (id: ClassId) => (t: number) => ({ attack: t < CLASSES[id].chargeTime + CLASSES[id].attack.windup + 0.1 });

describe('every class', () => {
  it('has a shield or a skill, never both and never neither', () => {
    for (const c of Object.values(CLASSES)) expect(c.shieldArc > 0, c.id).toBe(c.skill === undefined);
  });

  it.each(CLASS_IDS)('%s strikes, strikes hard, gets out of the way and heals', (id) => {
    const near = CLASSES[id].attack.ranged ? 4 : 1.3;
    for (const input of [tap({ attack: true }), charged(id)]) {
      const { sim, foes } = arena(id, [['skeleton', near]]);
      freeze(foes);
      // As far as it was thrown before it came back for more.
      let furthest = 0;
      const events: SimEvent[] = [];
      for (let t = 0; t < 2; t += 1 / 60) {
        events.push(...run(sim, 1 / 60, () => input(t)));
        furthest = Math.max(furthest, foes[0].x);
      }
      const hits = of(events, 'hit');
      expect(hits.length, 'one blow, one hit').toBe(1);
      expect(foes[0].hp).toBeLessThan(500);
      expect(furthest, 'and it is thrown back').toBeGreaterThan(SPOT.x + near);
    }
    const { sim, p } = arena(id);
    run(sim, 0.7, tap({ dodge: true, moveX: 1 }));
    expect(p.x - SPOT.x).toBeGreaterThan(2);
    p.hp = 10;
    run(sim, 1.6, tap({ drink: true }));
    expect(p.hp).toBeGreaterThan(40);
    expect(p.flasks).toBe(CLASSES[id].flask.count - 1);
  });

  it.each(CLASS_IDS)('%s can bring down the cracked wall', (id) => {
    const wall = d.barriers.find((b) => b.kind === 'cracked')!;
    const { sim, p } = arena(id);
    Object.assign(p, { x: wall.x0 + 1, y: wall.y1 + 2.2 });
    if (!CLASSES[id].attack.ranged) p.y = wall.y1 + 1.6;
    const events = run(sim, 2.5, (t) => ({ ...charged(id)(t), aim: -Math.PI / 2 }));
    expect(of(events, 'barrierOpened').map((e) => e.id)).toEqual([wall.id]);
  });
});

describe('the mage', () => {
  it('throws a fire that catches everyone near where it lands, and only them', () => {
    const { sim, foes } = arena('mage', [['skeleton', 4], ['skeleton', 4.6, 1], ['skeleton', 7.6]]);
    freeze(foes);
    const events = run(sim, 2.2, charged('mage'));
    expect(of(events, 'blast').length).toBe(1);
    expect(foes.map((e) => e.hp < 500)).toEqual([true, true, false]);
  });

  it('has a ward that throws back and slows whoever is close, and needs time to come back', () => {
    const { sim, p, foes } = arena('mage', [['skeleton', 1.4], ['skeleton', -1.4], ['skeleton', 4.5]]);
    const events = run(sim, 1, tap({ block: true }));
    expect(of(events, 'ward').length).toBe(1);
    expect(foes.map((e) => e.chill > 0)).toEqual([true, true, false]);
    expect(p.action).not.toBe('block');
    expect(of(run(sim, 1, tap({ block: true })), 'ward').length, 'too soon').toBe(0);
    run(sim, 2);
    expect(of(run(sim, 1, tap({ block: true })), 'ward').length).toBe(1);
  });

  it('slows the chilled to half pace', () => {
    const pace = (chill: number) => {
      const { sim, foes } = arena('mage', [['skeleton', 7]]);
      foes[0].targetId = sim.state.players[0].id;
      foes[0].chill = chill;
      run(sim, 1.5);
      return foes[0].walked;
    };
    expect(pace(9) / pace(0)).toBeGreaterThan(0.3);
    expect(pace(9) / pace(0)).toBeLessThan(0.65);
  });

  it('steps through people, not through walls', () => {
    const { sim, p } = arena('mage', [['armored', 1.2]]);
    run(sim, 0.4, tap({ dodge: true, moveX: 1 }));
    expect(p.x).toBeGreaterThan(SPOT.x + 2.6);
    const wall = d.barriers.find((b) => b.kind === 'gate')!;
    Object.assign(p, { x: wall.x0 + 2, y: wall.y1 + 1.6 });
    p.stamina = p.maxStamina;
    run(sim, 0.5, tap({ dodge: true, moveY: -1 }));
    expect(p.y).toBeGreaterThan(wall.y1 + 1);
  });
});

describe('the archer', () => {
  it('sends a full draw through armour and through everyone in line', () => {
    const { sim, foes } = arena('archer', [['armored', 3], ['skeleton', 5], ['skeleton', 7]]);
    freeze(foes);
    const hits = of(run(sim, 2, charged('archer')), 'hit');
    expect(hits.map((h) => h.targetId)).toEqual(foes.map((e) => e.id));
    expect(new Set(hits.map((h) => h.damage))).toEqual(new Set([CLASSES.archer.heavyAttack.damage]));
  });

  it('stops an ordinary arrow at the first, and mostly on his armour', () => {
    const { sim } = arena('archer', [['armored', 3], ['skeleton', 5]]);
    const hits = of(run(sim, 1.5, tap({ attack: true })), 'hit');
    expect(hits.length).toBe(1);
    expect(hits[0]).toMatchObject({ armored: true });
    expect(hits[0].damage).toBeLessThan(CLASSES.archer.attack.damage * 0.75);
  });

  it('kicks what is in front, not what is behind', () => {
    const { sim, foes } = arena('archer', [['skeleton', 1], ['skeleton', -1]]);
    run(sim, 0.6, tap({ block: true }));
    expect(foes[0].x).toBeGreaterThan(SPOT.x + 1.5);
    expect(foes[1].hp).toBe(500);
  });
});

describe('the paladin', () => {
  const beside = (sim: Simulation, id: string, dx: number) => Object.assign(sim.addPlayer(id, 'knight'), { x: SPOT.x + dx, y: SPOT.y - 1.2 });

  it('gets more through armour than a sword does', () => {
    const dealt = (id: ClassId) => {
      const { sim } = arena(id, [['armored', 1.3]]);
      return of(run(sim, 0.8, tap({ attack: true })), 'hit')[0].damage / CLASSES[id].attack.damage;
    };
    expect(dealt('paladin')).toBeGreaterThan(dealt('knight') * 1.2);
  });

  it('prays for the hurt and the fallen who are near enough, even when whole', () => {
    const { sim, p, foes } = arena('paladin', [['skeleton', 1.6]]);
    const [hurt, fallen, far] = [beside(sim, 'a', 1), beside(sim, 'b', -1.5), beside(sim, 'c', 8)];
    hurt.hp = far.hp = 20;
    Object.assign(fallen, { hp: 0, action: 'dead' });
    const events = run(sim, 1.6, tap({ drink: true }));
    expect(of(events, 'prayer').length).toBe(1);
    expect(p.flasks).toBe(CLASSES.paladin.flask.count - 1);
    expect(hurt.hp).toBeGreaterThan(60);
    expect([fallen.action, fallen.hp]).toEqual(['idle', Math.round(fallen.maxHp * 0.4)]);
    expect(far.hp).toBe(20);
    expect(foes[0].poise).toBeLessThanOrEqual(ENEMIES.skeleton.poise);
  });

  it('is mended by a parry, and so is whoever stands beside them', () => {
    const { sim, p, foes } = arena('paladin', [['skeleton', 1.25]]);
    const friend = beside(sim, 'a', -0.8);
    p.hp = friend.hp = 50;
    const { windup } = ENEMIES.skeleton.attack;
    Object.assign(foes[0], { action: 'attack', actionTime: 0, targetId: p.id });
    const events = run(sim, windup + 0.2, (t) => ({ block: t > windup - 0.08 }));
    expect(of(events, 'parry').length).toBe(1);
    expect([p.hp, friend.hp]).toEqual([59, 59]);
  });

  it('smites everyone around where the mace comes down', () => {
    const { sim, foes } = arena('paladin', [['skeleton', 1.3], ['skeleton', 1.5, 1], ['skeleton', 1.5, -1]]);
    freeze(foes);
    run(sim, 1.8, charged('paladin'));
    expect(foes.every((e) => e.hp < 500)).toBe(true);
  });
});

describe('a whole game', () => {
  it.each(CLASS_IDS)('can be finished by a %s, and no rule breaks on the way', { timeout: 30_000 }, (id) => {
    let won = 0;
    for (let seed = 1; seed <= 4 && !won; seed++) {
      // The completion smoke test uses the introductory difficulty; combat balance is tested separately.
      const sim = new Simulation(d, seed * 31, 'page');
      const p = sim.addPlayer('p1', id);
      const bot = makeBot(sim, 'p1');
      for (let t = 0; t < 60 * 600 && sim.state.phase === 'playing'; t++) expect(broken(sim, sim.step({ p1: bot() }))).toBeNull();
      if (sim.state.phase === 'victory') won++;
      expect(untouchable(p)).toBe(false);
    }
    expect(won).toBe(1);
  });

  it('can be finished by all four together', { timeout: 30_000 }, () => {
    const sim = new Simulation(d, 5, 'knight');
    const bots = CLASS_IDS.map((id) => (sim.addPlayer(id, id), makeBot(sim, id)));
    for (let t = 0; t < 60 * 600 && sim.state.phase === 'playing'; t++) {
      expect(broken(sim, sim.step(Object.fromEntries(CLASS_IDS.map((id, i) => [id, bots[i]()]))))).toBeNull();
    }
    expect(sim.state.phase).toBe('victory');
  });
});
