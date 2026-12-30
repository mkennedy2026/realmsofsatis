/** What a suit, a raise and the marks of rank make of someone's numbers. */
import { describe, expect, it } from 'vitest';
import { BASES, USUAL } from '../src/sim/data/arms';
import { CLASS_IDS } from '../src/sim/data/classes';
import { MARKS, SUIT_IDS, SUITS, usualWorn, type Mark, type Worn } from '../src/sim/data/worn';
import { kitOf, outfit, plain } from '../src/sim/items';
import type { ClassId } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { arena } from './arena';
import { buildKeep } from './keep';

const kit = (classId: ClassId, worn: Partial<Worn> = {}, arms = {}) => kitOf({ classId, gear: outfit(classId, arms), worn: { ...usualWorn(classId), ...worn } });
const marked = (classId: ClassId, on: keyof Worn['marks'], marks: Mark[]) => kit(classId, { marks: { [on]: marks } });

describe('a suit', () => {
  it('without one said is what everyone begins with', () => {
    for (const classId of CLASS_IDS) expect(kitOf({ classId, gear: outfit(classId) })).toEqual(kit(classId));
  });

  it('makes a light one fast and frail, and a heavy one slow and hard to bring down', () => {
    const [light, usual, heavy] = (['scoutmail', 'swornplate', 'bastionplate'] as const).map((suit) => kit('knight', { suit }));
    expect([light.maxHp, usual.maxHp, heavy.maxHp]).toEqual([105, 120, 145]);
    expect(light.speed / usual.speed).toBeCloseTo(1.08);
    expect(heavy.speed / usual.speed).toBeCloseTo(0.92);
    expect(light.roll.stamina / usual.roll.stamina).toBeCloseTo(0.9);
    expect(heavy.roll.stamina / usual.roll.stamina).toBeCloseTo(1.12);
    expect(heavy.taken).toBeCloseTo(0.94);
  });

  it('gives the mage a longer step, a hotter flame or more health', () => {
    const [far, hot, tough] = (['wayfarer', 'emberrobe', 'wardedrobe'] as const).map((suit) => kit('mage', { suit }));
    expect(far.roll.speed / hot.roll.speed).toBeCloseTo(1.2);
    expect(hot.attack.damage / far.attack.damage).toBeCloseTo(1.05);
    expect(hot.heavyAttack.damage / far.heavyAttack.damage).toBeCloseTo(1.05);
    expect(tough.maxHp - far.maxHp).toBe(22);
  });

  it('adds to what skills give, and is counted once with them', () => {
    const with1 = kitOf({ classId: 'knight', gear: outfit('knight'), skills: ['k_swift', 'k_tough'], worn: { suit: 'bastionplate', marks: {} } });
    expect(with1.taken).toBeCloseTo(1 - 0.14);
    expect(with1.speed).toBeCloseTo(kit('knight').speed * (1 + 0.08 - 0.08));
  });

  it('makes each of the fifteen different from the other two', () => {
    for (const id of SUIT_IDS) for (const other of SUIT_IDS) {
      if (id === other || SUITS[id].for !== SUITS[other].for) continue;
      expect(kit(SUITS[id].for, { suit: id })).not.toEqual(kit(SUITS[id].for, { suit: other }));
    }
  });
});

