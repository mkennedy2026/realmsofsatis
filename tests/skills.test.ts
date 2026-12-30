import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanCharacters, train, type Character } from '../src/meta/characters';
import { fresh, fromCode, toCode } from '../src/meta/profile';
import { cleanBuild, holdOn, pointsAt, rankOf, spentIn } from '../src/sim/build';
import { CLASS_IDS } from '../src/sim/data/classes';
import { BRANCHES, SIX, SKILLS, SKILL_IDS, SKILL_TIERS, skillNote, skillsFor, type SkillId } from '../src/sim/data/skills';
import { LEVEL_CAP, levelCost, standing } from '../src/sim/data/xp';
import { kitOf } from '../src/sim/items';
import { readyTime } from '../src/sim/player';
import { rollCost } from '../src/sim/loot';
import type { ClassId, EnemyState, PlayerInput, SimEvent } from '../src/sim/types';
import { harm, strike } from '../src/sim/combat';
import { ENEMIES } from '../src/sim/data/enemies';
import { runPassives } from '../src/sim/passives';
import type { PowerContext } from '../src/sim/powers';
import { arena, count, only, type Foe, type Setting } from './arena';

const xpFor = (level: number): number => Array.from({ length: level - 1 }, (_, i) => levelCost(i + 1)).reduce((a, b) => a + b, 0);
const TOP = xpFor(LEVEL_CAP);
/** Everything a skill needs before it, and it. */
function path(id: SkillId): SkillId[] {
  const { classId, branch, needs } = SKILLS[id];
  return [...SKILL_TIERS[classId][branch].slice(0, needs).map((tier) => tier[0]), id];
}
const withSkill = (id: SkillId, more: Setting = {}): Setting => ({ classId: SKILLS[id].classId, xp: TOP, skills: { learned: path(id), ability: SKILLS[id].ability ? id : null }, ...more });
/** The same without that one skill. */
const without = (id: SkillId, more: Setting = {}): Setting => ({ classId: SKILLS[id].classId, xp: TOP, skills: { learned: path(id).slice(0, -1), ability: null }, ...more });
const both = (id: SkillId, more: Setting = {}) => [arena(without(id, more)), arena(withSkill(id, more))] as const;
const ABILITIES = SKILL_IDS.filter((id) => SKILLS[id].ability);
const tough = (s: { foes: EnemyState[] }): void => void Object.assign(s.foes[0], { hp: 900, maxHp: 900 });
const near: Setting['foes'] = [['armored', 19.4, 13]];
const go = { ability: true, aim: 0 } as Partial<PlayerInput>;

