import { DIFFICULTIES } from '../src/sim/data/difficulty';
/** Choices, bargains and dangers: relics, wares, altars, curses, forks, elites, rooms with something about them, and the lesser bosses. */
import { describe, expect, it } from 'vitest';
import { BOONS, BOON_IDS, POWER_IDS } from '../src/sim/data/boons';
import { ALTAR_TOLL, CHEST_COINS, CURSED_COINS, ELITE_PURSE, PRICES, PURSE } from '../src/sim/data/coins';
import { DEEPER, ELITES, ELITE_IDS, type EliteId } from '../src/sim/data/hazards';
import { PERK_IDS } from '../src/sim/data/perks';
import type { DungeonBuilder } from '../src/sim/dungeon/builder';
import { heldShut, inReach, placeChests, updateOpenings } from '../src/sim/loot';
import { CONSOLATION } from '../src/sim/offers';
import { stock } from '../src/sim/things';
import { NO_INPUT, type EnemyState } from '../src/sim/types';
import { arena, count, only, type Foe, type Setting } from './arena';

const EAST = 0;
const kill = (s: ReturnType<typeof arena>, e: EnemyState) => {
  Object.assign(s.me, { x: e.x - 1.1, y: e.y });
  e.hp = 1;
  return s.press({ aim: EAST, attack: true }, 0.45);
};

describe('a relic', () => {
  const found = (more: Setting = {}) => arena({ build: (b, room) => b.thing('relic', 18.6, 13, room), ...more });

  it('offers three powers, gives the one chosen, and is gone', () => {
    const s = found();
    expect(inReach(s.sim.state, s.d, s.me)).toHaveProperty('thing');
    const events = s.press({ use: true });
    expect(count(events, 'offer')).toBe(1);
    expect(s.me.offer).toHaveLength(3);
    for (const id of s.me.offer!) expect(BOONS[id].kind).toBe('power');
    expect(s.sim.state.things).toEqual([]);
    const second = s.me.offer![1];
    s.press({ choose: 1 });
    expect([s.me.boons, s.me.offer]).toEqual([[second], null]);
  });

  it('waits until each of them has had theirs', () => {
    const s = found();
    const other = s.sim.addPlayer('p2');
    Object.assign(other, { x: 18.6, y: 14 });
    s.press({ use: true });
    expect(s.sim.state.things).toHaveLength(1);
    expect(inReach(s.sim.state, s.d, s.me)).toBeNull();
    expect(inReach(s.sim.state, s.d, other)).toHaveProperty('thing');
  });

  it('can be turned down for something else, twice, by whoever has the dice', () => {
    const s = found({ perks: ['dice'] });
    s.press({ use: true });
    const first = [...s.me.offer!];
    s.press({ choose: 3 });
    expect(s.me.offer!.some((id) => first.includes(id))).toBe(false);
    s.press({ choose: 3 });
    const last = [...s.me.offer!];
    s.press({ choose: 3 });
    expect([s.me.offer, s.me.rerolls]).toEqual([last, 0]);
    const plain = found();
    plain.press({ use: true });
    const only = [...plain.me.offer!];
    plain.press({ choose: 3 });
    expect(plain.me.offer).toEqual(only);
  });

  it('pays in coin when there is nothing left to learn', () => {
    const s = found({ boons: [...POWER_IDS.filter((id) => (BOONS[id].only ?? 'knight') === 'knight')] });
    s.press({ use: true });
    expect([s.me.offer, s.me.coins]).toEqual([null, CONSOLATION]);
  });
});

