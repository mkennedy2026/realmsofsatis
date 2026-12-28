import { describe, expect, it } from 'vitest';
import { BASES, BASE_IDS, RARITIES, RARITY_IDS, SPOILS, TRAITS, USUAL, VARIES, choices, usable } from '../src/sim/data/arms';
import { CLASSES, CLASS_IDS } from '../src/sim/data/classes';
import { FIRSTS, SECONDS } from '../src/sim/data/names';
import { buildKeep } from './keep';
import { BAG } from '../src/sim/gear';
import { cleanItem, forge, isPlain, kitOf, outfit, plain, rollItem, rollRarity } from '../src/sim/items';
import { NO_INPUT, type ClassId, type Item, type PlayerInput, type PlayerState, type Rarity, type SimEvent, type Slot } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { broken } from './invariants';

const level = buildKeep();
const dice = (rng = 1) => ({ rng });
const holding = (classId: ClassId, weapon: Item, offhand = plain(USUAL[classId].offhand)) => kitOf({ classId, gear: { weapon, offhand } });
const many = (n: number, rarity: Rarity) => {
  const d = dice(n);
  return Array.from({ length: n }, (_, i) => forge(BASE_IDS[i % BASE_IDS.length], rarity, d));
};

function game(classId: ClassId = 'knight', brought: Partial<Record<Slot, unknown>> = {}) {
  const sim = new Simulation(level, 5);
  const me = sim.addPlayer('p', classId, brought);
  const run = (seconds: number, input: Partial<PlayerInput> | ((t: number) => Partial<PlayerInput>) = {}): SimEvent[] => {
    const events: SimEvent[] = [];
    for (let t = 0; t < Math.round(seconds * 60); t++) {
      const step = sim.step({ p: { ...NO_INPUT, aim: me.facing, ...(typeof input === 'function' ? input(t / 60) : input) } });
      const problem = broken(sim, step);
      if (problem) throw new Error(problem);
      events.push(...step);
    }
    return events;
  };
  const give = (item: Item): Item => {
    const mine = { ...item, id: sim.state.nextItem++ };
    me.bag.push(mine);
    return mine;
  };
  return { sim, me, run, give };
}
const of = <T extends SimEvent['type']>(events: SimEvent[], type: T) => events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);

describe('what can be held', () => {
  it('gives every class three weapons and three things for the other hand, light, usual and heavy', () => {
    for (const id of CLASS_IDS) {
      for (const slot of ['weapon', 'offhand'] as const) {
        const list = choices(id, slot);
        expect(list, `${id} ${slot}`).toHaveLength(3);
        expect(list[1]).toBe(USUAL[id][slot]);
        const weights = list.map((b) => BASES[b].weight);
        expect(weights).toEqual([...weights].sort((a, b) => a - b));
      }
    }
  });

  it('leaves a class exactly as it was with the usual things in hand', () => {
    for (const id of CLASS_IDS) {
      const { weight, load, guard, taken, leech, cruelty, ambush, bane, command, ...rest } = kitOf({ classId: id, gear: outfit(id) });
      expect(rest).toEqual({ ...CLASSES[id], ability: null });
      expect([load, guard, taken, leech, cruelty, ambush, bane, command]).toEqual([0, 1, 1, 0, 0, 0, 0, 1]);
      expect(weight).toBeGreaterThan(0);
    }
  });

  it.each(CLASS_IDS)('slows a %s down with weight, and tires them sooner', (id) => {
    const [light, , heavy] = [0, 1, 2].map((i) => kitOf({ classId: id, gear: { weapon: plain(choices(id, 'weapon')[i]), offhand: plain(choices(id, 'offhand')[i]) } }));
    const usual = CLASSES[id];
    for (const [less, more] of [[heavy, usual], [usual, light]] as const) {
      expect(less.speed).toBeLessThan(more.speed);
      expect(less.roll.speed).toBeLessThan(more.roll.speed);
      expect(less.roll.duration).toBeGreaterThan(more.roll.duration);
      expect(less.roll.stamina).toBeGreaterThan(more.roll.stamina);
      expect(less.attackStamina).toBeGreaterThan(more.attackStamina);
      expect(less.staminaRegen).toBeLessThan(more.staminaRegen);
      expect(less.attack.damage).toBeGreaterThan(more.attack.damage);
      expect(less.attack.windup).toBeGreaterThan(more.attack.windup);
    }
    expect(light.roll.duration, 'and is never out of a roll before it stops protecting').toBeGreaterThanOrEqual(light.roll.safeTo);
  });
});

