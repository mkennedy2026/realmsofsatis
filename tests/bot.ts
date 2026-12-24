/**
 * A computer player. The tests use it to prove the keep can be cleared, to smoke
 * out bugs that only show up over a whole game, and to judge difficulty.
 */
import { attackOf, attackPhase } from '../src/sim/combat';
import { CLASSES } from '../src/sim/data/classes';
import { ENEMIES } from '../src/sim/data/enemies';
import { Nav } from '../src/sim/nav';
import { angleDiff, dist } from '../src/sim/math';
import { NO_INPUT, type EnemyState, type PlayerInput } from '../src/sim/types';
import type { Simulation } from '../src/sim/world';

export interface Skill {
  /** Seconds late in noticing what a foe is doing. */
  late?: number;
  block?: boolean;
  roll?: boolean;
  parry?: boolean;
  drink?: boolean;
  heavy?: boolean;
}

export function makeBot(sim: Simulation, playerId: string, skill: Skill = {}) {
  const { late = 0, block = true, roll = true, parry = false, drink = true, heavy = true } = skill;
  const nav = new Nav(sim.map);
  const { roll: rolling, chargeTime, parryWindow, parryWindowHeavy } = CLASSES.knight;
  /** When each foe's current attack was first seen, for slow reactions. */
  const noticed = new Map<number, number>();

  return (): PlayerInput => {
    const me = sim.state.players.find((p) => p.playerId === playerId)!;
    const input: PlayerInput = { ...NO_INPUT, aim: me.facing };
    const foes = sim.state.enemies.filter((e) => e.action !== 'dead');
    if (!foes.length || me.action === 'dead') return input;
    const gapTo = (e: { x: number; y: number }) => dist(me.x, me.y, e.x, e.y);
    const go = (angle: number) => {
      input.moveX = Math.cos(angle);
      input.moveY = Math.sin(angle);
    };
    /** Of these headings, the one with the most open floor. */
    const open = (angles: number[]) =>
      angles.reduce((best, a) => {
        const room = (k: number) => [0.8, 1.6, 2.4].filter((s) => nav.clearPath(me.x, me.y, me.x + Math.cos(k) * s, me.y + Math.sin(k) * s, me.radius)).length;
        return room(a) > room(best) ? a : best;
      });
    const canRoll = roll && me.stamina > rolling.stamina && !me.dodgeHeld;

    for (const e of foes) {
      if (e.action !== 'attack') noticed.delete(e.id);
      else if (!noticed.has(e.id)) noticed.set(e.id, sim.state.tick);
    }
    const seen = (e: EnemyState) => (sim.state.tick - (noticed.get(e.id) ?? sim.state.tick)) / 60 >= late;

    // Bolts first: shield up towards them, or roll across their path.
    const bolt = sim.state.bolts.find((b) => !b.fromPlayer && gapTo(b) < 3.2 && Math.abs(angleDiff(Math.atan2(me.y - b.y, me.x - b.x), Math.atan2(b.vy, b.vx))) < 0.3);
    if (bolt && late < 0.3) {
      input.aim = Math.atan2(bolt.y - me.y, bolt.x - me.x);
      if (block && me.stamina > 18) input.block = !parry || gapTo(bolt) < 1.9;
      else if (canRoll) {
        go(input.aim + Math.PI / 2);
        input.dodge = true;
      }
      return input;
    }

    // Then blows that are on their way.
    for (const e of foes) {
      if (e.action !== 'attack' || !seen(e)) continue;
      const def = attackOf(e);
      if (def.ranged) continue;
      const { phase } = attackPhase(def, e.actionTime);
      if (phase === 'recovery') continue;
      const left = def.windup - e.actionTime;
      const to = Math.atan2(e.y - me.y, e.x - me.x);
      const gap = gapTo(e);
      if (def.shape === 'charge') {
        const off = angleDiff(Math.atan2(me.y - e.y, me.x - e.x), e.facing);
        if (Math.abs(off) > 0.6 && gap > 2) continue;
        const side = e.facing + (off >= 0 ? Math.PI / 2 : -Math.PI / 2);
        go(open([side, side + Math.PI]));
        input.dodge = canRoll && left < 0.02 && gap < 4.5;
        return input;
      }
      if (def.shape === 'slam') {
        const [cx, cy] = [e.x + Math.cos(e.facing) * def.ahead!, e.y + Math.sin(e.facing) * def.ahead!];
        if (dist(cx, cy, me.x, me.y) > def.reach + 1) continue;
        const out = Math.atan2(me.y - cy, me.x - cx);
        go(open([out, out + 0.8, out - 0.8, out + 1.6, out - 1.6]));
        input.dodge = canRoll && left < 0.2;
        return input;
      }
      if (gap > def.reach + me.radius + (def.heavy ? 0.7 : 0.3)) continue;
      input.aim = to;
      if (parry && left <= (def.heavy ? parryWindowHeavy : parryWindow) - 0.05) {
        input.block = true;
        return input;
      }
      if (parry && left > 0 && block) return input; // wait for it
      if (def.heavy) {
        go(open([to + Math.PI, to + Math.PI - 0.7, to + Math.PI + 0.7, to + 1.7, to - 1.7]));
        input.dodge = canRoll && left < 0.1;
        return input;
      }
      if (left > def.windup * 0.55) continue;
      if (block && me.stamina > 18) {
        input.block = true;
        return input;
      }
    }

    const near = foes.reduce((a, b) => (gapTo(a) < gapTo(b) ? a : b));
    // A drink, if there is a moment for it.
    const moment = gapTo(near) > 4.5 || near.action === 'stagger';
    if (me.action === 'drink') return input;
    if (drink && me.hp < me.maxHp * 0.5 && me.flasks > 0 && moment && me.action !== 'attack') {
      input.drink = !me.drinkHeld;
      return input;
    }

    // Nothing close: head for the foes in the room order the map lists them.
    const goal = gapTo(near) < 7 && sim.map.lineOfSight(me.x, me.y, near.x, near.y) ? near : foes[0];
    const d = gapTo(goal) - goal.radius;
    input.aim = Math.atan2(goal.y - me.y, goal.x - me.x);
    const clear = nav.clearPath(me.x, me.y, goal.x, goal.y, me.radius);
    if (d > 1.12 || !clear) {
      const to = clear ? goal : (nav.waypoint(me.x, me.y, goal.x, goal.y) ?? goal);
      go(Math.atan2(to.y - me.y, to.x - me.x));
    }

    // Tap to cut. Hold for the heavy blow when there is armour to get through and time to do it.
    const close = d < 1.6 && Math.abs(angleDiff(input.aim, me.facing)) < 0.8;
    const worth = heavy && ENEMIES[goal.type].frontArmor > 0 && goal.action === 'stagger' && goal.staggerFor - goal.actionTime > 0.6;
    if (me.action === 'charge') input.attack = me.actionTime < chargeTime + 0.05;
    else if (me.action === 'attack') input.attack = worth && me.mayCharge;
    else if (close && me.stamina > 24) input.attack = true;
    return input;
  };
}
