/** What is new in Dutches Dungeon: the key, chests, boons, traps, water, the secret room and the captain. */
import { describe, expect, it } from 'vitest';
import { RISE_TIME } from '../src/sim/ai';
import { CollisionMap } from '../src/sim/collision';
import { anchorAt, strike, untouchable } from '../src/sim/combat';
import { GIFT_IDS, type BoonId } from '../src/sim/data/boons';
import { CUT, ENEMIES, THROW, WHIRL } from '../src/sim/data/enemies';
import { NOTES } from '../src/sim/data/notes';
import { DungeonBuilder } from '../src/sim/dungeon/builder';
import { buildKeep } from './keep';
import { LEVELS } from '../src/sim/dungeon/levels';
import { Tile, inSecret, tileAt } from '../src/sim/dungeon/types';
import { FRAGMENTS, GIFT_CHESTS, flaskHeal, inReach, rollCost, updateOpenings } from '../src/sim/loot';
import { Nav } from '../src/sim/nav';
import { bladeAt, spikesAt } from '../src/sim/traps';
import { NO_INPUT, type Chest, type EnemyState, type PlayerInput, type PlayerState, type SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';

const d = buildKeep();
const room = (name: string) => d.rooms.find((r) => r.name.includes(name))!;
const still = (aim = 0): PlayerInput => ({ ...NO_INPUT, aim });

function run(sim: Simulation, seconds: number, input: (tick: number) => Partial<PlayerInput> = () => ({})): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) events.push(...sim.step({ p1: { ...still(), ...input(i) } }));
  return events;
}
const kinds = (events: SimEvent[]) => events.map((e) => e.type);
const press = (sim: Simulation, what: Partial<PlayerInput>) => run(sim, 0.1, (t) => (t < 2 ? what : {}));

/** The level with nobody in it but the player and, if asked, the boss. */
function empty(seed = 1): { sim: Simulation; p: PlayerState } {
  const sim = new Simulation(d, seed);
  const p = sim.addPlayer('p1');
  sim.state.enemies = [];
  return { sim, p };
}
const beside = (p: PlayerState, c: { x: number; y: number }) => Object.assign(p, { x: c.x, y: c.y + 0.9, kx: 0, ky: 0 });
const chest = (sim: Simulation, kind: Chest['kind']) => sim.state.chests.find((c) => c.kind === kind && !c.open)!;

describe('the levels', () => {
  it('are five, of which the first two can be played', () => {
    expect(LEVELS.map((l) => l.number)).toEqual([1, 2, 3, 4, 5]);
    expect(LEVELS[0].name).toBe('Dutches Dungeon');
    expect(LEVELS.map((l) => l.build !== null)).toEqual([true, true, false, false, false]);
  });
});

