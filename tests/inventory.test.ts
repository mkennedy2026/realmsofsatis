import { describe, expect, it } from 'vitest';
import { Pack, burden, burdenNote, compare, glance, kindOf } from '../src/client/menu/pack';
import { readSettings } from '../src/client/settings';
import { BASES, BASE_IDS, RARITY_IDS, USUAL, choices, usable } from '../src/sim/data/arms';
import { CLASS_IDS } from '../src/sim/data/classes';
import { LEVELS } from '../src/sim/dungeon/levels';
import { BAG } from '../src/sim/gear';
import { forge, kitOf, outfit, plain } from '../src/sim/items';
import { NO_INPUT, type Item } from '../src/sim/types';
import { Simulation } from '../src/sim/world';

const dice = { rng: 9 };
let next = 1000;
const made = (id: Parameters<typeof plain>[0]): Item => ({ ...forge(id, 'rare', dice), id: next++ });

function knight(...bag: Item[]) {
  const sim = new Simulation(LEVELS[0].build!(1), 5);
  const me = sim.addPlayer('a', 'knight');
  me.bag.push(...bag);
  return { sim, me };
}

/** Hands the orders over one a tick, as the client does, holding `input` meanwhile. */
function carryOut(sim: Simulation, orders: ReturnType<Pack['orders']>, input = NO_INPUT, ticks = 90): void {
  for (let i = 0; i < ticks; i++) sim.step({ a: { ...(i < orders.length ? input : NO_INPUT), order: orders[i] ?? null } });
}

describe('the inventory page', () => {
  it('shows a change at once, and the game agrees when the page closes', () => {
    const { sim, me } = knight(made('broadsword'), made('buckler'), made('tower'), made('shortsword'));
    const pack = new Pack('knight', me);
    const [broad, buckler, tower, short] = pack.bag;
    pack.equip(broad);
    pack.equip(buckler);
    pack.equip(short);
    pack.drop(tower);
    pack.drop(broad);
    expect(me.gear.weapon.base, 'nothing has happened yet').toBe('armingsword');
    carryOut(sim, pack.orders());
    expect([me.gear.weapon.id, me.gear.offhand.id]).toEqual([short.id, buckler.id]);
    expect(new Set(me.bag.map((i) => i.id))).toEqual(new Set(pack.bag.map((i) => i.id)));
    expect(sim.state.drops.map((d) => d.item.id).sort()).toEqual([tower.id, broad.id].sort());
  });

  it('gets its way even when it is closed in the middle of a roll', () => {
    const { sim, me } = knight(made('broadsword'), made('tower'));
    const worn = { ...me.gear };
    sim.step({ a: { ...NO_INPUT, moveX: 1, dodge: true } });
    expect(me.action).toBe('roll');
    const pack = new Pack('knight', me);
    const [broad] = pack.bag;
    pack.equip(broad);
    pack.drop(worn.weapon); // it is still in hand as far as the game knows
    carryOut(sim, pack.orders());
    expect(me.gear.weapon.id).toBe(broad.id);
    expect(me.bag.map((i) => i.base)).toEqual(['tower']);
    expect(sim.state.drops.map((d) => d.item.id)).toEqual([worn.weapon.id]);
  });

  it('can turn out a full bag', () => {
    const { sim, me } = knight(...Array.from({ length: BAG }, () => made('shortsword')));
    sim.step({ a: { ...NO_INPUT, moveX: 1, dodge: true } });
    const pack = new Pack('knight', me);
    for (const i of [...pack.bag]) pack.drop(i);
    carryOut(sim, pack.orders());
    expect([me.bag.length, sim.state.drops.length]).toEqual([0, BAG]);
  });

  it('asks for nothing when things end up where they were', () => {
    const { me } = knight(made('broadsword'));
    const pack = new Pack('knight', me);
    const [broad] = pack.bag;
    pack.equip(broad);
    pack.equip(me.gear.weapon);
    expect(pack.orders()).toEqual([]);
  });

  it('will not put a thing in hands that cannot use it, nor drop what is held', () => {
    const { me } = knight(made('wand'));
    const pack = new Pack('knight', me);
    pack.equip(pack.bag[0]);
    pack.drop(pack.gear.weapon);
    expect(pack.orders()).toEqual([]);
    expect(kindOf(pack.bag[0])).toBe('Rare ashwood wand');
    expect(glance('knight', me.gear, pack.bag[0])).toMatch(/^Rare ashwood wand\. 24% more damage/);
  });
});

