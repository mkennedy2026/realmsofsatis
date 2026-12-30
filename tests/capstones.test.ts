import { expect, it as test } from 'vitest';
import { OnlineSession } from '../src/net/online';
import { Room, type Send } from '../src/net/room';
import { attackOf } from '../src/sim/combat';
import { ENEMIES } from '../src/sim/data/enemies';
import { SKILLS, SKILL_TIERS, type CapstoneId } from '../src/sim/data/skills';
import { NO_INPUT, type EnemyState, type PlayerState } from '../src/sim/types';
import { TICK } from '../src/sim/world';
import { arena, only, type Setting } from './arena';

function build(id: CapstoneId, picks = [1, 1]) {
  const { classId, branch } = SKILLS[id];
  const tiers = SKILL_TIERS[classId][branch];
  return { classId, xp: 1e9, skills: { learned: [tiers[0][picks[0]], tiers[1][picks[1]], tiers[2][0], tiers[3][0], id], ability: tiers[2][0] } };
}

function capstoneArena(id: CapstoneId, options: Setting = {}, picks?: number[]) {
  const s = arena({ still: true, ...build(id, picks), ...options });
  expect(s.me.skills).toContain(id);
  s.me.facing = 0;
  return s;
}

/** A legal loadout for every combination of the first two tier alternatives. */
const it = (name: string, run: (equipped: (id: CapstoneId, options?: Setting) => ReturnType<typeof capstoneArena>) => void) =>
  test.each([[0, 0], [0, 1], [1, 0], [1, 1]])(`${name} (earlier picks %i/%i)`, (first, second) => run((id, options) => capstoneArena(id, options, [first, second])));

type Arena = ReturnType<typeof arena>;
const ally = (s: Arena, x: number, y: number) => Object.assign(s.sim.addPlayer('ally'), { x, y });
const incoming = (e: EnemyState, target: PlayerState, s: Arena, parry = false) => {
  Object.assign(e, { facing: Math.atan2(target.y - e.y, target.x - e.x), action: 'attack', actionTime: ENEMIES[e.type].attack.windup, struck: [] });
  return s.step(1 / 60, parry ? { block: true, aim: 0 } : s.me.action === 'block' ? { block: true, aim: 0 } : {});
};
const heavy = (s: Arena) => {
  s.step(1.15, { attack: true, aim: 0 });
  return s.step(1, { aim: 0 });
};

it('Unbroken prevents one lethal blow per distinct room, not per re-entry', (equipped) => {
  const s = equipped('k_unbroken', { foes: [['skeleton', 19, 13]] });
  s.me.hp = 1;
  const [e] = s.foes;
  expect(only(incoming(e, s.me, s), 'death')).toHaveLength(0);
  expect(s.me.hp).toBe(1);
  Object.assign(s.me, { x: 12, y: 33, hp: 1 });
  expect(only(incoming(s.sim.state.enemies[0], s.me, s), 'death')).toHaveLength(0);
  Object.assign(s.me, { x: 18, y: 13, hp: 1 });
  expect(only(incoming(e, s.me, s), 'death')).toHaveLength(1);
});

it('Iron wall reduces a frontal hit against an ally behind a blocking knight', (equipped) => {
  const hit = (withCap: boolean, aim: number) => {
    const s = withCap ? equipped('k_iron_wall', { foes: [['skeleton', 18.85, 13]] }) : arena({ still: true, foes: [['skeleton', 18.85, 13]] });
    const p = ally(s, 17.35, 13);
    s.step(0.4, { block: true, aim });
    Object.assign(s.me, { facing: aim });
    Object.assign(s.foes[0], { facing: Math.PI, action: 'attack', actionTime: ENEMIES.skeleton.attack.windup, struck: [] });
    const ev = s.step(1 / 60, { block: true, aim });
    return only(ev, 'hit').find((e) => e.targetId === p.id)?.damage ?? 0;
  };
  expect(hit(false, 0)).toBeGreaterThan(0);
  expect(hit(true, 0)).toBeLessThan(hit(false, 0));
  expect(hit(true, Math.PI)).toBe(hit(false, 0));
});

