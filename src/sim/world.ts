/**
 * The authoritative game. It knows nothing about Phaser, the keyboard or the
 * network: give it everyone's input once per tick and it moves the world on.
 * A multiplayer server would run exactly this.
 */
import { setAction, slideFromKnockback, stagger } from './actor';
import { updateEnemy } from './ai';
import { CollisionMap } from './collision';
import { attackOf, attackPhase, hurt, inSwing, skillNow, strike, untouchable } from './combat';
import type { AttackDef } from './data/classes';
import { ENEMIES, RETURNED_BOLT } from './data/enemies';
import { DIFFICULTIES, type DifficultyId } from './data/difficulty';
import type { Dungeon, EnemySpawn } from './dungeon/types';
import { enter, leaveSpoils, mindBag } from './gear';
import { cleanInput } from './input';
import { kitOf, outfit } from './items';
import { distanceTo, explored, flaskHeal, placeChests, strikeSpot, strikeThings, updateOpenings, useThings, type LootContext } from './loot';
import { clamp, dist, type Vec } from './math';
import { Nav } from './nav';
import { updatePlayer } from './player';
import { inRoom, type AiContext } from './senses';
import { runTraps } from './traps';
import type { Action, Bolt, Chest, ClassId, EnemyState, Entity, PlayerId, PlayerInput, PlayerState, RoomState, SimEvent, Slot, WorldState } from './types';

export const TICK_RATE = 60;
export const TICK = 1 / TICK_RATE;

/** Health restored to the living, and to the fallen, when a room is cleared. */
const CLEAR_HEAL = 0.35;
const REVIVE_HEALTH = 0.4;
/** How near an ally must stand to share in a paladin's parry. */
const BESIDE = 3;
/** How far from every one of its doors someone must be before a room locks. */
const CLEAR_OF_BARS = 1.7;
/** What a cannonball does to whoever it lands on. */
const SHELL_DAMAGE = 26;

export class Simulation {
  readonly map: CollisionMap;
  private readonly nav: Nav;
  /** The rooms that can lock. */
  private readonly barred = new Set<number>();
  state: WorldState;

  constructor(
    readonly dungeon: Dungeon,
    seed = 1,
    difficulty: DifficultyId = 'knight',
    level = 1,
  ) {
    this.map = new CollisionMap(dungeon);
    this.nav = new Nav(this.map);
    this.state = {
      tick: 0,
      rng: seed | 0,
      nextId: 1,
      phase: 'playing',
      difficulty,
      players: [],
      enemies: [],
      bolts: [],
      shells: [],
      level,
      layout: dungeon.seed,
      chests: [],
      drops: [],
      fortune: Math.imul(seed | 0, 0x5bd1e995) ^ 0x2f6b1d,
      nextItem: 1,
      opened: [],
      traps: dungeon.traps.map(() => ({ cycle: -1, struck: [] })),
      fragments: 0,
      read: [],
      exitOpen: false,
      rooms: dungeon.rooms.map((r) => ({ id: r.id, entered: false, cleared: false, locked: false, sprung: false })),
    };
    for (const b of dungeon.barriers) if (b.kind === 'bars') this.barred.add(b.roomId!);
    for (const spawn of dungeon.enemySpawns) this.spawnEnemy(spawn);
    this.state.chests = placeChests(dungeon, this.state);
    updateOpenings(this.state, this.map);
  }

