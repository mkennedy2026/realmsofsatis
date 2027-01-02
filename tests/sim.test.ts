import { describe, expect, it } from 'vitest';
import { CollisionMap } from '../src/sim/collision';
import { strike } from '../src/sim/combat';
import { DungeonBuilder } from '../src/sim/dungeon/builder';
import type { DifficultyId } from '../src/sim/data/difficulty';
import { CHARGE, ENEMIES, SLAM, SWEEP } from '../src/sim/data/enemies';
import { buildKeep } from './keep';
import { regionsOf } from '../src/sim/dungeon/regions';
import { isFloorTile, type Dungeon } from '../src/sim/dungeon/types';
import { Nav } from '../src/sim/nav';
import { NO_INPUT, type EnemyState, type EnemyTypeId, type PlayerInput, type SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { makeBot } from './bot';
import { overlapsWall } from './invariants';

const still = (aim = 0): PlayerInput => ({ ...NO_INPUT, aim });

/** A plain square room with one player in the middle and, optionally, one enemy. */
function arena(enemy?: { type: EnemyTypeId; x: number; y: number; facing?: number }): Dungeon {
  const b = new DungeonBuilder(20, 20);
  const room = b.room('arena', 3, 3, 16, 16);
  b.playerSpawn(10, 10);
  if (enemy) b.enemy(enemy.type, enemy.x, enemy.y, room, enemy.facing ?? Math.PI);
  return b.build();
}

function run(sim: Simulation, seconds: number, input: () => PlayerInput): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) events.push(...sim.step({ p1: input() }));
  return events;
}

/** The buttons in `input` pressed for 50 ms, then let go. */
function tap(input: PlayerInput): () => PlayerInput {
  let ticks = 0;
  return () => (ticks++ < 3 ? input : still(input.aim));
}

describe('Dutches Dungeon', () => {
  const d = buildKeep();
  const map = new CollisionMap(d); // every door open
  const nav = new Nav(map);
  const start = d.playerSpawns[0];

  it('starts players and enemies on free ground', () => {
    for (const s of d.playerSpawns) expect(map.isFree(s.x, s.y, 0.34), `player at ${s.x},${s.y}`).toBe(true);
    for (const e of d.enemySpawns) expect(map.isFree(e.x, e.y, 0.42), `${e.type} at ${e.x},${e.y}`).toBe(true);
  });

  it('can be walked from the road to every enemy and room', () => {
    for (const e of d.enemySpawns) {
      expect(nav.waypoint(start.x, start.y, e.x, e.y), `no way to ${e.type} at ${e.x},${e.y}`).not.toBeNull();
    }
    expect(d.rooms.length).toBeGreaterThanOrEqual(8);
  });

  it('divides into rooms and passages the map can reveal one by one', () => {
    const { of, count } = regionsOf(d);
    const at = (x: number, y: number) => of[y * d.width + x];
    for (const r of d.rooms) expect(at(Math.floor((r.x0 + r.x1) / 2), Math.floor((r.y0 + r.y1) / 2)), r.name).toBe(r.id);
    expect(at(21, 53), 'a nook off the road is part of the road').toBe(0);
    const passages = new Set([at(30, 47), at(20, 40), at(40, 40), at(30, 32), at(21, 25), at(11, 32), at(39, 25), at(49, 31), at(30, 18), at(51, 16)]);
    expect(passages.size, 'ten separate passages').toBe(10);
    expect(Math.min(...passages)).toBeGreaterThanOrEqual(d.rooms.length);
    expect(count).toBe(d.rooms.length + 10);
    for (let i = 0; i < of.length; i++) expect(of[i] >= 0).toBe(isFloorTile(d.tiles[i]));
  });

  it('has a torch or fire lighting every room', () => {
    for (const r of d.rooms) {
      const lit = d.lights.some((l) => l.x >= r.x0 - 1 && l.x <= r.x1 + 2 && l.y >= r.y0 - 1 && l.y <= r.y1 + 2);
      expect(lit, r.name).toBe(true);
    }
  });
});