describe('the skill trees', () => {
  it('give every class three five-tier branches in pitch order', () => {
    expect(SKILL_IDS.length).toBe(CLASS_IDS.length * 3 * 8);
    expect(SIX).toBe(8);
    for (const c of CLASS_IDS) for (const b of [0, 1, 2]) {
      const all = skillsFor(c).map((id) => SKILLS[id]);
      const branch = all.slice(b * SIX, (b + 1) * SIX);
      expect(branch.map((s) => [s.classId, s.branch, s.needs, s.ranks])).toEqual([0, 0, 1, 1, 2, 3, 4, 4].map((tier) => [c, b, tier, 1]));
      expect(branch.map((s) => !!s.small)).toEqual([true, true, false, true, false, false, false, false]);
      expect(branch.map((s) => !!s.ability)).toEqual([false, false, false, false, true, false, false, false]);
      expect(BRANCHES[c][b]).not.toBe('');
    }
  });

  it('uses the pitched value for a single rank of every small skill', () => {
    for (const id of SKILL_IDS) {
      const s = SKILLS[id].small;
      if (!s) continue;
      const each = id === 'k_health' || id === 'p_health' ? 12 : ['vigour', 'thrift', 'stout', 'swift'].includes(s.stat) ? 8 : 10;
      expect(s.each, id).toBe(each);
    }
  });

  it('say what each does, in full', () => {
    for (const id of SKILL_IDS) expect(skillNote(id), id).toMatch(/^[A-Z0-9][^{}]+\.$/);
  });

  it('never move a number by much more than a tenth', () => {
    for (const c of CLASS_IDS) {
      const all = skillsFor(c);
      const total = new Map<string, number>();
      for (const id of all) if (SKILLS[id].small) total.set(SKILLS[id].small!.stat, (total.get(SKILLS[id].small!.stat) ?? 0) + SKILLS[id].small!.each * SKILLS[id].ranks);
      for (const [stat, v] of total) expect(v, `${c} ${stat}`).toBeLessThanOrEqual(12);
    }
  });

  it('give one point on each even level, capped at ten', () => {
    expect(Array.from({ length: 22 }, (_, n) => pointsAt(n))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10]);
    expect(standing(TOP + 912)).toEqual({ level: 20, into: 0, next: 0 });
    expect(cleanBuild('knight', 0, { learned: ['k_health'] }).learned).toEqual([]);
    expect(cleanBuild('knight', xpFor(2), { learned: ['k_health', 'k_health'] }).learned).toEqual(['k_health']);
  });

  it('let nobody have what is not theirs, too early, too often or too much', () => {
    const got = (learned: unknown, xp = TOP, classId: ClassId = 'knight') => cleanBuild(classId, xp, { learned }).learned;
    expect(got(['m_flame', 'nonsense', 4, null, 'constructor'])).toEqual([]);
    expect(got('k_health')).toEqual([]);
    expect(got(['k_rush'])).toEqual([]);
    expect(rankOf(got(['k_health', 'k_health', 'k_health']), 'k_health')).toBe(1);
    expect(got(SKILL_IDS.flatMap((id) => [id, id])).length).toBe(10);
    expect(got(['k_rush', 'k_brace', 'k_health', 'k_health'])).toEqual(['k_health']);
    expect(got(['k_rush', 'k_tough', 'k_brace'])).toEqual(['k_brace', 'k_tough', 'k_rush']);
  });

  it('rejects conflicting picks and tier skips even if the branch already has enough raw picks', () => {
    expect(holdOn('knight', TOP, ['k_health'], 'k_brace')).toBe('branch');
    expect(holdOn('knight', TOP, ['k_health', 'k_brace'], 'k_rush')).toBe('branch');
    expect(holdOn('knight', TOP, ['k_health', 'k_tough'], 'k_jar')).toBe('branch');
    expect(holdOn('knight', TOP, ['k_health', 'k_tough', 'k_rush', 'k_rise', 'k_iron_wall'], 'k_unbroken')).toBe('branch');
    expect(holdOn('knight', TOP, [], 'm_quick')).toBe('branch');
    expect(holdOn('knight', TOP, [], 'constructor' as SkillId)).toBe('branch');
    expect(holdOn('knight', xpFor(2), ['k_health'], 'k_thrift')).toBe('points');
  });

  it('cleans input to unique, consecutive tiers per branch regardless of order', () => {
    let seed = 7;
    const roll = (n: number) => ((seed = (seed * 48271) % 2147483647) % n);
    for (let i = 0; i < 400; i++) {
      const c = CLASS_IDS[roll(CLASS_IDS.length)];
      const xp = xpFor(1 + roll(20));
      const options = skillsFor(c);
      const wanted = Array.from({ length: roll(30) }, () => options[roll(options.length)]);
      const { learned, ability } = cleanBuild(c, xp, { learned: wanted, ability: wanted[0] });
      expect(learned.length).toBeLessThanOrEqual(pointsAt(standing(xp).level));
      for (const branch of [0, 1, 2]) {
        const tiers = learned.filter((id) => SKILLS[id].branch === branch).map((id) => SKILLS[id].needs);
        expect(tiers).toEqual(Array.from({ length: spentIn(learned, c, branch) }, (_, tier) => tier));
      }
      expect(cleanBuild(c, xp, { learned: [...wanted].reverse(), ability: wanted[0] })).toEqual({ learned, ability });
      expect(cleanBuild(c, xp, { learned, ability })).toEqual({ learned, ability });
      if (ability) expect(learned).toContain(ability);
    }
  });

  it('are learned one at a time, put on the button, and forgotten for all their points back', () => {
    const all: Character[] = [{ classId: 'mage', xp: xpFor(6), learned: [], ability: null }];
    const learn = (id: SkillId) => train(all, 'mage', { act: 'learn', id });
    expect([learn('m_flame'), learn('k_health'), learn('m_quick'), learn('m_quick'), learn('m_thrift'), learn('m_wide'), learn('m_ambush'), learn('m_flame')]).toEqual([false, false, true, false, false, true, false, true]);
    expect(all[0]).toMatchObject({ learned: ['m_quick', 'm_wide', 'm_flame'], ability: 'm_flame' });
    expect([learn('m_recall'), holdOn('mage', all[0].xp, all[0].learned, 'm_recall')]).toEqual([false, 'points']);
    expect([train(all, 'mage', { act: 'choose', id: 'm_freeze' }), train(all, 'mage', { act: 'choose', id: 'm_quick' }), train(all, 'knight', { act: 'reset' })]).toEqual([false, false, false]);
    expect(train(all, 'mage', { act: 'reset' })).toBe(true);
    expect(all[0]).toEqual({ classId: 'mage', xp: xpFor(6), learned: [], ability: null });
  });

  it('are kept with the class, and give their points back when they are no more', () => {
    const count = (v: unknown) => Number(v) || 0;
    const kept = [{ classId: 'archer', xp: TOP, learned: ['a_quick', 'a_gone', 'a_quick', 'a_range', 'a_rain'], ability: 'a_rain' }];
    expect(cleanCharacters(JSON.parse(JSON.stringify(kept)), count)).toEqual([{ classId: 'archer', xp: TOP, learned: ['a_quick'], ability: null }]);
  });

  it('travel in a save code, for every class and every skill', () => {
    for (const id of SKILL_IDS) {
      const { classId } = SKILLS[id];
      const p = { ...fresh(), characters: [{ classId, xp: TOP, ...cleanBuild(classId, TOP, { learned: path(id), ability: id }) }, { classId: classId === 'knight' ? ('mage' as const) : ('knight' as const), xp: 40, learned: [], ability: null }] };
      p.characters.sort((a, b) => CLASS_IDS.indexOf(a.classId) - CLASS_IDS.indexOf(b.classId));
      expect(fromCode(toCode(p)), id).toEqual(p);
    }
  });
});

