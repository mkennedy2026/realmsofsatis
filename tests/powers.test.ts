/** The powers: each does what it says, they feed one another, and none of them runs away with itself. */
import { describe, expect, it } from 'vitest';
import { BOONS, BOON_IDS, GIFT_IDS, POWER_IDS, boonNote, type BoonId } from '../src/sim/data/boons';
import { CLASSES, CLASS_IDS } from '../src/sim/data/classes';
import { choices, fits } from '../src/sim/offers';
import { attackOf } from '../src/sim/combat';
import type { ClassId } from '../src/sim/types';
import { arena, count, only, type Foe, type Setting } from './arena';

const EAST = 0;
/** A foe within a sword's length, and two more beside it. */
const near: Foe[] = [['armored', 19.2, 13], ['armored', 21, 12], ['armored', 21, 14.4]];
const heavy = (s: ReturnType<typeof arena>) => s.step(1.9, (t) => ({ aim: EAST, attack: t < 1.1 }));
/** What one ordinary blow comes to, all told, over the time given. */
function cut(boons: BoonId[], more: Setting = {}, seconds = 3) {
  const s = arena({ foes: near, still: true, boons, ...more });
  const events = s.press({ aim: EAST, attack: true }, seconds);
  return { ...s, events, lost: s.foes.map((e) => e.maxHp - e.hp) };
}
/** Raises the shield just as a foe's blow lands. */
function parry(boons: BoonId[], classId: ClassId = 'knight') {
  const s = arena({ foes: [['skeleton', 19.2, 13], ['skeleton', 22, 11], ['skeleton', 22, 15]], boons, classId });
  const [foe] = s.foes;
  s.me.hp = 60;
  Object.assign(foe, { action: 'attack', actionTime: 0.3, targetId: s.me.id, facing: Math.PI, move: 0, mode: 'chase' });
  for (const e of s.foes.slice(1)) Object.assign(e, { cooldown: 9, trick: 9, targetId: null });
  const events = s.step(0.5, { aim: EAST, block: true });
  expect(count(events, 'parry')).toBe(1);
  return { ...s, events };
}

describe('the list', () => {
  it('has a name and a note for each, all different, and something for every family and class', () => {
    expect(new Set(BOON_IDS.map((id) => BOONS[id].name)).size).toBe(BOON_IDS.length);
    for (const id of BOON_IDS) expect(BOONS[id].note.length, id).toBeGreaterThan(12);
    for (const f of ['fire', 'cold', 'blood', 'storm'] as const) expect(POWER_IDS.filter((id) => BOONS[id].family === f)).toHaveLength(5);
    for (const c of CLASS_IDS) expect(POWER_IDS.filter((id) => BOONS[id].only === c)).toHaveLength(3);
    expect(GIFT_IDS).toHaveLength(10);
  });

  it('never tells someone without a shield about parrying', () => {
    for (const id of POWER_IDS) if (!BOONS[id].only) expect(boonNote(id, true), id).not.toMatch(/parry/i);
  });
});

describe('what is offered', () => {
  it('is three different powers that this class can use', () => {
    for (const classId of CLASS_IDS) {
      const { me, sim } = arena({ classId });
      for (let i = 0; i < 40; i++) {
        const three = choices(me, 'power', sim.state);
        expect(new Set(three).size).toBe(3);
        for (const id of three) expect(BOONS[id].only ?? classId).toBe(classId);
        expect(three.some((id) => BOONS[id].pair)).toBe(false);
      }
    }
  });

  it('includes a pair only once both of its families are there', () => {
    const { me } = arena({ boons: ['pitch'] });
    expect(fits('quench', me)).toBe(false);
    me.boons.push('coldwake');
    expect(fits('quench', me)).toBe(true);
    expect(fits('conduit', me)).toBe(false);
  });

  it('leans towards what someone already has', () => {
    const share = (boons: BoonId[]) => {
      const { me, sim } = arena({ boons });
      let fire = 0;
      for (let i = 0; i < 400; i++) fire += choices(me, 'power', sim.state).filter((id) => BOONS[id].family === 'fire').length;
      return fire / 400;
    };
    expect(share(['pitch', 'scorch'])).toBeGreaterThan(share(['bite', 'hardfrost']));
  });

  it('is only ever something they have unlocked', () => {
    const { me, sim } = arena({ known: ['heart', 'pitch', 'bite'] });
    for (let i = 0; i < 20; i++) expect(choices(me, 'power', sim.state).sort()).toEqual(['bite', 'pitch']);
    expect(choices(me, 'gift', sim.state)).toEqual(['heart']);
  });
});

