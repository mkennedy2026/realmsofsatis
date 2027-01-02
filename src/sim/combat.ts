/** Swing timing, hit detection, shields, armour and death. */
import { knock, setAction, stagger } from './actor';
import type { PowerId } from './data/boons';
import type { AttackDef, SkillDef } from './data/classes';
import { ENEMIES, WRAITH_BOLT } from './data/enemies';
import type { SkillId } from './data/skills';
import { RAISES } from './data/worn';
import { knows } from './build';
import { kitOf } from './items';
import { TAU, angleDiff, dist } from './math';
import type { Actor, Element, EnemyState, Entity, How, PlayerState, SimEvent } from './types';

/** Seconds for which someone who has been struck will follow whoever did it anywhere. */
const GRUDGE = 6;
/** What an archer calls a long shot, in metres. */
const FAR = 7;
/** How much of any harm gets through to a foe while a boss is making his entrance. */
const UNREADY = 0.1;

export type AttackPhase = 'windup' | 'active' | 'recovery';

/** How big one of the bound dead is, against a skeleton. No giant is too big for a door. */
export const servantSize = (e: Pick<EnemyState, 'raise' | 'champion'>): number => Math.min(1.95, RAISES[e.raise ?? 'skeletons'].size * (e.champion ? 1.55 : 1));

export function attackOf(e: Entity): AttackDef {
  if (e.kind === 'enemy') {
    const def = e.raise && RAISES[e.raise].bolts ? WRAITH_BOLT : (ENEMIES[e.type].moves?.[e.move] ?? ENEMIES[e.type].attack);
    const size = servantSize(e);
    // A longer arm goes with a bigger body.
    return size > 1 ? { ...def, reach: def.reach * (1 + (size - 1) * 0.64), poise: e.champion ? Math.max(30, def.poise) : def.poise } : def;
  }
  const def = kitOf(e)[e.heavy ? 'heavyAttack' : 'attack'];
  if (e.heavy) return e.boons.includes('whirl') || knows(e, 'k_whirlwind') ? { ...def, arc: TAU } : def;
  return e.combo % 3 === 0 && knows(e, 'k_third') ? { ...def, reach: def.reach * 1.33 } : def;
}

export function attackDuration(def: AttackDef): number {
  return def.windup + def.active + def.recovery;
}

/** Which part of a swing we are in, and how far through that part (0..1). */
export function attackPhase(def: AttackDef, t: number): { phase: AttackPhase; progress: number } {
  if (t < def.windup) return { phase: 'windup', progress: t / def.windup };
  if (t < def.windup + def.active) return { phase: 'active', progress: (t - def.windup) / def.active };
  return { phase: 'recovery', progress: Math.min(1, (t - def.windup - def.active) / def.recovery) };
}

/** Under water or gone into the fog: not there to be hit, seen or bumped into. */
export function hidden(e: Entity): boolean {
  return e.action === 'sunk' || e.action === 'vanish' || (e.kind === 'enemy' && e.action === 'kingSpecial' && e.special?.airborne === true);
}

/** Where the anchor is, `t` seconds into a whirl or a throw, or null while it is in his hand. */
export function anchorAt(e: Actor, def: AttackDef, t: number): { x: number; y: number } | null {
  const since = t - def.windup;
  if (def.shape === 'whirl') {
    if (since < 0 || since > def.active) return null;
    const k = since / def.active;
    const angle = e.facing - 2.2 + k * def.turns! * Math.PI * 2;
    // Let out quickly at the start, and hauled in at the end.
    const out = def.ahead! * Math.min(1, k * 7, (1 - k) * 7);
    return { x: e.x + Math.cos(angle) * out, y: e.y + Math.sin(angle) * out };
  }
  if (def.shape !== 'throw' || since < 0) return null;
  const back = since - def.active - 0.25;
  const out = Math.min(def.ahead!, since * def.speed!) * (back > 0 ? Math.max(0, 1 - back / (def.recovery - 0.3)) : 1);
  return { x: e.x + Math.cos(e.facing) * out, y: e.y + Math.sin(e.facing) * out };
}

/** Not to be hurt by anything just now: out of the way of it, or looking on while a boss makes his entrance. */
export const untouchable = (e: Entity): boolean => evading(e) || (e.kind === 'player' && e.cover === 0);