describe('an altar and a fountain', () => {
  it('take a fifth of your blood for a power, once each', () => {
    const s = arena({ build: (b, room) => b.thing('altar', 18, 11.8, room) });
    const whole = s.me.maxHp;
    s.press({ use: true });
    expect(s.me.maxHp).toBe(whole - Math.round(whole * ALTAR_TOLL));
    expect(s.me.hp).toBe(s.me.maxHp);
    expect(s.me.offer).toHaveLength(3);
    s.press({ choose: 0 });
    s.press({ use: true });
    expect(s.me.offer).toBeNull();
  });

  it('refuse someone with too little to give', () => {
    const s = arena({ build: (b, room) => b.thing('altar', 18, 11.8, room) });
    s.me.toll = s.me.maxHp - 35;
    s.me.maxHp = s.me.hp = 35;
    expect(only(s.press({ use: true }), 'denied')[0].why).toBe('blood');
    expect(s.me.maxHp).toBe(35);
  });

  it('heal the hurt, and are not wasted on the whole', () => {
    const s = arena({ build: (b, room) => b.thing('fountain', 18, 11.6, room) });
    expect(only(s.press({ use: true }), 'denied')[0].why).toBe('whole');
    s.me.hp = 11;
    s.press({ use: true });
    expect(s.me.hp).toBe(s.me.maxHp);
    s.me.hp = 11;
    expect(s.press({ use: true }, 0)).not.toContainEqual(expect.objectContaining({ type: 'heal' }));
  });
});

describe('the merchant', () => {
  const shop = (more: Setting = {}) => arena({ role: 'merchant', build: (b, room) => [0, 1, 2, 3].forEach((mark) => b.thing('ware', 12 + mark * 4, 10, room, mark)), ...more });
  const at = (s: ReturnType<typeof arena>, mark: number) => Object.assign(s.me, { x: 12 + mark * 4, y: 11.1 });

  it('sets out a flask, an item and a gift when somebody comes in, and a power for those with a good name', () => {
    const s = shop();
    s.step(0.1);
    expect(s.sim.state.things.map((t) => t.ware?.kind)).toEqual(['flask', 'item', 'boon', undefined]);
    const known = shop({ perks: ['ware'] });
    known.step(0.1);
    const { ware } = known.sim.state.things[3];
    expect(ware?.kind === 'boon' && BOONS[ware.id].kind).toBe('power');
    expect(ware?.price).toBe(PRICES.power);
  });

  it('takes what it costs and not a coin less', () => {
    const s = shop();
    s.step(0.1);
    at(s, 0);
    s.me.coins = 500;
    expect(only(s.press({ use: true }), 'denied')[0].why, 'no room for it').toBe('flasks');
    s.me.flasks--;
    s.me.coins = PRICES.flask - 1;
    expect(only(s.press({ use: true }), 'denied')[0].why).toBe('coins');
    s.me.coins = PRICES.flask + 5;
    const flasks = s.me.flasks;
    expect(count(s.press({ use: true }), 'bought')).toBe(1);
    expect([s.me.flasks, s.me.coins]).toEqual([flasks + 1, 5]);
    s.press({ use: true });
    expect(s.me.coins).toBe(5);
  });

  it('sells things you can use, at a price that goes by how rare they are', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = shop({ seed, classId: 'archer' });
      s.step(0.1);
      const { ware } = s.sim.state.things[1];
      if (ware?.kind !== 'item') throw new Error('no item');
      expect(ware.price).toBe(PRICES.item[ware.item.rarity]);
      expect(ware.item.rarity).not.toBe('common');
      s.me.coins = 200;
      at(s, 1);
      s.press({ use: true });
      expect(s.me.bag.map((i) => i.id)).toEqual([ware.item.id]);
    }
  });

  it('gives you the gift there and then', () => {
    const s = shop();
    s.step(0.1);
    const { ware } = s.sim.state.things[2];
    at(s, 2);
    s.me.coins = 100;
    s.press({ use: true });
    expect(s.me.boons).toEqual([ware?.kind === 'boon' && ware.id]);
    expect(s.me.offer).toBeNull();
  });

  it('does not sell twice, whatever is saved and loaded', () => {
    const s = shop();
    s.step(0.1);
    at(s, 0);
    s.me.flasks--;
    s.me.coins = 100;
    s.press({ use: true });
    s.sim.restore(s.sim.snapshot());
    stock(s.sim.state, s.room);
    expect(s.sim.state.things[0].ware).toBeNull();
  });
});