describe('fire', () => {
  it('burns on after an ordinary blow, and only then goes out', () => {
    const [plain, lit] = [cut([]), cut(['pitch'])];
    expect(lit.lost[0] - plain.lost[0]).toBeGreaterThanOrEqual(12);
    expect(lit.lost[0] - plain.lost[0]).toBeLessThanOrEqual(18);
    expect(lit.foes[0].burn).toBe(0);
    expect(lit.lost[1]).toBe(0);
    expect(only(lit.events, 'hit').filter((e) => e.how === 'power').every((e) => e.element === 'fire')).toBe(true);
  });

  it('is left on the ground by a heavy blow, and along the way of a dodge', () => {
    const s = arena({ foes: near, still: true, boons: ['scorch'] });
    expect(only(heavy(s), 'patch').map((e) => e.kind)).toContain('fire');
    const r = arena({ boons: ['cinders'] });
    r.press({ dodge: true, moveX: 1 }, 0.5);
    expect(r.sim.state.patches.length).toBeGreaterThan(2);
    r.step(4);
    expect(r.sim.state.patches).toEqual([]);
  });

  it('leaps from the dead to those beside them, and so on down the line, but ends', () => {
    const row: Foe[] = [0, 1, 2, 3, 4].map((i) => ['skeleton', 19.2 + i * 1.5, 13]);
    const s = arena({ foes: row, still: true, boons: ['pyre'] });
    for (const e of s.foes) e.hp = 5;
    const events = s.press({ aim: EAST, attack: true }, 1);
    expect(s.foes.every((e) => e.action === 'dead')).toBe(true);
    expect(count(events, 'death')).toBe(5);
    expect(only(events, 'burst')).toHaveLength(5);
  });
});

describe('cold', () => {
  it('slows whoever is struck, and those round a heavy blow', () => {
    expect(cut(['bite'], {}, 0.4).foes.map((e) => e.chill > 0)).toEqual([true, false, false]);
    const s = arena({ foes: near, still: true, boons: ['hardfrost'] });
    heavy(s);
    expect(s.foes.every((e) => e.chill > 0)).toBe(true);
  });

  it('is left behind by a dodge, and by the dead', () => {
    const s = arena({ foes: near, still: true, boons: ['coldwake'] });
    s.press({ dodge: true, moveX: -1 }, 0.1);
    expect(s.foes[0].chill).toBeGreaterThan(0);
    const k = arena({ foes: near, still: true, boons: ['shatter'] });
    k.foes[0].hp = 3;
    k.press({ aim: EAST, attack: true }, 0.4);
    expect(k.foes[1].chill).toBeGreaterThan(0);
    expect(k.foes[1].hp).toBeLessThan(k.foes[1].maxHp);
  });
});