describe('walls', () => {
  it('stop a player who keeps pushing into them, in every direction', () => {
    for (let k = 0; k < 8; k++) {
      const sim = new Simulation(arena());
      const p = sim.addPlayer('p1');
      const a = (k * Math.PI) / 4;
      run(sim, 6, () => ({ ...still(a), moveX: Math.cos(a), moveY: Math.sin(a) }));
      expect(overlapsWall(sim.dungeon, p.x, p.y, p.radius), `direction ${k}`).toBe(false);
    }
  });

  it('are never entered by anyone during a long, chaotic fight', () => {
    const sim = new Simulation(buildKeep(), 7);
    const p = sim.addPlayer('p1');
    const bot = makeBot(sim, 'p1');
    let seed = 3;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let drift = { moveX: 0, moveY: 0 };
    for (let tick = 0; tick < 60 * 90; tick++) {
      p.hp = p.maxHp; // keep the bot alive so the whole map gets busy
      if (tick % 45 === 0) drift = { moveX: random() * 2 - 1, moveY: random() * 2 - 1 };
      const input = tick % 300 < 200 ? bot() : { ...bot(), ...drift };
      sim.step({ p1: input });
      for (const a of [...sim.state.players, ...sim.state.enemies]) {
        if (a.action !== 'dead') expect(overlapsWall(sim.dungeon, a.x, a.y, a.radius), `${a.kind} at ${a.x.toFixed(3)},${a.y.toFixed(3)} tick ${tick}`).toBe(false);
      }
    }
  }, 30000);
});

