/**
 * What the powers do once a blow has landed, a dodge has been made or a foe has died.
 *
 * They answer to what happened during the tick rather than reach into it: every blow has been
 * struck by the time any of this runs. What a power does is marked as such, so that none of
 * them can set itself off again; a kill is a kill, though, whatever made it.
 */
import { stagger } from './actor';
import { knows } from './build';
import type { CollisionMap } from './collision';
import { harm, hidden } from './combat';
import type { PowerId } from './data/boons';
import type { AttackDef } from './data/classes';
import { ENEMIES } from './data/enemies';
import { angleDiff, dist } from './math';
import type { EnemyState, Patch, PlayerState, SimEvent, WorldState } from './types';

/** Burning, bleeding and bad ground all bite twice a second. */
const BEAT = 0.5;
const BURN = { damage: 2, seconds: 2.6 };
const BLEED = { damage: 1, seconds: 4.2, most: 3 };
const GROUND: Record<Patch['kind'], { damage: number; seconds: number }> = { fire: { damage: 3, seconds: 2.5 }, ice: { damage: 0, seconds: 3.5 }, holy: { damage: 3, seconds: 4 }, rain: { damage: 8, seconds: 2.1 }, snare: { damage: 22, seconds: 25 } };
/** Seconds a snare holds an ordinary foe, and a captain. */
const HELD = { foe: 2.4, boss: 0.5 };
/** Health a beat on holy ground gives back. */
const MENDS = 1;
const PATCHES = 24;
/** How far lightning jumps, and what it does to each it strikes. */
const JUMP = 4.5;
const BOLT = 9;
/** A parry's cutting wave. */
export const WAVE: AttackDef = { windup: 0, active: 0, recovery: 0, damage: 24, reach: 8, arc: 0, knockback: 7, poise: 60, blockCost: 0, through: true, pierce: true };
const WAVE_SPEED = 15;
/** Seconds for which a dodge makes the next blow better, and a kill makes everything better. */
const ROUSED = 2;
const FURY = 3;

export interface PowerContext {
  state: WorldState;
  map: CollisionMap;
  events: SimEvent[];
  dt: number;
}

const has = (p: PlayerState | null | undefined, id: PowerId): boolean => !!p && p.boons.includes(id);
const playerOf = (ctx: PowerContext, id: number): PlayerState | null => ctx.state.players.find((p) => p.id === id) ?? null;
const standing = (e: EnemyState): boolean => e.action !== 'dead' && !hidden(e);

/** Foes no further than `r` from a point that nothing solid hides from it, nearest first. */
function around(ctx: PowerContext, x: number, y: number, r: number): EnemyState[] {
  const off = (e: EnemyState) => dist(x, y, e.x, e.y) - e.radius;
  return ctx.state.enemies.filter((e) => standing(e) && off(e) <= r && ctx.map.lineOfSight(x, y, e.x, e.y)).sort((a, b) => off(a) - off(b));
}

/** Gives back health, as far as there is room for it. */
export function mend(p: PlayerState, amount: number, events: SimEvent[]): void {
  const given = Math.min(p.maxHp - p.hp, Math.round(amount));
  if (given <= 0 || p.action === 'dead') return;
  p.hp += given;
  events.push({ type: 'heal', actorId: p.id, amount: given });
}

function steam(e: EnemyState, by: PlayerState, ctx: PowerContext): void {
  e.burn = 0;
  e.chill = 0;
  if (e.wildfireBy != null) e.wildfireBy = null;
  ctx.events.push({ type: 'burst', kind: 'steam', x: e.x, y: e.y, r: 1.8 });
  for (const o of around(ctx, e.x, e.y, 1.8)) harm(o, 12, by.id, 'fire', ctx.events, Math.atan2(o.y - e.y, o.x - e.x));
}

export function ignite(e: EnemyState, by: PlayerState, ctx: PowerContext, spread = true): void {
  if (!standing(e)) return;
  if (e.chill > 0 && has(by, 'quench')) return steam(e, by, ctx);
  e.burn = Math.max(e.burn, BURN.seconds);
  e.hurtBy = by.id;
  if (spread && knows(by, 'm_wildfire')) e.wildfireBy = by.id;
}

