/** What is kept between runs: earning it, spending it, losing nothing, and carrying it somewhere else in a code. */
import { describe, expect, it } from 'vitest';
import { ARMS_FOR_SALE, POWERS_FOR_SALE, ROLL, boonsOf, buy, carry, classesOf, cleanProfile, finish, fresh, fromCode, gearFor, has, keep, perksOf, priceOf, refusal, setOut, settle, toCode, unlockName, wants, type Profile, type Unlock } from '../src/meta/profile';
import { BASE_IDS, USUAL } from '../src/sim/data/arms';
import { BOONS, GIFT_IDS, POWER_IDS } from '../src/sim/data/boons';
import { CLASS_IDS } from '../src/sim/data/classes';
import { TRIUMPH } from '../src/sim/data/coins';
import { PERKS, type PerkId } from '../src/sim/data/perks';
import { rollItem } from '../src/sim/items';
import { choices } from '../src/sim/offers';
import { arena } from './arena';

const rich = (coins = 1e6): Profile => ({ ...fresh(), coins });
const all = (): Profile => {
  const p = rich();
  for (let i = 0; i < 2; i++) for (const u of ROLL) buy(p, u);
  return p;
};
const item = (seed: number) => rollItem(['knight'], 9, { rng: seed }, 'legendary');

describe('what can be unlocked', () => {
  it('is everything in the game that is not free, once each, in an order that never changes', () => {
    const wanted: Unlock[] = [
      ...CLASS_IDS.filter((c) => c !== 'knight').map((c): Unlock => `class:${c}`),
      ...BASE_IDS.filter((b) => !CLASS_IDS.some((c) => Object.values(USUAL[c]).includes(b))).map((b): Unlock => `arm:${b}`),
      ...POWERS_FOR_SALE.map((id): Unlock => `power:${id}`),
      // What is no longer sold keeps its place.
      ...(Object.keys(PERKS) as PerkId[]).map((id): Unlock => `perk:${id}`),
    ];
    expect(new Set(ROLL).size).toBe(ROLL.length);
    expect([...ROLL].sort()).toEqual(wanted.sort());
    // Old codes are read by position. Add to the end of the roll, and then to this number.
    expect(ROLL.length).toBe(52);
    expect([ROLL[0], ROLL[17], ROLL[43]]).toEqual(['class:archer', 'power:backdraft', 'perk:strongbox']);
    for (const u of ROLL) {
      expect(priceOf(u), u).toBeGreaterThan(0);
      expect(unlockName(u).length, u).toBeGreaterThan(2);
    }
    expect(ARMS_FOR_SALE).toHaveLength(18);
  });

  it('leaves enough for a first run: a class, its arms, every gift and powers of all four families', () => {
    const p = fresh();
    expect(classesOf(p)).toEqual(['knight']);
    expect(perksOf(p)).toEqual([]);
    const known = boonsOf(p);
    for (const id of GIFT_IDS) expect(known).toContain(id);
    for (const f of ['fire', 'cold', 'blood', 'storm']) expect(known.filter((id) => BOONS[id].family === f).length).toBe(3);
    for (const classId of CLASS_IDS) {
      const { me, sim } = arena({ classId, known });
      expect(choices(me, 'power', sim.state)).toHaveLength(3);
      expect(known.filter((id) => BOONS[id].only === classId)).toHaveLength(1);
    }
  });

  it('costs what it says, and no more than there is', () => {
    const p = rich(priceOf('class:archer') - 1);
    expect([buy(p, 'class:archer'), refusal(p, 'class:archer')]).toEqual([false, 'coins']);
    p.coins++;
    expect([buy(p, 'class:archer'), p.coins, has(p, 'class:archer')]).toEqual([true, 0, true]);
    p.coins = 999;
    expect([buy(p, 'class:archer'), refusal(p, 'class:archer'), p.coins]).toEqual([false, 'had', 999]);
    expect(buy(p, 'power:nonsense' as Unlock)).toBe(false);
    expect(p.coins).toBe(999);
  });

  it('does not sell anyone what they have no use for yet', () => {
    const p = rich();
    expect([refusal(p, 'arm:maul'), wants(p, 'arm:maul')]).toEqual(['class', 'paladin']);
    expect(refusal(p, 'power:volley')).toBe('class');
    expect(refusal(p, 'arm:buckler')).toBeNull();
    buy(p, 'class:paladin');
    expect(buy(p, 'arm:maul')).toBe(true);
  });

  it('can all be had in the end, and then every power is known', () => {
    const p = all();
    expect(p.owned).toHaveLength(ROLL.length - 1); // all but the token, which is no longer sold
    expect(classesOf(p)).toEqual(CLASS_IDS);
    expect(boonsOf(p)).toHaveLength(POWER_IDS.length + GIFT_IDS.length);
  });
});