it('Executioner finishes low-health foes without executing captains', (equipped) => {
  const s = equipped('k_executioner', { foes: [['skeleton', 19.5, 13], ['warlord', 20, 13.9]] });
  s.sim.state.rooms[s.room].introduced = true;
  Object.assign(s.foes[1], { action: 'stagger', staggerFor: 10 });
  for (const e of s.foes) Object.assign(e, { hp: 120, maxHp: 800 });
  expect(only(heavy(s), 'hit').some((e) => e.targetId === s.foes[1].id)).toBe(true);
  expect(s.foes[0].hp).toBe(0);
  expect(s.foes[1].hp).toBeGreaterThan(0);
});

it('Whirlwind extends the heavy arc behind the knight, not the quick cut', (equipped) => {
  const s = equipped('k_whirlwind', { foes: [['skeleton', 16.6, 13]] });
  const [e] = s.foes;
  expect(only(s.press({ attack: true, aim: 0 }), 'hit').find((h) => h.targetId === e.id)).toBeUndefined();
  expect(only(heavy(s), 'hit').find((h) => h.targetId === e.id)).toBeDefined();
});

it('Warlord grants a real damage buff to a nearby teammate', (equipped) => {
  const s = equipped('k_warlord', { foes: [['skeleton', 20.5, 13]] });
  const p = ally(s, 19, 13);
  s.press({ ability: true }, 0.4);
  Object.assign(p, { facing: 0, action: 'attack', actionTime: attackOf(p).windup, struck: [] });
  expect(only(s.step(1 / 60), 'hit').find((h) => h.sourceId === p.id)?.damage).toBeGreaterThan(attackOf(p).damage);
});

it('Juggernaut knocks foes down on a step when Shield rush is not learned', (equipped) => {
  const s = equipped('k_juggernaut', { foes: [['skeleton', 19.4, 13], ['skeleton', 20.7, 13.5]] });
  s.press({ dodge: true, aim: 0 }, 0.4);
  expect(s.foes.every((e) => e.action === 'stagger')).toBe(true);
});

it('Aegis reduces harm to a distant companion after a parry', (equipped) => {
  const hit = (cap: boolean) => {
    const options: Setting = { classId: 'paladin', still: true, foes: [['skeleton', 19, 13], ['skeleton', 27, 13]] };
    const s = cap ? equipped('p_aegis', options) : arena(options);
    const p = ally(s, 26, 13);
    expect(only(incoming(s.foes[0], s.me, s, true), 'parry')).toHaveLength(1);
    return only(incoming(s.foes[1], p, s), 'hit').find((e) => e.targetId === p.id)!.damage;
  };
  expect(hit(true)).toBeLessThan(hit(false));
});

it('Retribution returns a share of a successful block but not a broken guard', (equipped) => {
  const s = equipped('p_retribution', { foes: [['skeleton', 19, 13]] });
  s.step(0.5, { block: true, aim: 0 });
  const [e] = s.foes;
  expect(only(incoming(e, s.me, s), 'hit').find((h) => h.targetId === e.id)?.damage).toBeGreaterThan(0);
  s.me.stamina = 0;
  expect(only(incoming(e, s.me, s), 'hit').find((h) => h.targetId === e.id)).toBeUndefined();
});

it('Earthbreaker sends a shockwave beyond the heavy mace blow', (equipped) => {
  const s = equipped('p_earthbreaker', { foes: [['skeleton', 22.1, 13]] });
  s.step(1.15, { attack: true });
  expect(only(s.step(0.18), 'hit').filter((h) => h.targetId === s.foes[0].id)).toHaveLength(0);
  const hits = only(s.step(0.55), 'hit').filter((h) => h.targetId === s.foes[0].id);
  expect(hits.map((h) => h.how)).toEqual(['power']);
});

it('Sunmace lights foes on ordinary mace strikes', (equipped) => {
  const s = equipped('p_sunmace', { foes: [['skeleton', 19.2, 13]] });
  Object.assign(s.foes[0], { hp: 200, maxHp: 200 });
  s.press({ attack: true });
  expect(s.foes[0].burn).toBeGreaterThan(0);
});