describe('coins', () => {
  it('go to the killer even when another player is nearer', () => {
    const s = arena({ foes: [['armored', 20, 13]], still: true });
    const other = Object.assign(s.sim.addPlayer('p2'), { x: 20.9, y: 13 });
    const events = kill(s, s.foes[0]);
    expect([s.me.coins, other.coins]).toEqual([PURSE.armored, 0]);
    expect(only(events, 'coins')).toMatchObject([{ actorId: s.me.id, amount: PURSE.armored }]);
  });

  it('are worth more from an elite, and in a gilded room', () => {
    const purse = (more: Setting) => {
      const s = arena({ still: true, foes: [['bandit', 20, 13]], ...more });
      kill(s, s.foes[0]);
      return s.me.coins;
    };
    expect(purse({ mod: 'gilded' })).toBe(PURSE.bandit * 3);
    expect(purse({ foes: [['bandit', 20, 13, { elite: 'stout' }]] })).toBe(PURSE.bandit * ELITE_PURSE);
  });
});

describe('a cursed chest', () => {
  const curse = (n: number, more: Setting = {}) => {
    const s = arena({ foes: [['skeleton', 27, 7]], still: true, ...more });
    s.foes[0].hp = 0;
    Object.assign(s.foes[0], { action: 'dead' });
    s.sim.state.chests = [{ id: 0, x: 18, y: 12, roomId: s.room, kind: 'cursed', open: false, curse: (['frail', 'weary', 'thirst', 'leaden'] as const)[n] }];
    updateOpenings(s.sim.state, s.sim.map);
    s.sim.state.rooms[s.room].cleared = true;
    return s;
  };

  it('pays well, and lies heavy on you for two rooms', () => {
    const s = curse(0);
    const events = s.press({ use: true });
    expect(s.me.coins).toBe(CURSED_COINS);
    expect(s.me.curse).toEqual({ id: 'frail', rooms: 2 });
    expect(only(events, 'spoils')).toHaveLength(1);
    expect(['rare', 'legendary']).toContain(only(events, 'spoils')[0].item.rarity);
    expect(s.sim.state.things.map((t) => t.kind)).toEqual(['relic']);
  });

  it('is lifted once two rooms have been cleared', () => {
    const s = curse(0, { foes: [['skeleton', 27, 7]] });
    s.press({ use: true });
    s.sim.state.rooms[s.room].cleared = false;
    s.step(0.1);
    expect(s.me.curse?.rooms).toBe(1);
    s.sim.state.rooms[s.room].cleared = false;
    expect(count(s.step(0.1), 'lifted')).toBe(1);
    expect(s.me.curse).toBeNull();
  });

  it('will not be opened by anyone who already has a curse', () => {
    const s = curse(1);
    s.me.curse = { id: 'thirst', rooms: 1 };
    expect(only(s.press({ use: true }), 'denied')[0].why).toBe('cursed');
  });

  it('does what it says', () => {
    const with1 = (id: 'weary' | 'leaden' | 'thirst' | null) => {
      const s = arena();
      if (id) s.me.curse = { id, rooms: 2 };
      s.me.stamina = 10;
      s.me.hp = 20;
      s.step(1);
      const wind = s.me.stamina - 10;
      s.press({ drink: true }, 1.6);
      const healed = s.me.hp - 20;
      const x = s.me.x;
      s.step(1, { moveX: 1 });
      return { wind, healed, walked: s.me.x - x };
    };
    const plain = with1(null);
    expect(with1('weary').wind / plain.wind).toBeCloseTo(0.5, 1);
    expect(with1('thirst').healed / plain.healed).toBeCloseTo(0.5, 1);
    expect(with1('leaden').walked / plain.walked).toBeCloseTo(0.84, 1);
  });

  it('turns up among the ordinary ones, and never on a piece of the key', () => {
    const spots = Array.from({ length: 14 }, (_, i) => ({ x: i, y: 0, roomId: i, use: (i < 3 ? 'key' : 'any') as 'key' | 'any' }));
    const chests = placeChests({ ...arena().d, chestSpots: spots }, { rng: 5 });
    expect(chests.filter((c) => c.kind === 'cursed')).toHaveLength(2);
    expect(chests.filter((c) => c.kind === 'cursed').every((c) => c.curse && c.roomId > 2)).toBe(true);
    expect(chests.filter((c) => c.kind === 'fragment').map((c) => c.roomId).sort()).toEqual([0, 1, 2]);
  });
});

