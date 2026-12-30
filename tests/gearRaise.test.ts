/** What a warlock may raise: two fighters, one big slow brute, or two wraiths that shoot. */
import { describe, expect, it } from 'vitest';
import { attackDuration, attackOf, servantSize } from '../src/sim/combat';
import type { BoonId } from '../src/sim/data/boons';
import { ENEMIES } from '../src/sim/data/enemies';
import { PURSE } from '../src/sim/data/coins';
import { RAISES, RAISE_IDS, type RaiseId, type Worn } from '../src/sim/data/worn';
import { SKILL_TIERS, type SkillId } from '../src/sim/data/skills';
import type { EnemyState } from '../src/sim/types';
import { arena, count, only, type Foe, type Setting } from './arena';

const summoner = (raise: RaiseId, { knows = [], suit = 'ironcowl', marks = {}, ...more }: Setting & { knows?: SkillId[]; suit?: Worn['suit']; marks?: Worn['marks'] } = {}) => {
  const s = arena({ classId: 'warlock', worn: { suit, raise, marks }, ...more });
  s.me.skills = knows;
  const raiseOne = () => {
    Object.assign(s.me, { skillRest: 0, stamina: s.me.maxStamina });
    return s.press({ block: true, aim: 0 }, 1.7);
  };
  const up = () => s.sim.state.servants.filter((e) => e.action !== 'dead');
  return { ...s, raiseOne, up };
};
const all = (raise: RaiseId, more: Parameters<typeof summoner>[1] = {}, times = 5) => {
  const s = summoner(raise, more);
  s.foes.forEach(post);
  for (let i = 0; i < times; i++) s.raiseOne();
  return s;
};
/** A foe that stands there and takes it. */
const post = (e: EnemyState) => Object.assign(e, { hp: 5000, maxHp: 5000, action: 'stagger', staggerFor: 1e9 });

describe('what is raised', () => {
  it('is as many, as tough and as big as it says', () => {
    const [plain] = all('skeletons').up();
    for (const id of RAISE_IDS) {
      const { up, me } = all(id);
      expect(up(), id).toHaveLength(RAISES[id].most);
      for (const e of up()) {
        expect(e).toMatchObject({ raise: id, owner: me.id });
        expect(e.maxHp).toBe(Math.round(plain.maxHp * RAISES[id].health));
        expect(e.might).toBeCloseTo(plain.might * RAISES[id].damage);
        expect(e.radius).toBeCloseTo(plain.radius * RAISES[id].size);
        expect(servantSize(e)).toBeCloseTo(RAISES[id].size);
      }
    }
  });

  it.each(RAISE_IDS)('is one more %s with Army, with Legion, and two with both', (id) => {
    const { most } = RAISES[id];
    expect(all(id, { knows: ['w_army'] }).up()).toHaveLength(most + 1);
    expect(all(id, { boons: ['legion'] }).up()).toHaveLength(most + 1);
    expect(all(id, { knows: ['w_army'], boons: ['legion'] }).up()).toHaveLength(most + 2);
  });

  it.each(RAISE_IDS)('has one giant among the %s with Champion', (id) => {
    const { up } = all(id, { knows: ['w_champion', 'w_army'] });
    const [giant, ...rest] = [...up()].sort((a, b) => Number(!!b.champion) - Number(!!a.champion));
    expect(giant.champion).toBe(true);
    expect(rest.some((e) => e.champion)).toBe(false);
    expect(giant.maxHp / rest[0].maxHp).toBeCloseTo(1.8, 1);
    expect(giant.might / rest[0].might).toBeCloseTo(1.5);
    expect(servantSize(giant)).toBeGreaterThan(servantSize(rest[0]));
    // Doors are two metres wide.
    expect(giant.radius).toBeLessThan(0.62);
  });

  it.each(RAISE_IDS)('is stronger with Grave Bond, the Bone Vestment and its own marks: %s', (id) => {
    const of = (more: Parameters<typeof summoner>[1] = {}) => all(id, more, 1).up()[0];
    const plain = of();
    expect(of({ boons: ['gravebound'] as BoonId[] }).maxHp / plain.maxHp).toBeCloseTo(1.5, 1);
    expect(of({ boons: ['gravebound'] as BoonId[] }).might / plain.might).toBeCloseTo(1.3);
    expect(of({ suit: 'bonevestment' }).might / plain.might).toBeCloseTo(1.08);
    expect(of({ suit: 'bonevestment' }).maxHp).toBeGreaterThan(plain.maxHp);
    expect(of({ marks: { raise: [0, 0] } }).might / plain.might).toBeCloseTo(1.16);
  });

  it('comes of Frenzy too, when there is none', () => {
    const { ability } = { ability: SKILL_TIERS.warlock[0][2][0] };
    const s = summoner('brute', { xp: 9999, skills: { learned: ['w_bond', 'w_burst', ability], ability } });
    s.me.skills = ['w_bond', 'w_burst', ability];
    s.press({ ability: true }, 1.5);
    expect(s.up().map((e) => e.raise)).toEqual(['brute']);
  });
});