it('Sunmace also lights a target of Judgement', (equipped) => {
  const s = equipped('p_sunmace', { foes: [['armored', 21, 13]] });
  s.press({ ability: true });
  expect(s.foes[0].burn).toBeGreaterThan(0);
});

it('Miracle raises a fallen ally with Lay on hands even at full caster health', (equipped) => {
  const s = equipped('p_miracle');
  const p = Object.assign(ally(s, 20, 13), { action: 'dead' as const, hp: 0 });
  expect(only(s.press({ ability: true }), 'raised').some((e) => e.actorId === p.id)).toBe(true);
  expect(p.hp).toBeGreaterThan(0);
});

it('Sanctuary heals allies who enter the prayer ground after the prayer', (equipped) => {
  const s = equipped('p_sanctuary');
  s.me.hp -= 20;
  const p = ally(s, 26, 13);
  p.hp -= 20;
  s.press({ drink: true }, 1.4);
  const before = p.hp;
  p.x = 19;
  s.step(1);
  expect(p.hp).toBeGreaterThan(before);
});

it('Meteor replaces the charged fireball with a delayed friendly shell and survives snapshot restore', (equipped) => {
  const s = equipped('m_meteor', { foes: [['skeleton', 24, 13]] });
  const p = ally(s, 24, 13.7);
  s.foes[0].hp = s.foes[0].maxHp = 200;
  s.step(1.15, { attack: true, aim: 0 });
  expect(only(s.step(0.15), 'hit')).toHaveLength(0);
  expect(s.sim.state.shells).toHaveLength(1);
  expect(s.sim.state.shells[0].body).toBe(false);
  expect(s.sim.state.bolts).toHaveLength(0);
  const copy = JSON.parse(JSON.stringify(s.sim.snapshot()));
  const events = s.step(1);
  expect(only(events, 'blast')).toHaveLength(1);
  expect(s.foes[0].hp).toBeLessThan(200);
  expect(p.hp).toBe(p.maxHp);
  const end = s.sim.snapshot();
  const resumed = equipped('m_meteor', { foes: [['skeleton', 24, 13]] });
  resumed.sim.restore(copy);
  expect(resumed.step(1)).toEqual(events);
  expect(resumed.sim.snapshot()).toEqual(end);
});

it('Wildfire spreads Sheet of flame around a foe to a neighbor outside the cast', (equipped) => {
  const s = equipped('m_wildfire', { foes: [['skeleton', 20.6, 13], ['skeleton', 22, 13]] });
  s.press({ ability: true }, 0.55);
  expect(s.foes.every((e) => e.burn > 0)).toBe(true);
});

it('Deep winter shatters a ward-chilled foe and damages a nearby foe outside bolt contact', (equipped) => {
  const s = equipped('m_deep_winter', { foes: [['skeleton', 20.2, 13], ['skeleton', 20.2, 14.65]] });
  s.press({ block: true }, 0.65);
  const events = s.press({ attack: true }, 0.55);
  expect(only(events, 'hit').some((e) => e.targetId === s.foes[1].id && e.element === 'cold')).toBe(true);
});

it('Ice armour protects the mage after an empty ward', (equipped) => {
  const s = equipped('m_ice_armour', { foes: [['skeleton', 23, 13]] });
  s.press({ block: true }, 0.6);
  expect(s.me.cover).toBeLessThan(1);
  s.step(3);
  expect(s.me.cover).toBe(1);
});

it('Blink twice gives two Long steps before the normal cooldown', (equipped) => {
  const s = equipped('m_blink_twice', { at: { x: 10, y: 13 } });
  expect(only(s.press({ ability: true }, 0.45), 'ability')).toHaveLength(1);
  expect(only(s.press({ ability: true }, 0.45), 'ability')).toHaveLength(1);
  expect(only(s.press({ ability: true }, 0.45), 'ability')).toHaveLength(0);
});

it('Far sight boosts long hits but not close hits', (equipped) => {
  const damage = (x: number) => {
    const s = equipped('m_far_sight', { foes: [['armored', x, 13]] });
    return only(s.press({ attack: true }, 0.95), 'hit').find((e) => e.targetId === s.foes[0].id)!.damage;
  };
  expect(damage(26)).toBeGreaterThan(damage(20));
});