describe('chests and the key', () => {
  it('put three fragments in three different rooms, two treasures and a mimic, and treasure in the secret room', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const { chests } = new Simulation(d, seed).state;
      const of = (kind: Chest['kind']) => chests.filter((c) => c.kind === kind);
      const hoard = room('Hoard').id;
      expect(new Set(of('fragment').map((c) => c.roomId)).size).toBe(FRAGMENTS);
      expect([of('fragment').length, of('loot').length, of('mimic').length]).toEqual([3, 3, 1]);
      expect(chests.filter((c) => c.roomId === hoard).map((c) => c.kind)).toEqual(['loot']);
      seen.add(of('fragment').map((c) => c.roomId).sort().join());
    }
    expect(seen.size, 'the fragments move about').toBeGreaterThan(5);
  });

  it('stay shut while the room is guarded, and open once each', () => {
    const sim = new Simulation(d, 1);
    const p = sim.addPlayer('p1');
    const c = chest(sim, 'fragment');
    beside(p, c);
    p.hp = p.maxHp = 1e6;
    expect(press(sim, { use: true }).find((e) => e.type === 'denied')).toMatchObject({ why: 'foes' });
    expect(sim.state.fragments).toBe(0);
    sim.state.enemies = [];
    beside(p, c);
    expect(kinds(press(sim, { use: true }))).toEqual(expect.arrayContaining(['chestOpened', 'fragment']));
    press(sim, { use: true });
    expect(sim.state.fragments).toBe(1);
  });

  it('cannot be walked through', () => {
    const { sim, p } = empty();
    const c = chest(sim, 'fragment');
    beside(p, c);
    run(sim, 1, () => ({ moveY: -1 }));
    expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeGreaterThan(p.radius + 0.4);
  });

  it('keep the gate shut until the key is whole', () => {
    const { sim, p } = empty();
    const gate = d.barriers.find((b) => b.kind === 'gate')!;
    const toGate = () => Object.assign(p, { x: 31, y: gate.y1 + 1.6 });
    const pushOn = () => run(sim, 2, () => ({ moveY: -1 }));
    toGate();
    expect(press(sim, { use: true }).find((e) => e.type === 'denied')).toMatchObject({ why: 'fragments' });
    pushOn();
    expect(p.y).toBeGreaterThan(gate.y1 + 1);
    for (let i = 0; i < FRAGMENTS; i++) {
      beside(p, chest(sim, 'fragment'));
      press(sim, { use: true });
    }
    toGate();
    expect(kinds(press(sim, { use: true }))).toContain('barrierOpened');
    pushOn();
    expect(p.y).toBeLessThan(gate.y0);
  });

  it('remember what has been opened through a save and load', () => {
    const { sim, p } = empty();
    beside(p, chest(sim, 'fragment'));
    press(sim, { use: true });
    sim.state.opened.push(0);
    const other = new Simulation(d, 9);
    other.restore(JSON.parse(JSON.stringify(sim.state)));
    expect(other.state).toEqual(sim.state);
    const gate = d.barriers[0];
    expect(other.map.isOpen(gate.x0, gate.y0)).toBe(true);
  });

  it('can be a mimic, which wakes when opened or struck, and bites', () => {
    for (const how of [{ use: true }, { attack: true, aim: -Math.PI / 2 }]) {
      const { sim, p } = empty(3);
      const c = chest(sim, 'mimic');
      beside(p, c);
      const events = run(sim, 0.5, (t) => (t < 3 ? how : { aim: -Math.PI / 2 }));
      expect(kinds(events)).toContain('mimic');
      expect(sim.state.chests).not.toContain(c);
      expect(sim.state.enemies.map((e) => e.type)).toEqual(['mimic']);
      run(sim, 3);
      expect(p.hp).toBeLessThan(p.maxHp);
    }
  });
});