describe('a run', () => {
  it('brings its coins home, and more for a win', () => {
    const p = fresh();
    setOut(p, false);
    expect(finish(p, 140, false)).toEqual({ purse: 140, triumph: 0 });
    setOut(p, false);
    expect(finish(p, 60, true)).toEqual({ purse: 60, triumph: TRIUMPH });
    expect(p).toMatchObject({ coins: 200 + TRIUMPH, earned: 200 + TRIUMPH, runs: 2, wins: 1, run: null });
  });

  it('loses nothing if the page is closed in the middle of it', () => {
    const p = all();
    const thing = item(4);
    keep(p, thing);
    const before = p.coins;
    setOut(p, true);
    expect([p.kept, p.run?.brought?.name]).toEqual([null, thing.name]);
    carry(p, 77);
    const later = cleanProfile(JSON.parse(JSON.stringify(p)));
    expect(settle(later)).toBe(77);
    expect([later.coins, later.kept?.name, later.run]).toEqual([before + 77, thing.name, null]);
    expect(settle(later)).toBe(0);
    expect(later.coins).toBe(before + 77);
  });

  it('setting out again settles the one before', () => {
    const p = fresh();
    setOut(p, false);
    carry(p, 30);
    setOut(p, false);
    expect([p.coins, p.run]).toEqual([30, { coins: 0, brought: null, classId: null, xp: 0 }]);
  });

  it('starts with what was asked for if it is had, and the usual if not', () => {
    const p = fresh();
    const wanted = { weapon: 'broadsword', offhand: 'buckler' } as const;
    expect(Object.values(gearFor(p, 'knight', wanted, false)).map((i) => i.base)).toEqual(['armingsword', 'heater']);
    p.owned.push('arm:broadsword');
    expect(gearFor(p, 'knight', wanted, false).weapon.base).toBe('broadsword');
    expect(gearFor(p, 'mage', wanted, false).weapon.base).toBe('staff');
  });

  it('takes what is in the strongbox only if there is one, and only for whoever can use it', () => {
    const p = fresh();
    keep(p, item(4));
    expect(p.kept).toBeNull();
    p.owned.push('perk:strongbox');
    const thing = item(4);
    keep(p, thing);
    const usual = USUAL.knight;
    const slot = Object.values(gearFor(p, 'knight', usual, true)).find((i) => i.name === thing.name);
    expect(slot?.rarity).toBe('legendary');
    expect(Object.values(gearFor(p, 'archer', USUAL.archer, true)).every((i) => i.rarity === 'common')).toBe(true);
    expect(Object.values(gearFor(p, 'knight', usual, false)).every((i) => i.rarity === 'common')).toBe(true);
  });
});

describe('a save code', () => {
  it('brings back all of it', () => {
    for (let i = 0; i < 200; i++) {
      const p = rich(i * 37);
      p.earned = p.coins + i;
      p.runs = i;
      p.wins = Math.floor(i / 3);
      p.owned = ROLL.filter((u, k) => u !== 'perk:token' && (i * 31 + k * k * 7) % 5 < 2);
      if (i % 3 === 0) p.kept = { ...item(i + 1), id: 0 };
      const code = toCode(p);
      expect(fromCode(code)).toEqual(p);
      expect(code).toMatch(/^SATIS1-[\w-]+\.[0-9a-z]{7}$/);
    }
    expect(toCode(fresh()).length).toBeLessThan(50);
    expect(toCode({ ...all(), coins: 12345 }).length).toBeLessThan(80);
  });

  it('puts up with being wrapped and padded, but not with being wrong', () => {
    const code = toCode({ ...rich(321), kept: item(9) });
    expect(fromCode(`  ${code.slice(0, 20)}\n${code.slice(20)} \r\n`)?.coins).toBe(321);
    for (const bad of ['', 'SATIS1-', 'hello', code.slice(0, -1), code.slice(1), code.replace('SATIS1', 'SATIS2'), `${code}.x`, code.slice(0, 15) + code.slice(16)]) expect(fromCode(bad), bad).toBeNull();
    for (let i = 7; i < code.length; i++) {
      const c = code[i] === 'a' ? 'b' : 'a';
      expect(fromCode(code.slice(0, i) + c + code.slice(i + 1)), `letter ${i}`).toBeNull();
    }
  });

  it('counts the run under way as if it stopped there', () => {
    const p = rich(10);
    setOut(p, false);
    carry(p, 25);
    expect(fromCode(toCode(p))).toMatchObject({ coins: 35, run: null });
    expect(p.run?.coins).toBe(25);
  });

  it('pays back what is no longer sold, once, and will not sell it again', () => {
    const before = { ...fresh(), coins: 10, owned: ['perk:token', 'perk:dice'] };
    const after = cleanProfile(before);
    expect([after.coins, after.owned]).toEqual([260, ['perk:dice']]);
    expect(cleanProfile(after).coins).toBe(260);
    expect(fromCode(toCode(after))).toMatchObject({ coins: 260, owned: ['perk:dice'] });
    expect(buy(after, 'perk:token')).toBe(false);
  });

  it('cannot smuggle in anything the game does not know', () => {
    expect(cleanProfile(null)).toEqual(fresh());
    expect(cleanProfile({ coins: -5, earned: 'x', runs: 2, wins: 9, owned: ['class:knight', 'class:god', 'perk:dice', 5], kept: { base: 'gun' }, run: 7 })).toEqual({ ...fresh(), runs: 2, wins: 2, owned: ['perk:dice'] });
    expect(cleanProfile({ coins: Infinity }).coins).toBe(0);
    expect(cleanProfile({ coins: 1e300 }).coins).toBe(9_999_999);
  });
});