it('Heartseeker pierces ward protection on a full draw, without piercing stone', (equipped) => {
  const damage = (cap: boolean) => {
    const options: Setting = { classId: 'archer', still: true, foes: [['armored', 21, 13], ['skeleton', 24, 15.5, { elite: 'warding' }], ['skeleton', 18, 31]] };
    const s = cap ? equipped('a_heartseeker', options) : arena(options);
    const events = heavy(s);
    expect(only(events, 'hit').some((h) => h.targetId === s.foes[2].id)).toBe(false);
    return only(events, 'hit').find((h) => h.targetId === s.foes[0].id)!.damage;
  };
  expect(damage(true)).toBeGreaterThan(damage(false));
});

it('Volley fires three heavy arrows', (equipped) => {
  const s = equipped('a_volley');
  s.step(1.15, { attack: true, aim: 0 });
  s.step(0.12);
  expect(s.sim.state.bolts.filter((b) => b.kind === 'arrow' && b.heavy)).toHaveLength(3);
  expect(new Set(s.sim.state.bolts.map((b) => b.vy)).size).toBe(3);
});

it('Ghost leaves a temporary target that redirects attackers', (equipped) => {
  const s = equipped('a_ghost', { foes: [['skeleton', 18, 15]] });
  const [e] = s.foes;
  e.targetId = s.me.id;
  const events = s.sim.step({ p1: { ...NO_INPUT, dodge: true, aim: 0 } });
  const disguise = s.sim.state.servants.find((o) => o.owner === s.me.id);
  expect(disguise).toBeDefined();
  expect(e.targetId).toBe(disguise?.id);
  expect(only(events, 'rise')).toHaveLength(1);
  s.step(4);
  expect(s.sim.state.servants).toHaveLength(0);
});

it('Windrunner rewards real movement with stronger arrows', (equipped) => {
  const damage = (move: boolean) => {
    const s = equipped('a_windrunner', { foes: [['armored', 24, 13]] });
    s.step(1.2, { moveX: move ? 1 : 0, aim: 0 });
    return only(s.press({ attack: true, aim: 0 }), 'hit').find((e) => e.targetId === s.foes[0].id)!.damage;
  };
  expect(damage(true)).toBeGreaterThan(damage(false));
});

it('Trapper leaves jaws at the end of an empty kick', (equipped) => {
  const s = equipped('a_trapper');
  s.press({ block: true });
  expect(s.sim.state.patches.filter((p) => p.kind === 'snare' && p.by === s.me.id)).toHaveLength(1);
});

it('Trapper cannot interrupt a captain’s entrance', (equipped) => {
  const s = equipped('a_trapper', { foes: [['warlord', 19.25, 13]] });
  const [captain] = s.foes;
  const events = s.press({ block: true, aim: 0 });
  expect(only(events, 'bossIntro')).toHaveLength(1);
  expect(captain.intro).toBeGreaterThan(0);
  expect(captain.action).toBe('intro');
});

it('Point blank staggers with a quick arrow only within close range', (equipped) => {
  const hit = (x: number) => {
    const s = equipped('a_point_blank', { foes: [['armored', x, 13]] });
    let staggered = false;
    s.step(1, (t) => ({ attack: t === 0, aim: 0 }), () => { staggered ||= s.foes[0].action === 'stagger'; });
    return staggered;
  };
  expect(hit(20)).toBe(true);
  expect(hit(24)).toBe(false);
});

it('Army holds three fighting servants without the Legion boon', (equipped) => {
  const s = equipped('w_army');
  for (let i = 0; i < 4; i++) s.press({ block: true }, 6.2);
  expect(s.sim.state.servants.filter((e) => e.action !== 'dead')).toHaveLength(3);
});