describe('boons', () => {
  const taken = (id: BoonId) => {
    const { sim, p } = empty();
    p.offer = [id];
    press(sim, { choose: 0 });
    expect(p.boons).toEqual([id]);
    return { sim, p };
  };

  it('are offered three at a time by a treasure chest, and one is taken', () => {
    const { sim, p } = empty(2);
    beside(p, chest(sim, 'loot'));
    const offer = press(sim, { use: true }).find((e) => e.type === 'offer');
    expect(offer).toMatchObject({ actorId: p.id });
    expect(new Set(p.offer).size).toBe(3);
    const wanted = p.offer![1];
    press(sim, { choose: 1 });
    expect([p.boons, p.offer]).toEqual([[wanted], null]);
  });

  it('are only in the first few plain chests opened; the rest are coin', () => {
    const { sim, p } = empty(2);
    const chests = sim.state.chests.filter((c) => c.kind !== 'fragment');
    for (const c of chests) c.kind = 'loot';
    // The map has just enough for the gifts: one more for the coin.
    const more = { ...chests[0], id: 999 };
    chests.push(more);
    sim.state.chests.push(more);
    expect(chests.length).toBeGreaterThan(GIFT_CHESTS);
    const offered = chests.slice(0, GIFT_CHESTS + 1).map((c) => {
      const before = p.coins;
      beside(p, c);
      press(sim, { use: false });
      press(sim, { use: true });
      const got = { offer: !!p.offer, paid: p.coins - before };
      if (p.offer) press(sim, { choose: 0 });
      return got;
    });
    expect(offered.map((o) => o.offer)).toEqual([...Array(GIFT_CHESTS).fill(true), false]);
    expect(offered[GIFT_CHESTS].paid).toBeGreaterThan
  });

  it('are never offered twice, and choosing nonsense does nothing', () => {
    const { sim, p } = empty(2);
    p.boons = GIFT_IDS.slice(0, 8);
    beside(p, chest(sim, 'loot'));
    press(sim, { use: true });
    expect([...p.offer!].sort()).toEqual(GIFT_IDS.slice(8).sort());
    press(sim, { choose: 2 });
    expect(p.boons).toHaveLength(8);
  });

  it('do what they say', () => {
    const plain = empty().p;
    expect(taken('heart').p.maxHp).toBe(plain.maxHp + 20);
    expect(taken('lungs').p.maxStamina).toBe(plain.maxStamina + 20);
    expect([taken('flask').p.flasks, taken('flask').p.flaskCap]).toEqual([plain.flasks + 1, plain.flaskCap + 1]);
    expect(taken('timing').p.parryEase).toBeGreaterThan(plain.parryEase);
    expect(rollCost(taken('boots').p)).toBeLessThan(rollCost(plain));
    expect(flaskHeal(taken('brew').p)).toBeCloseTo(flaskHeal(plain) * 1.25);

    const fight = (id: BoonId | null, stagger = false) => {
      const b = new DungeonBuilder(20, 20);
      const r = b.room('arena', 3, 3, 16, 16);
      b.playerSpawn(10, 10);
      b.enemy('bandit', 11, 10, r, Math.PI);
      const sim = new Simulation(b.build());
      const p = sim.addPlayer('p1');
      if (id) p.boons = [id];
      const [foe] = sim.state.enemies;
      if (stagger) foe.action = 'stagger';
      p.hp = 50;
      strike(p, foe, []);
      const dealt = foe.maxHp - foe.hp;
      foe.hp = 1;
      strike(p, foe, []);
      const healed = p.hp - 50;
      foe.hp = foe.maxHp;
      strike(foe, p, []);
      return { dealt, healed, took: 50 + healed - p.hp };
    };
    expect(fight('edge').dealt).toBe(Math.round(24 * 1.1));
    expect([fight('riposte').dealt, fight('riposte', true).dealt]).toEqual([24, 30]);
    expect([fight(null).healed, fight('leech').healed]).toEqual([0, 3]);
    expect(fight('plate').took).toBe(Math.round(fight(null).took * 0.92));
  });
});

describe('traps', () => {
  const spikes = d.traps.find((t) => t.kind === 'spikes')!;
  const blade = d.traps.find((t) => t.kind === 'blade')!;

  it('of spikes give warning, then rise, and hurt once each time', () => {
    const phases: string[] = [];
    for (let t = 0; t < spikes.period; t += 1 / 60) {
      const { state } = spikesAt(spikes, t);
      if (phases.at(-1) !== state) phases.push(state);
    }
    expect(phases).toEqual(expect.arrayContaining(['down', 'warn', 'up']));
    const { sim, p } = empty();
    Object.assign(p, { x: spikes.x0 + 1, y: spikes.y0 + 1 });
    const events = run(sim, spikes.period * 2);
    expect(events.filter((e) => e.type === 'hit')).toHaveLength(2);
    expect(p.hp).toBe(p.maxHp - 40);
  });

  it('of blades swing the whole width of the passage, and can be rolled under', () => {
    const xs = Array.from({ length: 200 }, (_, i) => bladeAt(blade, i * 0.02).x);
    expect(Math.min(...xs)).toBeCloseTo(blade.x0, 1);
    expect(Math.max(...xs)).toBeCloseTo(blade.x1, 1);
    const cross = (dodge: boolean) => {
      let hits = 0;
      for (let wait = 0; wait < 26; wait++) {
        const { sim, p } = empty();
        run(sim, wait * 0.1);
        Object.assign(p, { x: (blade.x0 + blade.x1) / 2, y: blade.y0 + 1.3 });
        hits += run(sim, 0.9, (t) => ({ moveY: -1, dodge: dodge && t < 3 })).filter((e) => e.type === 'hit').length;
      }
      return hits;
    };
    expect(cross(false)).toBeGreaterThan(4);
    expect(cross(true)).toBeLessThan(cross(false) / 2);
  });

  it('hurt foes as well', () => {
    const sim = new Simulation(d, 1);
    sim.addPlayer('p1');
    const foe = sim.state.enemies.find((e) => e.type === 'armored')!;
    sim.state.enemies = [foe];
    Object.assign(foe, { x: spikes.x0 + 1, y: spikes.y0 + 1, homeX: spikes.x0 + 1, homeY: spikes.y0 + 1 });
    run(sim, spikes.period);
    expect(foe.hp).toBeLessThan(foe.maxHp);
  });
});