describe('two vaults', () => {
  const vaults = () =>
    arena({
      at: { x: 9, y: 9 },
      build: (b: DungeonBuilder) => {
        const [one, two] = [b.room('One', 33, 6, 36, 10, undefined, undefined, { role: 'vault' }), b.room('Two', 33, 14, 36, 18, undefined, undefined, { role: 'vault' })];
        for (const [room, y] of [[one, 8], [two, 16]] as const) {
          b.carve(30, y, 32, y + 1);
          b.barrier('bars', 32, y, 32, y + 1, room);
        }
        b.chest(35, 8, one, 'power');
        b.chest(35, 16, two, 'arms');
        b.fork(one, two);
      },
    });

  it('let you have one, and shut on the other', () => {
    const s = vaults();
    Object.assign(s.me, { x: 34, y: 8.4 });
    const events = s.press({ use: true });
    expect(count(events, 'chestOpened')).toBe(1);
    expect(s.sim.state.things.map((t) => t.kind)).toEqual(['relic']);
    expect(s.sim.state.rooms[3]).toMatchObject({ shut: true, locked: true });
    expect(s.sim.map.isOpen(32, 16)).toBe(false);
    expect(s.sim.state.rooms[2]).toMatchObject({ shut: false, locked: false });
    expect(heldShut(s.sim.state, s.d, s.sim.state.chests[1])).toBe('shut');
  });

  it('never shut anybody in', () => {
    const s = vaults();
    const other = s.sim.addPlayer('p2');
    Object.assign(other, { x: 34.5, y: 17 });
    Object.assign(s.me, { x: 34, y: 8.4 });
    s.press({ use: true });
    expect(s.sim.state.rooms[3]).toMatchObject({ shut: true, locked: false });
    Object.assign(other, { x: 34, y: 16.4 });
    s.sim.step({ p2: { moveX: 0, moveY: 0, aim: 0, attack: false, block: false, dodge: false, use: true, drink: false, ability: false, choose: -1, order: null } });
    expect(s.sim.state.chests[1].open).toBe(false);
    Object.assign(other, { x: 27, y: 16.5 });
    s.step(0.1);
    expect(s.sim.state.rooms[3].locked).toBe(true);
  });
});

describe('the way in', () => {
  it('has tougher foes the deeper it goes, but bosses are what they are', () => {
    const at = (depth: number, type: 'bandit' | 'warlord', elite?: EliteId) => arena({ depth, foes: [[type, 20, 13, elite ? { elite } : {}]] }).foes[0];
    const [half, further, far] = [0.5, 0.75, 1].map((d) => at(d, 'bandit'));
    // The first half is all alike.
    expect([half.maxHp, half.might]).toEqual([72, DIFFICULTIES.knight.might]);
    expect(further.maxHp).toBe(Math.round(72 * (1 + DEEPER.health / 2)));
    expect(far.maxHp).toBe(Math.round(72 * (1 + DEEPER.health)));
    expect(far.might).toBeCloseTo(DIFFICULTIES.knight.might * (1 + DEEPER.might));
    expect([at(1, 'warlord').maxHp, at(1, 'warlord').might]).toEqual([at(0, 'warlord').maxHp, DIFFICULTIES.knight.might]);
    // An elite is tough enough to begin with.
    expect(at(1, 'bandit', 'stout').maxHp).toBe(Math.round(72 * ELITES.stout.health * (1 + DEEPER.health / 2)));
  });
});

