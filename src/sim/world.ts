/**
 * The authoritative game. It knows nothing about Phaser, the keyboard or the
 * network: give it everyone's input once per tick and it moves the world on.
 * A multiplayer server would run exactly this.
 */
import { cleanLook, type Look } from '../meta/characters';
import { BOUND_HEALTH, GRAVEBOUND, beside, friend, lingering, mostFor, raiseOf, updateServant } from './servants';
import { slideFromKnockback, stagger } from './actor';
import { miracleTarget, partyHealth, partyMight, placeStone, raiseByPrayer, raiseFallen } from './revive';
import { holdGather, liftGatherStones, ordinaryGate, placeGatherStones, runGather } from './gather';
import { aimedGround, runAbilities } from './abilities';
import { updateEnemy } from './ai';
import { headshotAt, hitReach, muzzleOf, rayIntoFoe, ROOF, sightLine } from './aim';
import { cleanBuild, knows, type Build } from './build';
import { CollisionMap } from './collision';
import { attackOf, attackPhase, evading, hidden, hurt, inSwing, servantSize, skillNow, strike, untouchable } from './combat';
import { BOON_IDS, type BoonId } from './data/boons';
import type { AttackDef } from './data/classes';
import type { AbilityDef } from './data/skills';
import { ENEMIES, RETURNED_BOLT } from './data/enemies';
import { DEEPER, ELITES, ELITE_SIZE } from './data/hazards';
import { PERK_IDS, REROLLS, type PerkId } from './data/perks';
import { RAISES, type Worn } from './data/worn';
import { DIFFICULTIES, type DifficultyId } from './data/difficulty';
import { furnish } from './dungeon/furnish';
import type { Dungeon, EnemySpawn, Room } from './dungeon/types';
import { learn } from './experience';
import { along, earthbreak, runGround, spoil } from './ground';
import { cleanInput } from './input';
import { runIntros } from './intros';
import { LAVA } from './kingSpecials';
import { cleanWorn, kitOf, outfit } from './items';
import { distanceTo, explored, flaskHeal, placeChests, pierce, plunder, strikeSpot, strikeThings, updateOpenings, useThings, type LootContext } from './loot';
import { angleDiff, clamp, dist, type Vec } from './math';
import { Nav } from './nav';
import { mindCover, runPassives } from './passives';
import { flasksFor, gatherPhials } from './phials';
import { updatePlayer } from './player';
import { WAVE, bend, chill, mend, runPowers, setSnare, shadowBurst, type PowerContext } from './powers';
import { RAISED, STRUCK, runPuzzles, sound } from './puzzles';
import { inRoom, type AiContext } from './senses';
import { GIRTH, leaveRelic, placeThings, stock } from './things';
import { machineSolids, runTraps } from './traps';
import type { Action, Bolt, Chest, ClassId, EnemyState, Entity, EnemyTypeId, PlayerId, PlayerInput, PlayerState, RoomState, SimEvent, Slot, WorldState } from './types';

export const TICK_RATE = 60;
export const TICK = 1 / TICK_RATE;

/** The share of their missing health that a cleared room gives back to those still standing: more for a harder one. */
const CLEAR_HEAL = { hard: 0.5, other: 0.25 };
/** How near an ally must stand to share in a paladin's parry. */
const BESIDE = 3;
/** How far from every one of its doors someone must be before a room locks. */
const CLEAR_OF_BARS = 1.7;
/** What a cannonball does to whoever it lands on. */
const SHELL_DAMAGE = 26;


/** How near its fellows a warding elite must be. */
const WARD = 7;
/** Seconds before one of the volatile dead goes off, how far, and what it does. */
const FUSE = 0.9;
const BODY = { r: 1.7, damage: 18 };
/** How much of a full shadow bolt's harm comes back as health. */
const DRAIN = 0.3;
const HALLOWED = 1.25;
/** What a hungry elite gets back of the harm it does. */
const HUNGER = 2.5;
const METEOR = { delay: 0.55, reach: 2.2, damage: 1.12 };
const rangedCap = (owner: PlayerState, def: AttackDef, origin: Vec | undefined, target: Vec): AttackDef =>
  knows(owner, 'm_far_sight') && origin && dist(origin.x, origin.y, target.x, target.y) >= 7 ? { ...def, damage: def.damage * 1.35 } : def;

export interface Unlocked {
  known?: readonly BoonId[];
  perks?: readonly PerkId[];
  /** All the experience this class has, and what has been made of it. Without it, nothing has been learned. */
  xp?: number;
  skills?: Partial<Build>;
  /** Suit, raise and marks. Without it, what everyone begins with. */
  worn?: Worn;
  /** Appearance from the selected character record. */
  look?: Look;
}

export class Simulation {
  /** The dungeon as furnished for this difficulty. */
  dungeon: Dungeon;
  map: CollisionMap;
  private nav: Nav;
  /** As it was before any furnishing. */
  private readonly plan: Dungeon;
  /** The rooms that can lock. */
  private readonly barred = new Set<number>();
  /** The room with the way down in it, whose master holds it shut. */
  private readonly hall: number;
  state: WorldState;

  constructor(plan: Dungeon, seed = 1, difficulty: DifficultyId = 'knight', level = 1) {
    const dungeon = furnish(plan, difficulty);
    this.plan = plan;
    this.dungeon = dungeon;
    this.map = new CollisionMap(dungeon, machineSolids(dungeon, () => this.state.tick));
    this.nav = new Nav(this.map);
    this.state = {
      tick: 0,
      rng: seed | 0,
      nextId: 1,
      phase: 'playing',
      difficulty,
      players: [],
      enemies: [], servants: [],
      bolts: [],
      shells: [],
      patches: [],
      hazards: [],
      level,
      layout: dungeon.seed,
      chests: [],
      things: [],
      puzzles: dungeon.puzzles.map(() => ({ solved: false, step: 0, left: 0, rest: 0, known: false, round: 0 })),
      phials: [],
      fortune: Math.imul(seed | 0, 0x5bd1e995) ^ 0x2f6b1d,
      opened: [],
      smashed: [],
      traps: dungeon.traps.map(() => ({ cycle: -1, struck: [] })),
      fragments: 0,
      xp: 0,
      party: 1,
      stones: 0,
      stonePlaced: false,
      read: [],
      exitOpen: false,
      rooms: dungeon.rooms.map((r) => ({ id: r.id, entered: false, cleared: false, locked: false, sprung: false, admitting: false, entranceDoor: null, shut: false, introduced: false })),
    };
    for (const b of dungeon.barriers) if (b.kind === 'bars' && !dungeon.forks.some((f) => f.includes(b.roomId!))) this.barred.add(b.roomId!);
    this.hall = dungeon.exit ? (dungeon.rooms.find((r) => inRoom(r, dungeon.exit!.x, dungeon.exit!.y))?.id ?? -1) : -1;
    for (const spawn of dungeon.enemySpawns) this.spawnEnemy(spawn);
    this.state.chests = placeChests(dungeon, this.state);
    this.state.things = placeThings(dungeon, this.state);
    updateOpenings(this.state, this.map);
  }

  /**
   * How many are in the run. More of them means hardier foes, and more than one means there is
   * someone to bring back, so the revival stone is put out.
   */
  setParty(party: number): void {
    const s = this.state;
    const now = Math.max(1, party);
    if (now === s.party) return;
    const by = partyHealth(now) / partyHealth(s.party);
    const harder = partyMight(now) / partyMight(s.party);
    s.party = now;
    for (const e of s.enemies) {
      if (e.action === 'dead') continue;
      e.might *= harder;
      e.maxHp = Math.round(e.maxHp * by);
      e.hp = Math.max(1, Math.round(e.hp * by));
    }
    if (now > 1 && !s.stonePlaced) {
      s.stonePlaced = true;
      placeStone(this.dungeon, s);
    }
    // A party begins each fighting room together at its stone; one alone is shut in as ever.
    if (now > 1) placeGatherStones(this.dungeon, this.map, s);
    else liftGatherStones(s);
  }

