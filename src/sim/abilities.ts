/** What the abilities of the skill trees do when they go off. Every number of theirs is in data/skills.ts. */
import { stagger } from './actor';
import { knows } from './build';
import { harm, hidden, inSwing, untouchable } from './combat';
import type { AbilityDef } from './data/skills';
import { ENEMIES } from './data/enemies';
import { kitOf } from './items';
import { strikeThings, type LootContext } from './loot';
import { angleDiff, dist } from './math';
import { chill, ignite, lay, mend, setSnare, type PowerContext } from './powers';
import { fallenWithin, raiseByPrayer } from './revive';
import type { EnemyState, PlayerState } from './types';

/** Of their health, what the fallen get up with from Lay on hands, and with Miracle learned. */
export const HANDS_RISEN = 0.35;
export const MIRACLE_RISEN = 0.6;

export interface AbilityContext extends PowerContext {
  loot: LootContext;
  /** Lands a blow, with whatever the room makes of it. */
  strike(p: PlayerState, e: EnemyState, def: AbilityDef, dir: number): void;
  /** Lets an arrow go. */
  shoot(p: PlayerState, def: AbilityDef, dir: number): void;
  /** Raises one of the dead for a warlock. */
  bind(p: PlayerState): void;
}

const isBoss = (e: EnemyState): boolean => ENEMIES[e.type].boss === true;
const there = (e: EnemyState): boolean => e.action !== 'dead' && !hidden(e);

/** Foes an ability can reach from where its owner stands. */
function reached(p: PlayerState, def: AbilityDef, ctx: AbilityContext): EnemyState[] {
  return ctx.state.enemies.filter((e) => there(e) && !untouchable(e) && !p.struck.includes(e.id) && inSwing(p, e, def) && ctx.map.lineOfSight(p.x, p.y, e.x, e.y));
}

function blow(p: PlayerState, def: AbilityDef, ctx: AbilityContext): EnemyState[] {
  const all = reached(p, def, ctx);
  for (const e of all) {
    p.struck.push(e.id);
    ctx.strike(p, e, def, def.shape === 'charge' ? p.facing : Math.atan2(e.y - p.y, e.x - p.x));
    if (def.kind === 'rush' && knows(p, 'k_juggernaut')) topple(e);
  }
  return all;
}

function topple(e: EnemyState): void {
  if (!there(e) || isBoss(e) || e.intro > 0 || e.action === 'roar') return;
  stagger(e, Math.max(1.1, e.action === 'stagger' ? e.staggerFor - e.actionTime : 0));
}

/** Where a rain of arrows comes down: on the foe most nearly aimed at, or as far ahead as there is floor. */
export function aimedGround(p: PlayerState, map: PowerContext['map'], enemies: EnemyState[], reach: number, ahead: number, cone = 0.6): { x: number; y: number } {
  let best: EnemyState | null = null;
  let score = Infinity;
  for (const e of enemies) {
    if (!there(e) || dist(p.x, p.y, e.x, e.y) > reach || !map.lineOfSight(p.x, p.y, e.x, e.y)) continue;
    const off = Math.abs(angleDiff(Math.atan2(e.y - p.y, e.x - p.x), p.facing));
    if (off > cone || off * 6 + dist(p.x, p.y, e.x, e.y) * 0.3 >= score) continue;
    score = off * 6 + dist(p.x, p.y, e.x, e.y) * 0.3;
    best = e;
  }
  if (best) return { x: best.x, y: best.y };
  for (let far = ahead; far > 0.5; far -= 0.5) {
    const [x, y] = [p.x + Math.cos(p.facing) * far, p.y + Math.sin(p.facing) * far];
    if (map.isFree(x, y, 0.2) && map.lineOfSight(p.x, p.y, x, y)) return { x, y };
  }
  return { x: p.x, y: p.y };
}