describe('blood', () => {
  it('runs from every wound, three at the most', () => {
    const s = arena({ foes: [['armored', 19.2, 13]], still: true, boons: ['wounds'] });
    s.foes[0].hp = s.foes[0].maxHp = 5000;
    let most = 0;
    for (let i = 0; i < 9; i++) {
      s.me.stamina = s.me.maxStamina;
      s.press({ aim: EAST, attack: true }, 0.6);
      most = Math.max(most, s.foes[0].bleed);
      expect(s.foes[0].bleed).toBe(Math.min(3, i + 1));
    }
    expect(most).toBe(3);
    s.step(5);
    expect(s.foes[0].bleed).toBe(0);
  });

  it('makes heavy blows worse for those already bleeding', () => {
    const dealt = (bleed: number) => {
      const s = arena({ foes: [['bandit', 19.2, 13]], still: true, boons: ['butcher'] });
      s.foes[0].hp = s.foes[0].maxHp = 500;
      Object.assign(s.foes[0], { bleed, bleedFor: bleed ? 9 : 0, hurtBy: s.me.id });
      return only(heavy(s), 'hit').find((e) => e.how === 'heavy')!.damage;
    };
    expect(dealt(3) - dealt(0)).toBe(18);
  });

  it('is up after a dodge, for one blow, and after a kill for a while', () => {
    const s = arena({ foes: [['armored', 21.6, 13]], still: true, boons: ['roused'] });
    s.press({ dodge: true, moveX: 1 }, 0.6);
    const [first] = only(s.press({ aim: EAST, attack: true }, 0.6), 'hit');
    const [second] = only(s.press({ aim: EAST, attack: true }, 0.6), 'hit');
    expect(first.damage / second.damage).toBeCloseTo(1.35, 1);
    const k = arena({ foes: near, still: true, boons: ['fury'] });
    k.foes[0].hp = 1;
    k.press({ aim: EAST, attack: true }, 0.3);
    expect(k.me.fury).toBeGreaterThan(2);
  });
});

describe('storm', () => {
  it('goes from every third blow to one more', () => {
    const s = arena({ foes: near, still: true, boons: ['third'] });
    const sparks = [0, 1, 2].map(() => count(s.press({ aim: EAST, attack: true }, 0.7), 'spark'));
    expect(sparks).toEqual([0, 0, 2]);
    expect(s.foes.filter((e) => e.hp < e.maxHp).length).toBeGreaterThanOrEqual(2);
  });

  it('comes down with a heavy blow, and out of a dodge', () => {
    const s = arena({ foes: near, still: true, boons: ['thunderhead'] });
    heavy(s);
    expect(s.foes.filter((e) => e.hp < e.maxHp).length).toBeGreaterThanOrEqual(2);
    const r = arena({ foes: near, still: true, boons: ['quick'] });
    expect(count(r.press({ dodge: true, moveX: -1 }, 0.7), 'spark')).toBe(1);
  });

  it('gives back the wind a kill took', () => {
    const s = arena({ foes: near, still: true, boons: ['gathering'] });
    s.foes[0].hp = 1;
    s.me.stamina = 40;
    expect(count(s.press({ aim: EAST, attack: true }, 0.3), 'spark')).toBe(1);
    expect(s.me.stamina).toBeGreaterThan(40);
  });
});

describe('a parry', () => {
  it('sets off whatever hangs on it', () => {
    expect(parry([]).me.hp).toBe(60);
    expect(parry(['bloodprice']).me.hp).toBe(65);
    expect(parry(['backdraft']).foes[0].burn).toBeGreaterThan(0);
    expect(parry(['blackice']).foes[0].chill).toBeGreaterThan(0);
    expect(count(parry(['answer']).events, 'spark')).toBe(2);
  });

  it('sends a wave through a line of them, for a knight', () => {
    const s = arena({ foes: [['skeleton', 19.2, 13], ['armored', 21, 13], ['armored', 23, 13]], boons: ['wave'] });
    Object.assign(s.foes[0], { action: 'attack', actionTime: 0.3, targetId: s.me.id, facing: Math.PI, move: 0, mode: 'chase' });
    s.step(0.9, { aim: EAST, block: true });
    for (const e of s.foes.slice(1)) expect(e.hp).toBeLessThan(e.maxHp);
  });
});

describe('a skill, for those without a shield', () => {
  it.each(['mage', 'archer'] as const)('does for a %s what a parry does for the others', (classId) => {
    const use = (boons: BoonId[]) => {
      const s = arena({ foes: [['armored', 19, 13], ['armored', 20.5, 14.5]], still: true, boons, classId });
      s.me.hp = 40;
      return { ...s, events: s.press({ aim: EAST, block: true }, 0.4) };
    };
    expect(count(use([]).events, 'skill')).toBe(1);
    expect(use(['backdraft']).foes[0].burn).toBeGreaterThan(0);
    expect(use(['bloodprice']).me.hp).toBeGreaterThan(40);
    expect(count(use(['answer']).events, 'spark')).toBeGreaterThan(0);
    expect(use(['blackice']).sim.state.patches[0].kind).toBe('ice');
  });
});

