/** The warlock and the dead they bind. */
import { describe, expect, it } from 'vitest';
import { CLASSES, CLASS_IDS } from '../src/sim/data/classes';
import { RAISES } from '../src/sim/data/worn';
import { NO_INPUT, type ClassId, type EnemyState, type EnemyTypeId, type PlayerInput, type SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { buildKeep } from './keep';

const MOST = RAISES.skeletons.most;
const d = buildKeep();
const SPOT = { x: 28, y: 55.4 };

function arena(classId: ClassId, foes: [EnemyTypeId, number, number?][] = []) {
  const sim = new Simulation(d, 3);
  const p = sim.addPlayer('p1', classId);
  const spare = [...sim.state.enemies];
  const placed = foes.map(([type, dx, dy = 0]) => {
    const [e] = spare.splice(spare.findIndex((o) => o.type === type), 1);
    return Object.assign(e, { roomId: 0, x: SPOT.x + dx, y: SPOT.y + dy, facing: Math.PI, hp: 500, maxHp: 500, action: 'idle' as const, cooldown: 1e9, targetId: p.id, homeX: SPOT.x + dx, homeY: SPOT.y + dy });
  });
  sim.state.enemies = placed;
  sim.state.chests = [];
  Object.assign(p, SPOT, { facing: 0 });
  return { sim, p, foes: placed };
}
const freeze = (foes: EnemyState[]) => foes.forEach((e) => Object.assign(e, { action: 'stagger', staggerFor: 1e9 }));
function run(sim: Simulation, seconds: number, input: (t: number) => Partial<PlayerInput> = () => ({})): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) events.push(...sim.step({ p1: { ...NO_INPUT, aim: 0, ...input(i / 60) } }));
  return events;
}
/** One press of the skill button, and time for it to finish. */
function raise(sim: Simulation): SimEvent[] {
  const p = sim.state.players[0];
  p.skillRest = 0;
  p.stamina = p.maxStamina;
  return [...run(sim, 0.05, () => ({ block: true })), ...run(sim, 1.6)];
}

describe('the warlock', () => {
  it('is the fifth class, frail, and raises in place of a shield', () => {
    expect(CLASS_IDS.at(-1)).toBe('warlock');
    expect(CLASSES.warlock.skill?.weapon).toBe('raise');
    expect(CLASSES.warlock.maxHp).toBeLessThan(CLASSES.knight.maxHp);
  });

  it('raises a servant that is not counted among the foes', () => {
    const { sim, p } = arena('warlock');
    const events = raise(sim);
    expect(sim.state.servants).toHaveLength(1);
    expect(sim.state.servants[0].owner).toBe(p.id);
    expect(sim.state.enemies).toHaveLength(0);
    expect(events.some((e) => e.type === 'rise')).toBe(true);
  });

  it('holds only so many, giving up the weakest', () => {
    const { sim } = arena('warlock');
    for (let i = 0; i < MOST; i++) raise(sim);
    const weak = sim.state.servants[0];
    weak.hp = 1;
    raise(sim);
    expect(sim.state.servants.filter((e) => e.action !== 'dead')).toHaveLength(MOST);
    expect(weak.action === 'dead' || !sim.state.servants.includes(weak)).toBe(true);
  });

  it('holds one more with Legion', () => {
    const { sim, p } = arena('warlock');
    p.boons.push('legion');
    for (let i = 0; i < 4; i++) raise(sim);
    expect(sim.state.servants.filter((e) => e.action !== 'dead')).toHaveLength(MOST + 1);
  });

  it('has its servants walk at its side', () => {
    const { sim, p } = arena('warlock');
    raise(sim);
    run(sim, 2.5, () => ({ moveX: 1 }));
    const s = sim.state.servants[0];
    expect(Math.hypot(s.x - p.x, s.y - p.y)).toBeLessThan(3);
  });

  it('has them walk behind it without stopping and starting', () => {
    const { sim, p } = arena('warlock');
    raise(sim);
    raise(sim);
    const servants = sim.state.servants;
    const turns = servants.map(() => 0);
    let last = servants.map((e) => e.action);
    const from = { x: p.x };
    for (let i = 0; i < 240; i++) {
      sim.step({ p1: { ...NO_INPUT, aim: 0, moveX: p.x > from.x + 6 ? 0 : 1 } });
      servants.forEach((e, k) => (turns[k] += Number(e.action !== last[k])));
      last = servants.map((e) => e.action);
    }
    for (const n of turns) expect(n).toBeLessThanOrEqual(6);
  });

  it('has its servants fight what has noticed the party', () => {
    const { sim, foes } = arena('warlock', [['skeleton', 4]]);
    freeze(foes);
    raise(sim);
    run(sim, 4);
    expect(foes[0].hp).toBeLessThan(500);
  });

  it('draws a foe on to the servant standing in its way', () => {
    const { sim, foes } = arena('warlock', [['bandit', 6]]);
    freeze(foes);
    raise(sim);
    Object.assign(sim.state.servants[0], { x: SPOT.x + 5, y: SPOT.y });
    run(sim, 3);
    expect(foes[0].targetId).toBe(sim.state.servants[0].id);
  });

  it('cannot hurt its own dead', () => {
    const { sim, p } = arena('warlock');
    raise(sim);
    const s = sim.state.servants[0];
    Object.assign(s, { x: p.x + 1.2, y: p.y, action: 'stagger', staggerFor: 1e9 });
    run(sim, 1.5, (t) => ({ attack: t < 0.03 }));
    expect(s.hp).toBe(s.maxHp);
  });

  it('loses them when it falls, and their bones go', () => {
    const { sim, p } = arena('warlock');
    raise(sim);
    Object.assign(p, { hp: 0, action: 'dead', actionTime: 0 });
    sim.state.phase = 'playing';
    run(sim, 2.5);
    expect(sim.state.servants.filter((e) => e.action !== 'dead')).toHaveLength(0);
  });

  it('drinks life with a full-charged bolt', () => {
    const { sim, p, foes } = arena('warlock', [['skeleton', 4]]);
    freeze(foes);
    p.hp = 40;
    run(sim, 2, (t) => ({ attack: t < CLASSES.warlock.chargeTime + CLASSES.warlock.attack.windup + 0.1 }));
    expect(foes[0].hp).toBeLessThan(500);
    expect(p.hp).toBeGreaterThan(40);
  });
});