describe('water', () => {
  it('slows a wader but not the drowned', () => {
    const pace = (y: number) => {
      const { sim, p } = empty();
      Object.assign(p, { x: 24.5, y });
      const from = p.y;
      run(sim, 0.4, () => ({ moveY: 1 }));
      return p.y - from;
    };
    expect(tileAt(d, 24, 40)).toBe(Tile.Water);
    expect(pace(40)).toBeLessThan(pace(36.8) * 0.85);
    expect(ENEMIES.sailor.seaborn && ENEMIES.dutchman.seaborn).toBe(true);
  });

  it('hides sailors, who cannot be hurt until they come up for you', () => {
    const sim = new Simulation(d, 1);
    const p = sim.addPlayer('p1');
    const foe = sim.state.enemies.find((e) => e.type === 'sailor' && e.roomId === room('Bilge').id)!;
    expect(foe.action).toBe('sunk');
    expect(untouchable(foe)).toBe(true);
    sim.state.enemies = sim.state.enemies.filter((e) => e.roomId === foe.roomId);
    run(sim, 1);
    expect(foe.action, 'he waits').toBe('sunk');
    Object.assign(p, { x: foe.x + 2, y: foe.y });
    expect(kinds(run(sim, 0.1))).toContain('rise');
    run(sim, RISE_TIME);
    expect(['idle', 'move', 'attack']).toContain(foe.action);
  });
});

describe('the secret room', () => {
  const crack = d.barriers.find((b) => b.kind === 'cracked')!;
  const stand = { x: (crack.x0 + crack.x1 + 1) / 2, y: crack.y1 + 2 };

  it('is not to be seen on the map as first drawn, nor reached', () => {
    const hoard = room('Hoard');
    expect(d.secretRooms).toEqual([hoard.id]);
    expect(inSecret(d, 49, 10)).toBe(true);
    expect(inSecret(d, stand.x, stand.y)).toBe(false);
    expect(d.veiled![10 * d.width + 49]).not.toBe(tileAt(d, 49, 10));
    const { sim } = empty();
    const map = new CollisionMap(d);
    updateOpenings(sim.state, map);
    expect(new Nav(map).waypoint(stand.x, stand.y, 49.5, 11)).toBeNull();
  });

  it('opens to a heavy blow, while a light one only knocks', () => {
    const strikeWall = (held: number) => {
      const { sim, p } = empty();
      Object.assign(p, stand);
      return { events: kinds(run(sim, 2, (t) => ({ aim: -Math.PI / 2, attack: t < held * 60 }))), sim };
    };
    const light = strikeWall(0.05).events;
    expect(light).toContain('wallHit');
    expect(light).not.toContain('barrierOpened');
    const heavy = strikeWall(0.9);
    expect(heavy.events).toContain('barrierOpened');
    expect(new Nav(heavy.sim.map).waypoint(stand.x, stand.y, 49.5, 11)).not.toBeNull();
  });
});