  private spawnEnemy(spawn: EnemySpawn): EnemyState {
    const def = ENEMIES[spawn.type];
    const level = DIFFICULTIES[this.state.difficulty];
    const elite = spawn.elite ? ELITES[spawn.elite] : null;
    const { mod, depth = 0 } = this.dungeon.rooms[spawn.roomId];
    // It begins half way in. A boss is made for where he stands, and an elite has had half of this already.
    const deep = def.boss ? 0 : Math.max(0, depth * 2 - 1) * (elite ? 0.5 : 1);
    const health = def.maxHp * level.health * (elite?.health ?? 1) * (1 + DEEPER.health * deep) * (mod === 'gilded' && !def.boss ? 1.3 : 1) * partyHealth(this.state.party);
    const enemy: EnemyState = {
      ...this.body(spawn.x, spawn.y, def.radius * (elite ? ELITE_SIZE : 1), Math.round(health), spawn.facing),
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
      might: level.might * (elite?.might ?? 1) * (1 + DEEPER.might * deep) * partyMight(this.state.party),
      guns: 0,
      chill: 0,
      burn: 0,
      bleed: 0,
      bleedFor: 0,
      hurtBy: -1,
      weak: 0,
      dread: 0,
      intro: 0,
      enraged: false,
      stage: def.style === 'king' ? 1 : 0,
      molten: false,
      trick: 0,
      grudge: 0,
      burst: 0,
      fled: false,
      elite: spawn.elite ?? null,
      warded: false,
      called: false,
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
   * brought: the weapon and offhand they chose, which stay in their hands until the run ends. Anything that does not
   * pass muster is left at the door. The last argument is the rest of what they have: the boons they may be offered,
   * if not all of them, comforts from the camp, what they have learned and what they wear.
   */
  addPlayer(playerId: PlayerId, classId: ClassId = 'knight', brought: Partial<Record<Slot, unknown>> = {}, { known = BOON_IDS, perks = [], xp = 0, skills = {}, worn: wanted, look }: Unlocked = {}): PlayerState {
    if (this.state.players.some((p) => p.playerId === playerId)) throw new Error(`Player ${playerId} already joined`);
    const gear = outfit(classId, brought);
    const { learned, ability } = cleanBuild(classId, xp, skills);
    const worn = cleanWorn(classId, wanted);
    const cls = kitOf({ classId, gear, skills: learned, ability, worn });
    const level = DIFFICULTIES[this.state.difficulty];
    const spawns = this.dungeon.playerSpawns;
    const at = spawns[this.state.players.length % spawns.length];
    const player: PlayerState = {
      ...this.body(at.x, at.y, cls.radius, cls.maxHp, -Math.PI / 2),
      kind: 'player',
      playerId,
      classId,
      look: cleanLook(look, classId),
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
      vx: 0,
      vy: 0,
      parryRest: 0,
      parried: 0,
      skillRest: 0,
      skills: learned,
      ability,
      abilityRest: 0,
      abilityHeld: false,
      abilityBuffer: 0,
      spans: {},
      cover: 1,
      rollDir: 0,
      flasks: cls.flask.count + level.flasks,
      flaskCap: flasksFor(cls.flask.count + level.flasks, perks),
      drunk: false,
      drinkHeld: false,
      useHeld: false,
      gear,
      worn,
      boons: [],
      offer: null,
      coins: 0,
      curse: null,
      toll: 0,
      perks: PERK_IDS.filter((id) => perks.includes(id)),
      raising: null,
      riteRest: 0,
      rerolls: perks.includes('dice') ? REROLLS : 0,
      known: BOON_IDS.filter((id) => known.includes(id)),
      tally: 0,
      roused: 0,
      nocked: 0,
      fury: 0,
      dodgeHeld: false,
      dodgeBuffer: 0,
    };
    this.state.players.push(player);
    return player;
  }

  /** The same person as someone else, or with other things in their hands, on the same spot. */
  replacePlayer(playerId: PlayerId, classId: ClassId, brought?: Partial<Record<Slot, unknown>>, unlocked?: Unlocked): PlayerState {
    const { players } = this.state;
    const at = players.findIndex((p) => p.playerId === playerId);
    if (at < 0) throw new Error(`Player ${playerId} is not here`);
    const { x, y, facing, useHeld, attackHeld, blockHeld, dodgeHeld, drinkHeld, abilityHeld } = players[at];
    this.removePlayer(playerId);
    const now = Object.assign(this.addPlayer(playerId, classId, brought, unlocked), { x, y, facing, useHeld, attackHeld, blockHeld, dodgeHeld, drinkHeld, abilityHeld });
    this.state.players.pop();
    this.state.players.splice(at, 0, now);
    return now;
  }

  /**
   * Someone coming down from the level above, standing where addPlayer put them. They keep what the run gave
   * them and arrive whole, fallen or not.
   */
  carryOver(old: PlayerState): PlayerState {
    const at = this.state.players.find((p) => p.playerId === old.playerId);
    if (!at) throw new Error(`Player ${old.playerId} is not here`);
    const { classId, gear, worn, look, skills, ability, perks, known, boons, offer, owed, coins, curse, toll, rerolls, tally, radius, maxHp, maxStamina, flaskCap, parryEase } = structuredClone(old);
    return Object.assign(at, {
      classId, gear, worn, look, skills, ability, perks, known, boons, offer, owed, coins, curse, toll, rerolls, tally, radius, maxHp, maxStamina, flaskCap, parryEase,
      hp: maxHp, stamina: maxStamina, flasks: Math.min(flaskCap, Math.max(old.flasks, at.flasks)),
    });
  }

  removePlayer(playerId: PlayerId): void {
    this.state.players = this.state.players.filter((p) => p.playerId !== playerId);
  }

  entity(id: number): Entity | undefined {
    return this.state.players.find((p) => p.id === id) ?? this.state.enemies.find((e) => e.id === id) ?? this.state.servants.find((e) => e.id === id);
  }

  snapshot(): WorldState {
    return structuredClone(this.state);
  }

  restore(state: WorldState): void {
    // A game saved on another difficulty wants its puzzle rooms laid out for that one.
    if (state.difficulty !== this.state.difficulty) {
      this.dungeon = furnish(this.plan, state.difficulty);
      this.map = new CollisionMap(this.dungeon, machineSolids(this.dungeon, () => this.state.tick));
      this.nav = new Nav(this.map);
    }
    this.state = structuredClone(state);
    updateOpenings(this.state, this.map);
  }

  /** Advances one tick. Players without an input stand still. */
  step(inputs: Readonly<Record<PlayerId, PlayerInput>>, dt = TICK): SimEvent[] {
    const events: SimEvent[] = [];
    const s = this.state;
    s.tick++;

    const before = new Map(s.players.map((p) => [p.id, { x: p.x, y: p.y }]));
    const raise = (type: EnemyTypeId, x: number, y: number, roomId: number) => this.raise(type, x, y, roomId, events);
    const loot: LootContext = {
      state: s, map: this.map, events, wake: (chest) => this.wakeMimic(chest, events), raise,
      disturb: (spot) => {
        if (s.enemies.some((e) => e.roomId === spot.roomId && e.action !== 'dead')) return;
        // As many of the dead as the difficulty asks, on whatever floor is free about the middle.
        let up = 0;
        for (const [dx, dy] of [[-1.6, 0], [1.6, 0], [0, 1.6], [0, -1.6]]) {
          if (up === RAISED[s.difficulty] || !this.map.isFree(spot.x + dx, spot.y + dy, 0.3)) continue;
          raise('skeleton', spot.x + dx, spot.y + dy, spot.roomId);
          up++;
        }
      },
    };
    mindCover(s);
    const heading = new Map<number, Vec>();
    const sights = new Map<number, NonNullable<PlayerInput['sight']>>();
    const held = new Map<number, number[]>();
    for (const p of s.players) {
      const raw = Object.hasOwn(inputs, p.playerId) ? inputs[p.playerId] : null;
      const input = cleanInput(raw, p.facing);
      heading.set(p.id, { x: input.moveX, y: input.moveY });
      const { flask } = kitOf(p);
      const { prayer } = flask;
      const needed = !!prayer && s.players.some((o) => o !== p && o.hp < o.maxHp && dist(o.x, o.y, p.x, p.y) <= prayer.reach);
      const flasks = p.flasks;
      const ability = kitOf(p).ability;
      // Lay on hands is never wasted while one of the fallen lies in its reach.
      const miracle = ability?.kind === 'hands' && !!miracleTarget(p, s, this.map, ability.reach);
      const walked = p.walked;
      updatePlayer(p, input, this.map, dt, events, needed, miracle);
      if (knows(p, 'a_windrunner')) {
        const moved = p.walked - walked;
        p.windrun = clamp((p.windrun ?? 0) + (moved > 1e-5 ? moved : -dt * 2), 0, 4);
      }
      if (p.action === 'roll' && p.actionTime === 0 && knows(p, 'a_ghost') && !p.spans.a_ghost) this.decoy(p, events);
      if (knows(p, 'k_unbroken')) {
        p.unbroken ??= { room: -1, spent: [] };
        p.unbroken.room = this.dungeon.rooms.find((r) => inRoom(r, p.x, p.y))?.id ?? -1;
      }
      if (prayer && p.action === 'drink' && p.flasks < flasks) this.pray(p, prayer, events);
      if (input.sight) sights.set(p.id, input.sight);
      this.loose(p, events, input.sight);
      // The fallen come first, then a gathering stone, then anything else in reach.
      const raising = raiseFallen(p, input, s, events, dt);
      const stone = raising ? undefined : holdGather(s, p, input);
      if (stone) held.set(stone.id, [...(held.get(stone.id) ?? []), p.id]);
      const claimed = raising || stone !== undefined;
      useThings(p, claimed ? { ...input, use: false } : input, loot);
      // Still held, it is not to count as a fresh press once the raising is done.
      if (claimed) p.useHeld = input.use;
    }
    runGather(this.map, s, events, dt, held);

    const drift = new Map<number, Vec>();
    for (const p of s.players) drift.set(p.id, { x: (p.x - before.get(p.id)!.x) / dt, y: (p.y - before.get(p.id)!.y) / dt });
    runIntros(s, this.dungeon, events, dt);
    const ai: AiContext = { state: s, map: this.map, nav: this.nav, events, dt, drift, raise };
    const admitting = s.rooms.filter((r) => r.admitting).map((r) => this.dungeon.rooms[r.id]);
    const guarded = new Map<EnemyState, { room: Room; x: number; y: number }>();
    const wards = s.enemies.filter((e) => e.elite === 'warding' && e.action !== 'dead' && !hidden(e));
    for (const e of s.enemies) e.warded = wards.some((w) => w !== e && w.roomId === e.roomId && !e.elite && dist(w.x, w.y, e.x, e.y) < WARD);
    for (const e of [...s.enemies]) {
      const room = e.action !== 'dead' && admitting.find((r) => inRoom(r, e.x, e.y));
      if (room) guarded.set(e, { room, x: e.x, y: e.y });
      updateEnemy(e, room ? { ...ai, bounds: room } : ai);
    }
    this.holdAdmittingFoes(guarded);
    for (const e of s.servants) updateServant(e, ai);
    s.servants = s.servants.filter(lingering);
    runPuzzles({ ...loot, dt, heading, raise });

    const everyone: Entity[] = [...s.players, ...s.enemies, ...s.servants];
    const living = everyone.filter((a) => a.action !== 'dead');
    for (const a of everyone) slideFromKnockback(a, this.map, dt);
    this.separate(living);
    this.holdAdmittingFoes(guarded);
    this.resolveSwings(living, events, loot);
    this.resolveSkills(living, events, { state: s, map: this.map, events, dt });
    runAbilities({
      state: s, map: this.map, events, dt, loot,
      strike: (p, e, def, dir) => this.strike(p, e, events, { def, dir, how: 'skill' }),
      shoot: (p, def, dir) => this.shootAs(p, def, dir, events, sights.get(p.id)),
      bind: (p) => this.bind(p, events),
    });
    runTraps(s, this.map, living, events);
    this.holdAdmittingFoes(guarded);
    this.dropShells(living, dt, events, loot);
    runGround(s, this.map, living, events, dt);
    const powers: PowerContext = { state: s, map: this.map, events, dt };
    this.flyBolts(living, dt, events, loot, powers);
    runPowers(powers);
    runPassives(powers);
    for (const ev of [...events]) {
      if (ev.type !== 'death') continue;
      const foe = s.enemies.find((e) => e.id === ev.actorId);
      const { found, all } = explored(s, this.dungeon);
      if (!foe) continue;
      if (foe.called) {
        this.afterDeath(foe, events);
        continue;
      }
      plunder(s, this.dungeon, foe, events, ev.by, all > 3 ? found / all : 0);
      this.afterDeath(foe, events);
    }
    for (const ev of events) {
      if (ev.type !== 'hit' || ev.damage <= 0) continue;
      const by = s.enemies.find((e) => e.id === ev.sourceId);
      if (by?.elite === 'hungry' && by.action !== 'dead') by.hp = Math.min(by.maxHp, Math.round(by.hp + ev.damage * HUNGER));
    }
    this.reinforceKing(dt, events);
    this.updateRooms(events);
    gatherPhials(s, events);
    learn(s, this.dungeon, events);
    return events;
  }

  /** Raised bars let players walk in, but foes already inside cannot chase or be pushed out. */
  private holdAdmittingFoes(guarded: Map<EnemyState, { room: Room; x: number; y: number }>): void {
    for (const [e, last] of guarded) {
      if (e.action === 'dead') continue;
      const { room, x, y } = last;
      const r = e.radius;
      if (!inRoom(room, e.x, e.y, r)) {
        const nx = clamp(e.x, room.x0 + r, room.x1 + 1 - r);
        const ny = clamp(e.y, room.y0 + r, room.y1 + 1 - r);
        // Keep movement along the threshold unless that would put the foe in a wall or a prop.
        if (this.map.isFree(nx, ny, r)) [e.x, e.y] = [nx, ny];
        else [e.x, e.y] = [x, y];
        if (dist(e.x, e.y, x, y) < 1e-6) e.moving = false;
      }
      last.x = e.x;
      last.y = e.y;
    }
  }

  /** Someone comes up out of the floor in the middle of a fight. */
  private raise(type: EnemyTypeId, x: number, y: number, roomId: number, events: SimEvent[], target?: PlayerState): EnemyState {
    const near = target ?? this.state.players.filter((p) => p.action !== 'dead').sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y))[0];
    const e = this.spawnEnemy({ type, x, y, roomId, facing: near ? Math.atan2(near.y - y, near.x - x) : 0 });
    e.called = true;
    e.targetId = near?.id ?? null;
    e.mode = 'chase';
    e.action = 'rise';
    events.push({ type: 'rise', actorId: e.id, x, y });
    return e;
  }

