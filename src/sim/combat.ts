/** Swing timing, hit detection, shields, armour and death. */
import { knock, setAction, stagger } from './actor';
import { CLASSES, type AttackDef } from './data/classes';
import { ENEMIES } from './data/enemies';
import { angleDiff, dist } from './math';
import type { Actor, Entity, SimEvent } from './types';

export type AttackPhase = 'windup' | 'active' | 'recovery';

export function attackOf(e: Entity): AttackDef {
  return e.kind === 'player' ? CLASSES[e.classId].attack : ENEMIES[e.type].attack;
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

export function inSwing(attacker: Actor, target: Actor, def: AttackDef): boolean {
  const d = dist(attacker.x, attacker.y, target.x, target.y);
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

/** Applies one landed blow. */
export function strike(attacker: Entity, target: Entity, events: SimEvent[]): void {
  const def = attackOf(attacker);
  const dir = Math.atan2(target.y - attacker.y, target.x - attacker.x);

  if (target.kind === 'player') {
    const cls = CLASSES[target.classId];
    const facingIt = Math.abs(angleDiff(dir + Math.PI, target.facing)) <= cls.shieldArc / 2;
    if (target.action === 'block' && facingIt) {
      target.stamina -= def.blockCost;
      target.staminaDelay = 0.7;
      const broken = target.stamina < 0;
      events.push({ type: 'block', targetId: target.id, sourceId: attacker.id, x: target.x, y: target.y, broken });
      knock(target, dir, def.knockback * (broken ? 0.8 : 0.35));
      if (broken) {
        target.stamina = 0;
        stagger(target, 0.75);
        wound(target, def.damage * 0.4, attacker.id, dir, false, events);
        if (target.hp <= 0) setAction(target, 'dead');
      } else if (attacker.kind === 'enemy') {
        attacker.poise += 10; // the blade jars against the shield
      }
      return;
    }
    knock(target, dir, def.knockback);
    const heavy = def.damage >= 25;
    wound(target, def.damage, attacker.id, dir, false, events);
    if (heavy && target.hp > 0) stagger(target, 0.35);
    return;
  }

  const enemy = ENEMIES[target.type];
  // Armour only protects the front, so it pays to get round an armoured foe.
  const fromFront = Math.abs(angleDiff(dir + Math.PI, target.facing)) <= Math.PI / 3;
  const armored = enemy.frontArmor > 0 && fromFront && target.action !== 'stagger';
  knock(target, dir, def.knockback * (enemy.frontArmor > 0 ? 0.3 : 1));
  if (target.targetId === null) {
    target.targetId = attacker.id;
    target.unseen = 0;
  }
  wound(target, def.damage * (armored ? 1 - enemy.frontArmor : 1), attacker.id, dir, armored, events);
  if (target.hp <= 0) return;
  target.poise += def.poise;
  if (target.poise >= enemy.poise) {
    target.poise = 0;
    stagger(target, enemy.stagger);
  }
}