describe('an elite', () => {
  it.each(ELITE_IDS)('that is %s takes more killing, and leaves no power behind', (elite: EliteId) => {
    const s = arena({ foes: [['bandit', 20, 13, { elite }], ['bandit', 27, 7]], still: true });
    const [e, plain] = s.foes;
    expect(e.maxHp).toBe(Math.round(72 * ELITES[elite].health));
    expect(e.radius).toBeGreaterThan(plain.radius);
    const events = kill(s, e);
    expect(count(events, 'relic')).toBe(0);
    expect(count(events, 'spoils')).toBe(1);
  });

  it('halves the harm done to those round it, while it stands', () => {
    const s = arena({ foes: [['bandit', 19.2, 13], ['bandit', 23, 13, { elite: 'warding' }]], still: true });
    const [first] = only(s.press({ aim: EAST, attack: true }), 'hit');
    s.foes[1].hp = 0;
    s.foes[1].action = 'dead';
    const [second] = only(s.press({ aim: EAST, attack: true }), 'hit');
    expect(second.damage / first.damage).toBeCloseTo(2, 0);
  });

  it('gets its health back out of you, if it is hungry', () => {
    const s = arena({ foes: [['bandit', 19.3, 13, { elite: 'hungry' }]] });
    s.foes[0].hp = 40;
    s.step(4);
    expect(s.me.hp).toBeLessThan(s.me.maxHp);
    expect(s.foes[0].hp).toBeGreaterThan(40);
  });

  it('does everything sooner, if it is swift', () => {
    const lands = (elite?: EliteId) => {
      const s = arena({ foes: [['skeleton', 19.2, 13, elite ? { elite } : {}]] });
      Object.assign(s.foes[0], { action: 'attack', actionTime: 0, targetId: s.me.id, facing: Math.PI, move: 0, mode: 'chase' });
      let ticks = 0;
      while (s.me.hp === s.me.maxHp && ticks++ < 200) s.step(1 / 60);
      return ticks;
    };
    expect(lands() / lands('swift')).toBeCloseTo(1.25, 1);
  });
});

describe('a room with something about it', () => {
  it('hallowed: you strike a quarter harder there', () => {
    const dealt = (more: Setting) => only(arena({ foes: [['bandit', 19.2, 13]], still: true, ...more }).press({ aim: EAST, attack: true }), 'hit')[0].damage;
    expect(dealt({ mod: 'hallowed' }) / dealt({})).toBeCloseTo(1.25, 1);
  });

  it('volatile: the dead go off, on friend and foe', () => {
    const s = arena({ foes: [['bandit', 20, 13], ['bandit', 21, 13]], still: true, mod: 'volatile' });
    s.foes[0].hp = 1;
    Object.assign(s.me, { x: 19, y: 13 });
    s.press({ aim: EAST, attack: true }, 0.4);
    expect(s.sim.state.shells.filter((b) => b.body)).toHaveLength(1);
    const [me, him] = [s.me.hp, s.foes[1].hp];
    expect(count(s.step(1), 'burst')).toBe(1);
    expect(s.me.hp).toBeLessThan(me);
    expect(s.foes[1].hp).toBeLessThan(him);
  });

  it('gilded: they are tougher', () => {
    expect(arena({ foes: [['bandit', 20, 13]], mod: 'gilded' }).foes[0].maxHp).toBe(Math.round(72 * 1.3));
  });

  it('unlit: you can get closer before you are seen', () => {
    const seen = (more: Setting) => {
      const s = arena({ foes: [['bandit', 25, 13]], ...more });
      s.foes[0].facing = Math.PI;
      s.step(1.5);
      return s.foes[0].targetId !== null;
    };
    expect([seen({}), seen({ mod: 'dark' })]).toEqual([true, false]);
  });
});