describe('the Dutchman', () => {
  /** Alone with him in his hall, with his next move decided. */
  const face = (move: number, distance: number, input: (foe: EnemyState) => Partial<PlayerInput> = () => ({}), seconds = 3) => {
    const sim = new Simulation(d, 5);
    const p = sim.addPlayer('p1');
    const foe = sim.state.enemies.find((e) => e.type === 'dutchman')!;
    sim.state.enemies = [foe];
    Object.assign(foe, { x: 31, y: 7.5, facing: Math.PI / 2, action: 'attack', actionTime: 0, move, targetId: p.id, cooldown: 99 });
    Object.assign(p, { x: 31, y: 7.5 + distance });
    const events: SimEvent[] = [];
    for (let t = 0; t < seconds * 60 && (foe.action === 'attack' || t < 2); t++) events.push(...sim.step({ p1: { ...still(-Math.PI / 2), ...input(foe) } }));
    return { sim, p, foe, kinds: kinds(events), events };
  };
  const windup = (foe: EnemyState) => ENEMIES.dutchman.moves![foe.move].windup - foe.actionTime;

  it('has a cutlass that can be parried', () => {
    const { p, kinds, foe } = face(CUT, 1.6, (f) => ({ block: windup(f) < 0.1 }), 1);
    expect(kinds).toContain('parry');
    expect([p.hp, foe.action]).toEqual([p.maxHp, 'stagger']);
  });

  it('whirls an anchor that cannot be parried, and is safe up against him', () => {
    const at = (gap: number) => face(WHIRL, gap, (f) => ({ block: windup(f) < 0.1 }), 3);
    const caught = at(2.75);
    expect(caught.kinds).not.toContain('parry');
    expect(caught.p.hp).toBeLessThan(caught.p.maxHp);
    expect(at(6).p.hp).toBe(120);
    const def = ENEMIES.dutchman.moves![WHIRL];
    const foe = caught.foe;
    const out = [0.3, 0.5, 0.7].map((k) => {
      const a = anchorAt(foe, def, def.windup + def.active * k)!;
      return Math.hypot(a.x - foe.x, a.y - foe.y);
    });
    for (const r of out) expect(r).toBeCloseTo(def.ahead!, 3);
  });

  it('throws it, and drags you in, unless you step off the line', () => {
    const hit = face(THROW, 5, () => ({}), 2);
    expect(hit.p.hp).toBeLessThan(hit.p.maxHp);
    expect(hit.p.y, 'dragged towards him').toBeLessThan(12.4);
    expect(face(THROW, 5, (f) => ({ moveX: windup(f) < 0.3 ? 1 : 0, dodge: windup(f) < 0.1 }), 2).p.hp).toBe(120);
  });

  it('calls his drowned crew and his guns at half health, once', () => {
    const sim = new Simulation(d, 5);
    const p = sim.addPlayer('p1');
    Object.assign(p, { x: 31, y: 12 });
    const foe = sim.state.enemies.find((e) => e.type === 'dutchman')!;
    const crew = sim.state.enemies.filter((e) => e.roomId === foe.roomId && e.type === 'sailor');
    const hold = (seconds: number) => {
      const events: SimEvent[] = [];
      for (let t = 0; t < seconds * 60; t++) {
        p.hp = p.maxHp;
        events.push(...sim.step({ p1: still() }));
      }
      return events;
    };
    hold(3);
    expect(crew.map((e) => e.action)).toEqual(['sunk', 'sunk']);
    foe.hp = foe.maxHp / 2 - 1;
    const events = hold(14);
    expect(events.filter((e) => e.type === 'enraged')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'broadside').length).toBeGreaterThanOrEqual(1);
    expect(events.filter((e) => e.type === 'rise')).toHaveLength(2);
    expect(events.some((e) => e.type === 'slam')).toBe(true);
  });

  it('goes into the fog, where nothing can hurt him, and comes out near you', () => {
    const { sim, p, foe } = face(CUT, 6, () => ({}), 0.05);
    Object.assign(foe, { action: 'vanish', actionTime: 0 });
    expect(untouchable(foe)).toBe(true);
    const events: SimEvent[] = [];
    for (let t = 0; t < 120 && !events.some((e) => e.type === 'appear'); t++) events.push(...sim.step({ p1: still() }));
    expect(kinds(events)).toContain('appear');
    expect(Math.hypot(foe.x - p.x, foe.y - p.y)).toBeLessThan(2.3);
  });

  it('opens the way down when he falls, and stepping into it wins', () => {
    const sim = new Simulation(d, 5);
    const p = sim.addPlayer('p1');
    const { x, y } = d.exit!;
    const foe = sim.state.enemies.find((e) => e.type === 'dutchman')!;
    sim.state.enemies = [foe];
    Object.assign(p, { x, y: y + 4 });
    run(sim, 0.1);
    expect(sim.state.exitOpen).toBe(false);
    Object.assign(foe, { hp: 0, action: 'dead', actionTime: 0 });
    expect(kinds(run(sim, 0.1))).toContain('exitOpened');
    expect(sim.state.phase).toBe('playing');
    Object.assign(p, { x, y });
    expect(kinds(run(sim, 0.1))).toContain('victory');
  });
});