describe('the forge', () => {
  it('makes better things of better sorts, each unlike the last', () => {
    const average = Object.fromEntries(RARITY_IDS.map((r) => {
      const made = many(630, r).filter((i) => BASES[i.base].slot === 'weapon');
      expect(new Set(made.map((i) => JSON.stringify([i.rolls, i.weight]))).size).toBeGreaterThan(made.length * 0.95);
      for (const i of made) {
        expect(i.traits).toHaveLength(RARITIES[r].traits);
        expect(new Set(i.traits.map((t) => t.id)).size).toBe(i.traits.length);
        expect(Object.keys(i.rolls)).toEqual([...VARIES[BASES[i.base].make]]);
      }
      return [r, made.reduce((sum, i) => sum + i.rolls.might!, 0) / made.length];
    }));
    expect(average.common).toBeCloseTo(1, 1);
    expect(average.uncommon).toBeGreaterThan(average.common);
    expect(average.rare).toBeGreaterThan(average.uncommon);
    expect(average.legendary).toBeGreaterThan(average.rare + 0.05);
  });

  it('can tell what was found from what anyone may set out with', () => {
    const dice = { rng: 5 };
    for (const id of BASE_IDS) {
      expect(isPlain(plain(id))).toBe(true);
      for (const rarity of RARITY_IDS) expect(isPlain(forge(id, rarity, dice))).toBe(false);
    }
  });

  it('makes the best sorts seldom, and luck makes them less so', () => {
    const tally = (luck: number, least?: Rarity) => {
      const d = dice(3);
      const n: Record<Rarity, number> = { common: 0, uncommon: 0, rare: 0, legendary: 0 };
      for (let i = 0; i < 8000; i++) n[rollRarity(luck, d, least)]++;
      return n;
    };
    const plainly = tally(0);
    expect(plainly.common).toBeGreaterThan(plainly.uncommon);
    expect(plainly.uncommon).toBeGreaterThan(plainly.rare);
    expect(plainly.rare).toBeGreaterThan(plainly.legendary);
    expect(plainly.legendary / 8000).toBeCloseTo(0.04, 1);
    expect(plainly.legendary).toBeGreaterThan(0);
    expect(tally(2).legendary).toBeGreaterThan(plainly.legendary * 2);
    expect(tally(0, 'rare')).toMatchObject({ common: 0, uncommon: 0 });
  });

  it('names them well', () => {
    const all = RARITY_IDS.flatMap((r) => many(840, r));
    for (const i of all) {
      expect(i.name.length, i.name).toBeLessThan(60);
      expect(i.name).not.toMatch(/undefined|  |^ | $/);
      if (i.rarity === 'common' || i.rarity === 'uncommon') expect(i.name).toContain(BASES[i.base].name);
    }
    expect(new Set(all.filter((i) => i.rarity === 'legendary').map((i) => i.name)).size).toBeGreaterThan(750);
    // Names that belong to other people's stories must not come out of the hat.
    const words = Object.values(SECONDS).flatMap((list) => FIRSTS.flatMap((a) => list.map((b) => (a + b).toLowerCase())));
    for (const taken of ['oathkeeper', 'heartsbane', 'frostmourne', 'ashbringer', 'stormbringer', 'nightfall', 'longclaw', 'brightroar', 'ravenclaw', 'dawnbreaker', 'gravelord', 'wolfsbane']) expect(words).not.toContain(taken);
  });

  it('says what every trait does', () => {
    for (const { least, most, text } of Object.values(TRAITS)) {
      expect(least).toBeLessThan(most);
      expect(text(most)).toContain(String(most));
    }
  });
});

