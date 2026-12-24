/**
 * The authoritative game. It knows nothing about Phaser, the keyboard or the
 * network: give it everyone's input once per tick and it moves the world on.
 * A multiplayer server would run exactly this.
 */
import { slideFromKnockback } from './actor';
import { inRoom, updateEnemy, type AiContext } from './ai';
import { CollisionMap } from './collision';
import { attackOf, attackPhase, inSwing, strike } from './combat';
import { CLASSES } from './data/classes';
import { ENEMIES } from './data/enemies';
import type { Dungeon } from './dungeon/types';
import { cleanInput } from './input';
import { Nav } from './nav';
import { updatePlayer } from './player';
import type { ClassId, Entity, PlayerId, PlayerInput, PlayerState, SimEvent, WorldState } from './types';

export const TICK_RATE = 60;
export const TICK = 1 / TICK_RATE;

/** Health restored to the living, and to the fallen, when a room is cleared. */
const CLEAR_HEAL = 0.35;
const REVIVE_HEALTH = 0.4;

export class Simulation {
  readonly map: CollisionMap;
  private readonly nav: Nav;
  state: WorldState;

  constructor(
    readonly dungeon: Dungeon,
    seed = 1,
  ) {
    this.map = new CollisionMap(dungeon);
    this.nav = new Nav(this.map);
    this.state = {
      tick: 0,
      rng: seed | 0,
      nextId: 1,
      phase: 'playing',
      players: [],
      enemies: [],
      rooms: dungeon.rooms.map((r) => ({ id: r.id, entered: false, cleared: false })),
    };
    for (const spawn of dungeon.enemySpawns) {
      const def = ENEMIES[spawn.type];
      this.state.enemies.push({
        ...this.body(spawn.x, spawn.y, def.radius, def.maxHp, spawn.facing),
        kind: 'enemy',
        type: spawn.type,
        roomId: spawn.roomId,
        homeX: spawn.x,
        homeY: spawn.y,
        mode: 'idle',
        targetId: null,
        think: 0,
        cooldown: 0,
        strafe: 1,
        poise: 0,
        unseen: 0,
      });
    }
  }

  private body(x: number, y: number, radius: number, hp: number, facing: number) {
    return {
      id: this.state.nextId++,
      x,
      y,
      radius,
      facing,
      hp,
      maxHp: hp,
      action: 'idle' as const,
      actionTime: 0,
      staggerFor: 0,
      kx: 0,
      ky: 0,
      walked: 0,
      moving: false,
      struck: [] as number[],
    };
  }

  addPlayer(playerId: PlayerId, classId: ClassId = 'knight'): PlayerState {
    if (this.state.players.some((p) => p.playerId === playerId)) throw new Error(`Player ${playerId} already joined`);
    const cls = CLASSES[classId];
    const spawns = this.dungeon.playerSpawns;
    const at = spawns[this.state.players.length % spawns.length];
    const player: PlayerState = {
      ...this.body(at.x, at.y, cls.radius, cls.maxHp, -Math.PI / 2),
      kind: 'player',
      playerId,
      classId,
      stamina: cls.maxStamina,
      maxStamina: cls.maxStamina,
      staminaDelay: 0,
      combo: 0,
      attackQueued: false,
    };
    this.state.players.push(player);
    return player;
  }

  removePlayer(playerId: PlayerId): void {
    this.state.players = this.state.players.filter((p) => p.playerId !== playerId);
  }

  entity(id: number): Entity | undefined {
    return this.state.players.find((p) => p.id === id) ?? this.state.enemies.find((e) => e.id === id);
  }

  snapshot(): WorldState {
    return structuredClone(this.state);
  }

  restore(state: WorldState): void {
    this.state = structuredClone(state);
  }

  /** Advances one tick. Players without an input stand still. */
  step(inputs: Readonly<Record<PlayerId, PlayerInput>>, dt = TICK): SimEvent[] {
    const events: SimEvent[] = [];
    const s = this.state;
    s.tick++;

    for (const p of s.players) {
      const raw = Object.hasOwn(inputs, p.playerId) ? inputs[p.playerId] : null;
      updatePlayer(p, cleanInput(raw, p.facing), this.map, dt, events);
    }

    const ai: AiContext = { state: s, map: this.map, nav: this.nav, events, dt };
    for (const e of s.enemies) updateEnemy(e, ai);

    const everyone: Entity[] = [...s.players, ...s.enemies];
    const living = everyone.filter((a) => a.action !== 'dead');
    for (const a of everyone) slideFromKnockback(a, this.map, dt);
    this.separate(living);
    this.resolveSwings(living, events);
    this.updateRooms(events);
    return events;
  }

  /** Bodies do not stand inside one another. Heavier ones give way less. */
  private separate(living: Entity[]): void {
    const mass = (a: Entity) => (a.kind === 'player' ? 2 : a.radius > 0.38 ? 4 : 1);
    for (let i = 0; i < living.length; i++) {
      const a = living[i];
      for (let j = i + 1; j < living.length; j++) {
        const b = living[j];
        const min = a.radius + b.radius;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
        const d = Math.hypot(dx, dy);
        if (d >= min) continue;
        const nx = d > 1e-6 ? dx / d : 1;
        const ny = d > 1e-6 ? dy / d : 0;
        const overlap = min - d;
        const share = mass(b) / (mass(a) + mass(b));
        this.map.move(a, -nx * overlap * share, -ny * overlap * share);
        this.map.move(b, nx * overlap * (1 - share), ny * overlap * (1 - share));
      }
    }
  }

  private resolveSwings(living: Entity[], events: SimEvent[]): void {
    for (const a of living) {
      if (a.action !== 'attack') continue;
      const def = attackOf(a);
      if (attackPhase(def, a.actionTime).phase !== 'active') continue;
      for (const b of living) {
        if (b.kind === a.kind || b.action === 'dead' || a.struck.includes(b.id)) continue;
        if (!inSwing(a, b, def) || !this.map.lineOfSight(a.x, a.y, b.x, b.y)) continue;
        a.struck.push(b.id);
        strike(a, b, events);
      }
    }
  }

  private updateRooms(events: SimEvent[]): void {
    const s = this.state;
    for (const room of s.rooms) {
      const rect = this.dungeon.rooms[room.id];
      if (!room.entered && s.players.some((p) => p.action !== 'dead' && inRoom(rect, p.x, p.y, 0.3))) {
        room.entered = true;
        events.push({ type: 'roomEntered', roomId: room.id });
      }
      if (room.cleared || !room.entered) continue;
      const foes = s.enemies.filter((e) => e.roomId === room.id);
      if (foes.length === 0 || foes.some((e) => e.action !== 'dead')) continue;
      room.cleared = true;
      events.push({ type: 'roomCleared', roomId: room.id });
      this.rally();
    }

    if (s.phase !== 'playing') return;
    if (s.players.length > 0 && s.players.every((p) => p.action === 'dead')) {
      s.phase = 'defeat';
      events.push({ type: 'defeat' });
    } else if (s.enemies.length > 0 && s.enemies.every((e) => e.action === 'dead')) {
      s.phase = 'victory';
      events.push({ type: 'victory' });
    }
  }

  private rally(): void {
    if (this.state.players.every((p) => p.action === 'dead')) return;
    for (const p of this.state.players) {
      if (p.action === 'dead') {
        p.action = 'idle';
        p.actionTime = 0;
        p.hp = Math.round(p.maxHp * REVIVE_HEALTH);
      } else {
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * CLEAR_HEAL));
      }
      p.stamina = p.maxStamina;
    }
  }
}