describe('pairs', () => {
  it('fire on frost, or frost on fire, goes up in steam, once', () => {
    const s = cut(['pitch', 'bite', 'quench'], {}, 0.4);
    expect(only(s.events, 'burst').filter((e) => e.kind === 'steam')).toHaveLength(1);
    expect(s.lost[0]).toBeGreaterThan(cut(['pitch', 'bite'], {}, 0.4).lost[0]);
  });

  it('burns and wounds are worse together', () => {
    expect(cut(['pitch', 'wounds', 'boil']).lost[0]).toBeGreaterThan(cut(['pitch', 'wounds']).lost[0] + 10);
  });

  it('lightning sets alight, breaks the cold and finds the bleeding', () => {
    const with3 = (boons: BoonId[]) => {
      const s = arena({ foes: near, still: true, boons: ['third', ...boons] });
      s.me.tally = 2;
      s.me.hp = 50;
      return { ...s, events: s.press({ aim: EAST, attack: true }, 0.3) };
    };
    expect(with3(['wildfire']).foes.filter((e) => e.burn > 0).length).toBeGreaterThanOrEqual(2);
    expect(with3(['conduit']).me.hp).toBe(54);
    const cold = with3(['bite', 'brittle']);
    expect(cold.foes[0].action).toBe('stagger');
  });

  it('cold makes for deeper cuts', () => {
    const s = arena({ foes: near, still: true, boons: ['bite', 'frostbite'] });
    s.press({ aim: EAST, attack: true });
    const [second] = only(s.press({ aim: EAST, attack: true }), 'hit');
    const plain = arena({ foes: near, still: true });
    plain.press({ aim: EAST, attack: true });
    expect(second.damage / only(plain.press({ aim: EAST, attack: true }), 'hit')[0].damage).toBeCloseTo(1.15, 1);
    expect(s.foes[0].bleed).toBeGreaterThan(0);
  });
});