describe('something from outside the game', () => {
  it('comes in unchanged if a forge could have made it', () => {
    for (const r of RARITY_IDS) for (const i of many(210, r)) expect(cleanItem(JSON.parse(JSON.stringify(i)))).toEqual(i);
    for (const id of BASE_IDS) expect(cleanItem(plain(id))).toEqual(plain(id));
  });

  it('is turned away otherwise', () => {
    const good = forge('broadsword', 'rare', dice(9));
    const bad: unknown[] = [
      null, 7, 'broadsword', [], {}, { ...good, base: 'constructor' }, { ...good, rarity: 'mythic' }, { ...good, name: '' }, { ...good, name: 'x'.repeat(300) },
      { ...good, weight: 0.1 }, { ...good, weight: NaN }, { ...good, rolls: { ...good.rolls, might: 9 } }, { ...good, rolls: { guard: 1.1 } }, { ...good, rolls: null },
      { ...good, traits: [{ id: 'leech', value: 99 }] }, { ...good, traits: [{ id: 'toString', value: 1 }] }, { ...good, traits: [good.traits[0], good.traits[0]] },
      { ...good, rarity: 'common' }, { ...good, traits: [null] }, { ...good, traits: [{ id: 'answer', value: 5 }] },
    ];
    for (const b of bad) expect(cleanItem(b), JSON.stringify(b)).toBeNull();
  });

  it('is what a run begins with, or else the usual', () => {
    const great = forge('broadsword', 'legendary', dice(4));
    const { me } = game('knight', { weapon: great, offhand: plain('charm') });
    expect(me.gear.weapon).toEqual({ ...great, id: me.gear.weapon.id });
    expect(me.gear.offhand.base, 'a knight has no use for a charm').toBe('heater');
    expect(game('mage', { weapon: great }).me.gear.weapon.base).toBe('staff');
    expect(game('knight', { weapon: plain('buckler') }).me.gear.weapon.base, 'a shield is not a weapon').toBe('armingsword');
  });
});

describe('the bag', () => {
  it('changes what is in hand, and the numbers with it', () => {
    const { me, run, give } = game();
    const was = me.gear.weapon;
    const fine = give({ ...forge('broadsword', 'rare', dice(2)), traits: [{ id: 'vigour', value: 15 }, { id: 'wind', value: 12 }] });
    const events = run(0.1, { order: { act: 'equip', item: fine.id } });
    expect(events.flatMap((e) => (e.type === 'equipped' ? [e.item.id] : []))).toEqual([fine.id]);
    expect(me.gear.weapon).toBe(fine);
    expect(me.bag).toEqual([was]);
    expect([me.maxHp, me.hp]).toEqual([135, 120]);
    expect(me.maxStamina).toBe(112);
    run(0.1, { order: { act: 'equip', item: was.id } });
    expect([me.maxHp, me.hp, me.maxStamina]).toEqual([120, 120, 100]);
    expect(me.gear.weapon).toBe(was);
  });

  it('waits for the end of a swing', () => {
    const { me, run, give } = game();
    const other = give(plain('shortsword'));
    run(0.05, { attack: true });
    expect(me.action).toBe('attack');
    run(1 / 60, { order: { act: 'equip', item: other.id } });
    expect(me.gear.weapon.base).toBe('armingsword');
    expect(of(run(0.8), 'equipped')).toHaveLength(1);
    expect(me.gear.weapon.base).toBe('shortsword');
  });

  it('will not hand over what someone does not have or cannot use', () => {
    const { me, run, give } = game();
    const staff = give(plain('staff'));
    const gear = me.gear;
    for (const item of [staff.id, 999, -1, me.gear.weapon.id]) expect(of(run(0.1, { order: { act: 'equip', item } }), 'equipped')).toEqual([]);
    expect(me.gear).toEqual(gear);
    expect(of(run(0.1, { order: { act: 'drop', item: me.gear.weapon.id } }), 'discarded'), 'nor throw away what is in hand').toEqual([]);
  });

  it('puts things down and picks them up again', () => {
    const { sim, me, run, give } = game();
    const thing = give(plain('buckler'));
    run(0.1, { order: { act: 'drop', item: thing.id } });
    expect([me.bag.length, sim.state.drops.length]).toEqual([0, 1]);
    const events = run(0.1, { use: true });
    expect(of(events, 'taken')).toHaveLength(1);
    expect([me.bag[0], sim.state.drops.length]).toEqual([thing, 0]);
  });

  it('holds only so much', () => {
    const { sim, me, run, give } = game();
    for (let i = 0; i < BAG; i++) give(plain('buckler'));
    sim.state.drops.push({ item: { ...plain('tower'), id: sim.state.nextItem++ }, x: me.x, y: me.y });
    const events = run(0.1, { use: true });
    expect(of(events, 'denied').map((e) => e.why)).toEqual(['bag']);
    expect(sim.state.drops).toHaveLength(1);
  });
});