describe('a thief', () => {
  it('runs, pays well if caught, and is gone for good if not', () => {
    const s = arena({ foes: [['thief', 24, 9]] });
    let nearest = Infinity;
    const events = s.step(6, {}, () => (nearest = Math.min(nearest, Math.hypot(s.foes[0].x - s.me.x, s.foes[0].y - s.me.y))));
    expect(count(events, 'hit')).toBe(0);
    expect(nearest).toBeGreaterThan(2);
    expect(count(s.step(14), 'escaped')).toBe(1);
    expect(s.sim.state.enemies.some((e) => e.type === 'thief')).toBe(false);
    const c = arena({ foes: [['thief', 20, 13]], still: true });
    kill(c, c.foes[0]);
    expect(c.me.coins).toBe(PURSE.thief);
  });

  it('can be run down by every class', () => {
    for (const classId of ['knight', 'mage', 'archer', 'paladin'] as const) {
      let caught = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const s = arena({ foes: [['thief', 24, 9]], classId, seed });
        const ranged = classId === 'mage' || classId === 'archer';
        const events = s.step(18, () => {
          const e = s.sim.state.enemies.find((o) => o.type === 'thief' && o.action !== 'dead');
          if (!e) return {};
          const [d, aim] = [Math.hypot(e.x - s.me.x, e.y - s.me.y), Math.atan2(e.y - s.me.y, e.x - s.me.x)];
          return { aim, moveX: Math.cos(aim), moveY: Math.sin(aim), attack: d < (ranged ? 8 : 1.7) && s.sim.state.tick % 4 < 2 };
        });
        caught += count(events, 'escaped') ? 0 : 1;
      }
      expect(caught, classId).toBeGreaterThanOrEqual(2);
    }
  }, 30000);
});

describe('the lesser bosses', () => {
  const lair = (foes: Foe[], more: Setting = {}) => arena({ foes, role: 'lair', locks: true, at: { x: 18, y: 15 }, ...more });

  it('hold their own room, and not the way down', () => {
    const s = lair([['bonecaller', 18, 8]], { build: (b) => b.exit(12, 30) });
    expect(s.sim.state.exitOpen).toBe(false);
    s.step(0.2);
    // Nobody in the hall with the way down in it holds it shut.
    expect(s.sim.state.exitOpen).toBe(true);
    expect(s.sim.state.rooms[s.room].locked).toBe(true);
  });

  it('the Bonecaller raises the dead, throws bones, goes to earth, and takes them all down with him', () => {
    const s = lair([['bonecaller', 18, 8]]);
    const [him] = s.foes;
    let most = 0;
    const events = s.step(30, {}, () => {
      s.me.hp = s.me.maxHp;
      most = Math.max(most, s.sim.state.enemies.filter((e) => e.type === 'skeleton' && e.roomId === s.room && e.action !== 'dead').length);
    });
    expect(count(events, 'rise')).toBeGreaterThan(1);
    expect(most).toBeLessThanOrEqual(4);
    expect(only(events, 'shot').some((e) => e.kind === 'bone')).toBe(true);
    s.me.stamina = 100;
    him.hp = 1;
    for (let i = 0; i < 40 && him.action !== 'dead'; i++) {
      s.me.hp = s.me.maxHp;
      if (him.action !== 'vanish' && him.action !== 'rise') Object.assign(s.me, { x: Math.max(6.5, him.x - 1.2), y: him.y });
      s.press({ aim: Math.atan2(him.y - s.me.y, him.x - s.me.x), attack: true }, 0.5);
    }
    expect(him.action).toBe('dead');
    s.step(0.1);
    expect(s.sim.state.enemies.filter((e) => e.roomId === s.room && e.action !== 'dead')).toEqual([]);
    expect(s.sim.state.rooms[s.room]).toMatchObject({ cleared: true, locked: false });
    expect(s.sim.state.things.map((t) => t.kind)).toEqual(['relic']);
  });

  it('what he raises has nothing on it', () => {
    const s = lair([['bonecaller', 18, 8]]);
    s.step(12, {}, () => (s.me.hp = s.me.maxHp));
    const risen = s.sim.state.enemies.filter((e) => e.called);
    expect(risen.length).toBeGreaterThan(0);
    for (const e of risen.filter((o) => o.action !== 'dead')) {
      e.hp = 1;
      Object.assign(e, { action: 'idle', x: 12, y: 13 });
      Object.assign(s.me, { x: 11, y: 13, stamina: 100, hp: 100 });
      s.press({ aim: EAST, attack: true }, 0.4);
    }
    expect(s.me.coins).toBe(0);
    expect(s.sim.state.drops).toEqual([]);
  });

  it('one of the Iron Twins fights the worse for losing the other', () => {
    const s = lair([['twin', 14, 9], ['twin', 22, 9]], { still: true });
    const [a, b] = s.foes;
    const events = kill(s, a);
    expect(a.action).toBe('dead');
    expect(b.enraged).toBe(true);
    expect(count(events, 'enraged')).toBe(1);
    expect(s.sim.state.rooms[s.room].cleared).toBe(false);
    kill(s, b);
    s.step(0.1);
    expect(s.sim.state.rooms[s.room].cleared).toBe(true);
  });
});