export function chill(e: EnemyState, seconds: number, by: PlayerState, ctx: PowerContext): void {
  if (!standing(e)) return;
  if (e.burn > 0 && has(by, 'quench')) return steam(e, by, ctx);
  e.chill = Math.max(e.chill, seconds);
}

function open(e: EnemyState, wounds: number, by: PlayerState): void {
  if (!standing(e)) return;
  e.bleed = Math.min(BLEED.most, e.bleed + wounds);
  e.bleedFor = BLEED.seconds;
  e.hurtBy = by.id;
}

/** Strikes one foe and jumps on from it to those nearby. */
function lightning(by: PlayerState, from: { x: number; y: number }, first: EnemyState, jumps: number, ctx: PowerContext, damage = BOLT): void {
  const struck = [first];
  let at: { x: number; y: number } = from;
  const hit = (e: EnemyState) => {
    ctx.events.push({ type: 'spark', x: at.x, y: at.y, toX: e.x, toY: e.y });
    const cold = e.chill > 0 && has(by, 'brittle');
    if (has(by, 'conduit')) mend(by, 2, ctx.events);
    if (has(by, 'wildfire')) ignite(e, by, ctx);
    harm(e, damage * (cold ? 2 : 1), by.id, 'storm', ctx.events, Math.atan2(e.y - at.y, e.x - at.x));
    if (cold && standing(e) && !ENEMIES[e.type].boss) stagger(e, 0.6);
    at = { x: e.x, y: e.y };
  };
  hit(first);
  for (let i = 0; i < jumps; i++) {
    const next = around(ctx, at.x, at.y, JUMP).find((e) => !struck.includes(e));
    if (!next) break;
    struck.push(next);
    hit(next);
  }
  if (!has(by, 'conduit')) return;
  for (const e of around(ctx, first.x, first.y, 6)) {
    if (e.bleed <= 0 || struck.includes(e)) continue;
    struck.push(e);
    at = first;
    hit(e);
  }
}

export function lay(kind: Patch['kind'], x: number, y: number, r: number, by: number, ctx: PowerContext, sanctuary?: true): void {
  const { patches } = ctx.state;
  if (!ctx.map.isOpen(Math.floor(x), Math.floor(y))) return;
  const seconds = sanctuary ? 5 : GROUND[kind].seconds;
  // On ground that is already so, it only lasts longer.
  const old = patches.find((p) => p.kind === kind && p.by === by && p.sanctuary === sanctuary && dist(p.x, p.y, x, y) < r * 0.5 && p.r >= r);
  if (old) {
    old.left = old.total;
    return;
  }
  if (patches.length >= PATCHES) patches.shift();
  patches.push({ id: ctx.state.nextId++, kind, x, y, r, left: seconds, total: seconds, by, ...(sanctuary ? { sanctuary } : {}) });
  ctx.events.push({ type: 'patch', kind, x, y, r });
}

export function setSnare(p: PlayerState, x: number, y: number, r: number, ctx: PowerContext): void {
  ctx.state.patches = ctx.state.patches.filter((o) => o.kind !== 'snare' || o.by !== p.id);
  lay('snare', x, y, r, p.id, ctx);
}

/** A ring of something going off round a point. */
function ring(kind: 'fire' | 'ice' | 'holy', x: number, y: number, r: number, damage: number, by: PlayerState, ctx: PowerContext, spare?: EnemyState): void {
  ctx.events.push({ type: 'burst', kind, x, y, r });
  for (const e of around(ctx, x, y, r)) {
    if (e === spare) continue;
    if (kind === 'fire') ignite(e, by, ctx);
    if (kind === 'ice') chill(e, 2.5, by, ctx);
    harm(e, damage, by.id, kind === 'ice' ? 'cold' : kind, ctx.events, Math.atan2(e.y - y, e.x - x));
  }
}

/** Both shadow capstones reuse the existing particulate burst, with shadow hit effects. */
export function shadowBurst(at: { x: number; y: number }, r: number, damage: number, by: number, ctx: PowerContext, spare?: EnemyState): void {
  ctx.events.push({ type: 'burst', kind: 'bone', x: at.x, y: at.y, r });
  for (const e of around(ctx, at.x, at.y, r)) if (e !== spare) harm(e, damage, by, 'shadow', ctx.events, Math.atan2(e.y - at.y, e.x - at.x));
}