describe('the numbers beside an item', () => {
  it('are all there, for every class and everything it can hold', () => {
    for (const id of CLASS_IDS) {
      for (const base of BASE_IDS.filter((b) => usable(b, id))) {
        for (const rarity of RARITY_IDS) {
          const rows = compare(id, outfit(id), forge(base, rarity, dice));
          expect(rows.length, base).toBeGreaterThanOrEqual(6);
          for (const r of rows) {
            expect(r.value, `${base}: ${r.label}`).toMatch(/^[\d.]+( m| s|%|°| m\/s|\/s)?$/);
            expect(Boolean(r.change), r.label).toBe(r.better !== 0);
          }
        }
      }
    }
  });

  it('say which way is better, whichever way the number goes', () => {
    const of = (base: Parameters<typeof plain>[0]) => Object.fromEntries(compare('knight', outfit('knight'), plain(base)).map((r) => [r.label, r]));
    const broad = of('broadsword');
    expect([broad.Damage.better, broad['Blows a second'].better, broad['Stamina a blow'].better]).toEqual([1, -1, -1]);
    expect(broad.Damage.change).toMatch(/^\+/);
    expect(broad['Blows a second'].change).toMatch(/^−/);
    expect([broad.Walking.better, broad['Stamina to dodge'].better, broad['Stamina regained'].better], 'heavier is worse for all three').toEqual([-1, -1, -1]);
    const short = of('shortsword');
    expect([short.Walking.better, short['Stamina to dodge'].better, short['Stamina regained'].better], 'lighter is better for all three').toEqual([1, 1, 1]);
    expect(compare('knight', outfit('knight'), plain('armingsword')).every((r) => !r.change), 'the same thing is no different').toBe(true);
  });

  it('put the load into words', () => {
    const kit = (weapon: string, offhand: string) => kitOf({ classId: 'knight', gear: outfit('knight', { weapon: plain(weapon as 'maul'), offhand: plain(offhand as 'maul') }) });
    const usual = kitOf({ classId: 'knight', gear: outfit('knight') });
    expect([burden(usual), burdenNote(usual, usual)]).toEqual(['Steady', '']);
    expect(burden(kit('shortsword', 'buckler'))).toMatch(/ight$/);
    expect(burdenNote(kit('shortsword', 'buckler'), usual)).toMatch(/faster on your feet.*less stamina to dodge.*quicker to recover/);
    expect(burden(kit('broadsword', 'tower'))).toMatch(/eavy$/);
    expect(burdenNote(kit('broadsword', 'tower'), usual)).toMatch(/slower on your feet.*more stamina to dodge.*slower to recover/);
  });
});

describe('what each class starts with', () => {
  it('is the usual until something else is chosen', () => {
    expect(readSettings({}).loadouts).toEqual(USUAL);
    const { loadouts } = readSettings({ loadouts: { knight: { weapon: 'broadsword', offhand: 'tower' }, mage: { weapon: 'wand' } } });
    expect(loadouts).toEqual({ ...USUAL, knight: { weapon: 'broadsword', offhand: 'tower' }, mage: { weapon: 'wand', offhand: 'tome' } });
  });

  it('can only be something that class can hold in that hand', () => {
    for (const junk of [7, [], { knight: null }, { knight: { weapon: 'wand', offhand: 'armingsword' } }, { knight: { weapon: 'toString' } }, { knight: { weapon: 3 } }, { squire: {} }]) expect(readSettings({ loadouts: junk }).loadouts).toEqual(USUAL);
  });

  it('is a choice of three for each hand, all of them common', () => {
    for (const id of CLASS_IDS) {
      for (const slot of ['weapon', 'offhand'] as const) {
        const three = choices(id, slot);
        expect(three.length).toBe(3);
        expect(three.every((b) => BASES[b].slot === slot && plain(b).rarity === 'common')).toBe(true);
      }
    }
  });
});