describe('in a fight', () => {
  /** What one tap does to a skeleton that cannot move. */
  const blow = (item: Item, change: (foe: Simulation['state']['enemies'][number]) => void = () => {}, type = 'skeleton') => {
    const { sim, me, run } = game('knight', { weapon: item });
    const foe = sim.state.enemies.find((e) => e.type === type)!;
    sim.state.enemies = [foe];
    Object.assign(foe, { x: me.x, y: me.y - 1.1, facing: Math.PI / 2, cooldown: 99, maxHp: 500, hp: 500, homeX: me.x, homeY: me.y - 1.1 });
    change(foe);
    return of(run(1, (t) => ({ aim: -Math.PI / 2, attack: t < 0.03 })), 'hit')[0].damage;
  };
  const sword = (traits: Item['traits'] = []): Item => ({ ...forge('armingsword', 'legendary', dice(1)), rolls: {}, traits });

  it('a better blade cuts deeper', () => {
    expect(blow(plain('armingsword'))).toBe(24);
    expect(blow(plain('broadsword'))).toBe(33);
    expect(blow(plain('shortsword'))).toBe(20);
    expect(blow({ ...sword(), rolls: { might: 1.25 } })).toBe(30);
  });

  it('the traits of a weapon do what they say', () => {
    expect(blow(sword([{ id: 'ambush', value: 25 }]))).toBe(30);
    expect(blow(sword([{ id: 'ambush', value: 25 }]), (e) => (e.hp = 400))).toBe(24);
    const reeling = (e: { action: string; staggerFor: number }) => Object.assign(e, { action: 'stagger', staggerFor: 5 });
    expect(blow(sword([{ id: 'cruelty', value: 25 }]), reeling)).toBe(30);
    expect(blow(sword([{ id: 'cruelty', value: 25 }]))).toBe(24);
    expect(blow(sword([{ id: 'bane', value: 25 }]))).toBe(24);
    expect(blow(sword([{ id: 'bane', value: 25 }]), reeling, 'armored')).toBe(30);

    const { sim, me, run } = game('knight', { weapon: sword([{ id: 'leech', value: 7 }]) });
    const foe = sim.state.enemies.find((e) => e.type === 'skeleton')!;
    Object.assign(foe, { x: me.x, y: me.y - 1.1, hp: 1, cooldown: 99 });
    me.hp = 50;
    run(1, (t) => ({ aim: -Math.PI / 2, attack: t < 0.03 }));
    expect(me.hp).toBe(57);
  });

  it('a tower shield takes a blow more easily than a buckler, and the buckler parries for longer', () => {
    const cost = (id: 'buckler' | 'heater' | 'tower') => {
      const { sim, me, run } = game('knight', { offhand: plain(id) });
      const foe = sim.state.enemies.find((e) => e.type === 'skeleton')!;
      Object.assign(foe, { x: me.x, y: me.y - 1.2, facing: Math.PI / 2, action: 'attack', actionTime: 0, targetId: me.id, mode: 'chase' });
      me.staminaDelay = 9;
      const events: SimEvent[] = [];
      for (let t = 0; t < 90 && !of(events, 'block').length; t++) events.push(...run(1 / 60, { aim: -Math.PI / 2, block: true }));
      expect(of(events, 'block')).toHaveLength(1);
      return me.maxStamina - me.stamina;
    };
    expect(cost('tower')).toBeLessThan(cost('heater') * 0.7);
    expect(cost('buckler')).toBeGreaterThan(cost('heater') * 1.3);
    const window = (id: 'buckler' | 'tower') => holding('knight', plain('armingsword'), plain(id)).parryWindow;
    expect(window('buckler')).toBeGreaterThan(window('tower') * 1.5);
  });

  it('bodkins go through armour, and a censer freezes for longer than a charm', () => {
    expect(holding('archer', plain('longbow'), plain('bodkins')).attack.crush).toBeCloseTo(0.45);
    const [charm, censer] = [holding('mage', plain('staff'), plain('charm')), holding('mage', plain('staff'), plain('censer'))];
    expect(censer.skill!.reach).toBeGreaterThan(charm.skill!.reach);
    expect(censer.skill!.chill!).toBeGreaterThan(charm.skill!.chill!);
    expect(censer.skill!.rest).toBeGreaterThan(charm.skill!.rest);
  });

  it('heavy feet cover less ground', () => {
    const far = (weapon: Item, offhand: Item) => {
      const { me, run } = game('knight', { weapon, offhand });
      const from = me.x;
      run(1, { moveX: 1 });
      return me.x - from;
    };
    const [light, usual, heavy] = [far(plain('shortsword'), plain('buckler')), far(plain('armingsword'), plain('heater')), far(plain('broadsword'), plain('tower'))];
    expect(light).toBeGreaterThan(usual * 1.05);
    expect(heavy).toBeLessThan(usual * 0.92);
  });
});

