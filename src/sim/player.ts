/** Turns one player's input into what their character does. */
import { setAction, walk } from './actor';
import type { CollisionMap } from './collision';
import { attackDuration, attackOf, attackPhase } from './combat';
import { kitOf } from './items';
import { flaskHeal, rollCost } from './loot';
import { clamp } from './math';
import type { PlayerInput, PlayerState, SimEvent } from './types';

/** Raising the shield again sooner than this only blocks. */
const PARRY_REST = 0.6;

/** Stamina a second it costs to keep a blow drawn back once it is ready. */
export const HOLDING = 10;

/** Pressing dodge this long before you are free to move still counts. */
const DODGE_BUFFER = 0.18;

/** How quickly the legs get up to speed and pull up, in metres a second each second: well under a tenth of a second from a stand. */
const QUICKEN = 55;
const HALT = 65;

/** Draws the pace toward what is asked for. */
function stride(p: PlayerState, x: number, y: number, dt: number): void {
  const [dx, dy] = [x - p.vx, y - p.vy];
  const off = Math.hypot(dx, dy);
  const most = (x || y ? QUICKEN : HALT) * dt;
  const k = off > most ? most / off : 1;
  p.vx += dx * k;
  p.vy += dy * k;
}

/** needed: someone else is hurt whom this player's prayer would mend. */
export function updatePlayer(p: PlayerState, input: PlayerInput, map: CollisionMap, dt: number, events: SimEvent[], needed = false): void {
  const cls = kitOf(p);
  p.actionTime += dt;
  if (p.action === 'dead') return;

  p.parryRest = Math.max(0, p.parryRest - dt);
  p.parried = Math.max(0, p.parried - dt);
  p.skillRest = Math.max(0, p.skillRest - dt);
  if (!input.block) p.parryArmed = false;
  else if (!p.blockHeld) p.parryArmed = true;
  p.blockHeld = input.block;

  if (p.staminaDelay > 0) p.staminaDelay -= dt;
  else {
    const rate = p.action === 'block' ? 0.35 : 1;
    p.stamina = Math.min(p.maxStamina, p.stamina + cls.staminaRegen * rate * (p.curse?.id === 'weary' ? 0.5 : 1) * dt);
  }

  p.dodgeBuffer = input.dodge && !p.dodgeHeld ? DODGE_BUFFER : Math.max(0, p.dodgeBuffer - dt);
  p.dodgeHeld = input.dodge;

  if (p.action === 'roll') {
    const { roll } = cls;
    if (p.actionTime < roll.duration) {
      // Fast out of the crouch, slower coming up.
      const speed = roll.speed * (1 - 0.72 * (p.actionTime / roll.duration) ** 1.5);
      map.move(p, Math.cos(p.rollDir) * speed * dt, Math.sin(p.rollDir) * speed * dt);
      p.moving = false;
      // They come up out of it already on their way.
      [p.vx, p.vy] = [Math.cos(p.rollDir) * cls.speed * 0.6, Math.sin(p.rollDir) * cls.speed * 0.6];
      return;
    }
    setAction(p, 'idle');
    events.push({ type: 'rolled', actorId: p.id });
  }

  if (p.action === 'stagger') {
    p.vx = p.vy = 0;
    if (p.actionTime < p.staggerFor) return;
    setAction(p, 'idle');
  }

  const atk = attackOf(p);
  // You can break off a swing before the blade comes round, or after it has passed, but not while it bites.
  const committed = p.action === 'attack' && attackPhase(atk, p.actionTime).phase === 'active';
  if (p.dodgeBuffer > 0 && !committed && p.stamina >= rollCost(p) * 0.6) {
    p.rollDir = input.moveX || input.moveY ? Math.atan2(input.moveY, input.moveX) : input.aim;
    p.facing = p.rollDir;
    p.dodgeBuffer = 0;
    p.attackQueued = false;
    p.stamina = Math.max(0, p.stamina - rollCost(p));
    p.staminaDelay = 0.55;
    p.kx = p.ky = 0;
    p.moving = false;
    setAction(p, 'roll');
    events.push({ type: 'roll', actorId: p.id, x: p.x, y: p.y });
    return;
  }

  if (p.action === 'drink') {
    if (!p.drunk && p.actionTime >= cls.flask.at) {
      const amount = Math.min(p.maxHp - p.hp, Math.round(p.maxHp * flaskHeal(p)));
      p.drunk = true;
      p.flasks--;
      p.hp += amount;
      events.push({ type: 'heal', actorId: p.id, amount });
    }
    if (p.actionTime >= cls.flask.duration) setAction(p, 'idle');
  } else if (input.drink && !p.drinkHeld && p.flasks > 0 && (p.hp < p.maxHp || needed) && p.action !== 'attack' && p.action !== 'charge' && p.action !== 'skill') {
    setAction(p, 'drink');
    p.drunk = false;
    p.attackQueued = false;
    events.push({ type: 'drink', actorId: p.id });
  }
  p.drinkHeld = input.drink;

  const pressed = input.attack && !p.attackHeld;
  p.attackHeld = input.attack;

  if (p.action === 'attack') {
    if (p.mayCharge && p.actionTime >= atk.windup) {
      p.mayCharge = false;
      if (input.attack) setAction(p, 'charge'); // still held: draw back instead of striking
    }
    // A click late in one swing chains the next.
    if (pressed && p.actionTime > atk.windup + atk.active * 0.5) p.attackQueued = true;
    if (p.action === 'attack' && p.actionTime >= attackDuration(atk)) setAction(p, 'idle');
  }

  if (p.action === 'skill' && p.actionTime >= attackDuration(cls.skill!)) setAction(p, 'idle');

  if (p.action === 'charge') {
    p.staminaDelay = Math.max(p.staminaDelay, 0.3);
    const ready = p.actionTime >= cls.chargeTime;
    if (ready && p.actionTime - dt < cls.chargeTime) events.push({ type: 'charged', actorId: p.id });
    if (ready) p.stamina = Math.max(0, p.stamina - HOLDING * dt);
    if (input.block) setAction(p, 'idle'); // think better of it
    else if (ready && p.stamina <= 0) {
      setAction(p, 'idle'); // the arm gives out
      p.staminaDelay = 0.8;
    } else if (!input.attack) {
      p.heavy = ready && p.stamina >= cls.heavyStamina * 0.6;
      setAction(p, 'attack');
      if (p.heavy) p.stamina = Math.max(0, p.stamina - cls.heavyStamina);
      else p.actionTime = cls.attack.windup; // already drawn back, so an early release lands at once
      p.struck = [];
      events.push({ type: 'swing', actorId: p.id, weapon: p.heavy && !cls.attack.ranged ? 'heavy' : cls.weapon });
    }
  }

  // An archer follows the mark until the string goes.
  const aiming = p.action === 'attack' && !!attackOf(p).ranged && p.actionTime < attackOf(p).windup;
  if (p.action === 'drink' || p.action === 'charge' || aiming) p.facing = input.aim;
  else if (p.action !== 'attack' && p.action !== 'skill') {
    p.facing = input.aim;
    // Behind a raised shield only a fresh press strikes; a button still down from before does not.
    const strike = pressed || p.attackQueued || (input.attack && !input.block);
    const { skill } = cls;
    if (skill && p.parryArmed && p.skillRest <= 0 && p.stamina >= skill.stamina * 0.6) {
      setAction(p, 'skill');
      p.stamina = Math.max(0, p.stamina - skill.stamina);
      p.staminaDelay = 0.45;
      p.skillRest = skill.rest;
      p.parryArmed = false;
      p.attackQueued = false;
      p.struck = [];
      events.push({ type: 'swing', actorId: p.id, weapon: skill.weapon });
    } else if (strike && p.stamina >= cls.attackStamina * 0.6) {
      setAction(p, 'attack');
      p.stamina = Math.max(0, p.stamina - cls.attackStamina);
      p.staminaDelay = 0.45;
      p.attackQueued = false;
      p.combo++;
      p.heavy = false;
      p.mayCharge = true;
      p.struck = [];
      events.push({ type: 'swing', actorId: p.id, weapon: cls.weapon });
    } else {
      p.attackQueued = false;
      if (p.action === 'block') {
        // A quick tap still sees the parry through.
        const committed = p.parryOpen && p.actionTime < cls.parryWindow * p.parryEase;
        if (!input.block && !committed) setAction(p, 'idle');
      } else if (input.block && !skill) {
        setAction(p, 'block');
        p.parryOpen = p.parryArmed && p.parryRest <= 0;
        p.parryRest = PARRY_REST;
      }
      if (p.action === 'block') p.parryArmed = false;
    }
  }

  let mx = clamp(input.moveX, -1, 1);
  let my = clamp(input.moveY, -1, 1);
  const length = Math.hypot(mx, my);
  if (length > 1) {
    mx /= length;
    my /= length;
  }
  const speed = p.action === 'attack' || p.action === 'skill' ? cls.speed * 0.35 : p.action === 'drink' || p.action === 'charge' ? cls.speed * 0.32 : p.action === 'block' ? cls.blockSpeed : cls.speed;
  const pace = speed * (p.fury > 0 ? 1.18 : 1) * (p.curse?.id === 'leaden' ? 0.84 : 1);
  stride(p, mx * pace, my * pace, dt);
  walk(p, map, p.vx, p.vy, dt);
  if (p.action === 'idle' || p.action === 'move') setAction(p, p.moving ? 'move' : 'idle');
}