/** Someone's blow has landed on a foe, who may be dead of it. */
function onBlow(p: PlayerState, e: EnemyState, heavy: boolean, third: boolean, ctx: PowerContext): void {
  if (knows(p, 'p_sunmace')) ignite(e, p, ctx);
  if (heavy && knows(p, 'm_wildfire')) ignite(e, p, ctx);
  if (e.chill > 0 && knows(p, 'm_deep_winter') && !ENEMIES[e.type].boss && e.intro <= 0) {
    if (standing(e)) e.chill = 0; // a later hit needs a fresh application of cold
    ctx.events.push({ type: 'burst', kind: 'ice', x: e.x, y: e.y, r: 1.8 });
    for (const o of around(ctx, e.x, e.y, 1.8)) harm(o, 14, p.id, 'cold', ctx.events);
  }
  if (!heavy) {
    if (has(p, 'pitch')) ignite(e, p, ctx);
    if (has(p, 'bite')) chill(e, 1.7, p, ctx);
    if (has(p, 'wounds')) open(e, 1, p);
    if (third && has(p, 'third')) lightning(p, p, e, 1, ctx);
  } else {
    if (has(p, 'scorch')) lay('fire', e.x, e.y, 1.3, p.id, ctx);
    if (has(p, 'hardfrost')) {
      ctx.events.push({ type: 'burst', kind: 'ice', x: e.x, y: e.y, r: 2.2 });
      for (const o of around(ctx, e.x, e.y, 2.2)) chill(o, 2.6, p, ctx);
    }
    if (has(p, 'butcher')) open(e, 2, p);
    if (has(p, 'thunderhead')) {
      ctx.events.push({ type: 'spark', x: e.x, y: e.y - 6, toX: e.x, toY: e.y });
      lightning(p, e, e, 1, ctx, 13);
    }
  }
  if (e.chill > 0 && has(p, 'frostbite')) open(e, 1, p);
}

/** A parry, or the skill of a class that has none. `foe` is who struck, or the nearest. */
function onAnswer(p: PlayerState, foe: EnemyState | undefined, parried: boolean, struck: number, ctx: PowerContext): void {
  if (has(p, 'backdraft')) ring('fire', p.x, p.y, 2.4, 8, p, ctx);
  if (has(p, 'blackice')) {
    lay('ice', p.x, p.y, 2.3, p.id, ctx);
    for (const e of around(ctx, p.x, p.y, 2.3)) chill(e, 2.5, p, ctx);
  }
  if (has(p, 'bloodprice')) mend(p, parried ? 5 : 2 * struck, ctx.events);
  if (has(p, 'answer') && foe && standing(foe)) lightning(p, p, foe, 1, ctx, 13);
  if (parried && has(p, 'wave')) {
    const [cx, cy] = [Math.cos(p.facing), Math.sin(p.facing)];
    const from = ctx.map.clearShot(p.x, p.y, p.x + cx * 0.5, p.y + cy * 0.5) ? 0.5 : 0;
    ctx.state.bolts.push({
      id: ctx.state.nextId++, kind: 'wave', heavy: false, might: 1, bounce: 0, struck: [], ownerId: p.id, fromPlayer: true,
      x: p.x + cx * from, y: p.y + cy * from, vx: cx * WAVE_SPEED, vy: cy * WAVE_SPEED, life: WAVE.reach / WAVE_SPEED,
    });
    ctx.events.push({ type: 'shot', actorId: p.id, kind: 'wave', heavy: false, x: p.x, y: p.y, dir: p.facing });
  }
}

function onDodge(p: PlayerState, x: number, y: number, ctx: PowerContext): void {
  if (has(p, 'roused')) p.roused = ROUSED;
  if (has(p, 'volley')) p.nocked = ROUSED;
  if (has(p, 'coldwake')) {
    ctx.events.push({ type: 'burst', kind: 'ice', x, y, r: 2.3 });
    for (const e of around(ctx, x, y, 2.3)) chill(e, 2.4, p, ctx);
  }
  if (has(p, 'parting')) ring('fire', x, y, 1.8, 15, p, ctx);
}