describe('spoils', () => {
  it('are left where a foe falls, about as often as they should be, and never for a class that is not there', () => {
    let left = 0;
    let fell = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const sim = new Simulation(level, seed * 101);
      const me: PlayerState = sim.addPlayer('p', CLASS_IDS[seed % 4]);
      const foes = sim.state.enemies.filter((e) => e.type === 'skeleton');
      for (const e of foes) Object.assign(e, { hp: 1, x: me.x, y: me.y - 1, cooldown: 99 });
      const events: SimEvent[] = [];
      for (let t = 0; t < 240; t++) {
        me.hp = me.maxHp;
        me.stamina = me.maxStamina;
        events.push(...sim.step({ p: { ...NO_INPUT, aim: -Math.PI / 2, attack: t % 20 < 2 } }));
      }
      fell += of(events, 'death').length;
      left += of(events, 'spoils').length;
      expect(sim.state.drops).toHaveLength(of(events, 'spoils').length);
      for (const d of sim.state.drops) expect(usable(d.item.base, me.classId)).toBe(true);
    }
    expect(fell).toBeGreaterThan(200);
    expect(left / fell).toBeGreaterThan(SPOILS.skeleton.chance - 0.09);
    expect(left / fell).toBeLessThan(SPOILS.skeleton.chance + 0.09);
  });

  it('suit everyone in the party over time', () => {
    const d = dice(8);
    const users = new Set(Array.from({ length: 200 }, () => rollItem(['mage', 'archer'], 0, d).base));
    expect([...users].every((b) => usable(b, 'mage') || usable(b, 'archer'))).toBe(true);
    expect(users.size).toBe(12);
  });

  it('survive being saved and restored', () => {
    const { sim, me, give } = game();
    give(forge('tower', 'legendary', dice(6)));
    sim.state.drops.push({ item: { ...forge('shortsword', 'rare', dice(7)), id: sim.state.nextItem++ }, x: me.x, y: me.y });
    const other = new Simulation(level, 0);
    other.restore(JSON.parse(JSON.stringify(sim.state)));
    for (let t = 0; t < 60; t++) {
      const input = { p: { ...NO_INPUT, use: t === 5, order: t === 9 ? ({ act: 'equip', item: me.bag[0].id } as const) : null } };
      expect(other.step(input)).toEqual(sim.step(input));
    }
    expect(other.state).toEqual(sim.state);
    expect(other.state.players[0].gear.offhand.rarity).toBe('legendary');
  });
});