  /** His guards arrive as one wave, not a steady trickle while any of it still lives. */
  private reinforceKing(dt: number, events: SimEvent[]): void {
    const s = this.state;
    if (s.phase !== 'playing') return;
    const king = s.enemies.find(e => e.type === 'kingdong' && e.action !== 'dead' && e.hp > 0);
    if (!king) return;
    const room = this.dungeon.rooms[king.roomId];
    const called = (e: EnemyState) => e.roomId === room.id && e.called;
    if (king.mode === 'return' || king.hp > king.maxHp * 0.5) {
      if (king.guardReturnsIn === undefined && s.enemies.some(called)) s.enemies = s.enemies.filter(e => !called(e));
      return;
    }
    const guests = s.players.filter(p => p.action !== 'dead' && inRoom(room, p.x, p.y, p.radius));
    if (!guests.length || king.intro > 0 || !s.rooms[room.id].introduced || s.enemies.some(e => called(e) && e.action !== 'dead')) return;
    const left = (king.guardReturnsIn ?? 0) - dt;
    if (left > 1e-6) { king.guardReturnsIn = left; return; }
    // Retire the previous wave's corpses before starting the next one.
    if (s.enemies.some(called)) s.enemies = s.enemies.filter(e => !called(e));
    const center = (room.x0 + room.x1 + 1) / 2;
    const width = room.x1 - room.x0 + 1, length = room.y1 - room.y0 + 1;
    const posts = [0.48, 0.72, 0.3].flatMap(depth => [0.34, 0.24, 0.41].flatMap(off => [-1, 1].map(side =>
      ({ x: center + side * off * width, y: room.y0 + depth * length }))));
    const living = [...s.players, ...s.enemies, ...s.servants].filter(e => e.action !== 'dead');
    for (let i = 0; i < Math.min(3, guests.length + 1); i++) {
      const type = i % 2 ? 'sentinelstone' : 'furnaceguard';
      const radius = ENEMIES[type].radius;
      const spot = posts.find(({ x, y }) => inRoom(room, x, y, radius) && this.map.isFree(x, y, radius)
        && living.every(e => dist(e.x, e.y, x, y) >= (e.kind === 'player' ? 2.5 : e.radius + radius + 0.55)));
      if (!spot) break;
      const near = guests.reduce((a, b) => dist(b.x, b.y, spot.x, spot.y) < dist(a.x, a.y, spot.x, spot.y) ? b : a);
      living.push(this.raise(type, spot.x, spot.y, room.id, events, near));
      king.guardReturnsIn = 8;
    }
  }

