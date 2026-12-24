/** Turns one player's input into what their character does. */
import { setAction, walk } from './actor';
import type { CollisionMap } from './collision';
import { attackDuration } from './combat';
import { CLASSES } from './data/classes';
import { clamp } from './math';
import type { PlayerInput, PlayerState, SimEvent } from './types';

export function updatePlayer(p: PlayerState, input: PlayerInput, map: CollisionMap, dt: number, events: SimEvent[]): void {
  const cls = CLASSES[p.classId];
  p.actionTime += dt;
  if (p.action === 'dead') return;

  if (p.staminaDelay > 0) p.staminaDelay -= dt;
  else {
    const rate = p.action === 'block' ? 0.35 : 1;
    p.stamina = Math.min(p.maxStamina, p.stamina + cls.staminaRegen * rate * dt);
  }

  if (p.action === 'stagger') {
    if (p.actionTime < p.staggerFor) return;
    setAction(p, 'idle');
  }

  const atk = cls.attack;
  if (p.action === 'attack') {
    // A click late in one swing chains the next.
    if (input.attack && p.actionTime > atk.windup + atk.active * 0.5) p.attackQueued = true;
    if (p.actionTime >= attackDuration(atk)) setAction(p, 'idle');
  }

  if (p.action !== 'attack') {
    p.facing = input.aim;
    if ((input.attack || p.attackQueued) && p.stamina >= cls.attackStamina * 0.6) {
      setAction(p, 'attack');
      p.stamina = Math.max(0, p.stamina - cls.attackStamina);
      p.staminaDelay = 0.45;
      p.attackQueued = false;
      p.combo++;
      p.struck = [];
      events.push({ type: 'swing', actorId: p.id, weapon: 'sword' });
    } else {
      p.attackQueued = false;
      if (input.block) setAction(p, 'block');
      else if (p.action === 'block') setAction(p, 'idle');
    }
  }

  let mx = clamp(input.moveX, -1, 1);
  let my = clamp(input.moveY, -1, 1);
  const length = Math.hypot(mx, my);
  if (length > 1) {
    mx /= length;
    my /= length;
  }
  const speed = p.action === 'attack' ? cls.speed * 0.35 : p.action === 'block' ? cls.blockSpeed : cls.speed;
  walk(p, map, mx * speed, my * speed, dt);
  if (p.action === 'idle' || p.action === 'move') setAction(p, p.moving ? 'move' : 'idle');
}
