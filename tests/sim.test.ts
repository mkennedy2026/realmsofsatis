import { describe, expect, it } from 'vitest';
import { CollisionMap } from '../src/sim/collision';
import { strike } from '../src/sim/combat';
import { DungeonBuilder } from '../src/sim/dungeon/builder';
import { buildKeep } from '../src/sim/dungeon/keep';
import { isFloor, type Dungeon } from '../src/sim/dungeon/types';
import { Nav } from '../src/sim/nav';
import type { EnemyState, EnemyTypeId, PlayerInput, SimEvent } from '../src/sim/types';
import { Simulation } from '../src/sim/world';
import { makeBot } from './bot';

const still = (aim = 0): PlayerInput => ({ moveX: 0, moveY: 0, aim, attack: false, block: false });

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

function overlapsWall(d: Dungeon, x: number, y: number, r: number): boolean {
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (isFloor(d, tx, ty)) continue;
      const cx = Math.max(tx, Math.min(x, tx + 1));
      const cy = Math.max(ty, Math.min(y, ty + 1));
      if (Math.hypot(x - cx, y - cy) < r - 1e-3) return true;
    }
  }
  return false;
}

describe('the keep', () => {
  const d = buildKeep();
  const map = new CollisionMap(d);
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
  });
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
      run(sim, 0.5, () => ({ ...still(aim), attack: true }));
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

  it('clearing a room heals the knight and ends the game when nothing is left', () => {
    const sim = new Simulation(arena({ type: 'skeleton', x: 11.1, y: 10 }));
    const p = sim.addPlayer('p1');
    p.hp = 40;
    sim.state.enemies[0].hp = 1;
    sim.state.enemies[0].cooldown = 99;
    const events = run(sim, 0.5, () => ({ ...still(0), attack: true }));
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['death', 'roomCleared', 'victory']));
    expect(p.hp).toBeGreaterThan(40);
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
  it('lets a careful player clear the whole keep', () => {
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