  private spawnEnemy(spawn: EnemySpawn): EnemyState {
    const def = ENEMIES[spawn.type];
    const level = DIFFICULTIES[this.state.difficulty];
    const enemy: EnemyState = {
      ...this.body(spawn.x, spawn.y, def.radius, Math.round(def.maxHp * level.health), spawn.facing),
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
      move: 0,
      chain: 0,
      might: level.might,
      guns: 0,
      chill: 0,
      enraged: false,
      trick: 0,
      grudge: 0,
      burst: 0,
      fled: false,
      wave: spawn.wave ?? 0,
      beat: spawn.beat ?? null,
      leg: 0,
    };
    if (enemy.wave) {
      // They come out one after another.
      enemy.action = 'sunk';
      enemy.think = 0.25 + 0.3 * this.state.enemies.filter((e) => e.roomId === spawn.roomId && e.wave === enemy.wave).length;
    }
    if (def.lurks && this.map.inWater(spawn.x, spawn.y)) enemy.action = 'sunk';
    this.state.enemies.push(enemy);
    return enemy;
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
      action: 'idle' as Action,
      actionTime: 0,
      staggerFor: 0,
      kx: 0,
      ky: 0,
      walked: 0,
      moving: false,
      struck: [] as number[],
    };
  }

  /**
   * brought: what they carry in from outside, such as a loadout they chose or, one day,
   * something bought in the lobby. Anything that does not pass muster is left at the door.
   */
  addPlayer(playerId: PlayerId, classId: ClassId = 'knight', brought: Partial<Record<Slot, unknown>> = {}): PlayerState {
    if (this.state.players.some((p) => p.playerId === playerId)) throw new Error(`Player ${playerId} already joined`);
    const { weapon, offhand } = outfit(classId, brought);
    const gear = { weapon: enter(this.state, weapon), offhand: enter(this.state, offhand) };
    const cls = kitOf({ classId, gear });
    const level = DIFFICULTIES[this.state.difficulty];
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
      attackHeld: false,
      attackQueued: false,
      heavy: false,
      mayCharge: false,
      blockHeld: false,
      parryArmed: false,
      parryOpen: false,
      parryEase: level.parry,
      parryRest: 0,
      parried: 0,
      skillRest: 0,
      rollDir: 0,
      flasks: cls.flask.count + level.flasks,
      drunk: false,
      drinkHeld: false,
      useHeld: false,
      gear,
      bag: [],
      orders: [],
      boons: [],
      offer: null,
      dodgeHeld: false,
      dodgeBuffer: 0,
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
    updateOpenings(this.state, this.map);
  }

  /** Advances one tick. Players without an input stand still. */
  step(inputs: Readonly<Record<PlayerId, PlayerInput>>, dt = TICK): SimEvent[] {
    const events: SimEvent[] = [];
    const s = this.state;
    s.tick++;

    const before = new Map(s.players.map((p) => [p.id, { x: p.x, y: p.y }]));
    const loot: LootContext = { state: s, map: this.map, events, wake: (chest) => this.wakeMimic(chest, events) };
    for (const p of s.players) {
      const raw = Object.hasOwn(inputs, p.playerId) ? inputs[p.playerId] : null;
      const input = cleanInput(raw, p.facing);
      const { flask } = kitOf(p);
      const { prayer } = flask;
      const needed = !!prayer && s.players.some((o) => o !== p && o.hp < o.maxHp && dist(o.x, o.y, p.x, p.y) <= prayer.reach);
      const flasks = p.flasks;
      updatePlayer(p, input, this.map, dt, events, needed);
      if (prayer && p.action === 'drink' && p.flasks < flasks) this.pray(p, prayer, events);
      this.loose(p, events);
      useThings(p, input, loot);
      mindBag(p, input, s, events);
    }

    const drift = new Map<number, Vec>();
    for (const p of s.players) drift.set(p.id, { x: (p.x - before.get(p.id)!.x) / dt, y: (p.y - before.get(p.id)!.y) / dt });
    const ai: AiContext = { state: s, map: this.map, nav: this.nav, events, dt, drift };
    for (const e of s.enemies) updateEnemy(e, ai);

    const everyone: Entity[] = [...s.players, ...s.enemies];
    const living = everyone.filter((a) => a.action !== 'dead');
    for (const a of everyone) slideFromKnockback(a, this.map, dt);
    this.separate(living);
    this.resolveSwings(living, events, loot);
    this.resolveSkills(living, events);
    runTraps(s, this.dungeon.traps, living, events);
    this.dropShells(living, dt, events);
    this.flyBolts(living, dt, events, loot);
    for (const ev of [...events]) {
      if (ev.type !== 'death') continue;
      const foe = s.enemies.find((e) => e.id === ev.actorId);
      const { found, all } = explored(s, this.dungeon);
      if (foe) leaveSpoils(s, this.map, foe, events, all > 3 ? found / all : 0);
    }
    this.updateRooms(events);
    return events;
  }

  /** Bodies do not stand inside one another. Heavier ones give way less. */
  private separate(living: Entity[]): void {
    const mass = (a: Entity) => (a.kind === 'player' ? 2 : a.radius > 0.5 ? 9 : a.radius > 0.38 ? 4 : 1);
    for (let i = 0; i < living.length; i++) {
      const a = living[i];
      for (let j = i + 1; j < living.length; j++) {
        const b = living[j];
        const min = a.radius + b.radius;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
        const d = Math.hypot(dx, dy);
        if (d >= min || untouchable(a) || untouchable(b)) continue; // you can roll past someone
        const nx = d > 1e-6 ? dx / d : 1;
        const ny = d > 1e-6 ? dy / d : 0;
        const overlap = min - d;
        const share = mass(b) / (mass(a) + mass(b));
        this.map.move(a, -nx * overlap * share, -ny * overlap * share);
        this.map.move(b, nx * overlap * (1 - share), ny * overlap * (1 - share));
      }
    }
  }

  /** The chest was alive all along. */
  private wakeMimic(chest: Chest, events: SimEvent[]): void {
    const near = this.state.players.filter((p) => p.action !== 'dead').sort((a, b) => dist(a.x, a.y, chest.x, chest.y) - dist(b.x, b.y, chest.x, chest.y))[0];
    const facing = near ? Math.atan2(near.y - chest.y, near.x - chest.x) : Math.PI / 2;
    const mimic = this.spawnEnemy({ type: 'mimic', x: chest.x, y: chest.y, roomId: chest.roomId, facing });
    mimic.targetId = near?.id ?? null;
    mimic.mode = 'chase';
    mimic.cooldown = 0.15;
    events.push({ type: 'mimic', actorId: mimic.id, x: mimic.x, y: mimic.y });
  }

  private dropShells(living: Entity[], dt: number, events: SimEvent[]): void {
    this.state.shells = this.state.shells.filter((shell) => {
      shell.left -= dt;
      if (shell.left > 0) return true;
      events.push({ type: 'slam', actorId: shell.id, x: shell.x, y: shell.y });
      for (const a of living) {
        if (a.action === 'dead' || untouchable(a) || (a.kind === 'enemy' && ENEMIES[a.type].boss)) continue;
        if (dist(a.x, a.y, shell.x, shell.y) - a.radius >= shell.r) continue;
        hurt(a, SHELL_DAMAGE * DIFFICULTIES[this.state.difficulty].might, Math.atan2(a.y - shell.y, a.x - shell.x), 7, events);
      }
      return false;
    });
  }

  private resolveSwings(living: Entity[], events: SimEvent[], loot: LootContext): void {
    for (const a of living) {
      if (a.action !== 'attack') continue;
      const def = attackOf(a);
      if (def.ranged) continue;
      if (attackPhase(def, a.actionTime).phase !== 'active') continue;
      if (a.kind === 'player' && !a.struck.includes(-1)) {
        a.struck.push(-1); // walls and chests feel each swing once
        // A blow on the ground meets whatever stands before it, as a swing of the same length would.
        strikeThings(a, def.reach + (def.shape === 'slam' ? def.ahead! * 0.5 : 0), def.arc || Math.PI * 0.6, loot);
      }
      for (const b of living) {
        if (a.action !== 'attack') break; // parried halfway through
        if (b.kind === a.kind || b.action === 'dead' || a.struck.includes(b.id) || untouchable(b)) continue;
        if (!inSwing(a, b, def) || !this.map.lineOfSight(a.x, a.y, b.x, b.y)) continue;
        a.struck.push(b.id);
        if (strike(a, b, events) === 'parried' && b.kind === 'player') this.mend(b, events);
      }
    }
  }

  /** Sends off the arrow or the ember when the shot is let go. */
  private loose(p: PlayerState, events: SimEvent[]): void {
    if (p.action !== 'attack' || p.struck.includes(-1)) return;
    const { ranged, windup, reach } = attackOf(p);
    if (!ranged || p.actionTime < windup) return;
    p.struck.push(-1);
    const [cx, cy] = [Math.cos(p.facing), Math.sin(p.facing)];
    const from = this.map.clearShot(p.x, p.y, p.x + cx * 0.4, p.y + cy * 0.4) ? 0.4 : 0;
    const kind: Bolt['kind'] = kitOf(p).weapon === 'bow' ? 'arrow' : 'ember';
    this.state.bolts.push({
      id: this.state.nextId++, kind, heavy: p.heavy, struck: [], ownerId: p.id, fromPlayer: true,
      x: p.x + cx * from, y: p.y + cy * from, vx: cx * ranged, vy: cy * ranged, life: reach / ranged,
    });
    events.push({ type: 'shot', actorId: p.id, kind, heavy: p.heavy, x: p.x, y: p.y, dir: p.facing });
  }

  private resolveSkills(living: Entity[], events: SimEvent[]): void {
    for (const p of living) {
      const skill = p.kind === 'player' ? skillNow(p) : null;
      if (!skill) continue;
      p.struck.push(-1);
      if (skill.weapon === 'ward') events.push({ type: 'ward', actorId: p.id, x: p.x, y: p.y, r: skill.reach });
      for (const e of living) {
        if (e.kind !== 'enemy' || e.action === 'dead' || untouchable(e) || !inSwing(p, e, skill) || !this.map.lineOfSight(p.x, p.y, e.x, e.y)) continue;
        strike(p, e, events, { def: skill, dir: Math.atan2(e.y - p.y, e.x - p.x) });
        if (skill.chill) e.chill = skill.chill;
      }
    }
  }

  /** The paladin has already been healed, as by a flask. This is what it does for everyone else. */
  private pray(p: PlayerState, prayer: { reach: number; awe: number; raise: number }, events: SimEvent[]): void {
    events.push({ type: 'prayer', actorId: p.id, x: p.x, y: p.y, r: prayer.reach });
    for (const o of this.state.players) {
      if (o === p || dist(o.x, o.y, p.x, p.y) > prayer.reach) continue;
      if (o.action === 'dead') {
        setAction(o, 'idle');
        o.hp = Math.round(o.maxHp * prayer.raise);
        o.stamina = o.maxStamina;
        events.push({ type: 'raised', actorId: o.id, x: o.x, y: o.y });
      } else this.heal(o, Math.round(o.maxHp * flaskHeal(p)), events);
    }
    for (const e of this.state.enemies) {
      if (e.action === 'dead' || untouchable(e) || ENEMIES[e.type].boss || dist(e.x, e.y, p.x, p.y) - e.radius > prayer.awe) continue;
      if (this.map.lineOfSight(p.x, p.y, e.x, e.y)) stagger(e, 1);
    }
  }

  /** A paladin's parry mends them, and whoever stands beside them. */
  private mend(p: PlayerState, events: SimEvent[]): void {
    const amount = kitOf(p).parryHeal;
    if (!amount) return;
    for (const o of this.state.players) if (o.action !== 'dead' && dist(o.x, o.y, p.x, p.y) <= BESIDE) this.heal(o, amount, events);
  }

  private heal(p: PlayerState, amount: number, events: SimEvent[]): void {
    const given = Math.min(p.maxHp - p.hp, amount);
    if (given <= 0) return;
    p.hp += given;
    events.push({ type: 'heal', actorId: p.id, amount: given });
  }

  /** A ball of fire goes off. The one it hit is caught in it along with everyone else. */
  private blast(b: Bolt, owner: PlayerState, def: AttackDef, living: Entity[], events: SimEvent[], loot: LootContext): void {
    const r = def.blast!;
    events.push({ type: 'blast', actorId: owner.id, x: b.x, y: b.y, r });
    strikeSpot(b.x, b.y, r * 0.5, true, loot);
    for (const e of living) {
      if (e.kind !== 'enemy' || e.action === 'dead' || untouchable(e) || dist(e.x, e.y, b.x, b.y) - e.radius > r) continue;
      if (!this.map.lineOfSight(b.x, b.y, e.x, e.y)) continue;
      strike(owner, e, events, { def, dir: Math.atan2(e.y - b.y, e.x - b.x) });
    }
  }

  private flyBolts(living: Entity[], dt: number, events: SimEvent[], loot: LootContext): void {
    const s = this.state;
    s.bolts = s.bolts.filter((b) => {
      const [x, y] = [b.x, b.y];
      const nx = x + b.vx * dt;
      const ny = y + b.vy * dt;
      const dir = Math.atan2(b.vy, b.vx);
      const owner = this.entity(b.ownerId);
      if (!owner) return false;
      const shot = owner.kind === 'player' && b.kind !== 'bolt' ? kitOf(owner)[b.heavy ? 'heavyAttack' : 'attack'] : null;
      const def = shot ?? (b.fromPlayer || owner.kind === 'player' ? RETURNED_BOLT : (ENEMIES[owner.type].moves?.find((m) => m.ranged) ?? ENEMIES[owner.type].attack));
      const burst = () => {
        if (shot?.blast && owner.kind === 'player') this.blast(b, owner, shot, living, events, loot);
        return false;
      };
      b.life -= dt;
      if (b.life <= 0) return burst();
      if (!this.map.clearShot(x, y, nx, ny)) {
        events.push({ type: 'boltStopped', kind: b.kind, x, y, dir });
        if (shot && !shot.blast) strikeSpot(x, y, 0, b.heavy, loot);
        return burst();
      }
      b.x = nx;
      b.y = ny;
      if (shot && s.chests.some((c) => c.kind === 'mimic' && dist(nx, ny, c.x, c.y) < 0.45)) {
        if (!shot.blast) strikeSpot(nx, ny, 0.1, false, loot);
        return burst();
      }
      for (const t of living) {
        if ((t.kind === 'player') === b.fromPlayer || t.action === 'dead' || untouchable(t) || b.struck.includes(t.id)) continue;
        // Nearest point of this tick's flight to the target
        const k = clamp(((t.x - x) * b.vx + (t.y - y) * b.vy) / ((b.vx * b.vx + b.vy * b.vy) * dt), 0, 1);
        if (dist(x + b.vx * dt * k, y + b.vy * dt * k, t.x, t.y) > t.radius + 0.08) continue;
        if (shot?.blast) return burst();
        const outcome = strike(owner, t, events, { def, dir });
        if (shot?.through) {
          b.struck.push(t.id);
          continue;
        }
        if (outcome !== 'parried' || t.kind !== 'player') return false;
        this.mend(t, events);
        // Struck out of the air and straight back where it came from.
        const back = Math.atan2(owner.y - b.y, owner.x - b.x);
        const speed = Math.hypot(b.vx, b.vy) * 1.25;
        Object.assign(b, { ownerId: t.id, fromPlayer: true, vx: Math.cos(back) * speed, vy: Math.sin(back) * speed, life: 1.5 });
        return true;
      }
      return true;
    });
  }

  private updateRooms(events: SimEvent[]): void {
    const s = this.state;
    for (const room of s.rooms) {
      const rect = this.dungeon.rooms[room.id];
      if (!room.entered && s.players.some((p) => p.action !== 'dead' && inRoom(rect, p.x, p.y, 0.3))) {
        room.entered = true;
        events.push({ type: 'roomEntered', roomId: room.id });
        const { found, all } = explored(s, this.dungeon);
        if (all > 3 && found === all && !this.dungeon.secretRooms.includes(room.id)) events.push({ type: 'explored' });
      }
      if (this.barred.has(room.id)) this.mindBars(room, events);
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
    } else if (this.dungeon.exit) {
      const { x, y } = this.dungeon.exit;
      if (!s.exitOpen && s.enemies.filter((e) => ENEMIES[e.type].boss).every((e) => e.action === 'dead')) {
        s.exitOpen = true;
        events.push({ type: 'exitOpened', x, y });
      }
      if (s.exitOpen && s.players.some((p) => p.action !== 'dead' && dist(p.x, p.y, x, y) < 0.75)) {
        s.phase = 'victory';
        events.push({ type: 'victory' });
      }
    } else if (s.enemies.length > 0 && s.enemies.every((e) => e.action === 'dead')) {
      s.phase = 'victory';
      events.push({ type: 'victory' });
    }
  }

  /** Bars come down behind whoever walks well into a room that locks, and stay down while there is anyone to fight and anyone to fight them. */
  private mindBars(room: RoomState, events: SimEvent[]): void {
    const s = this.state;
    const rect = this.dungeon.rooms[room.id];
    const guests = s.players.filter((p) => p.action !== 'dead' && inRoom(rect, p.x, p.y));
    const hosts = s.enemies.filter((e) => e.roomId === room.id && e.action !== 'dead');
    if (room.locked) {
      if (guests.length && hosts.some((e) => inRoom(rect, e.x, e.y, -0.5))) return;
      room.locked = false;
      // If everyone who was in there is dead, it can happen again to whoever comes for them.
      room.sprung = guests.length > 0;
      updateOpenings(s, this.map);
      events.push({ type: 'unlocked', roomId: room.id });
      return;
    }
    if (room.sprung || !hosts.length) return;
    const doors = this.dungeon.barriers.filter((b) => b.kind === 'bars' && b.roomId === room.id);
    if (!guests.some((p) => doors.every((b) => distanceTo(b, p.x, p.y) > CLEAR_OF_BARS))) return;
    room.locked = true;
    updateOpenings(s, this.map);
    // Nobody is left standing in the doorway.
    for (const a of [...s.players, ...s.enemies]) if (a.action !== 'dead') this.map.pushOut(a);
    events.push({ type: 'locked', roomId: room.id });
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
