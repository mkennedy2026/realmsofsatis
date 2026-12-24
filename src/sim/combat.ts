/** Swing timing, hit detection, shields, armour and death. */
import { knock, setAction, stagger } from './actor';
import { CLASSES, type AttackDef } from './data/classes';
import { ENEMIES } from './data/enemies';
import { angleDiff, dist } from './math';
import type { Actor, EnemyState, Entity, PlayerState, SimEvent } from './types';

export type AttackPhase = 'windup' | 'active' | 'recovery';

export function attackOf(e: Entity): AttackDef {
  return e.kind === 'player' ? CLASSES[e.classId][e.heavy ? 'heavyAttack' : 'attack'] : (ENEMIES[e.type].moves?.[e.move] ?? ENEMIES[e.type].attack);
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

/** Mid-roll, blows pass over. */
export function untouchable(e: Entity): boolean {
  if (e.kind !== 'player' || e.action !== 'roll') return false;
  const { safeFrom, safeTo } = CLASSES[e.classId].roll;
  return e.actionTime >= safeFrom && e.actionTime <= safeTo;
}

export function inSwing(attacker: Actor, target: Actor, def: AttackDef): boolean {
  if (def.shape === 'slam') {
    const cx = attacker.x + Math.cos(attacker.facing) * def.ahead!;
    const cy = attacker.y + Math.sin(attacker.facing) * def.ahead!;
    return dist(cx, cy, target.x, target.y) - target.radius <= def.reach;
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

function wound(target: Entity, amount: number, sourceId: number, dir: number, armored: boolean, events: SimEvent[]): void {
  const damage = Math.max(1, Math.round(amount));
  target.hp = Math.max(0, target.hp - damage);
  events.push({ type: 'hit', targetId: target.id, sourceId, damage, x: target.x, y: target.y, dir, armored });
  if (target.hp > 0) return;
  setAction(target, 'dead');
  target.moving = false;
  events.push({ type: 'death', actorId: target.id, x: target.x, y: target.y, dir });
}

/** The shield met the blow just right: it costs nothing and the attacker is left reeling. */
function parry(attacker: EnemyState, target: PlayerState, dir: number, heavy: boolean, events: SimEvent[], reel: boolean): void {
  if (reel) {
    attacker.poise = 0;
    stagger(attacker, ENEMIES[attacker.type].parryStagger);
    knock(attacker, dir + Math.PI, 3);
  }
  target.parried = 0.28;
  target.parryRest = 0; // well done: ready for the next one at once
  events.push({ type: 'parry', targetId: target.id, sourceId: attacker.id, x: target.x, y: target.y, heavy });
}

/** Applies one landed blow. A bolt brings its own numbers and heading, and parrying it does not stagger the archer. */
export function strike(attacker: Entity, target: Entity, events: SimEvent[], bolt?: { def: AttackDef; dir: number }): 'landed' | 'blocked' | 'parried' {
  const def = bolt?.def ?? attackOf(attacker);
  const dir = bolt?.dir ?? Math.atan2(target.y - attacker.y, target.x - attacker.x);

  if (target.kind === 'player') {
    const damage = def.damage * (attacker.kind === 'enemy' ? attacker.might : 1);
    const cls = CLASSES[target.classId];
    const facingIt = Math.abs(angleDiff(dir + Math.PI, target.facing)) <= cls.shieldArc / 2;
    if (target.action === 'block' && facingIt) {
      const limit = (def.heavy ? cls.parryWindowHeavy : cls.parryWindow) * target.parryEase;
      if (attacker.kind === 'enemy' && !def.noParry && target.parryOpen && target.actionTime <= limit) {
        parry(attacker, target, dir, !!def.heavy, events, !bolt);
        return 'parried';
      }
      target.stamina -= def.blockCost;
      target.staminaDelay = 0.7;
      const broken = target.stamina < 0;
      events.push({ type: 'block', targetId: target.id, sourceId: attacker.id, x: target.x, y: target.y, broken });
      knock(target, dir, def.knockback * (broken ? 0.8 : 0.35));
      if (broken) {
        target.stamina = 0;
        stagger(target, 0.75);
        wound(target, damage * 0.4, attacker.id, dir, false, events);
        if (target.hp <= 0) setAction(target, 'dead');
      } else if (attacker.kind === 'enemy' && !bolt) {
        attacker.poise += 10; // the blade jars against the shield
      }
      return 'blocked';
    }
    knock(target, dir, def.knockback);
    wound(target, damage, attacker.id, dir, false, events);
    if (target.hp <= 0) return 'landed';
    if (def.heavy) stagger(target, 0.35);
    else if (target.action === 'drink') setAction(target, 'idle'); // knocked from your lips
    return 'landed';
  }

  const enemy = ENEMIES[target.type];
  // Armour only protects the front, so it pays to get round an armoured foe.
  const fromFront = Math.abs(angleDiff(dir + Math.PI, target.facing)) <= Math.PI / 3;
  const armored = enemy.frontArmor > 0 && fromFront && !def.pierce && target.action !== 'stagger';
  knock(target, dir, def.knockback * (enemy.heft ?? (enemy.frontArmor > 0 ? 0.3 : 1)));
  if (target.targetId === null) {
    target.targetId = attacker.id;
    target.unseen = 0;
  }
  wound(target, def.damage * (armored ? 1 - enemy.frontArmor : 1), attacker.id, dir, armored, events);
  if (target.hp <= 0) return 'landed';
  target.poise += def.poise;
  if (target.poise >= enemy.poise && target.action !== 'roar') {
    target.poise = 0;
    stagger(target, enemy.stagger);
  }
  return 'landed';
}