describe('the brute', () => {
  it('walks slower than a skeleton, and hits twice as hard', () => {
    const walked = (id: RaiseId) => {
      const s = all(id, { foes: [['bandit', 25.5, 13]] }, 1);
      const [e] = s.up();
      Object.assign(e, { x: 19, y: 13 });
      s.foes[0].targetId = s.me.id;
      s.step(1.2);
      return e.x - 19;
    };
    expect(walked('brute') / walked('skeletons')).toBeCloseTo(RAISES.brute.speed, 1);
    const struck = (id: RaiseId) => {
      const s = all(id, { foes: [['bandit', 21, 13]] }, 1);
      s.foes[0].targetId = s.me.id;
      return only(s.step(4), 'hit')[0].damage;
    };
    expect(struck('brute') / struck('skeletons')).toBeCloseTo(2.1, 1);
  });
});

describe('wraiths', () => {
  const fight = (foes: Foe[], more: Parameters<typeof summoner>[1] = {}) => {
    const s = all('wraiths', { foes, ...more }, 2);
    for (const e of s.foes) e.targetId = s.me.id;
    return s;
  };

  it('shoot from a distance and never close in', () => {
    const s = fight([['bandit', 24, 13]]);
    let nearest = Infinity;
    const events = s.step(8, {}, () => { for (const e of s.up()) nearest = Math.min(nearest, Math.hypot(e.x - s.foes[0].x, e.y - s.foes[0].y)); });
    expect(nearest).toBeGreaterThan(3);
    const shots = only(events, 'shot');
    expect(shots.length).toBeGreaterThan(5);
    expect(shots.every((e) => s.sim.state.servants.some((o) => o.id === e.actorId))).toBe(true);
    const hits = only(events, 'hit');
    expect(hits.length).toBeGreaterThan(5);
    expect(hits[0].damage).toBe(Math.round(ENEMIES.skeleton.attack.damage * RAISES.wraiths.damage));
    expect(hits.every((e) => e.targetId === s.foes[0].id)).toBe(true);
  });

  it('back away from whoever comes at them', () => {
    const s = fight([['bandit', 21, 13]]);
    const [e] = s.up();
    Object.assign(e, { x: 20, y: 13 });
    s.step(2);
    expect(Math.hypot(e.x - 21, e.y - 13)).toBeGreaterThan(2);
  });

  it('never hurt anyone on their own side, though they shoot straight through them', () => {
    const s = fight([['bandit', 25, 13]]);
    const friend = Object.assign(s.sim.addPlayer('p2'), { x: 21, y: 13 });
    const hp = [s.me.hp, friend.hp];
    const events = s.step(8, {}, () => {
      Object.assign(friend, { x: 21, y: 13 });
      s.up().forEach((e, i) => Object.assign(e, { x: 19, y: 12.8 + i * 0.4 }));
    });
    expect(count(events, 'hit')).toBeGreaterThan(3);
    expect([s.me.hp, friend.hp]).toEqual(hp);
    expect(s.up().every((e) => e.hp === e.maxHp)).toBe(true);
  });

  it('kill for their master', () => {
    // Someone is left standing, or clearing the room would mend them too.
    const s = fight([['bandit', 23, 13], ['bandit', 7, 6]], { marks: { raise: [0, 1] } });
    const ally = Object.assign(s.sim.addPlayer('p2'), { x: 23, y: 14 });
    s.foes[0].hp = 1;
    s.me.hp = 40;
    const events = s.step(3);
    expect(only(events, 'death')).toMatchObject([{ actorId: s.foes[0].id }]);
    expect(s.me.coins).toBeGreaterThanOrEqual(PURSE.bandit);
    expect(ally.coins).toBe(0);
    expect(s.me.hp, 'and Tithe counts it').toBe(42);
  });

  it('ring no bells and light no lamps with what they shoot', () => {
    const s = fight([['bandit', 25, 13]], { build: (b, room) => b.thing('bell', 22, 13, room, 1) });
    const events = s.step(6, {}, () => s.up().forEach((e, i) => Object.assign(e, { x: 19, y: 12.9 + i * 0.2 })));
    expect(count(events, 'shot')).toBeGreaterThan(3);
    expect(count(events, 'rung')).toBe(0);
    expect(count(events, 'hit')).toBeGreaterThan(3);
  });

  it('do not shoot through walls', () => {
    const s = fight([['bandit', 25, 13]]);
    Object.assign(s.foes[0], { x: 12, y: 30 });
    const events = s.step(3, {}, () => Object.assign(s.foes[0], { x: 12, y: 30 }));
    expect(count(events, 'shot')).toBe(0);
  });

  it('shoot faster in a frenzy, and further as a champion', () => {
    const shots = (frenzy: boolean) => {
      const s = fight([['bandit', 24, 13]]);
      return count(s.step(6, {}, () => { if (frenzy) s.me.spans.w_frenzy = 1; }), 'shot');
    };
    expect(shots(true) / shots(false)).toBeGreaterThan(1.4);
    const [giant] = all('wraiths', { knows: ['w_champion'] }, 1).up();
    const [plain] = all('wraiths', {}, 1).up();
    expect(attackOf(giant).reach).toBeGreaterThan(attackOf(plain).reach);
    expect(attackDuration(attackOf(plain))).toBeGreaterThan(0.8);
  });
});