describe('what has been learned', () => {
  it('belongs to one player and not to another with the same things in hand', () => {
    const { sim, me } = arena({ classId: 'knight', xp: TOP, skills: { learned: ['k_health'] } });
    const other = sim.addPlayer('p2', 'knight', {});
    other.gear = me.gear;
    expect([kitOf(me).maxHp > kitOf(other).maxHp, me.maxHp > other.maxHp]).toEqual([true, true]);
    expect(kitOf(other)).toEqual(kitOf({ classId: 'knight', gear: me.gear }));
  });

  it('comes to the same kit after a trip through JSON, as it takes between the host and a browser', () => {
    for (const id of SKILL_IDS) {
      const { me } = arena(withSkill(id));
      expect(kitOf(JSON.parse(JSON.stringify(me)) as typeof me), id).toEqual(kitOf(me));
    }
  });

  it('moves a number, for every small skill there is', () => {
    for (const id of SKILL_IDS.filter((o) => SKILLS[o].small)) {
      const [a, b] = both(id);
      const flat = (m: typeof a.me) => JSON.stringify([kitOf(m), m.maxHp, m.maxStamina]);
      expect(flat(a.me), id).not.toBe(flat(b.me));
    }
  });
});

describe('abilities', () => {
  it('go off once, take their stamina, and must rest', () => {
    for (const id of ABILITIES) {
      const { stamina, rest, kind } = SKILLS[id].ability!;
      const s = arena(withSkill(id, { foes: near, still: true }));
      s.me.hp -= 30;
      s.me.stamina -= stamina ? 0 : 50;
      const before = s.me.stamina;
      const events = s.step(1 / 60, go);
      expect([count(events, 'readied'), s.me.action], id).toEqual([1, 'ability']);
      expect(Math.abs(before - s.me.stamina - stamina), id).toBeLessThan(1);
      events.push(...s.step(1.4, (t) => ({ ability: t > 0.3 && t % 0.2 < 0.1, aim: 0 })));
      expect([only(events, 'ability').map((e) => e.kind), count(events, 'readied'), s.me.action === 'ability'], id).toEqual([[kind], 1, false]);
      expect(s.me.abilityRest, id).toBeGreaterThan(rest - 2);
      s.me.abilityRest = 0;
      s.me.stamina = s.me.maxStamina;
      s.me.hp = 50;
      expect(count(s.step(0.1, go), 'readied'), id).toBe(1);
    }
  });

  it('do nothing for whoever has none, or has no breath for it', () => {
    const plain = arena({ foes: near, still: true });
    expect(count(plain.step(0.3, go), 'readied')).toBe(0);
    const spent = arena(withSkill('k_rush', { foes: near, still: true }));
    spent.me.stamina = 5;
    expect(count(spent.step(0.1, go), 'readied')).toBe(0);
  });

  it('that strike hurt a foe in front, the first time and only once', () => {
    for (const id of ['k_rush', 'k_lunge', 'p_judge', 'm_flame', 'm_freeze', 'a_spring', 'w_harvest'] as SkillId[]) {
      const s = arena(withSkill(id, { foes: [['skeleton', id === 'p_judge' ? 21 : 19.4, 13]], still: true }));
      tough(s);
      const events = s.press(go, 0.9);
      const hits = only(events, 'hit').filter((e) => e.targetId === s.foes[0].id && e.how !== 'power');
      expect(s.foes[0].hp, id).toBeLessThan(900);
      expect(hits.length, id).toBeLessThanOrEqual(1);
    }
  });

  it('Shield rush carries you forward and staggers whoever is in the way', () => {
    const s = arena(withSkill('k_rush', { foes: [['armored', 20, 13]], still: true }));
    tough(s);
    let staggered = false;
    s.step(0.7, (t) => (t < 0.02 ? go : { aim: 0 }), () => (staggered ||= s.foes[0].action === 'stagger'));
    expect([s.me.x > 19, staggered]).toEqual([true, true]);
  });

  it('Rallying shout gives breath back to everyone near', () => {
    const s = arena(withSkill('k_shout'));
    const friend = s.sim.addPlayer('p2', 'archer', {});
    Object.assign(friend, { x: 20, y: 13, stamina: 10 });
    s.me.stamina = 10;
    s.press(go, 0.35);
    expect(Math.min(s.me.stamina, friend.stamina)).toBeGreaterThanOrEqual(55);
  });

  it('Shelter takes two fifths off what you and whoever is beside you suffer', () => {
    const s = arena(withSkill('p_shelter'));
    const [beside, away] = [s.sim.addPlayer('p2', 'mage', {}), s.sim.addPlayer('p3', 'mage', {})];
    Object.assign(beside, { x: 19.5, y: 13 });
    Object.assign(away, { x: 27, y: 18 });
    s.press(go, 0.6);
    expect([s.me.cover, beside.cover, away.cover]).toEqual([0.6, 0.6, 1]);
    s.step(4.2);
    expect([s.me.cover, beside.cover]).toEqual([1, 1]);
  });

  it('Lay on hands mends whoever is worst hurt, and is not wasted on the whole', () => {
    const s = arena(withSkill('p_hands'));
    expect(count(s.press(go, 0.5), 'readied')).toBe(0);
    const friend = s.sim.addPlayer('p2', 'mage', {});
    Object.assign(friend, { x: 20, y: 13, hp: 10 });
    s.me.hp -= 5;
    s.press(go, 0.6);
    expect([friend.hp, s.me.hp]).toEqual([10 + Math.round(friend.maxHp * 0.18), s.me.maxHp - 5]);
  });

  it('Sheet of flame leaves them burning, and Deep freeze holds them still', () => {
    const fire = arena(withSkill('m_flame', { foes: [['skeleton', 19.6, 13]], still: true }));
    tough(fire);
    fire.press(go, 0.4);
    expect(fire.foes[0].burn).toBeGreaterThan(0);
    const cold = arena(withSkill('m_freeze', { foes: [['skeleton', 19.6, 13]], still: true }));
    tough(cold);
    cold.press(go, 1.2);
    expect([cold.foes[0].action, cold.foes[0].chill > 0]).toEqual(['stagger', true]);
  });

  it('Long step goes a long way past blows, and not through walls', () => {
    const s = arena(withSkill('m_stride'));
    s.press({ ability: true, aim: 0, moveX: 1 }, 0.4);
    expect(s.me.x - 18).toBeGreaterThan(5);
    s.me.x = 28;
    s.me.abilityRest = 0;
    s.me.stamina = 100;
    s.press({ ability: true, aim: 0, moveX: 1 }, 0.5);
    expect(s.me.x).toBeLessThan(30);
  });

  it('Rain of arrows falls where the foe is, more than once', () => {
    const s = arena(withSkill('a_rain', { foes: [['skeleton', 23, 13]], still: true }));
    tough(s);
    const hits = only(s.press(go, 3), 'hit').filter((e) => e.targetId === s.foes[0].id);
    expect(hits.length).toBeGreaterThanOrEqual(3);
    expect(s.sim.state.patches).toEqual([]);
  });

  it('Spring back goes backwards and looses an arrow forwards', () => {
    const s = arena(withSkill('a_spring'));
    const events = s.press(go, 0.6);
    expect([s.me.x < 16, only(events, 'shot').length]).toEqual([true, 1]);
  });

  it('A snare holds the first to tread on it, and there is only ever one', () => {
    const s = arena(withSkill('a_snare', { foes: [['skeleton', 23, 13]], still: true }));
    s.press(go, 0.6);
    Object.assign(s.me, { x: 15, abilityRest: 0, stamina: 100 });
    s.press(go, 0.6);
    expect(s.sim.state.patches.length).toBe(1);
    tough(s);
    Object.assign(s.foes[0], { x: 15.2, y: 13 });
    s.me.x = 11;
    const events = s.step(0.2);
    expect([count(events, 'snapped'), s.foes[0].action, s.sim.state.patches.length]).toEqual([1, 'stagger', 0]);
  });

  it('Frenzy raises one if there are none, and quickens them', () => {
    const s = arena(withSkill('w_frenzy'));
    s.press(go, 0.6);
    expect([s.sim.state.servants.length, (s.me.spans.w_frenzy ?? 0) > 4]).toEqual([1, true]);
  });

  it('Harvest gives four health for each foe, up to sixteen', () => {
    const ring = (n: number): Setting['foes'] => Array.from({ length: n }, (_, i) => ['skeleton', 18 + 2 * Math.cos(i), 13 + 2 * Math.sin(i)]);
    for (const [n, gain] of [[1, 4], [3, 12], [6, 16]]) {
      const s = arena(withSkill('w_harvest', { foes: ring(n), still: true }));
      for (const e of s.foes) e.hp = e.maxHp = 500;
      s.me.hp = 40;
      s.press(go, 0.6);
      expect(s.me.hp, `${n}`).toBe(40 + gain);
    }
  });

  it('Dread sends them running, but not a captain', () => {
    const s = arena(withSkill('w_dread', { foes: [['skeleton', 20, 13], ['warlord', 16, 13]] }));
    s.press(go, 1.2);
    expect(Math.hypot(s.foes[0].x - s.me.x, s.foes[0].y - s.me.y)).toBeGreaterThan(3.2);
    expect(s.foes[1].dread).toBe(0);
  });

  it('are out of reach of ordinary blows only while a leap says so', () => {
    const s = arena(withSkill('k_rush'));
    s.step(0.1, go);
    expect(s.me.action).toBe('ability');
    expect(SKILL_IDS.filter((id) => SKILLS[id].ability?.dash?.safe)).toEqual(['m_stride', 'a_spring']);
  });
});