describe('a den', () => {
  it('keeps the first player’s entrance open until the whole living party is inside', () => {
    const s = arena({ locks: true, foes: [['bandit', 24, 10]], still: true, build: (b, room) => b.barrier('bars', 6, 11, 6, 14, room) });
    const other = Object.assign(s.sim.addPlayer('p2'), { x: 18, y: 23 });
    Object.assign(s.me, { x: 18, y: 17 });
    expect(only(s.step(0.1), 'locked')).toEqual([{ type: 'locked', roomId: s.room, barrierIds: [s.d.barriers[1].id], admitting: true }]);
    expect(s.sim.state.rooms[s.room]).toMatchObject({ locked: true, admitting: true });
    expect(s.sim.map.isOpen(17, 21)).toBe(true);
    expect(s.sim.map.isOpen(6, 13)).toBe(false);

    const events = [];
    for (let i = 0; i < 120 && s.sim.map.isOpen(17, 21); ++i) {
      events.push(...s.sim.step({ p2: { ...NO_INPUT, moveY: -1 } }));
    }
    expect(other.y + other.radius).toBeLessThanOrEqual(21);
    expect(s.sim.state.rooms[s.room]).toMatchObject({ locked: true, admitting: false });
    expect(s.sim.map.isOpen(17, 21)).toBe(false);
    expect(only(events, 'locked')).toEqual([{ type: 'locked', roomId: s.room, barrierIds: [s.d.barriers[0].id] }]);
  });

  it('raises alternate bars if the room is cleared before the others arrive', () => {
    const s = arena({ locks: true, foes: [['bandit', 24, 10]], still: true, build: (b, room) => b.barrier('bars', 6, 11, 6, 14, room) });
    s.sim.addPlayer('p2');
    s.step(0.1);
    expect(s.sim.map.isOpen(6, 13)).toBe(false);

    kill(s, s.foes[0]);
    expect(s.sim.state.rooms[s.room]).toMatchObject({ cleared: true, locked: false, admitting: false });
    expect(s.sim.map.isOpen(6, 13)).toBe(true);
  });

  it('keeps alternate bars down when the first entrant retreats and closes the entrance on re-entry', () => {
    const s = arena({ locks: true, foes: [['bandit', 24, 10]], still: true, build: (b, room) => b.barrier('bars', 6, 11, 6, 14, room) });
    const other = Object.assign(s.sim.addPlayer('p2'), { x: 17, y: 23 });
    Object.assign(s.me, { x: 18, y: 17 });
    s.step(0.1);
    expect(s.sim.map.isOpen(6, 13)).toBe(false);

    const retreat = s.step(1.4, { moveY: 1 });
    expect(s.me.y - s.me.radius).toBeGreaterThan(21);
    expect(s.sim.state.rooms[s.room]).toMatchObject({ locked: true, admitting: true, cleared: false, sprung: false });
    expect(s.sim.map.isOpen(17, 21)).toBe(true);
    expect(s.sim.map.isOpen(6, 13)).toBe(false);
    expect(count(retreat, 'unlocked')).toBe(0);
    expect(count(retreat, 'roomCleared')).toBe(0);

    const admission = [];
    for (let i = 0; i < 180 && s.sim.map.isOpen(17, 21); ++i) {
      admission.push(...s.sim.step({ p1: { ...NO_INPUT, moveY: -1 }, p2: { ...NO_INPUT, moveY: -1 } }));
    }
    expect(other.y + other.radius).toBeLessThanOrEqual(21);
    expect(s.sim.state.rooms[s.room]).toMatchObject({ locked: true, admitting: false, cleared: false });
    expect(s.sim.map.isOpen(17, 21)).toBe(false);
    expect(only(admission, 'locked')).toEqual([{ type: 'locked', roomId: s.room, barrierIds: [s.d.barriers[0].id] }]);

    const cleared = kill(s, s.foes[0]);
    expect(s.sim.state.rooms[s.room]).toMatchObject({ locked: false, admitting: false, cleared: true, sprung: true });
    expect(s.sim.map.isOpen(17, 21)).toBe(true);
    expect(s.sim.map.isOpen(6, 13)).toBe(true);
    expect(count(cleared, 'unlocked')).toBe(1);
    expect(count(cleared, 'roomCleared')).toBe(1);
  });

  it('raises the bars when the last foe dies while all survivors are outside during admission', () => {
    const s = arena({ locks: true, foes: [['bandit', 18, 20.5]], still: true, build: (b, room) => b.barrier('bars', 6, 11, 6, 14, room) });
    s.sim.addPlayer('p2');
    s.step(0.1);
    Object.assign(s.me, { x: 18, y: 21.7 });
    s.foes[0].hp = 1;
    expect(only(s.step(0.1), 'unlocked')).toEqual([]);

    const events = s.press({ aim: -Math.PI / 2, attack: true }, 0.45);
    expect(s.me.y).toBeGreaterThan(21);
    expect(only(events, 'unlocked')).toEqual([{ type: 'unlocked', roomId: s.room }]);
    expect(only(events, 'roomCleared')).toHaveLength(1);
    expect(s.sim.state.rooms[s.room]).toMatchObject({ locked: false, admitting: false, cleared: true, sprung: true });
    expect(s.sim.map.isOpen(6, 13)).toBe(true);
  });

  it('does not wait for a dead party member at the entrance', () => {
    const s = arena({ locks: true, foes: [['bandit', 24, 10]], still: true, build: (b, room) => b.barrier('bars', 6, 11, 6, 14, room) });
    const other = s.sim.addPlayer('p2');
    Object.assign(other, { x: 18, y: 30, hp: 0, action: 'dead' });
    Object.assign(s.me, { x: 18, y: 17 });
    s.step(0.1);
    expect(s.sim.state.rooms[s.room]).toMatchObject({ locked: true, admitting: false });
    expect(s.sim.map.isOpen(6, 13)).toBe(false);
  });

  it('leaves a power behind once it is cleared, and no other room does, locked or not', () => {
    const cleared = (locks: boolean, role?: 'lair') => {
      const s = arena({ foes: [['bandit', 20, 13]], still: true, locks, role });
      s.step(0.1);
      kill(s, s.foes[0]);
      s.step(0.1);
      return s.sim.state.things.length;
    };
    expect([cleared(true, 'lair'), cleared(true), cleared(false)]).toEqual([1, 0, 0]);
  });
});

describe('what has been unlocked', () => {
  it('opens more to choose from, but hands nobody a gift for walking in', () => {
    const s = arena({ perks: ['token', 'dice'] });
    s.step(1);
    expect([s.me.offer, s.me.boons]).toEqual([null, []]);
    expect(arena({ perks: PERK_IDS }).me.rerolls).toBe(2);
    expect(arena({ perks: ['nonsense' as never], known: ['nothing' as never, 'heart'] }).me).toMatchObject({ perks: [], known: ['heart'] });
    expect(arena().me.known).toEqual(BOON_IDS);
  });

  it('chests pay a little whatever they hold', () => {
    const s = arena();
    s.sim.state.chests = [{ id: 0, x: 18, y: 12, roomId: s.room, kind: 'loot', open: false, curse: null }];
    s.press({ use: true });
    expect(s.me.coins).toBe(CHEST_COINS);
  });
});