describe('fighting', () => {
  it('the sword hits what is in front of the knight, not behind', () => {
    for (const [aim, hurt] of [
      [0, true],
      [Math.PI, false],
    ] as const) {
      const sim = new Simulation(arena({ type: 'armored', x: 11.2, y: 10 }));
      sim.addPlayer('p1');
      sim.state.enemies[0].cooldown = 99;
      run(sim, 0.5, tap({ ...still(aim), attack: true }));
      const e = sim.state.enemies[0];
      expect(e.hp < e.maxHp).toBe(hurt);
    }
  });

  it('one swing damages an enemy only once', () => {
    const sim = new Simulation(arena({ type: 'armored', x: 11.2, y: 10 }));
    sim.addPlayer('p1');
    sim.state.enemies[0].cooldown = 99;
    let first = true;
    const events = run(sim, 0.45, () => {
      const input = { ...still(0), attack: first };
      first = false;
      return input;
    });
    expect(events.filter((e) => e.type === 'hit')).toHaveLength(1);
  });

  it('a skeleton left alone kills a knight who does nothing', () => {
    const sim = new Simulation(arena({ type: 'skeleton', x: 14, y: 10 }));
    sim.addPlayer('p1');
    const events = run(sim, 40, () => still(0));
    expect(events.some((e) => e.type === 'alert')).toBe(true);
    expect(events.some((e) => e.type === 'death')).toBe(true);
    expect(sim.state.phase).toBe('defeat');
  });

  it('a raised shield stops blows from the front, but not from behind', () => {
    for (const [aim, protectedByShield] of [
      [0, true],
      [Math.PI, false],
    ] as const) {
      const sim = new Simulation(arena({ type: 'skeleton', x: 11.1, y: 10 }));
      const p = sim.addPlayer('p1');
      const events = run(sim, 3, () => ({ ...still(aim), block: true }));
      expect(events.some((e) => e.type === 'block')).toBe(protectedByShield);
      expect(p.hp === p.maxHp).toBe(protectedByShield);
    }
  });

  describe('parry', () => {
    /** Raises the shield `lead` seconds before the first blow would land, and reports what came of it. */
    const attempt = (type: EnemyTypeId, lead: number, how: { hold?: number; mash?: boolean; aim?: number } = {}) => {
      const sim = new Simulation(arena({ type, x: 11.15, y: 10 }));
      const p = sim.addPlayer('p1');
      const foe = sim.state.enemies[0];
      const def = ENEMIES[type].attack;
      const events: SimEvent[] = [];
      let raised = -1;
      for (let t = 0; t < 60 * 6 && !events.some((e) => e.type === 'hit' || e.type === 'block' || e.type === 'parry'); t++) {
        const due = foe.action === 'attack' && def.windup - foe.actionTime <= lead;
        if (due && raised < 0) raised = t;
        const block = how.mash ? t % 8 < 4 : raised >= 0 && t - raised < (how.hold ?? 1) * 60;
        events.push(...sim.step({ p1: { ...still(how.aim ?? 0), block } }));
      }
      return { p, foe, kinds: events.map((e) => e.type) };
    };

    it('costs nothing and staggers the attacker when the shield comes up in time', () => {
      for (const type of ['skeleton', 'bandit', 'armored'] as const) {
        const { p, foe, kinds } = attempt(type, 0.09);
        expect(kinds, type).toContain('parry');
        expect(p.stamina, type).toBe(p.maxStamina);
        expect(p.hp, type).toBe(p.maxHp);
        expect(foe.action, type).toBe('stagger');
        expect(foe.staggerFor, type).toBeGreaterThan(1);
      }
    });

    it('is only an ordinary block when the shield comes up early', () => {
      const { p, foe, kinds } = attempt('skeleton', 0.4);
      expect(kinds).toContain('block');
      expect(kinds).not.toContain('parry');
      expect(p.stamina).toBeLessThan(p.maxStamina);
      expect(foe.action).not.toBe('stagger');
    });

    it('asks for better timing against a greatsword', () => {
      expect(attempt('skeleton', 0.18).kinds).toContain('parry');
      expect(attempt('armored', 0.18).kinds).not.toContain('parry');
      expect(attempt('armored', 0.1).kinds).toContain('parry');
    });

    it('works with a quick tap, but not by mashing, and not with your back turned', () => {
      expect(attempt('skeleton', 0.12, { hold: 0.03 }).kinds).toContain('parry');
      expect(attempt('skeleton', 0, { mash: true }).kinds).not.toContain('parry');
      expect(attempt('skeleton', 0.09, { aim: Math.PI }).kinds).not.toContain('parry');
    });

    it('leaves an armoured foe open to full damage', () => {
      const { p, foe } = attempt('armored', 0.09);
      const before = foe.hp;
      strike(p, foe, []);
      expect(before - foe.hp).toBe(24);
    });
  });

  describe('heavy blow', () => {
    const swing = (holdFor: number, type: EnemyTypeId = 'armored', stamina = 100) => {
      const sim = new Simulation(arena({ type, x: 11.3, y: 10 }));
      const p = sim.addPlayer('p1');
      const foe = sim.state.enemies[0];
      foe.cooldown = 99;
      foe.targetId = p.id; // already facing us
      p.stamina = stamina;
      let t = 0;
      const events = run(sim, 2, () => {
        if (foe.hp === foe.maxHp) Object.assign(foe, { x: 11.3, y: 10, facing: Math.PI }); // stand still for it
        return { ...still(0), attack: t++ < holdFor * 60 };
      });
      return { p, foe, events, dealt: foe.maxHp - foe.hp, kinds: events.map((e) => e.type) };
    };

    it('needs the button held; a tap is the usual quick cut', () => {
      expect(swing(0.08, 'bandit').dealt).toBe(24);
      const held = swing(0.9, 'bandit');
      expect(held.dealt).toBe(60);
      expect(held.kinds.filter((k) => k === 'charged')).toHaveLength(1);
      expect(held.kinds.filter((k) => k === 'hit')).toHaveLength(1);
    });

    it('let go early, it lands as an ordinary cut', () => {
      const early = swing(0.45, 'bandit');
      expect(early.dealt).toBe(24);
      expect(early.kinds).not.toContain('charged');
    });

    it('goes through the front of a harness and staggers its wearer, where a cut does neither', () => {
      const cut = swing(0.05);
      const heavy = swing(0.9);
      expect(cut.dealt).toBe(Math.round(24 * 0.65));
      expect(heavy.dealt).toBe(60);
      const hit = heavy.events.find((e) => e.type === 'hit');
      expect(hit).toMatchObject({ armored: false });
      const sim = new Simulation(arena({ type: 'armored', x: 11.2, y: 10 }));
      const p = sim.addPlayer('p1');
      p.heavy = true;
      strike(p, sim.state.enemies[0], []);
      expect(sim.state.enemies[0].action).toBe('stagger');
    });

    it('falls back to a cut when you are too tired, and can be called off with the shield', () => {
      expect(swing(0.9, 'bandit', 20).dealt).toBe(24);
      const sim = new Simulation(arena());
      const p = sim.addPlayer('p1');
      run(sim, 0.5, () => ({ ...still(0), attack: true }));
      expect(p.action).toBe('charge');
      run(sim, 0.05, () => ({ ...still(0), attack: true, block: true }));
      run(sim, 0.05, () => ({ ...still(0), block: true }));
      expect(p.action).toBe('block');
    });
  });

  describe('dodge roll', () => {
    it('carries you a few metres the way you are heading, once per press', () => {
      const sim = new Simulation(arena());
      const p = sim.addPlayer('p1');
      const events = run(sim, 1.5, () => ({ ...still(0), dodge: true, moveY: 1 }));
      expect(events.filter((e) => e.type === 'roll')).toHaveLength(1);
      const quick = new Simulation(arena());
      const q = quick.addPlayer('p1');
      run(quick, 0.5, () => ({ ...still(0), dodge: true }));
      expect(q.x - 10).toBeGreaterThan(2);
      expect(q.x - 10).toBeLessThan(3.6);
      expect(p.y).toBeGreaterThan(10);
      expect(p.stamina).toBeLessThanOrEqual(p.maxStamina);
    });

    it('lets a blow pass over in the middle of it, but not once it is over', () => {
      const attempt = (into: number) => {
        const sim = new Simulation(arena({ type: 'armored', x: 11.2, y: 10 }));
        const p = sim.addPlayer('p1');
        const foe = sim.state.enemies[0];
        // The roll is held in place so that only its timing is on trial.
        Object.assign(p, { action: 'roll', actionTime: into, rollDir: Math.PI });
        Object.assign(foe, { action: 'attack', actionTime: ENEMIES.armored.attack.windup, facing: Math.PI, targetId: p.id });
        sim.step({ p1: still(0) }, 1e-4);
        return p.hp === p.maxHp;
      };
      expect(attempt(0.2)).toBe(true);
      expect(attempt(0.45)).toBe(false);
    });

    it('costs stamina and is refused when there is none', () => {
      const sim = new Simulation(arena());
      const p = sim.addPlayer('p1');
      run(sim, 0.1, () => ({ ...still(0), dodge: true }));
      expect(p.stamina).toBe(p.maxStamina - 26);
      const tired = new Simulation(arena());
      const t = tired.addPlayer('p1');
      t.stamina = 3;
      t.staminaDelay = 5;
      expect(run(tired, 0.3, () => ({ ...still(0), dodge: true })).some((e) => e.type === 'roll')).toBe(false);
    });

    it('never goes through a wall or leaves you inside a foe', () => {
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8;
        const sim = new Simulation(arena({ type: 'armored', x: 11.2, y: 10 }));
        const p = sim.addPlayer('p1');
        sim.state.enemies[0].cooldown = 99;
        for (let t = 0; t < 60 * 6; t++) {
          p.stamina = p.maxStamina;
          sim.step({ p1: { ...still(a), moveX: Math.cos(a), moveY: Math.sin(a), dodge: t % 40 < 5 } });
          expect(overlapsWall(sim.dungeon, p.x, p.y, p.radius), `heading ${k}`).toBe(false);
        }
        const e = sim.state.enemies[0];
        expect(Math.hypot(p.x - e.x, p.y - e.y)).toBeGreaterThan(p.radius + e.radius - 0.05);
      }
    });

    it('cannot be used to skip the moment a swing lands', () => {
      const sim = new Simulation(arena());
      const p = sim.addPlayer('p1');
      Object.assign(p, { action: 'attack', actionTime: 0.17 });
      sim.step({ p1: { ...still(0), dodge: true } });
      expect(p.action).toBe('attack');
      run(sim, 0.12, () => still(0));
      expect(p.action, 'the early press is remembered').toBe('roll');
    });
  });

  describe('flasks', () => {
    const sip = (sim: Simulation, seconds = 1.2) => run(sim, seconds, () => ({ ...still(0), drink: true }));

    it('heal part of the way through a drink, one per press, three in all', () => {
      const sim = new Simulation(arena());
      const p = sim.addPlayer('p1');
      p.hp = 20;
      sip(sim, 0.6);
      expect([p.hp, p.flasks, p.action], 'nothing yet').toEqual([20, 3, 'drink']);
      sip(sim, 1.5);
      expect([p.hp, p.flasks]).toEqual([74, 2]);
      for (let i = 0; i < 4; i++) {
        p.hp = 20;
        run(sim, 0.1, () => still(0));
        sip(sim);
      }
      expect([p.hp, p.flasks]).toEqual([20, 0]);
    });

    it('are not wasted at full health, and never overfill you', () => {
      const sim = new Simulation(arena());
      const p = sim.addPlayer('p1');
      sip(sim);
      expect(p.flasks).toBe(3);
      p.hp = p.maxHp - 5;
      run(sim, 0.1, () => still(0));
      sip(sim);
      expect([p.hp, p.flasks]).toEqual([p.maxHp, 2]);
    });

    it('are knocked away by a blow, but not lost', () => {
      const sim = new Simulation(arena({ type: 'skeleton', x: 11.1, y: 10 }));
      const p = sim.addPlayer('p1');
      p.hp = 60;
      sip(sim, 0.2);
      strike(sim.state.enemies[0], p, []);
      expect([p.action, p.hp, p.flasks]).toEqual(['idle', 52, 3]);
    });

    it('can be abandoned with a roll', () => {
      const sim = new Simulation(arena());
      const p = sim.addPlayer('p1');
      p.hp = 60;
      sip(sim, 0.3);
      run(sim, 0.05, () => ({ ...still(0), dodge: true }));
      expect([p.action, p.hp, p.flasks]).toEqual(['roll', 60, 3]);
    });
  });

  describe('crossbowman', () => {
    const range = (input: (sim: Simulation) => Partial<PlayerInput>, seconds = 4, prepare?: (sim: Simulation) => void) => {
      const sim = new Simulation(arena({ type: 'crossbow', x: 15.5, y: 10 }), 3);
      const p = sim.addPlayer('p1');
      prepare?.(sim);
      const foe = sim.state.enemies[0];
      const events = run(sim, seconds, () => ({ ...still(Math.atan2(foe.y - p.y, foe.x - p.x)), ...input(sim) }));
      return { sim, p, foe, events, kinds: events.map((e) => e.type) };
    };

    it('shoots someone standing in the open, from a distance', () => {
      const { sim, p, foe, kinds } = range(() => ({}));
      expect(kinds).toContain('shot');
      expect(p.hp).toBeLessThan(p.maxHp);
      expect(Math.hypot(foe.x - p.x, foe.y - p.y)).toBeGreaterThan(3);
      expect(sim.state.bolts.length).toBeLessThanOrEqual(1);
    });

    it('is stopped by a raised shield', () => {
      const { p, kinds } = range(() => ({ block: true }));
      expect(kinds).toContain('block');
      expect(p.hp).toBe(p.maxHp);
    });

    it('is hit by his own bolt when it is parried', () => {
      // Raise the shield when the bolt is a tenth of a second away.
      const { p, foe, events } = range((sim) => {
        const me = sim.state.players[0];
        return { block: sim.state.bolts.some((b) => !b.fromPlayer && Math.hypot(b.x - me.x, b.y - me.y) < 1.6) };
      });
      expect(events.some((e) => e.type === 'parry')).toBe(true);
      expect(p.hp).toBe(p.maxHp);
      expect(events.some((e) => e.type === 'hit' && e.targetId === foe.id && e.damage === 45)).toBe(true);
    });

    it('misses someone who rolls through the bolt', () => {
      const { p, kinds } = range((sim) => {
        const me = sim.state.players[0];
        return { moveY: 0, moveX: 0, dodge: sim.state.bolts.some((b) => Math.hypot(b.x - me.x, b.y - me.y) < 2.2) };
      }, 2.2);
      expect(kinds).toContain('shot');
      expect(kinds).toContain('roll');
      expect(p.hp).toBe(p.maxHp);
    });

    it('cannot shoot through a pillar or a wall, but can over a table', () => {
      const shootOver = (kind: 'pillar' | 'table' | null) => {
        const b = new DungeonBuilder(20, 20);
        b.room('arena', 3, 3, 16, 16);
        b.playerSpawn(6, 10);
        if (kind) b.prop(kind, 10, 10);
        return new CollisionMap(b.build()).clearShot(6, 10, 14, 10);
      };
      expect([shootOver(null), shootOver('table'), shootOver('pillar')]).toEqual([true, true, false]);
      expect(new CollisionMap(buildKeep()).clearShot(31, 40, 12, 36)).toBe(false);
    });

    it('backs away when you close in, and can still be caught', () => {
      const { foe } = range((sim) => {
        const [me] = sim.state.players;
        const [e] = sim.state.enemies;
        const a = Math.atan2(e.y - me.y, e.x - me.x);
        const near = Math.hypot(e.x - me.x, e.y - me.y) < 1.7;
        return { moveX: Math.cos(a), moveY: Math.sin(a), attack: near && sim.state.tick % 34 < 4 };
      }, 14);
      expect(foe.hp).toBe(0);
    });
  });

  describe('the warlord', () => {
    /** A hall with a passage to the south, as he likes it. */
    const hallSim = () => {
      const b = new DungeonBuilder(62, 40);
      const room = b.room('hall', 21, 4, 40, 16);
      b.carve(29, 17, 32, 30);
      b.playerSpawn(31, 25);
      b.enemy('warlord', 31, 7, room, Math.PI / 2);
      return new Simulation(b.build(), 4);
    };
    /** A hall with nothing in it but the two of you, and his next move decided. */
    const face = (move: number, distance: number, input: (sim: Simulation, foe: EnemyState) => Partial<PlayerInput>, seconds = 3) => {
      const b = new DungeonBuilder(26, 26);
      const room = b.room('hall', 3, 3, 22, 22);
      const px = move === CHARGE ? 5.5 : 13; // a wall behind you, for a charge
      b.playerSpawn(px, 13);
      b.enemy('warlord', px + distance, 13, room, Math.PI);
      const sim = new Simulation(b.build(), 5);
      const p = sim.addPlayer('p1');
      const foe = sim.state.enemies[0];
      Object.assign(foe, { action: 'attack', actionTime: 0, move, targetId: p.id, cooldown: 99 });
      const events: SimEvent[] = [];
      for (let t = 0; t < seconds * 60 && foe.move === move; t++) events.push(...sim.step({ p1: { ...still(0), ...input(sim, foe) } }));
      return { sim, p, foe, events, kinds: events.map((e) => e.type) };
    };
    const left = (foe: EnemyState) => (foe.action === 'attack' ? ENEMIES.warlord.moves![foe.move].windup - foe.actionTime : 99);

    it('has a sweep that hurts, and that can be parried', () => {
      expect(face(SWEEP, 2, () => ({})).p.hp).toBe(120 - 24);
      const { p, foe, kinds } = face(SWEEP, 2, (_, f) => ({ block: left(f) < 0.09 }), 0.9);
      expect(kinds).toContain('parry');
      expect([p.hp, foe.action]).toEqual([120, 'stagger']);
    });

    it('has a slam that breaks any guard and cannot be parried, but can be left behind', () => {
      const guarded = face(SLAM, 2, (_, f) => ({ block: left(f) < 0.09 }), 1.6);
      expect(guarded.kinds).toContain('slam');
      expect(guarded.kinds).not.toContain('parry');
      expect(guarded.events.find((e) => e.type === 'block')).toMatchObject({ broken: true });
      expect(guarded.p.hp).toBeLessThan(120);
      expect(face(SLAM, 2, () => ({ moveY: 1 }), 2).p.hp, 'walking out of the circle').toBe(120);
    });

    it('has a charge that runs you down, and stuns him if he meets a wall', () => {
      expect(face(CHARGE, 6, () => ({}), 2.5).p.hp).toBe(120 - 26);
      const { p, foe, kinds } = face(CHARGE, 6, (_, f) => ({ moveY: left(f) < 0.24 ? 1 : 0, dodge: left(f) < 0.1 }), 2.2);
      expect(p.hp, 'stepped aside').toBe(120);
      expect(kinds).toContain('crash');
      expect(foe.action).toBe('stagger');
      expect(foe.staggerFor).toBeGreaterThan(1.5);
    });

    it('flies into a rage once, at half health', () => {
      const sim = hallSim();
      const p = sim.addPlayer('p1');
      const foe = sim.state.enemies.find((e) => e.type === 'warlord')!;
      Object.assign(p, { x: 31, y: 12 });
      const events: SimEvent[] = [];
      for (let t = 0; t < 60 * 20; t++) {
        p.hp = p.maxHp;
        if (t === 300) foe.hp = foe.maxHp / 2 - 1;
        events.push(...sim.step({ p1: still(0) }));
      }
      expect(events.filter((e) => e.type === 'enraged')).toHaveLength(1);
      expect(foe.enraged).toBe(true);
    });

    it('cannot be picked at in safety from the doorway', () => {
      const sim = hallSim();
      const p = sim.addPlayer('p1');
      const foe = sim.state.enemies.find((e) => e.type === 'warlord')!;
      Object.assign(p, { x: 31, y: 15 });
      run(sim, 1, () => still(0)); // he has seen you
      Object.assign(foe, { x: 31, y: 15 });
      let hurt = 0;
      for (let t = 0; t < 60 * 12; t++) {
        Object.assign(p, { x: 31, y: 17.6, kx: 0, ky: 0 });
        if (sim.step({ p1: still(-Math.PI / 2) }).some((e) => e.type === 'hit' && e.targetId === p.id)) hurt++;
        p.hp = p.maxHp;
      }
      expect(hurt).toBeGreaterThan(2);
    });

    it('keeps to his hall, and mends if you run away', () => {
      const sim = hallSim();
      const p = sim.addPlayer('p1');
      const foe = sim.state.enemies.find((e) => e.type === 'warlord')!;
      const hall = sim.dungeon.rooms[foe.roomId];
      Object.assign(p, { x: 31, y: 14 });
      foe.hp = 200;
      for (let t = 0; t < 60 * 25; t++) {
        if (t === 240) Object.assign(p, { x: 31, y: 24 }); // off down the passage
        p.hp = p.maxHp;
        sim.step({ p1: still(0) });
        expect(foe.y).toBeLessThanOrEqual(hall.y1 + 1);
      }
      expect(foe.targetId).toBeNull();
      expect([foe.hp, foe.enraged]).toEqual([foe.maxHp, false]);
      expect(Math.hypot(foe.x - foe.homeX, foe.y - foe.homeY)).toBeLessThan(0.5);
    });
  });

  it('difficulty changes what foes deal and take, your flasks and your parry', () => {
    const at = (level: DifficultyId) => {
      const sim = new Simulation(arena({ type: 'bandit', x: 11.1, y: 10 }), 1, level);
      const p = sim.addPlayer('p1');
      const foe = sim.state.enemies[0];
      strike(foe, p, []);
      Object.assign(p, { action: 'block', parryOpen: true, actionTime: 0.25, facing: 0 });
      const parried = strike(foe, p, []) === 'parried';
      return [p.maxHp - p.hp, foe.maxHp, p.flasks, parried];
    };
    expect(at('page')).toEqual([6, 54, 5, true]);
    expect(at('squire')).toEqual([10, 66, 4, true]);
    expect(at('knight')).toEqual([11, 72, 3, false]);
    expect(at('lord')).toEqual([13, 75, 3, false]);
  });

  it('a heavy blow on a tired knight breaks the guard', () => {
    const sim = new Simulation(arena({ type: 'armored', x: 11.3, y: 10 }));
    const p = sim.addPlayer('p1');
    p.stamina = 5;
    const foe = sim.state.enemies[0];
    p.action = 'block';
    p.facing = 0;
    const events: SimEvent[] = [];
    strike(foe, p, events);
    expect(events.find((e) => e.type === 'block')).toMatchObject({ broken: true });
    expect(p.action).toBe('stagger');
    expect(p.hp).toBeLessThan(p.maxHp);
  });

  it('armour turns part of a frontal blow but none from behind', () => {
    const damage = (facing: number) => {
      const sim = new Simulation(arena({ type: 'armored', x: 11.2, y: 10, facing }));
      const p = sim.addPlayer('p1');
      const foe: EnemyState = sim.state.enemies[0];
      strike(p, foe, []);
      return foe.maxHp - foe.hp;
    };
    expect(damage(Math.PI)).toBeLessThan(damage(0));
  });

  it('clearing an ordinary room mends a quarter of what is missing, and ends the game when nothing is left', () => {
    const sim = new Simulation(arena({ type: 'skeleton', x: 11.1, y: 10 }));
    const p = sim.addPlayer('p1');
    p.hp = 40;
    sim.state.enemies[0].hp = 1;
    sim.state.enemies[0].cooldown = 99;
    const events = run(sim, 0.5, tap({ ...still(0), attack: true }));
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['death', 'roomCleared', 'victory']));
    expect(p.hp).toBe(40 + Math.round((p.maxHp - 40) * 0.25));
  });
});