/** Mid-roll, blows pass over, and bodies pass one another. */
export function evading(e: Entity): boolean {
  if (hidden(e)) return true;
  if (e.kind !== 'player') return false;
  if (e.action === 'ability') {
    const dash = kitOf(e).ability?.dash;
    return !!dash?.safe && e.actionTime >= dash.from && e.actionTime <= dash.to;
  }
  if (e.action !== 'roll') return false;
  const { safeFrom, safeTo } = kitOf(e).roll;
  return e.actionTime >= safeFrom && e.actionTime <= safeTo;
}

export function inSwing(attacker: Actor, target: Actor, def: AttackDef): boolean {
  if (def.shape === 'slam') {
    const cx = attacker.x + Math.cos(attacker.facing) * def.ahead!;
    const cy = attacker.y + Math.sin(attacker.facing) * def.ahead!;
    return dist(cx, cy, target.x, target.y) - target.radius <= def.reach;
  }
  if (def.shape === 'whirl' || def.shape === 'throw') {
    // The stretch the anchor covered this tick, so that it cannot skip over anyone.
    const now = anchorAt(attacker, def, attacker.actionTime);
    const before = anchorAt(attacker, def, attacker.actionTime - 1 / 60) ?? now;
    if (!now || !before) return false;
    const [dx, dy] = [now.x - before.x, now.y - before.y];
    const k = Math.max(0, Math.min(1, ((target.x - before.x) * dx + (target.y - before.y) * dy) / (dx * dx + dy * dy || 1)));
    return dist(before.x + dx * k, before.y + dy * k, target.x, target.y) - target.radius <= def.reach;
  }
  const d = dist(attacker.x, attacker.y, target.x, target.y);
  if (def.shape === 'charge') {
    if (d - target.radius - attacker.radius > def.reach) return false;
    return Math.abs(angleDiff(Math.atan2(target.y - attacker.y, target.x - attacker.x), attacker.facing)) < Math.PI * 0.45;
  }
  if (d - target.radius > def.reach) return false;
  if (d < 1e-6) return true;
  const off = Math.abs(angleDiff(Math.atan2(target.y - attacker.y, target.x - attacker.x), attacker.facing));
  // A wide body can be caught by its edge.
  return off <= def.arc / 2 + Math.asin(Math.min(1, target.radius / d));
}

/** A blow with nobody behind it: spikes, a blade, a cannonball. */
export function hurt(target: Entity, damage: number, dir: number, push: number, events: SimEvent[]): void {
  knock(target, dir, push * (target.kind === 'enemy' ? (ENEMIES[target.type].heft ?? 1) : 1));
  wound(target, damage * (target.kind === 'enemy' ? 1.5 : 1), -1, dir, false, events, { how: 'other' });
  if (target.kind === 'player' && target.hp > 0 && target.action === 'drink') setAction(target, 'idle');
}

/** What a power does to a foe: armour is no help against it, and it does not push. */
export function harm(target: EnemyState, amount: number, by: number, element: Element | undefined, events: SimEvent[], dir = 0): void {
  if (target.action === 'dead' || hidden(target)) return;
  if (target.targetId === null && by >= 0) target.targetId = by;
  target.grudge = GRUDGE;
  wound(target, amount, by, dir, false, events, { how: 'power', ...(element ? { element } : {}) });
}

function wound(target: Entity, amount: number, sourceId: number, dir: number, armored: boolean, events: SimEvent[], more: { how: How; element?: Element; third?: boolean }, ignoreWard = false): void {
  if (target.kind === 'player') amount *= kitOf(target).taken * target.cover * (target.boons.includes('plate') ? 0.92 : 1) * (target.curse?.id === 'frail' ? 1.4 : 1);
  else amount *= (target.warded && !ignoreWard ? 0.5 : 1) * (target.intro > 0 ? UNREADY : 1);
  const damage = Math.max(1, Math.round(amount));
  const lastStand = target.kind === 'player' ? target.unbroken : undefined;
  if (lastStand && target.hp > 0 && damage >= target.hp && lastStand.room >= 0 && !lastStand.spent.includes(lastStand.room)) {
    lastStand.spent.push(lastStand.room);
    const endured = target.hp - 1;
    target.hp = 1;
    if (endured > 0) events.push({ type: 'hit', targetId: target.id, sourceId, damage: endured, x: target.x, y: target.y, dir, armored, ...more });
    events.push({ type: 'raised', actorId: target.id, x: target.x, y: target.y });
    return;
  }
  target.hp = Math.max(0, target.hp - damage);
  if (target.kind === 'enemy' && target.owner === undefined && target.hp > 0 && target.intro <= 0 && sourceId >= 0) {
    const threat = target.threat ??= [];
    const entry = threat.find((t) => t.by === sourceId);
    if (entry) entry.score += damage;
    else threat.push({ by: sourceId, score: damage });
  }
  events.push({ type: 'hit', targetId: target.id, sourceId, damage, x: target.x, y: target.y, dir, armored, ...more });
  if (target.hp > 0) return;
  setAction(target, 'dead');
  target.moving = false;
  events.push({ type: 'death', actorId: target.id, by: sourceId, x: target.x, y: target.y, dir });
}