  /** What else comes of a foe's death: a burst, or a brother's rage. */
  private afterDeath(foe: EnemyState, events: SimEvent[]): void {
    const s = this.state;
    if (this.dungeon.rooms[foe.roomId].mod === 'volatile') s.shells.push({ id: s.nextId++, x: foe.x, y: foe.y, r: BODY.r, left: FUSE, total: FUSE, body: true });
    if (!ENEMIES[foe.type].boss) return;
    const kin = s.enemies.filter((e) => e.type === foe.type && e.roomId === foe.roomId && e.action !== 'dead');
    for (const e of kin) {
      e.enraged = true;
      e.poise = 0;
      events.push({ type: 'enraged', actorId: e.id, x: e.x, y: e.y });
    }
    // Whatever he raised goes down with him.
    const { style } = ENEMIES[foe.type];
    s.hazards = s.hazards.filter((h) => h.by !== foe.id);
    if (style !== 'caller' && style !== 'king') return;
    if (style === 'king') s.shells = s.shells.filter(sh => sh.kingLava?.by !== foe.id && sh.kingRock !== foe.id && sh.kingDrop !== foe.id);
    for (const e of s.enemies) {
      if (e.roomId !== foe.roomId || e.action === 'dead' || (style === 'king' && !e.called)) continue;
      e.hp = 0;
      e.action = 'dead';
      e.actionTime = 0;
      e.moving = false;
      events.push({ type: 'death', actorId: e.id, by: -1, x: e.x, y: e.y, dir: e.facing });
    }
  }