describe('ready for multiplayer', () => {
  it('runs four players at once', () => {
    const sim = new Simulation(buildKeep(), 5);
    for (const id of ['a', 'b', 'c', 'd']) sim.addPlayer(id);
    for (let i = 0; i < 120; i++) {
      sim.step({ a: { ...still(), moveY: -1 }, b: { ...still(), moveX: 1 }, c: still(), d: { ...still(), moveX: -1 } });
    }
    const [a, b, c, d] = sim.state.players;
    expect(a.y).toBeLessThan(sim.dungeon.playerSpawns[0].y - 3);
    expect(b.x).toBeGreaterThan(sim.dungeon.playerSpawns[1].x + 3);
    expect(c.walked).toBeLessThan(0.5);
    expect(d.x).toBeLessThan(sim.dungeon.playerSpawns[3].x - 3);
  });

  it('gives the same result from the same seed and inputs, even after a save and load', () => {
    const play = (restoreAt: number) => {
      let sim = new Simulation(buildKeep(), 11);
      sim.addPlayer('p1');
      let bot = makeBot(sim, 'p1');
      for (let tick = 0; tick < 60 * 25; tick++) {
        if (tick === restoreAt) {
          const saved = JSON.parse(JSON.stringify(sim.state));
          sim = new Simulation(buildKeep(), 999);
          sim.restore(saved);
          bot = makeBot(sim, 'p1');
        }
        sim.step({ p1: bot() });
      }
      return sim.state;
    };
    expect(play(700)).toEqual(play(-1));
  });
});

describe('balance', () => {
  it('lets a careful player finish the level', { timeout: 30_000 }, () => {
    const results: string[] = [];
    let won = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const sim = new Simulation(buildKeep(), seed);
      const p = sim.addPlayer('p1');
      const bot = makeBot(sim, 'p1');
      let tick = 0;
      while (sim.state.phase === 'playing' && tick < 60 * 420) {
        sim.step({ p1: bot() });
        tick++;
      }
      const left = sim.state.enemies.filter((e) => e.action !== 'dead').length;
      results.push(`seed ${seed}: ${sim.state.phase} after ${(tick / 60).toFixed(0)}s, hp ${p.hp}, foes left ${left}`);
      if (sim.state.phase === 'victory') won++;
    }
    console.log(results.join('\n'));
    expect(won).toBeGreaterThanOrEqual(3);
  });
});