describe('scrolls and notes', () => {
  it('lie one to a room and one by the locked door, within reach, on dry floor, each in one place only', () => {
    const map = new CollisionMap(d);
    expect(new Set(d.notes.map((n) => n.id)).size).toBe(Object.keys(NOTES).length);
    for (const n of d.notes) {
      expect(map.isFree(n.x, n.y, 0.34), `${n.id} can be stood on`).toBe(true);
      expect(map.inWater(n.x, n.y), `${n.id} is dry`).toBe(false);
      for (const c of d.chestSpots) expect(Math.hypot(c.x - n.x, c.y - n.y), `${n.id} is clear of the chests`).toBeGreaterThan(2);
      for (const t of d.traps) expect(n.x > t.x0 - 0.5 && n.x < t.x1 + 1.5 && n.y > t.y0 - 0.5 && n.y < t.y1 + 1.5, `${n.id} is clear of the traps`).toBe(false);
    }
    const holding = d.rooms.filter((r) => d.notes.some((n) => n.x >= r.x0 && n.x <= r.x1 + 1 && n.y >= r.y0 && n.y <= r.y1 + 1));
    expect(d.rooms.filter((r) => !holding.includes(r)).map((r) => r.name)).toEqual(["The Captain's Hall"]);
  });

  it('can be read again and again but are found once, even with foes about', () => {
    const sim = new Simulation(d, 1);
    const p = sim.addPlayer('p1');
    p.hp = p.maxHp = 1e6;
    const at = d.notes.find((n) => n.id === 'cook')!;
    Object.assign(p, { x: at.x, y: at.y + 0.5 });
    expect(press(sim, { use: true }).find((e) => e.type === 'note')).toMatchObject({ id: 'cook', fresh: true });
    Object.assign(p, { x: at.x, y: at.y + 0.5 });
    expect(press(sim, { use: true }).find((e) => e.type === 'note')).toMatchObject({ id: 'cook', fresh: false });
    expect(sim.state.read).toEqual(['cook']);
  });

  it('do not stop a chest or the door from being opened', () => {
    const { sim, p } = empty();
    for (const spot of sim.state.chests) expect(inReach(sim.state, d, { ...p, x: spot.x, y: spot.y + 0.9 })).toHaveProperty('chest');
    const gate = d.barriers.find((b) => b.kind === 'gate')!;
    for (let x = gate.x0 + 0.4; x < gate.x1 + 1; x += 0.4) expect(inReach(sim.state, d, { ...p, x, y: gate.y1 + 1.5 })).toHaveProperty('gate');
    expect(p.offer).toBeNull();
  });
});