it('Champion binds exactly one giant and keeps it when refreshing the entourage', (equipped) => {
  const s = equipped('w_champion');
  for (let i = 0; i < 3; i++) s.press({ block: true }, 6.2);
  const alive = s.sim.state.servants.filter((e) => e.action !== 'dead');
  expect(alive).toHaveLength(2);
  const giant = alive.filter((e) => e.radius > ENEMIES.skeleton.radius);
  expect(giant).toHaveLength(1);
  expect(giant[0].maxHp).toBeGreaterThan(alive.find((e) => e !== giant[0])!.maxHp);
  expect(giant[0].might).toBeGreaterThan(alive.find((e) => e !== giant[0])!.might);
});

it('Soul drinker heals the distant living party on a light hex without Siphon', (equipped) => {
  const s = equipped('w_soul_drinker', { foes: [['armored', 21, 13]] });
  const p = ally(s, 12, 13);
  p.hp -= 40;
  s.press({ attack: true });
  expect(p.hp).toBeGreaterThan(p.maxHp - 40);
});

it('Black sun bursts off the first foe a full hex pierces', (equipped) => {
  const s = equipped('w_black_sun', { foes: [['armored', 22, 13], ['armored', 22, 14.7], ['armored', 25, 13]] });
  const events = heavy(s);
  expect(only(events, 'hit').some((e) => e.targetId === s.foes[1].id && e.element === 'shadow')).toBe(true);
  expect(only(events, 'hit').some((e) => e.targetId === s.foes[2].id && e.how === 'heavy')).toBe(true);
  expect(only(events, 'burst').filter((e) => e.kind === 'bone')).toHaveLength(1);
});

it('Terror makes a surviving full-hex target flee without learning Weakness', (equipped) => {
  const s = equipped('w_terror', { foes: [['armored', 22, 13]] });
  s.step(1.15, { attack: true });
  s.step(0.45);
  expect(s.foes[0].weak).toBeGreaterThan(0);
  expect(s.foes[0].dread).toBeGreaterThan(0);
});

it('Doom makes a Dread-marked foe detonate when someone else kills it', (equipped) => {
  const s = equipped('w_doom', { foes: [['skeleton', 20, 13], ['armored', 20, 14.55]] });
  const p = ally(s, 19, 13);
  s.foes[0].hp = 1;
  s.press({ ability: true });
  Object.assign(p, { facing: 0, action: 'attack', actionTime: attackOf(p).windup, struck: [] });
  const events = s.step(1 / 60);
  expect(only(events, 'death').find((e) => e.actorId === s.foes[0].id)?.by).toBe(p.id);
  expect(only(events, 'hit').some((e) => e.sourceId === s.me.id && e.targetId === s.foes[1].id && e.element === 'shadow')).toBe(true);
});

test('Blink twice reaches the guest as both a set and a cleared actor delta', () => {
  const { classId, xp, skills } = build('m_blink_twice');
  const room = new Room('v', 'key', () => 12345, 1, { of: (who) => who === 'Mage' ? [{ classId, xp, ...skills }] : [], teach: () => {}, set: () => {} });
  const guest = new OnlineSession({ send: () => {} });
  const toHost: Send = () => {};
  const toGuest: Send = (m) => guest.receive(JSON.parse(JSON.stringify(m)));
  room.receive(toHost, { t: 'hello', version: 'v', token: 'Mage', classId: 'mage', hostKey: 'key' });
  room.receive(toGuest, { t: 'hello', version: 'v', token: 'Guest', classId: 'knight' });
  room.receive(toHost, { t: 'start', difficulty: 'knight' });
  const host = room.state.players.find((p) => p.classId === 'mage')!;
  const seen = () => guest.state.players.find((p) => p.id === host.id)!;
  const tick = (n: number) => { for (let i = 0; i < n; i++) room.tick(); };
  let seq = 0;
  const step = () => {
    room.receive(toHost, { t: 'input', seq: ++seq, input: { ...NO_INPUT, ability: true } });
    tick(1);
    room.receive(toHost, { t: 'input', seq: ++seq, input: NO_INPUT });
    tick(Math.ceil(0.5 / TICK) - 1);
  };
  expect(seen().skills).toContain('m_blink_twice');
  step();
  expect(seen().blinkSpent).toBe(true);
  expect(seen().abilityRest).toBe(0);
  step();
  expect(seen().blinkSpent).toBe(false);
  expect(seen().abilityRest).toBeGreaterThan(9);
});