  /** Bodies do not stand inside one another. Heavier ones give way less. */
  private separate(living: Entity[]): void {
    const mass = (a: Entity) => (a.kind === 'player' ? 2 : a.radius > 0.5 ? 9 : a.radius > 0.38 ? 4 : 1);
    for (let i = 0; i < living.length; i++) {
      const a = living[i];
      for (let j = i + 1; j < living.length; j++) {
        const b = living[j];
        // The bound dead keep a little further apart, or they would walk behind their master as one.
        const min = a.radius + b.radius + (a.kind === 'enemy' && b.kind === 'enemy' && a.owner !== undefined && b.owner !== undefined ? 0.4 : 0);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
        const d = Math.hypot(dx, dy);
        if (d >= min || evading(a) || evading(b)) continue; // you can roll past someone
        const nx = d > 1e-6 ? dx / d : 1;
        const ny = d > 1e-6 ? dy / d : 0;
        // Your own dead step aside for you, and not you for them.
        if ((a.kind === 'player' && b.kind === 'enemy' && b.owner !== undefined) || (b.kind === 'player' && a.kind === 'enemy' && a.owner !== undefined)) continue;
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

  private dropShells(living: Entity[], dt: number, events: SimEvent[], loot: LootContext): void {
    this.state.shells = this.state.shells.filter((shell) => {
      if (shell.kingLava) {
        const king = this.state.enemies.find(e => e.id === shell.kingLava!.by);
        if (!king || king.action === 'dead' || king.mode === 'return') return false;
        shell.left -= dt;
        if (shell.left > 0) return true;
        spoil(king, { kind: 'cinders', x: shell.x, y: shell.y, r: shell.r, warn: 0, left: LAVA.left, damage: LAVA.damage }, { state: this.state, events });
        return false;
      }
      if (shell.kingRock !== undefined && !this.state.enemies.some(e => e.id === shell.kingRock && e.action !== 'dead' && e.mode !== 'return')) return false;
      if (shell.kingDrop !== undefined && !this.state.enemies.some(e => e.id === shell.kingDrop && e.action === 'kingSpecial' && e.special?.airborne)) return false;
      shell.left -= dt;
      if (shell.left > 0) return true;
      if (shell.kingDrop !== undefined) return false;
      if (shell.meteor) {
        const owner = this.entity(shell.meteor.by);
        if (owner?.kind === 'player') {
          const heavy = kitOf(owner).heavyAttack;
          this.blast(shell, owner, { ...heavy, blast: shell.r, damage: heavy.damage * METEOR.damage }, living, events, loot, undefined, shell.meteor.origin);
        }
        return false;
      }
      events.push(shell.body ? { type: 'burst', kind: 'bone', x: shell.x, y: shell.y, r: shell.r } : { type: 'slam', actorId: shell.id, x: shell.x, y: shell.y });
      for (const a of living) {
        if (a.action === 'dead' || untouchable(a) || (a.kind === 'enemy' && ENEMIES[a.type].boss)) continue;
        if (dist(a.x, a.y, shell.x, shell.y) - a.radius >= shell.r) continue;
        if (shell.kingRock !== undefined) {
          if (friend(a) && this.map.clearShot(shell.x, shell.y, a.x, a.y)) hurt(a, shell.damage!, Math.atan2(a.y - shell.y, a.x - shell.x), 5, events);
          continue;
        }
        if (shell.body && a.kind === 'enemy' && ENEMIES[a.type].style === 'caller') continue;
        hurt(a, (shell.body ? BODY.damage : (shell.damage ?? SHELL_DAMAGE)) * DIFFICULTIES[this.state.difficulty].might * partyMight(this.state.party), Math.atan2(a.y - shell.y, a.x - shell.x), 7, events);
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
        if (def.shape === 'slam') {
          const x = a.x + Math.cos(a.facing) * def.ahead!;
          const y = a.y + Math.sin(a.facing) * def.ahead!;
          events.push({ type: 'smite', actorId: a.id, x, y });
          if (knows(a, 'p_earthbreaker') && this.map.lineOfSight(a.x, a.y, x, y)) earthbreak(a.id, x, y, { state: this.state, events });
        }
        // A blow on the ground meets whatever stands before it, as a swing of the same length would.
        strikeThings(a, def.reach + (def.shape === 'slam' ? def.ahead! * 0.5 : 0), def.arc || Math.PI * 0.6, loot);
      }
      for (const b of living) {
        if (a.action !== 'attack') break; // parried halfway through
        if (friend(b) === friend(a) || b.action === 'dead' || a.struck.includes(b.id) || untouchable(b)) continue;
        if (!inSwing(a, b, def) || !this.map.lineOfSight(a.x, a.y, b.x, b.y)) continue;
        if (a.kind === 'player' && def.shape === 'slam' && !a.struck.some((id) => id >= 0)) events.push({ type: 'smitten', actorId: a.id, x: a.x + Math.cos(a.facing) * def.ahead!, y: a.y + Math.sin(a.facing) * def.ahead! });
        a.struck.push(b.id);
        if (this.strike(a, b, events) === 'parried' && b.kind === 'player') this.mend(b, events);
        if (a.kind === 'enemy' && a.owner !== undefined && b.kind === 'enemy') this.turn(b, a);
      }
    }
  }

  /** On hallowed ground a player strikes harder. */
  private strike(a: Entity, b: Entity, events: SimEvent[], bolt?: Parameters<typeof strike>[3]): ReturnType<typeof strike> {
    const sheltered = b.kind === 'player' && this.state.players.some((p) => {
      if (p === b || p.action !== 'block' || !knows(p, 'k_iron_wall')) return false;
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      if (Math.hypot(dx, dy) > 3 || !this.map.lineOfSight(p.x, p.y, b.x, b.y)) return false;
      const dir = bolt?.dir ?? Math.atan2(b.y - a.y, b.x - a.x);
      const along = dx * Math.cos(dir) + dy * Math.sin(dir);
      return along > 0 && along < dist(a.x, a.y, b.x, b.y) && Math.abs(dy * Math.cos(dir) - dx * Math.sin(dir)) < 0.9
        && Math.abs(angleDiff(dir + Math.PI, p.facing)) <= kitOf(p).shieldArc / 2;
    });
    return strike(a, b, events, bolt, b.kind === 'enemy' && this.dungeon.rooms[b.roomId].mod === 'hallowed' ? HALLOWED : 0, sheltered ? 0.45 : 1);
  }

  /** Sends off the arrow or the ember when the shot is let go. */
  private loose(p: PlayerState, events: SimEvent[], sight: PlayerInput['sight']): void {
    if (p.action !== 'attack' || p.struck.includes(-1)) return;
    const { ranged, windup, reach } = attackOf(p);
    if (!ranged || p.actionTime < windup) return;
    p.struck.push(-1);
    if (p.heavy && knows(p, 'm_meteor')) {
      const s = this.state;
      const at = aimedGround(p, this.map, s.enemies, reach, reach, 0.28);
      const pending = s.shells.filter((shell) => shell.meteor?.by === p.id);
      if (pending.length >= 2) s.shells.splice(s.shells.indexOf(pending[0]), 1);
      s.shells.push({ ...at, id: s.nextId++, r: Math.max(METEOR.reach, attackOf(p).blast ?? 0), left: METEOR.delay, total: METEOR.delay, body: false, meteor: { by: p.id, origin: { x: p.x, y: p.y } } });
      return;
    }
    const [cx, cy] = [Math.cos(p.facing), Math.sin(p.facing)];
    const from = this.map.clearShot(p.x, p.y, p.x + cx * 0.4, p.y + cy * 0.4) ? 0.4 : 0;
    const kind: Bolt['kind'] = kitOf(p).weapon === 'bow' ? 'arrow' : p.classId === 'warlock' ? 'hex' : 'ember';
    let bow = kind === 'arrow' ? muzzleOf(p, p.facing) : null;
    const line = bow && sightLine(bow, p.facing, sight);
    if (bow && !line) bow = muzzleOf(p, p.facing, true);
    const x = bow?.x ?? p.x + cx * from, y = bow?.y ?? p.y + cy * from;
    const dir = line?.dir ?? p.facing;
    // Three in a fan for some: the outer ones as good as the first for an archer fresh from a roll, and all of them small for a mage.
    const volley = kind === 'arrow' && p.heavy && knows(p, 'a_volley');
    const three = volley || (!p.heavy && (kind === 'ember' ? p.boons.includes('embers') : p.nocked > 0));
    if (!p.heavy) p.nocked = 0;
    const booted = p.spans.a_boot ? 1.3 : 1;
    const moving = 1 + (p.windrun ?? 0) * 0.075;
    delete p.spans.a_boot;
    if (bow && !this.map.clearShot(p.x, p.y, x, y)) {
      events.push({ type: 'boltStopped', kind, x: p.x, y: p.y, dir });
      return;
    }
    for (const off of three ? [0, -0.17, 0.17] : [0]) {
      const [ux, uy] = [Math.cos(dir + off), Math.sin(dir + off)];
      this.state.bolts.push({
        id: this.state.nextId++, kind, heavy: p.heavy, might: (volley ? (off === 0 ? 0.82 : 0.48) : three && kind === 'ember' ? 0.55 : 1) * booted * moving, bounce: kind === 'arrow' && !p.heavy && p.boons.includes('ricochet') ? 1 : 0,
        struck: [], ownerId: p.id, fromPlayer: true, ...(off ? { aside: true as const } : {}), x, y, vx: ux * ranged, vy: uy * ranged, life: reach / ranged,
        ...(bow ? { from: { x, y } } : {}), ...(line && bow ? { h: bow.h, vh: line.climb * ranged } : {}),
        ...(knows(p, 'm_far_sight') || knows(p, 'a_point_blank') ? { origin: { x: p.x, y: p.y } } : {}),
      });
    }
    events.push({ type: 'shot', actorId: p.id, kind, heavy: p.heavy, x: bow ? x : p.x, y: bow ? y : p.y, dir });
  }

  /** An arrow that goes off as part of an ability, as strong beside an ordinary one as the ability says. */
  private shootAs(p: PlayerState, def: AbilityDef, dir: number, events: SimEvent[], sight: PlayerInput['sight']): void {
    const [speed, might] = [def.ranged!, def.damage / kitOf(p).attack.damage];
    const bow = muzzleOf(p, dir);
    const line = sightLine(bow, dir, sight);
    const { x, y, h } = line ? bow : muzzleOf(p, dir, true);
    dir = line?.dir ?? dir;
    if (!this.map.clearShot(p.x, p.y, x, y)) {
      events.push({ type: 'boltStopped', kind: 'arrow', x: p.x, y: p.y, dir });
      return;
    }
    this.state.bolts.push({
      id: this.state.nextId++, kind: 'arrow', heavy: false, might: might * (1 + (p.windrun ?? 0) * 0.075), bounce: 0, struck: [], ownerId: p.id, fromPlayer: true,
      x, y, vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed, life: def.reach / speed, from: { x, y },
      ...(line ? { h, vh: line.climb * speed } : {}),
      ...(knows(p, 'a_point_blank') ? { origin: { x: p.x, y: p.y } } : {}),
    });
    events.push({ type: 'shot', actorId: p.id, kind: 'arrow', heavy: false, x, y, dir });
  }

  private resolveSkills(living: Entity[], events: SimEvent[], powers: PowerContext): void {
    for (const p of living) {
      const skill = p.kind === 'player' ? skillNow(p) : null;
      if (!skill || p.kind !== 'player') continue;
      p.struck.push(-1);
      let struck = 0;
      if (skill.weapon === 'raise') this.bind(p, powers.events);
      if (skill.weapon === 'kick' && knows(p, 'a_trapper')) {
        const at = along(this.map, p.x, p.y, p.facing, skill.reach);
        setSnare(p, at.x, at.y, 0.6, powers);
      }
      if (skill.weapon === 'ward') {
        if (knows(p, 'm_ice_armour')) p.spans.m_ice_armour = 2.2;
        events.push({ type: 'ward', actorId: p.id, x: p.x, y: p.y, r: skill.reach });
      }
      for (const e of living) {
        if (skill.weapon === 'raise' || e.kind !== 'enemy' || friend(e) || e.action === 'dead' || untouchable(e) || !inSwing(p, e, skill) || !this.map.lineOfSight(p.x, p.y, e.x, e.y)) continue;
        this.strike(p, e, events, { def: skill, dir: Math.atan2(e.y - p.y, e.x - p.x), how: 'skill' });
        if (skill.chill) chill(e, skill.chill, p, powers);
        struck++;
      }
      events.push({ type: 'skill', actorId: p.id, struck });
    }
  }

  /** Brings one of the dead up to serve. With their hands full already, the one worst off makes way. */
  private bind(p: PlayerState, events: SimEvent[]): void {
    const s = this.state;
    const held = s.servants.filter((e) => e.owner === p.id && e.action !== 'dead' && e.decoyLeft === undefined);
    if (held.length >= mostFor(p)) {
      const ordinary = held.filter((e) => !e.champion);
      const worst = (ordinary.length ? ordinary : held).reduce((a, e) => (e.hp < a.hp ? e : a));
      worst.hp = 0;
      worst.action = 'dead';
      worst.actionTime = 0;
      events.push({ type: 'death', actorId: worst.id, by: -1, x: worst.x, y: worst.y, dir: worst.facing });
    }
    const giant = knows(p, 'w_champion') && !held.some((e) => e.champion);
    const raise = raiseOf(p);
    const sort = RAISES[raise];
    const radius = ENEMIES.skeleton.radius * servantSize({ raise, ...(giant ? { champion: true } : {}) });
    const at = beside(p, this.map, 0, radius);
    const e = this.spawnEnemy({ type: 'skeleton', x: at.x, y: at.y, roomId: 0, facing: p.facing });
    s.enemies.splice(s.enemies.indexOf(e), 1);
    const strong = kitOf(p).command;
    const bound = p.boons.includes('gravebound');
    e.owner = p.id;
    e.raise = raise;
    e.radius = radius;
    if (giant) e.champion = true;
    e.hp = e.maxHp = Math.round(BOUND_HEALTH * sort.health * strong * (bound ? GRAVEBOUND : 1) * (giant ? 1.8 : 1));
    e.might = sort.damage * strong * (bound ? 1.3 : 1) * (giant ? 1.5 : 1);
    e.action = 'rise';
    e.actionTime = 0;
    s.servants.push(e);
    events.push({ type: 'rise', actorId: e.id, x: e.x, y: e.y });
  }

  /** Use the existing friendly-actor and rise cue for the archer's stationary lure. */
  private decoy(p: PlayerState, events: SimEvent[]): void {
    p.spans.a_ghost = 7;
    const s = this.state;
    const d = this.spawnEnemy({ type: 'skeleton', x: p.x, y: p.y, roomId: 0, facing: p.facing });
    s.enemies.pop();
    Object.assign(d, { owner: p.id, action: 'rise', decoyLeft: 2.5, maxHp: 24, hp: 24 });
    s.servants.push(d);
    events.push({ type: 'rise', actorId: d.id, x: d.x, y: d.y });
    for (const e of s.enemies) {
      if (e.action === 'dead' || hidden(e) || e.intro > 0 || ENEMIES[e.type].boss || (e.targetId !== null && e.targetId !== p.id)) continue;
      if (dist(d.x, d.y, e.x, e.y) <= 5 && this.map.lineOfSight(d.x, d.y, e.x, e.y)) e.targetId = d.id;
    }
  }

  /** A foe struck by one of the bound dead turns on it, if it is nearer than whoever it was after. */
  private turn(foe: EnemyState, by: EnemyState): void {
    if (ENEMIES[foe.type].boss || foe.action === 'dead') return;
    const after = this.state.players.find((p) => p.id === foe.targetId);
    if (after && dist(foe.x, foe.y, after.x, after.y) > dist(foe.x, foe.y, by.x, by.y) + 0.4) foe.targetId = by.id;
  }

  /** The paladin has already been healed, as by a flask. This is what it does for everyone else. */
  private pray(p: PlayerState, prayer: { reach: number; awe: number; raise: number }, events: SimEvent[]): void {
    events.push({ type: 'prayer', actorId: p.id, x: p.x, y: p.y, r: prayer.reach });
    for (const o of this.state.players) {
      if (o === p || dist(o.x, o.y, p.x, p.y) > prayer.reach) continue;
      if (o.action === 'dead') {
        raiseByPrayer(o, knows(p, 'p_miracle') ? 0.6 : prayer.raise, events);
      } else mend(o, o.maxHp * flaskHeal(p), events);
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
    for (const o of this.state.players) if (o.action !== 'dead' && dist(o.x, o.y, p.x, p.y) <= BESIDE) mend(o, amount, events);
  }

  /** A ball of fire goes off. The one it hit is caught in it along with everyone else. */
  private blast(b: Vec, owner: PlayerState, def: AttackDef, living: Entity[], events: SimEvent[], loot: LootContext, met?: Entity, origin?: Vec): void {
    const r = def.blast!;
    events.push({ type: 'blast', actorId: owner.id, x: b.x, y: b.y, r });
    strikeSpot(b.x, b.y, r * 0.5, true, loot, owner.id);
    for (const e of living) {
      if (e.kind !== 'enemy' || friend(e) || e.action === 'dead' || untouchable(e)) continue;
      // Whoever set it off is in it, wherever on the body it was struck.
      if (e !== met && (dist(e.x, e.y, b.x, b.y) - e.radius > r || !this.map.lineOfSight(b.x, b.y, e.x, e.y))) continue;
      this.strike(owner, e, events, { def: rangedCap(owner, def, origin, e), dir: Math.atan2(e.y - b.y, e.x - b.x), how: 'heavy' });
    }
  }

  private flyBolts(living: Entity[], dt: number, events: SimEvent[], loot: LootContext, powers: PowerContext): void {
    const s = this.state;
    s.bolts = s.bolts.filter((b) => {
      if (b.kind === 'ember' && s.players.find((p) => p.id === b.ownerId)?.boons.includes('hungry')) bend(b, powers);
      const [x, y] = [b.x, b.y];
      let nx = x + b.vx * dt;
      let ny = y + b.vy * dt;
      const dir = Math.atan2(b.vy, b.vx);
      const owner = this.entity(b.ownerId);
      if (!owner) return false;
      const own = owner.kind !== 'player' ? null : b.kind === 'wave' ? WAVE : b.kind === 'arrow' || b.kind === 'ember' || b.kind === 'hex' ? kitOf(owner)[b.heavy ? 'heavyAttack' : 'attack'] : null;
      const volley = b.kind === 'arrow' && b.heavy && owner.kind === 'player' && knows(owner, 'a_volley');
      const shot = own && (b.might !== 1 || volley) ? { ...own, damage: own.damage * b.might, poise: own.poise * (volley ? Math.min(1, b.might) : 1) } : own;
      const how = !shot ? 'other' : b.kind === 'wave' ? 'power' : b.heavy ? 'heavy' : 'strike';
      // A wraith's is its own. Anything else a player has sent back.
      const wraith = owner.kind === 'enemy' && owner.owner !== undefined ? owner : null;
      const def = shot ?? (wraith ? attackOf(wraith) : b.fromPlayer || owner.kind === 'player' ? RETURNED_BOLT : (ENEMIES[owner.type].moves?.find((m) => m.ranged) ?? ENEMIES[owner.type].attack));
      const blackSun = (t?: EnemyState) => {
        if (!b.burstSpent && b.kind === 'hex' && b.heavy && owner.kind === 'player' && knows(owner, 'w_black_sun')) {
          b.burstSpent = true;
          shadowBurst(t ?? b, 2.25, 15, owner.id, powers, t);
        }
      };
      const burst = (met?: Entity) => {
        if (shot?.blast && owner.kind === 'player') this.blast(b, owner, shot, living, events, loot, met, b.origin);
        blackSun();
        return false;
      };
      b.life -= dt;
      if (b.life <= 0) return burst();
      const aimed = b.kind === 'arrow' && b.h !== undefined && b.vh !== undefined;
      const h = b.h ?? 0;
      let dh = aimed ? b.vh! * dt : 0;
      let stopped = false;
      const clear = this.map.clearShot(x, y, nx, ny);
      if (!clear && !aimed) {
        events.push({ type: 'boltStopped', kind: b.kind, x, y, dir });
        if (shot && !shot.blast) strikeSpot(x, y, 0, b.heavy, loot);
        return burst();
      }
      if (aimed) {
        let fraction = 1;
        if (!clear) {
          let blocked = 1;
          fraction = 0;
          for (let i = 0; i < 12; i++) {
            const k = (fraction + blocked) / 2;
            if (this.map.clearShot(x, y, x + (nx - x) * k, y + (ny - y) * k)) fraction = k;
            else blocked = k;
          }
        }
        if (dh < 0 && h + dh <= 0) fraction = Math.min(fraction, -h / dh);
        if (dh > 0 && h + dh >= ROOF) fraction = Math.min(fraction, (ROOF - h) / dh);
        stopped = !clear || fraction < 1 || h + dh <= 0 || h + dh >= ROOF;
        nx = x + (nx - x) * fraction;
        ny = y + (ny - y) * fraction;
        dh *= fraction;
        b.h = h + dh;
      }
      b.x = nx;
      b.y = ny;
      // An arrow or a bolt of fire breaks what it passes through of the barrels, and flies on.
      const low = !aimed || b.h! <= 1.5;
      if (shot && low) pierce(nx, ny, b.ownerId, loot);
      if (shot && low && s.chests.some((c) => c.kind === 'mimic' && dist(nx, ny, c.x, c.y) < 0.45)) {
        if (!shot.blast) strikeSpot(nx, ny, 0.1, false, loot);
        if (!(b.kind === 'arrow' && b.heavy && owner.kind === 'player' && knows(owner, 'a_heartseeker'))) return burst();
      }
      if (b.fromPlayer && !wraith) {
        // A lamp or a bell in the way is struck like anything else.
        const met = s.things.find((t) => STRUCK.has(t.kind) && !b.struck.includes(t.id) && dist(nx, ny, t.x, t.y) < (GIRTH[t.kind] ?? 0) + 0.12);
        if (met) {
          b.struck.push(met.id);
          if (shot?.blast) return burst();
          if (!b.aside) sound(met, loot, b.ownerId);
          if (!shot?.through) return false;
        }
      }
      const canHit = (t: Entity) => friend(t) !== b.fromPlayer && t.action !== 'dead' && !untouchable(t) && !b.struck.includes(t.id);
      const dx = nx - x, dy = ny - y;
      const staff = b.kind === 'ember' || b.kind === 'hex';
      const contacts = aimed ? living.flatMap((t) => {
        if (t.kind !== 'enemy' || !canHit(t) || dist(x, y, t.x, t.y) > hitReach(t, false, true) + Math.hypot(dx, dy)) return [];
        const hit = rayIntoFoe(t, t, { x, y, h }, { x: dx, y: dy, h: dh }, 0, 1, true);
        return hit ? [{ t, ...hit }] : [];
      }).sort((a, o) => a.k - o.k) : undefined;
      for (const t of contacts ? contacts.map((hit) => hit.t) : living) {
        if (!canHit(t)) continue;
        const hit = contacts?.find((hit) => hit.t === t);
        // The closest point of this tick's flight, in world coordinates, independent of camera heading.
        const k = hit?.k ?? clamp(((t.x - x) * dx + (t.y - y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        const px = x + dx * k, py = y + dy * k;
        const body = t.kind === 'enemy' && (staff || (owner.kind === 'player' && b.kind === 'arrow'));
        if ((!aimed && dist(px, py, t.x, t.y) > hitReach(t, staff, body)) || (body && !this.map.clearShot(px, py, t.x, t.y))) continue;
        if (shot?.blast) return burst(t);
        const before = t.hp;
        if (b.kind === 'hex' && owner.kind === 'player' && knows(owner, 'w_doom') && t.kind === 'enemy' && t.intro <= 0 && !ENEMIES[t.type].boss) {
          t.doom = { by: owner.id, left: 6 };
        }
        const high = h + dh * k;
        const times = hit?.head && t.kind === 'enemy' ? headshotAt(t, px, py, high) : 1;
        const attack = owner.kind === 'player' ? rangedCap(owner, def, b.origin, t) : def;
        const outcome = this.strike(owner, t, events, { def: times === 1 ? attack : { ...attack, damage: attack.damage * times }, dir, how });
        if (times > 1 && t.hp < before) events.push({ type: 'headshot', actorId: owner.id, targetId: t.id, times, x: px, y: py, h: high });
        if (t.kind === 'enemy') blackSun(t);
        if (t.kind === 'enemy' && wraith) this.turn(t, wraith);
        if (b.kind === 'arrow' && owner.kind === 'player' && t.kind === 'enemy' && t.hp > 0 && t.intro <= 0 && t.action !== 'roar' && !ENEMIES[t.type].boss && b.origin && knows(owner, 'a_point_blank') && dist(b.origin.x, b.origin.y, t.x, t.y) <= 2.6) {
          stagger(t, Math.max(0.5, t.action === 'stagger' ? t.staggerFor - t.actionTime : 0));
        }
        // A shadow bolt takes a little of what it wounds: a full one a third, and any at all with Siphon.
        if (b.kind === 'hex' && owner.kind === 'player' && owner.action !== 'dead') {
          const lost = before - t.hp;
          const shares = knows(owner, 'w_soul_drinker');
          const taken = b.heavy ? Math.round(lost * DRAIN * (knows(owner, 'w_deep') ? 4 / 3 : 1)) : lost > 0 && (owner.boons.includes('siphon') || shares) ? 2 : 0;
          if (taken) mend(owner, taken, events);
          if (taken && shares) for (const p of s.players) if (p !== owner) mend(p, Math.min(8, Math.ceil(taken / 2)), events);
        }
        if (shot?.through) {
          b.struck.push(t.id);
          continue;
        }
        if (shot && b.bounce > 0) {
          // On to the nearest of the others that it has a clear way to.
          b.struck.push(t.id);
          if (aimed) Object.assign(b, { x: px, y: py, h: high });
          const next = living
            .filter((e) => e.kind === 'enemy' && !friend(e) && e.action !== 'dead' && !untouchable(e) && !b.struck.includes(e.id) && dist(e.x, e.y, b.x, b.y) < 6 && this.map.clearShot(b.x, b.y, e.x, e.y))
            .sort((e, o) => dist(e.x, e.y, b.x, b.y) - dist(o.x, o.y, b.x, b.y))[0];
          if (!next) return false;
          const [speed, to] = [Math.hypot(b.vx, b.vy), Math.atan2(next.y - b.y, next.x - b.x)];
          Object.assign(b, { bounce: b.bounce - 1, vx: Math.cos(to) * speed, vy: Math.sin(to) * speed, life: 7 / speed, from: { x: b.x, y: b.y } });
          delete b.vh; // Ricochets follow the existing flat homing path, not manually aimed headshots.
          return true;
        }
        if (outcome !== 'parried' || t.kind !== 'player') return false;
        this.mend(t, events);
        // Struck out of the air and straight back where it came from.
        const back = Math.atan2(owner.y - b.y, owner.x - b.x);
        const speed = Math.hypot(b.vx, b.vy) * 1.25;
        Object.assign(b, { ownerId: t.id, fromPlayer: true, vx: Math.cos(back) * speed, vy: Math.sin(back) * speed, life: 1.5 });
        return true;
      }
      if (stopped) {
        events.push({ type: 'boltStopped', kind: b.kind, x: nx, y: ny, dir, h: b.h });
        return burst();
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
        if (rect.role === 'merchant') stock(s, room.id);
        const { found, all } = explored(s, this.dungeon);
        if (all > 3 && found === all && !this.dungeon.secretRooms.includes(room.id)) events.push({ type: 'explored' });
      }
      if (this.barred.has(room.id)) this.mindBars(room, events);
      if (room.cleared || !room.entered) continue;
      const foes = s.enemies.filter((e) => e.roomId === room.id);
      if (foes.length === 0 || foes.some((e) => e.action !== 'dead')) continue;
      room.cleared = true;
      // A lesser boss's den is harder, and so are rooms that lock, are touched by something, or hold an elite.
      const hard = rect.role === 'lair' || this.barred.has(room.id) || rect.mod !== undefined || foes.some((e) => e.elite);
      const mends = CLEAR_HEAL[hard ? 'hard' : 'other'];
      events.push({ type: 'roomCleared', roomId: room.id, mends });
      this.rally(mends, events);
      // Whoever has the run of a den is worth a power, and no other fight is.
      const last = foes.reduce((a, e) => (e.actionTime < a.actionTime ? e : a));
      if (this.dungeon.rooms[room.id].role === 'lair') leaveRelic(s, last.x, last.y, room.id, events);
    }
    for (const pair of this.dungeon.forks) {
      for (const id of pair) {
        const room = s.rooms[id];
        // The bars come down on the vault that was not chosen, once nobody is in it.
        if (!room.shut || room.locked || s.players.some((p) => p.action !== 'dead' && inRoom(this.dungeon.rooms[id], p.x, p.y, -1.2))) continue;
        room.locked = true;
        updateOpenings(s, this.map);
        for (const a of [...s.players, ...s.enemies]) if (a.action !== 'dead') this.map.pushOut(a);
        events.push({ type: 'locked', roomId: id });
      }
    }

    if (s.phase !== 'playing') return;
    if (s.players.length > 0 && s.players.every((p) => p.action === 'dead')) {
      s.phase = 'defeat';
      events.push({ type: 'defeat' });
    } else if (this.dungeon.exit) {
      const { x, y } = this.dungeon.exit;
      if (!s.exitOpen && s.enemies.filter((e) => ENEMIES[e.type].boss && (e.roomId === this.hall || this.hall < 0)).every((e) => e.action === 'dead')) {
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

  /** Bars come down behind whoever walks well into a room that locks; first admit the living party, then hold the fight. */
  private mindBars(room: RoomState, events: SimEvent[]): void {
    const s = this.state;
    const rect = this.dungeon.rooms[room.id];
    const living = s.players.filter((p) => p.action !== 'dead');
    const guests = living.filter((p) => inRoom(rect, p.x, p.y));
    const hosts = s.enemies.filter((e) => e.roomId === room.id && e.action !== 'dead');
    const ready = () => {
      const entrance = this.dungeon.barriers.find((b) => b.id === room.entranceDoor);
      return guests.length === living.length && (!entrance || guests.every((p) => distanceTo(entrance, p.x, p.y) >= p.radius));
    };
    if (room.locked) {
      // If every survivor retreats during admission, they can still return through the raised entrance.
      const contested = room.admitting
        ? living.length > 0 && hosts.length > 0
        : guests.length > 0 && hosts.some((e) => inRoom(rect, e.x, e.y, -0.5));
      if (contested) {
        if (room.admitting && ready()) {
          const id = room.entranceDoor;
          room.admitting = false;
          room.entranceDoor = null;
          updateOpenings(s, this.map);
          for (const a of [...s.players, ...s.enemies]) if (a.action !== 'dead') this.map.pushOut(a);
          if (id !== null) events.push({ type: 'locked', roomId: room.id, barrierIds: [id] });
        }
        return;
      }
      room.locked = false;
      room.admitting = false;
      room.entranceDoor = null;
      // A cleared fight stays open, even if the last foe was killed from outside.
      room.sprung = hosts.length === 0 || guests.length > 0;
      updateOpenings(s, this.map);
      events.push({ type: 'unlocked', roomId: room.id });
      return;
    }
    if (room.sprung || !hosts.length || !guests.length) {
      room.entranceDoor = null;
      return;
    }
    // A party's fighting room waits for them all at its stone (see gather.ts); bosses still admit them.
    if (s.party > 1 && ordinaryGate(this.dungeon, room.id)) {
      room.entranceDoor = null;
      return;
    }
    const doors = this.dungeon.barriers.filter((b) => b.kind === 'bars' && b.roomId === room.id);
    // Remember the door before the first entrant walks far enough in to spring the bars.
    const [first] = guests;
    room.entranceDoor ??= doors.sort((a, b) => distanceTo(a, first.x, first.y) - distanceTo(b, first.x, first.y))[0]?.id ?? null;
    if (!guests.some((p) => doors.every((b) => distanceTo(b, p.x, p.y) > CLEAR_OF_BARS))) return;
    room.locked = true;
    room.admitting = !ready();
    if (!room.admitting) room.entranceDoor = null;
    updateOpenings(s, this.map);
    // Nobody is left standing in the doorway; the entrance stays passable during admission.
    for (const a of [...s.players, ...s.enemies]) if (a.action !== 'dead') this.map.pushOut(a);
    if (room.admitting) {
      const barrierIds = doors.filter((b) => b.id !== room.entranceDoor).map((b) => b.id);
      if (barrierIds.length) events.push({ type: 'locked', roomId: room.id, barrierIds, admitting: true });
    } else events.push({ type: 'locked', roomId: room.id });
  }

  private rally(mends: number, events: SimEvent[]): void {
    if (this.state.players.every((p) => p.action === 'dead')) return;
    for (const p of this.state.players) {
      if (p.curse && --p.curse.rooms < 1) {
        events.push({ type: 'lifted', actorId: p.id, id: p.curse.id });
        p.curse = null;
      }
      // The fallen stay fallen: bringing someone back is not so easy as winning a room.
      if (p.action === 'dead') continue;
      p.hp = Math.min(p.maxHp, p.hp + Math.round((p.maxHp - p.hp) * mends));
      p.stamina = p.maxStamina;
    }
  }
}