function onKill(p: PlayerState, e: EnemyState, ctx: PowerContext): void {
  if (has(p, 'pyre')) ring('fire', e.x, e.y, 2, 10, p, ctx, e);
  if (has(p, 'shatter')) ring('ice', e.x, e.y, 2.2, 9, p, ctx, e);
  if (has(p, 'fury')) p.fury = FURY;
  if (has(p, 'gathering')) {
    p.stamina = Math.min(p.maxStamina, p.stamina + 18);
    const next = around(ctx, e.x, e.y, 6)[0];
    if (next) lightning(p, e, next, 0, ctx);
  }
}

/** Whether a clock running down has passed a beat this tick. */
const beat = (now: number, dt: number): boolean => Math.floor(now / BEAT) !== Math.floor((now - dt) / BEAT);

/** Fires, wounds and bad ground run their course. */
function wearOn(ctx: PowerContext): void {
  const { state, events, dt } = ctx;
  for (const e of state.enemies) {
    if (e.action === 'dead') {
      e.burn = e.bleed = e.bleedFor = 0;
      if (e.wildfireBy != null) e.wildfireBy = null;
      continue;
    }
    const worse = e.burn > 0 && e.bleed > 0 && has(playerOf(ctx, e.hurtBy), 'boil') ? 2 : 1;
    if (e.burn > 0) {
      const bites = beat(e.burn, dt);
      e.burn = Math.max(0, e.burn - dt);
      if (bites) {
        const p = e.wildfireBy == null ? null : playerOf(ctx, e.wildfireBy);
        if (p && standing(e)) {
          const near = around(ctx, e.x, e.y, 1.65).find((o) => o !== e && o.burn <= 0);
          if (near) {
            e.wildfireBy = null;
            ignite(near, p, ctx, false);
          }
        }
        harm(e, BURN.damage * worse, e.hurtBy, 'fire', events);
      }
      if (!e.burn && e.wildfireBy != null) e.wildfireBy = null;
    }
    if (e.bleed > 0 && e.hp > 0) {
      const bites = beat(e.bleedFor, dt);
      e.bleedFor -= dt;
      if (bites) harm(e, BLEED.damage * e.bleed * worse, e.hurtBy, 'blood', events);
      if (e.bleedFor <= 0) e.bleed = e.bleedFor = 0;
    }
  }
  state.patches = state.patches.filter((patch) => {
    const bites = beat(patch.left, dt);
    patch.left -= dt;
    if (patch.left <= 0) return false;
    const by = playerOf(ctx, patch.by);
    if (patch.kind === 'snare') {
      // Its jaws shut on the first to tread there, and that is the end of it.
      const caught = around(ctx, patch.x, patch.y, patch.r).find((e) => e.intro <= 0 && dist(e.x, e.y, patch.x, patch.y) <= patch.r);
      if (!caught || !by) return true;
      events.push({ type: 'snapped', x: patch.x, y: patch.y });
      harm(caught, GROUND.snare.damage, by.id, undefined, events);
      if (standing(caught) && caught.action !== 'roar' && caught.exposed <= 0) stagger(caught, ENEMIES[caught.type].boss ? HELD.boss : HELD.foe);
      return false;
    }
    if (!bites) return true;
    if (patch.kind === 'holy') for (const p of state.players) if (dist(p.x, p.y, patch.x, patch.y) <= patch.r + p.radius && (!patch.sanctuary || ctx.map.lineOfSight(patch.x, patch.y, p.x, p.y))) mend(p, patch.sanctuary ? 2 : MENDS, events);
    if (patch.sanctuary) return true;
    if (!by) return true;
    for (const e of around(ctx, patch.x, patch.y, patch.r)) {
      if (patch.kind === 'ice') chill(e, 1, by, ctx);
      else harm(e, GROUND[patch.kind].damage, by.id, patch.kind === 'rain' ? undefined : patch.kind, events);
      if (patch.kind === 'fire') ignite(e, by, ctx);
    }
    return true;
  });
}