/** The shield met the blow just right: it costs nothing and the attacker is left reeling. */
function parry(attacker: EnemyState, target: PlayerState, dir: number, heavy: boolean, events: SimEvent[], reel: boolean): void {
  if (reel) {
    attacker.poise = 0;
    stagger(attacker, ENEMIES[attacker.type].parryStagger, true);
    knock(attacker, dir + Math.PI, 3);
  }
  target.parried = 0.28;
  target.parryRest = 0; // well done: ready for the next one at once
  events.push({ type: 'parry', targetId: target.id, sourceId: attacker.id, x: target.x, y: target.y, heavy });
}

/** The skill someone is in the middle of, at the one tick when it goes out. */
export function skillNow(p: PlayerState): SkillDef | null {
  const { skill } = kitOf(p);
  return skill && p.action === 'skill' && p.actionTime >= skill.windup && !p.struck.includes(-1) ? skill : null;
}

/** What the powers of whoever strikes make of a blow's damage. What else they do comes after it has landed: see powers.ts. */
function empowered(damage: number, p: PlayerState, target: EnemyState, how: How, third: boolean): number {
  const has = (id: PowerId) => p.boons.includes(id);
  if (third && has('relentless')) damage *= 1.6;
  if (how === 'heavy' && has('butcher')) damage += 6 * target.bleed;
  if (how === 'heavy' && has('firstblood') && target.hp === target.maxHp) damage *= 1.5;
  if (target.chill > 0 && has('frostbite')) damage *= 1.15;
  if (p.fury > 0) damage *= 1.15;
  if (p.spans.k_warlord) damage *= 1.2;
  if (p.roused > 0) {
    damage *= 1.35;
    p.roused = 0;
  }
  return damage;
}

/** Whether a foe has just done something that leaves its armour open. */
function standsOpen(e: EnemyState): boolean {
  const def = attackOf(e);
  return e.action === 'attack' && !!def.opens && attackPhase(def, e.actionTime).phase === 'recovery';
}