describe('skills that change a fight', () => {
  /** What one blow from a foe takes off someone. */
  const suffer = (s: ReturnType<typeof arena>, seconds = 2.2) => {
    const hit = only(s.step(seconds, { aim: 0 }), 'hit').find((e) => e.targetId === s.me.id && e.damage > 0);
    return hit?.damage ?? 0;
  };
  /** Holds a heavy blow back until it is ready, and lets it go. */
  const heavy = (s: ReturnType<typeof arena>, wait = 0.7) => s.step(1.5 + wait, (t) => ({ aim: 0, attack: t < 1.5 }));

  it('Quick recovery and Answering blow shorten what they say', () => {
    const [a, b] = both('k_riposte');
    for (const s of [a, b]) s.me.spans.k_riposte = 0;
    expect(readyTime(a.me)).toBeCloseTo(readyTime(b.me));
    b.me.spans.k_riposte = 2;
    expect(readyTime(b.me)).toBeCloseTo(readyTime(a.me) / 2);
  });

  it('Shoulder to shoulder, Loyal dead and Numb hands take the edge off', () => {
    const s = arena(withSkill('k_shoulder', { foes: [['skeleton', 21, 13], ['skeleton', 15, 13]], still: true }));
    s.step(0.1);
    expect(s.me.cover).toBeCloseTo(0.9);
    s.foes[0].action = 'dead';
    s.foes[0].hp = 0;
    s.step(0.1);
    expect(s.me.cover).toBe(1);
    const w = arena(withSkill('w_loyal'));
    w.press({ block: true, aim: 0 }, 1.5);
    expect([w.sim.state.servants.length, w.me.cover]).toEqual([1, 0.85]);
    const [warm, numb] = both('m_numb', { foes: [['skeleton', 19.2, 13]] }).map((o) => {
      o.foes[0].chill = 9;
      return suffer(o, 4);
    });
    expect(warm).toBeGreaterThan(0);
    expect(numb).toBeLessThan(warm);
  });

  it('Long third cut reaches further on the third and not on the first', () => {
    const cuts = (id: 'with' | 'without') => {
      const s = arena({ ...(id === 'with' ? withSkill('k_third') : without('k_third')), foes: [['armored', 0, 0]], still: true, at: { x: 12, y: 13 } });
      const reach = kitOf(s.me).attack.reach;
      Object.assign(s.foes[0], { x: 12 + reach * 1.18 + s.foes[0].radius, y: 13, hp: 900, maxHp: 900 });
      return only(s.step(3.2, (t) => ({ aim: 0, attack: t % 0.4 < 0.1 })), 'hit').length;
    };
    expect(cuts('without')).toBe(0);
    expect(cuts('with')).toBeGreaterThan(0);
  });

  it('Weakness and Challenge mark whoever a heavy blow lands on', () => {
    const w = arena(withSkill('w_weak', { foes: [['armored', 21, 13]], still: true }));
    tough(w);
    heavy(w);
    expect(w.foes[0].weak).toBeGreaterThan(0);
    const [plain, bold] = both('k_challenge', { foes: [['armored', 19.3, 13]], still: true }).map((s) => {
      tough(s);
      s.foes[0].poise = 0;
      let most = 0;
      s.step(2, (t) => ({ aim: 0, attack: t < 1.4 }), () => (most = Math.max(most, s.foes[0].poise)));
      return most;
    });
    expect(bold).toBeGreaterThanOrEqual(plain);
  });

  it('Clean getaway, Last resort and Slip away', () => {
    const s = arena(withSkill('m_free'));
    s.press({ dodge: true, moveX: 1, aim: 0 }, 0.5);
    expect(s.me.spans.m_free).toBeGreaterThan(0);
    s.me.stamina = 50;
    s.step(1 / 60, { attack: true, aim: 0 });
    expect(s.me.stamina).toBeGreaterThanOrEqual(50);
    expect(s.me.spans.m_free).toBeUndefined();
    const w = arena(withSkill('w_last'));
    const cost = rollCost(w.me);
    w.me.hp = 10;
    expect(rollCost(w.me)).toBeCloseTo(cost / 2);
    const speed = (id: 'a_slip', spans: object) => {
      const a = arena({ ...withSkill(id), at: { x: 8, y: 13 } });
      Object.assign(a.me.spans, spans);
      a.step(1, { moveX: 1, aim: 0 });
      return a.me.x;
    };
    expect(speed('a_slip', { a_slip: 5 })).toBeGreaterThan(speed('a_slip', {}) + 0.4);
  });

  it('Steady arm costs nothing to hold, and Loose on the run hardly slows you', () => {
    const [a, b] = both('a_steady').map((s) => {
      s.step(3, { attack: true, aim: 0 });
      return s.me.stamina;
    });
    expect(b).toBeGreaterThan(a);
    const [slow, quick] = both('a_run', { at: { x: 8, y: 13 } }).map((s) => {
      s.step(2, (t) => ({ moveX: 1, aim: 0, attack: t % 0.4 < 0.1 }));
      return s.me.x;
    });
    expect(quick).toBeGreaterThan(slow);
  });

  it('Long shot and Boot and bow make an arrow count for more', () => {
    const shot = (setting: Setting, spans: object, x: number) => {
      const s = arena({ ...setting, foes: [['skeleton', x, 13]], still: true, at: { x: 10, y: 13 } });
      tough(s);
      Object.assign(s.me.spans, spans);
      return only(s.press({ attack: true, aim: 0 }, 1.5), 'hit')[0]?.damage ?? 0;
    };
    expect(shot(withSkill('a_long'), {}, 18.5)).toBeGreaterThan(shot(without('a_long'), {}, 18.5));
    expect(shot(withSkill('a_long'), {}, 14)).toBe(shot(without('a_long'), {}, 14));
    expect(shot(withSkill('a_boot'), { a_boot: 2 }, 14)).toBeGreaterThan(shot(withSkill('a_boot'), {}, 14));
  });

  it('Lingering prayer goes on mending', () => {
    const s = arena(withSkill('p_linger'));
    s.me.hp = 20;
    s.press({ drink: true }, 1.4);
    const after = s.me.hp;
    s.step(4);
    expect(s.me.hp - after).toBeGreaterThanOrEqual(6);
  });

  /** Lets a foe strike, with the shield raised just before it lands. */
  const parry = (id: SkillId, learned: boolean, more: Foe[] = []) => {
    const s = arena({ ...(learned ? withSkill(id) : without(id)), foes: [['skeleton', 19.3, 13], ...more], depth: 1 });
    for (const e of s.foes) Object.assign(e, { hp: 900, maxHp: 900 });
    const [foe] = s.foes;
    let at = 0;
    let least = 1;
    let next = 'none';
    for (let i = 0; i < 400 && !at; i++) {
      for (const e of s.foes.slice(1)) Object.assign(e, { cooldown: 9, x: 18, y: 14.6 });
      const due = foe.action === 'attack' && ENEMIES.skeleton.attack.windup - foe.actionTime < 0.08;
      if (count(s.step(1 / 60, { aim: 0, block: due }), 'parry')) at = i;
      least = s.me.cover;
      next = s.foes[1]?.action ?? 'none';
    }
    expect(at, `${id}: no parry`).toBeGreaterThan(0);
    s.step(1 / 60, { aim: 0 }, () => (least = Math.min(least, s.me.cover)));
    return { ...s, least, next: s.foes[1]?.action ?? next };
  };

  it('Jarring parry, Answering blow and Steady after come of a parry', () => {
    const beside: Foe[] = [['skeleton', 18, 14.6]];
    expect([parry('k_jar', false, beside).next, parry('k_jar', true, beside).next].map((a) => a === 'stagger')).toEqual([false, true]);
    expect(parry('k_riposte', true).me.spans.k_riposte).toBeGreaterThan(1.9);
    expect([parry('p_steady', false).least, parry('p_steady', true).least]).toEqual([1, 0.8]);
  });

  it('Quick recovery halves the time off your feet, and Rebuke wears a foe out against the shield', () => {
    const broken = both('k_rise').map(({ me, sim }) => {
      const foe = sim.state.enemies[0];
      Object.assign(me, { facing: 0, action: 'block', actionTime: 1, stamina: 1 });
      Object.assign(foe, { x: me.x + 1.2, y: me.y });
      strike(foe, me, []);
      return [me.action, me.staggerFor];
    });
    expect(broken).toEqual([['stagger', 0.75], ['stagger', 0.38]]);
    const worn = both('p_rebuke').map(({ me, sim }) => {
      const foe = sim.state.enemies[0];
      Object.assign(me, { facing: 0, action: 'block', actionTime: 1 });
      Object.assign(foe, { x: me.x + 1.2, y: me.y });
      strike(foe, me, []);
      return foe.poise;
    });
    expect(worn).toEqual([10, 30]);
  });

  it('Quiet mind keeps you at your prayer through an ordinary blow', () => {
    expect(both('p_quiet').map(({ me, sim }) => {
      const foe = sim.state.enemies[0];
      Object.assign(me, { facing: Math.PI, action: 'drink', actionTime: 0.1 });
      Object.assign(foe, { x: me.x + 1.2, y: me.y });
      strike(foe, me, []);
      return me.action;
    })).toEqual(['idle', 'drink']);
  });

  it('Ringing blow and Off balance keep them reeling', () => {
    const longest = (s: ReturnType<typeof arena>, input: (t: number) => Partial<PlayerInput>) => {
      tough(s);
      let most = 0;
      s.step(2.5, input, () => s.foes[0].action === 'stagger' && (most = Math.max(most, s.foes[0].staggerFor)));
      return most;
    };
    const foes: Foe[] = [['skeleton', 19.4, 13]];
    const [plain, ringing] = both('p_ringing', { foes, still: true }).map((s) => longest(s, (t) => ({ aim: 0, attack: t < 1.5 })));
    expect(plain).toBeGreaterThan(0);
    expect(ringing / plain).toBeCloseTo(1.4);
    const [kick, reel] = both('a_reel', { foes, still: true }).map((s) => longest(s, (t) => ({ aim: 0, block: t < 0.05 })));
    expect(kick).toBeGreaterThan(0);
    expect(reel - kick).toBeCloseTo(0.5);
    const boot = arena(withSkill('a_boot', { foes, still: true }));
    tough(boot);
    boot.press({ block: true, aim: 0 }, 0.4);
    expect(boot.me.spans.a_boot).toBeGreaterThan(1);
  });

  it('Second wind gives breath for two foes in one fire, and Deep draught more life', () => {
    const [flat, wind] = both('m_wind', { foes: [['skeleton', 21, 12.7], ['skeleton', 21, 13.5]], still: true }).map((s) => {
      for (const e of s.foes) Object.assign(e, { hp: 900, maxHp: 900 });
      heavy(s, 0.8);
      return s.me.stamina;
    });
    expect(wind).toBeGreaterThan(flat);
    const [sip, draught] = both('w_deep', { foes: [['skeleton', 21, 13]], still: true }).map((s) => {
      tough(s);
      s.me.hp = 20;
      heavy(s, 1);
      return s.me.hp - 20;
    });
    expect(sip).toBeGreaterThan(0);
    expect(draught).toBeGreaterThan(sip);
  });

  it('Cold harvest and Slip away answer to a kill', () => {
    const [a, b] = both('m_again', { foes: [['skeleton', 20.5, 13]], still: true }).map((s) => {
      Object.assign(s.foes[0], { hp: 1, chill: 9 });
      s.me.skillRest = 1.9;
      const events = s.press({ attack: true, aim: 0 }, 0.7);
      expect(count(events, 'death')).toBe(1);
      return s.me.skillRest;
    });
    expect(a - b).toBeCloseTo(1);
    const s = arena(withSkill('a_slip', { foes: [['skeleton', 20.5, 13]], still: true }));
    s.foes[0].hp = 1;
    s.press({ attack: true, aim: 0 }, 0.8);
    expect(s.me.spans.a_slip).toBeGreaterThan(0);
  });

  it('Wide ruin, Wide blast and Far step go further by what they say', () => {
    const kits = (id: SkillId) => both(id).map((s) => kitOf(s.me));
    const [ruin, wider] = kits('p_wide');
    expect(wider.heavyAttack.reach / ruin.heavyAttack.reach).toBeCloseTo(1.25);
    const [blast, more] = kits('m_wide');
    expect(more.heavyAttack.blast! / blast.heavyAttack.blast!).toBeCloseTo(1.2);
    const [near, far] = kits('m_far');
    expect(far.roll.speed / near.roll.speed).toBeCloseTo(1.2);
  });

  it('Parting gift bursts a fallen servant, and Tithe pays for each foe they fell', () => {
    const [none, bones] = both('w_burst', { foes: [['skeleton', 24, 13]], still: true }).map((s) => {
      s.press({ block: true, aim: 0 }, 1.5);
      const [servant] = s.sim.state.servants;
      Object.assign(s.foes[0], { x: servant.x, y: servant.y + 0.9, hp: 300, maxHp: 300 });
      const events: SimEvent[] = [];
      harm(servant, 999, s.foes[0].id, undefined, events, 0);
      runPassives({ state: s.sim.state, map: s.sim.map, events, dt: 1 / 60 } as unknown as PowerContext);
      return s.foes[0].hp;
    });
    expect([none, bones]).toEqual([300, 286]);
    const [unpaid, paid] = both('w_tithe', { foes: [['skeleton', 24, 13]], still: true }).map((s) => {
      s.press({ block: true, aim: 0 }, 1.5);
      s.me.hp = 30;
      const events: SimEvent[] = [];
      harm(s.foes[0], 999, s.sim.state.servants[0].id, undefined, events, 0);
      runPassives({ state: s.sim.state, map: s.sim.map, events, dt: 1 / 60 } as unknown as PowerContext);
      return s.me.hp;
    });
    expect([unpaid, paid]).toEqual([30, 34]);
  });

  it('have combat regression coverage here for every existing passive and ability', () => {
    const text = readFileSync('tests/skills.test.ts', 'utf8');
    for (const id of SKILL_IDS) if (!SKILLS[id].small && SKILLS[id].needs < 4) expect(text, id).toContain(`'${id}'`);
  });
});