describe('the marks of rank', () => {
  it('say what they do to a weapon', () => {
    const none = kit('knight');
    expect(marked('knight', 'weapon', [0]).attack.damage / none.attack.damage).toBeCloseTo(1.06);
    expect(none.attack.windup / marked('knight', 'weapon', [1]).attack.windup).toBeCloseTo(1.06);
    expect(marked('knight', 'weapon', [0, 0]).attack.poise / none.attack.poise).toBeCloseTo(1.15);
    expect(marked('knight', 'weapon', [0, 1]).attackStamina / none.attackStamina).toBeCloseTo(0.9);
  });

  it('go by what is in the other hand', () => {
    const [knight, mage, archer] = (['knight', 'mage', 'archer'] as const).map((c) => kit(c));
    expect(marked('knight', 'offhand', [0, 0])).toMatchObject({ guard: 0.9, taken: 0.96 });
    expect(marked('knight', 'offhand', [1, 1]).parryWindow / knight.parryWindow).toBeCloseTo(1.08);
    expect(marked('knight', 'offhand', [1, 1]).parryHeal).toBe((knight.parryHeal ?? 0) + 4);
    expect(marked('mage', 'offhand', [0, 0]).skill!.reach / mage.skill!.reach).toBeCloseTo(1.08);
    expect(marked('mage', 'offhand', [0, 0]).skill!.chill! / mage.skill!.chill!).toBeCloseTo(1.15);
    expect(mage.skill!.rest / marked('mage', 'offhand', [1, 1]).skill!.rest).toBeCloseTo(1.08);
    expect(marked('mage', 'offhand', [1, 1]).staminaRegen / mage.staminaRegen).toBeCloseTo(1.08);
    expect(marked('archer', 'offhand', [0, 0]).attack.damage / archer.attack.damage).toBeCloseTo(1.04);
    expect(marked('archer', 'offhand', [0, 0]).attack.reach / archer.attack.reach).toBeCloseTo(1.1);
    expect(marked('archer', 'offhand', [1, 1]).roll.stamina / archer.roll.stamina).toBeCloseTo(0.92);
  });

  it('toughen a suit, and strengthen the dead', () => {
    expect(marked('knight', 'suit', [0, 1])).toMatchObject({ maxHp: 128, maxStamina: 110 });
    expect(marked('knight', 'suit', [1, 0]).speed / kit('knight').speed).toBeCloseTo(1.03);
    expect(kit('warlock').command).toBeCloseTo(1.08);
    expect(marked('warlock', 'raise', [0, 0]).command).toBeCloseTo(1.24);
    expect(marked('warlock', 'raise', [1, 1]).skill!.rest / kit('warlock').skill!.rest).toBeCloseTo(0.92);
    expect(marked('warlock', 'raise', [1, 1]).leech).toBe(2);
    expect(marked('knight', 'raise', [0, 1]), 'nobody else raises anything').toEqual(kit('knight'));
  });

  it('each change something, for everyone who can have them', () => {
    for (const classId of CLASS_IDS) {
      const { make } = BASES[USUAL[classId].offhand];
      expect(Object.keys(MARKS)).toContain(make);
      for (const on of ['weapon', 'suit'] as const) for (const first of [0, 1] as const) {
        expect(marked(classId, on, [first])).not.toEqual(kit(classId));
        for (const second of [0, 1] as const) expect(marked(classId, on, [first, second])).not.toEqual(marked(classId, on, [first]));
      }
    }
  });

  it('are not mixed up between two who hold the same things', () => {
    const gear = outfit('knight');
    const of = (worn: Worn) => kitOf({ classId: 'knight', gear, worn });
    const [a, b, c] = [of(usualWorn('knight')), of({ suit: 'swornplate', marks: { suit: [0] } }), of({ suit: 'bastionplate', marks: {} })];
    expect([a.maxHp, b.maxHp, c.maxHp]).toEqual([120, 128, 145]);
  });
});

describe('setting out', () => {
  it('has them wear it from the first moment, and keep it over a save', () => {
    const worn: Worn = { suit: 'bastionplate', marks: { suit: [0, 1] } };
    const { sim, me } = arena({ worn });
    expect(me).toMatchObject({ worn, maxHp: 153, hp: 153, maxStamina: 110, stamina: 110 });
    const again = new Simulation(sim.dungeon, 1);
    again.restore(JSON.parse(JSON.stringify(sim.state)));
    expect(kitOf(again.state.players[0])).toEqual(kitOf(me));
  });

  it('turns away what is not theirs', () => {
    expect(arena({ worn: { suit: 'ironcowl', raise: 'brute', marks: {} } }).me.worn).toEqual(usualWorn('knight'));
    expect(arena({ classId: 'warlock', worn: { suit: 'ironcowl', marks: {} } }).me.worn).toEqual({ suit: 'ironcowl', raise: 'skeletons', marks: {} });
    const nonsense = { suit: 'constructor', raise: 'toString', marks: { suit: [7, 'x'], weapon: 4 } } as unknown as Worn;
    expect(arena({ classId: 'warlock', worn: nonsense }).me.worn).toEqual(usualWorn('warlock'));
  });

  it('always has a warlock carry the grimoire, and makes whatever is brought a plain one', () => {
    const sim = new Simulation(buildKeep(), 1);
    expect(sim.addPlayer('w', 'warlock', { offhand: plain('soullantern') }).gear.offhand.base).toBe('grimoire');
    const found = { ...plain('broadsword'), name: 'Wolfbane', rarity: 'rare', rolls: { might: 1.1 }, traits: [{ id: 'leech', value: 4 }] };
    expect(sim.addPlayer('k', 'knight', { weapon: found }).gear.weapon).toMatchObject(plain('broadsword'));
  });
});