/** Applies one landed blow. A bolt, a blast or a skill brings its own numbers and heading, and parrying it does not stagger the archer. */
export function strike(attacker: Entity, target: Entity, events: SimEvent[], bolt?: { def: AttackDef; dir: number; how?: How }, bonus = 0, shelter = 1): 'landed' | 'blocked' | 'parried' {
  const def = bolt?.def ?? attackOf(attacker);
  const dir = bolt?.dir ?? Math.atan2(target.y - attacker.y, target.x - attacker.x);

  const how: How = bolt ? (bolt.how ?? 'other') : attacker.kind === 'player' && !attacker.heavy ? 'strike' : 'heavy';

  if (target.kind === 'player') {
    let damage = def.damage * shelter;
    if (attacker.kind === 'enemy') damage *= attacker.might * (attacker.weak > 0 ? 0.85 : 1) * (attacker.chill > 0 && knows(target, 'm_numb') ? 0.85 : 1);
    const cls = kitOf(target);
    const facingIt = Math.abs(angleDiff(dir + Math.PI, target.facing)) <= cls.shieldArc / 2;
    if (target.action === 'block' && facingIt) {
      const limit = (def.heavy ? cls.parryWindowHeavy : cls.parryWindow) * target.parryEase;
      if (attacker.kind === 'enemy' && !def.noParry && target.parryOpen && target.actionTime <= limit) {
        parry(attacker, target, dir, !!def.heavy, events, !bolt);
        return 'parried';
      }
      target.stamina -= def.blockCost * cls.guard * (target.boons.includes('iron') ? 0.67 : 1);
      target.staminaDelay = 0.7;
      const broken = target.stamina < 0;
      events.push({ type: 'block', targetId: target.id, sourceId: attacker.id, x: target.x, y: target.y, broken, shot: bolt !== undefined });
      knock(target, dir, def.knockback * (broken ? 0.8 : 0.35));
      if (broken) {
        target.stamina = 0;
        stagger(target, knows(target, 'k_rise') ? 0.38 : 0.75);
        wound(target, damage * 0.4, attacker.id, dir, false, events, { how });
        if (target.hp <= 0) setAction(target, 'dead');
      } else if (attacker.kind === 'enemy') {
        if (!bolt) attacker.poise += knows(target, 'p_rebuke') ? 30 : 10; // the blade jars against the shield
        if (knows(target, 'p_retribution')) harm(attacker, Math.min(25, damage * 0.6), target.id, 'holy', events, dir + Math.PI);
      }
      return 'blocked';
    }
    knock(target, dir, def.knockback);
    wound(target, damage, attacker.id, dir, false, events, { how });
    if (target.hp <= 0) return 'landed';
    if (def.heavy) stagger(target, 0.35);
    else if (target.action === 'drink' && !knows(target, 'p_quiet')) setAction(target, 'idle'); // knocked from your lips
    return 'landed';
  }

  const enemy = ENEMIES[target.type];
  // Armour only protects the front, so it pays to get round an armoured foe.
  const fromFront = Math.abs(angleDiff(dir + Math.PI, target.facing)) <= Math.PI / 3;
  const armored = enemy.frontArmor > 0 && fromFront && !def.pierce && target.action !== 'stagger' && !standsOpen(target);
  knock(target, dir, def.knockback * (enemy.heft ?? (enemy.frontArmor > 0 ? 0.3 : 1)));
  if (target.targetId === null) {
    target.targetId = attacker.id;
    target.unseen = 0;
  }
  target.grudge = GRUDGE;
  let damage = def.damage * (armored ? 1 - enemy.frontArmor * (1 - (def.crush ?? 0)) : 1);
  const kit = attacker.kind === 'player' ? kitOf(attacker) : null;
  let third = false;
  // One of the bound dead strikes as hard as its master can make it.
  if (attacker.kind === 'enemy') damage *= attacker.might;
  if (attacker.kind === 'player' && kit) {
    if (target.action === 'stagger') damage *= 1 + kit.cruelty;
    if (target.hp === target.maxHp) damage *= 1 + kit.ambush;
    if (enemy.boss || enemy.frontArmor > 0) damage *= 1 + kit.bane;
    if (attacker.boons.includes('edge')) damage *= 1.1;
    if (attacker.boons.includes('riposte') && target.action === 'stagger') damage *= 1.25;
    if (how === 'strike') third = ++attacker.tally % 3 === 0;
    if (how !== 'other' && how !== 'power') damage = empowered(damage, attacker, target, how, third);
    if (def.ranged && how !== 'skill' && knows(attacker, 'a_long') && dist(attacker.x, attacker.y, target.x, target.y) >= FAR) damage *= 1.15;
    if (bonus) damage *= bonus;
  }
  if (attacker.kind === 'player' && how === 'heavy' && knows(attacker, 'k_executioner') && !enemy.boss && target.intro <= 0 && target.hp <= target.maxHp * 0.2) {
    damage = Math.max(damage, target.hp / (target.warded ? 0.5 : 1));
  }
  const heartseeker = attacker.kind === 'player' && how === 'heavy' && !!def.ranged && knows(attacker, 'a_heartseeker');
  wound(target, damage, attacker.id, dir, armored, events, { how, ...(third ? { third } : {}) }, heartseeker);
  if (target.hp <= 0) {
    if (attacker.kind === 'player' && kit && attacker.hp > 0) attacker.hp = Math.min(attacker.maxHp, attacker.hp + kit.leech + (attacker.boons.includes('leech') ? 3 : 0));
    return 'landed';
  }
  const mastered = (id: SkillId): boolean => attacker.kind === 'player' && how === 'heavy' && knows(attacker, id);
  target.poise += def.poise * (mastered('k_challenge') ? 1.25 : 1) * (target.elite === 'stout' ? 0.4 : target.elite ? 0.7 : 1);
  if (target.poise >= enemy.poise && target.action !== 'roar' && target.intro <= 0) {
    target.poise = 0;
    stagger(target, enemy.stagger * (mastered('p_ringing') ? 1.4 : 1));
  }
  return 'landed';
}