describe('what belongs to one class', () => {
  it('knight: all the way round, and harder every third time', () => {
    const s = arena({ foes: [['armored', 19.2, 13], ['armored', 16.8, 13]], still: true, boons: ['whirl'] });
    heavy(s);
    expect(s.foes.every((e) => e.hp < e.maxHp)).toBe(true);
    const r = arena({ foes: [['armored', 19.2, 13]], still: true, boons: ['relentless'] });
    const dealt = [0, 1, 2].map(() => only(r.press({ aim: EAST, attack: true }, 0.7), 'hit')[0].damage);
    expect(dealt[2] / dealt[1]).toBeCloseTo(1.6, 1);
  });

  it('paladin: holy ground, wrath, and a shield that answers', () => {
    const s = arena({ foes: near, still: true, boons: ['hallow'], classId: 'paladin' });
    s.me.hp = 50;
    s.step(4, (t) => ({ aim: EAST, attack: t < 1.1, moveX: t > 1.8 && s.me.x < 18.8 ? 0.6 : 0 }));
    expect(s.me.hp).toBeGreaterThan(50);
    const w = arena({ foes: near, still: true, boons: ['wrath'], classId: 'paladin' });
    w.me.hp = 50;
    w.press({ drink: true }, 1.4);
    expect(w.foes[0].hp).toBeLessThan(w.foes[0].maxHp);
    const b = arena({ foes: [['skeleton', 19.2, 13]], boons: ['iron'], classId: 'paladin' });
    b.step(0.6, { aim: EAST, block: true });
    Object.assign(b.foes[0], { action: 'attack', actionTime: 0.3, targetId: b.me.id, facing: Math.PI, move: 0, mode: 'chase', cooldown: 0 });
    const events = b.step(0.4, { aim: EAST, block: true });
    expect(count(events, 'block')).toBe(1);
    expect(b.foes[0].maxHp - b.foes[0].hp).toBe(8);
  });

  it('mage: three embers, a parting blast, and fire that finds its own way', () => {
    const plain = arena({ classId: 'mage' });
    plain.press({ aim: EAST, attack: true }, 0.3);
    expect(plain.sim.state.bolts).toHaveLength(1);
    const s = arena({ classId: 'mage', boons: ['embers'] });
    s.press({ aim: EAST, attack: true }, 0.3);
    expect(s.sim.state.bolts).toHaveLength(3);
    const p = arena({ classId: 'mage', foes: near, still: true, boons: ['parting'] });
    p.press({ dodge: true, moveX: -1 }, 0.1);
    expect(p.foes[0].hp).toBeLessThan(p.foes[0].maxHp);
    const reach = (boons: BoonId[]) => {
      const h = arena({ classId: 'mage', foes: [['armored', 23, 14.4]], still: true, boons });
      h.press({ aim: EAST, attack: true }, 1.4);
      return h.foes[0].maxHp - h.foes[0].hp;
    };
    expect(reach([])).toBe(0);
    expect(reach(['hungry'])).toBeGreaterThan(0);
  });

  it('archer: arrows that go on, a sure first shot, and three at once', () => {
    const line: Foe[] = [['armored', 22, 13], ['armored', 23, 10]];
    const s = arena({ classId: 'archer', foes: line, still: true, boons: ['ricochet'] });
    s.press({ aim: EAST, attack: true }, 1.2);
    expect(s.foes.every((e) => e.hp < e.maxHp)).toBe(true);
    const first = (boons: BoonId[]) => only(heavy(arena({ classId: 'archer', foes: [['bandit', 22, 13]], still: true, boons })), 'hit')[0].damage;
    expect(first(['firstblood']) / first([])).toBeCloseTo(1.5, 1);
    const v = arena({ classId: 'archer', boons: ['volley'] });
    v.press({ dodge: true, moveY: 1 }, 0.5);
    v.press({ aim: EAST, attack: true }, 0.3);
    expect(v.sim.state.bolts).toHaveLength(3);
    v.press({ aim: EAST, attack: true }, 0.32);
    expect(v.sim.state.bolts.length).toBeLessThanOrEqual(4);
  });
});

describe('all of them at once', () => {
  it.each(CLASS_IDS)('break nothing in the hands of a %s, with a room full of foes', (classId) => {
    const foes: Foe[] = Array.from({ length: 14 }, (_, i) => [(['skeleton', 'bandit', 'armored', 'crossbow', 'sailor'] as const)[i % 5], 9 + (i % 7) * 3, 8 + Math.floor(i / 7) * 9]);
    const s = arena({ classId, foes, boons: [...POWER_IDS.filter((id) => (BOONS[id].only ?? classId) === classId)] });
    s.me.hp = s.me.maxHp;
    let turn = 1;
    const random = () => (turn = (turn * 48271) % 2147483647) / 2147483647;
    s.step(25, () => {
      s.me.hp = Math.max(s.me.hp, Math.min(s.me.maxHp, 60));
      const foe = s.foes.filter((e) => e.action !== 'dead').sort((a, b) => Math.hypot(a.x - s.me.x, a.y - s.me.y) - Math.hypot(b.x - s.me.x, b.y - s.me.y))[0];
      const aim = foe ? Math.atan2(foe.y - s.me.y, foe.x - s.me.x) : 0;
      return { aim, moveX: Math.cos(aim), moveY: Math.sin(aim), attack: random() < 0.8, block: random() < 0.15, dodge: random() < 0.03, drink: random() < 0.01 };
    });
    expect(s.foes.filter((e) => e.action === 'dead').length).toBeGreaterThan(6);
  });

  it('leave the ordinary heavy blow of everyone else as it was', () => {
    for (const classId of CLASS_IDS) {
      const { me } = arena({ classId });
      me.heavy = true;
      expect(attackOf(me).arc).toBe(CLASSES[classId].heavyAttack.arc);
    }
  });
});