/** The one tick when it goes off. Blows that take a moment to pass are seen to in runAbilities. */
function goOff(p: PlayerState, def: AbilityDef, ctx: AbilityContext): { x: number; y: number; r: number } {
  const { state, events } = ctx;
  const near = (r: number) => state.players.filter((o) => o.action !== 'dead' && dist(o.x, o.y, p.x, p.y) <= r);
  const here = { x: p.x, y: p.y, r: def.reach };
  switch (def.kind) {
    case 'rush':
    case 'thrust':
      strikeThings(p, def.reach + 0.4, Math.PI * 0.6, ctx.loot);
      return here;
    case 'judge':
      strikeThings(p, def.ahead! + def.reach * 0.5, Math.PI * 0.4, ctx.loot);
      return { x: p.x + Math.cos(p.facing) * def.ahead!, y: p.y + Math.sin(p.facing) * def.ahead!, r: def.reach };
    case 'shout':
      for (const o of near(def.reach)) {
        o.stamina = Math.min(o.maxStamina, o.stamina + def.gives!);
        o.staminaDelay = 0;
        if (knows(p, 'k_warlord')) o.spans.k_warlord = 6;
      }
      return here;
    case 'shelter':
      p.spans.p_shelter = def.lasts!;
      return here;
    case 'hands': {
      // Every fallen ally in reach gets up at once; Miracle brings them up stronger.
      const fallen = fallenWithin(p, state, ctx.map, def.reach);
      if (fallen.length) {
        for (const o of fallen) raiseByPrayer(o, knows(p, 'p_miracle') ? MIRACLE_RISEN : HANDS_RISEN, events);
        return fallen.length === 1 ? { x: fallen[0].x, y: fallen[0].y, r: 1 } : here;
      }
      const worst = near(def.reach).reduce((a, o) => (o.hp / o.maxHp < a.hp / a.maxHp ? o : a), p);
      mend(worst, worst.maxHp * def.gives!, events);
      return { x: worst.x, y: worst.y, r: 1 };
    }
    case 'flame':
      strikeThings(p, def.reach * 0.8, def.arc, ctx.loot);
      for (const e of blow(p, def, ctx)) ignite(e, p, ctx);
      return here;
    case 'freeze':
      for (const e of reached(p, def, ctx)) {
        chill(e, 3, p, ctx);
        harm(e, def.damage, p.id, 'cold', events, Math.atan2(e.y - p.y, e.x - p.x));
        if (there(e) && !isBoss(e)) stagger(e, def.lasts!);
      }
      return here;
    case 'rain': {
      const at = aimedGround(p, ctx.map, state.enemies, def.reach, def.ahead!);
      lay('rain', at.x, at.y, def.blast!, p.id, ctx);
      return { ...at, r: def.blast! };
    }
    case 'spring':
      ctx.shoot(p, def, p.facing);
      return here;
    case 'snare':
      // Each has only so many jaws: the old one is taken up as the new one is set.
      setSnare(p, p.x, p.y, def.blast!, ctx);
      return { ...here, r: def.blast! };
    case 'frenzy':
      if (!state.servants.some((e) => e.owner === p.id && e.action !== 'dead')) ctx.bind(p);
      p.spans.w_frenzy = def.lasts!;
      return here;
    case 'harvest': {
      const all = reached(p, def, ctx);
      for (const e of all) harm(e, def.damage, p.id, 'shadow', events, Math.atan2(p.y - e.y, p.x - e.x));
      mend(p, Math.min(4, all.length) * def.gives!, events);
      return here;
    }
    case 'dread':
      for (const e of reached(p, def, ctx)) {
        if (isBoss(e)) continue;
        if (e.intro <= 0) {
          if (knows(p, 'w_terror')) e.weak = Math.max(e.weak, 2.5);
          if (knows(p, 'w_doom')) e.doom = { by: p.id, left: 6 };
        }
        e.dread = def.lasts!;
        e.targetId ??= p.id;
      }
      return here;
    case 'step':
      return here;
  }
}

/** Runs once a tick, after everyone's swings. */
export function runAbilities(ctx: AbilityContext): void {
  for (const p of ctx.state.players) {
    // Vanguard does not require the Bulwark branch: a normal step can shoulder through foes instead.
    if (p.action === 'roll' && p.spans.k_juggernaut && p.spans.k_juggernaut > 6.4) {
      for (const e of ctx.state.enemies) {
        if (p.struck.includes(e.id) || dist(p.x, p.y, e.x, e.y) > p.radius + e.radius + 0.4 || !ctx.map.lineOfSight(p.x, p.y, e.x, e.y)) continue;
        p.struck.push(e.id);
        topple(e);
      }
    }
    const def = p.action === 'ability' ? kitOf(p).ability : null;
    if (!def || p.actionTime < def.windup || p.actionTime > def.windup + def.active + ctx.dt) continue;
    if (!p.struck.includes(-1)) {
      p.struck.push(-1);
      const { x, y, r } = goOff(p, def, ctx);
      ctx.events.push({ type: 'ability', actorId: p.id, kind: def.kind, x, y, r, dir: p.facing });
    }
    if (def.kind === 'rush' || def.kind === 'thrust' || def.kind === 'judge') blow(p, def, ctx);
  }
}