/** Runs last in the tick, on everything that has happened in it. */
export function runPowers(ctx: PowerContext): void {
  const { state, events, dt } = ctx;
  for (const p of state.players) {
    p.roused = Math.max(0, p.roused - dt);
    p.nocked = Math.max(0, p.nocked - dt);
    p.fury = Math.max(0, p.fury - dt);
    // Out of the roll, and fire dropped along the way.
    if (p.action === 'roll' && has(p, 'cinders') && Math.floor(p.actionTime / 0.12) !== Math.floor((p.actionTime - dt) / 0.12)) lay('fire', p.x, p.y, 0.75, p.id, ctx);
  }
  wearOn(ctx);
  // Whoever dies of what follows is dealt with in the same pass, since the list grows as it is read.
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.type === 'death') {
      const by = playerOf(ctx, ev.by);
      const foe = state.enemies.find((e) => e.id === ev.actorId);
      if (by && foe) onKill(by, foe, ctx);
      continue;
    }
    if (ev.type === 'hit') {
      const p = playerOf(ctx, ev.sourceId);
      const foe = state.enemies.find((e) => e.id === ev.targetId);
      if (p && foe && (ev.how === 'strike' || ev.how === 'heavy')) onBlow(p, foe, ev.how === 'heavy', ev.third === true, ctx);
      if (p && foe && ev.how === 'skill' && knows(p, 'p_sunmace')) ignite(foe, p, ctx);
    } else if (ev.type === 'parry') {
      const p = playerOf(ctx, ev.targetId);
      if (p) onAnswer(p, state.enemies.find((e) => e.id === ev.sourceId), true, 0, ctx);
    } else if (ev.type === 'skill') {
      const p = playerOf(ctx, ev.actorId);
      if (p) onAnswer(p, around(ctx, p.x, p.y, 6)[0], false, ev.struck, ctx);
    } else if (ev.type === 'roll') {
      const p = playerOf(ctx, ev.actorId);
      if (p) onDodge(p, ev.x, ev.y, ctx);
    } else if (ev.type === 'rolled') {
      const p = playerOf(ctx, ev.actorId);
      const next = p && has(p, 'quick') ? around(ctx, p.x, p.y, 5)[0] : undefined;
      if (p && next) lightning(p, p, next, 0, ctx);
    } else if (ev.type === 'block') {
      const p = playerOf(ctx, ev.targetId);
      const foe = state.enemies.find((e) => e.id === ev.sourceId);
      if (p && foe && has(p, 'iron') && !ev.shot) harm(foe, 8, p.id, 'holy', events, Math.atan2(foe.y - p.y, foe.x - p.x));
    } else if (ev.type === 'prayer') {
      const p = playerOf(ctx, ev.actorId);
      if (p && has(p, 'wrath')) ring('holy', p.x, p.y, 3.6, 22, p, ctx);
      if (p && knows(p, 'p_sanctuary')) lay('holy', ev.x, ev.y, 2.8, p.id, ctx, true);
    } else if (ev.type === 'smitten') {
      const p = playerOf(ctx, ev.actorId);
      if (p && has(p, 'hallow')) lay('holy', ev.x, ev.y, 1.9, p.id, ctx);
    }
  }
}

/** Bends a flying thing towards the foe it is most nearly heading for. */
export function bend(b: { x: number; y: number; vx: number; vy: number; struck: number[] }, ctx: PowerContext): void {
  const heading = Math.atan2(b.vy, b.vx);
  let best: { off: number; score: number } | null = null;
  for (const e of around(ctx, b.x, b.y, 5)) {
    if (b.struck.includes(e.id)) continue;
    const off = angleDiff(Math.atan2(e.y - b.y, e.x - b.x), heading);
    const score = Math.abs(off) * 2 + dist(b.x, b.y, e.x, e.y) * 0.2;
    if (Math.abs(off) < 1.1 && (!best || score < best.score)) best = { off, score };
  }
  if (!best) return;
  const turn = Math.sign(best.off) * Math.min(Math.abs(best.off), 3.4 * ctx.dt);
  const speed = Math.hypot(b.vx, b.vy);
  b.vx = Math.cos(heading + turn) * speed;
  b.vy = Math.sin(heading + turn) * speed;
}
