/**
 * A simple computer player. The tests use it to prove the keep can be cleared,
 * and to smoke out bugs that only show up over a whole game.
 */
import { ENEMIES } from '../src/sim/data/enemies';
import { Nav } from '../src/sim/nav';
import { attackPhase } from '../src/sim/combat';
import { angleDiff, dist } from '../src/sim/math';
import type { Simulation } from '../src/sim/world';
import type { PlayerInput } from '../src/sim/types';

export function makeBot(sim: Simulation, playerId: string) {
  const nav = new Nav(sim.map);
  return (): PlayerInput => {
    const me = sim.state.players.find((p) => p.playerId === playerId)!;
    const input: PlayerInput = { moveX: 0, moveY: 0, aim: me.facing, attack: false, block: false };
    const foes = sim.state.enemies.filter((e) => e.action !== 'dead');
    if (!foes.length || me.action === 'dead') return input;

    const near = foes.reduce((a, b) => (dist(me.x, me.y, a.x, a.y) < dist(me.x, me.y, b.x, b.y) ? a : b));
    // Nothing close: head for the foes in the room order the map lists them.
    const goal = dist(me.x, me.y, near.x, near.y) < 7 && sim.map.lineOfSight(me.x, me.y, near.x, near.y) ? near : foes[0];
    const d = dist(me.x, me.y, goal.x, goal.y);
    input.aim = Math.atan2(goal.y - me.y, goal.x - me.x);

    // Against a blow that is coming: step out of reach of a greatsword, raise the shield against the rest.
    const threat = foes.find((e) => {
      if (e.action !== 'attack') return false;
      const def = ENEMIES[e.type];
      const phase = attackPhase(def.attack, e.actionTime);
      if (phase.phase === 'recovery') return false;
      const gap = dist(me.x, me.y, e.x, e.y);
      if (def.style === 'heavy') return gap < def.attack.reach + me.radius + 0.6;
      return gap < def.attack.reach + me.radius + 0.3 && (phase.phase === 'active' || phase.progress > 0.45);
    });
    if (threat) {
      input.aim = Math.atan2(threat.y - me.y, threat.x - me.x);
      if (ENEMIES[threat.type].style === 'heavy') {
        const away = input.aim + Math.PI + (nav.clearPath(me.x, me.y, me.x - Math.cos(input.aim) * 1.5, me.y - Math.sin(input.aim) * 1.5, me.radius) ? 0 : 1.6);
        input.moveX = Math.cos(away);
        input.moveY = Math.sin(away);
        return input;
      }
      if (me.stamina > 18) {
        input.block = true;
        return input;
      }
    }

    const clear = nav.clearPath(me.x, me.y, goal.x, goal.y, me.radius);
    if (d > 1.45 || !clear) {
      const to = clear ? goal : (nav.waypoint(me.x, me.y, goal.x, goal.y) ?? goal);
      const len = dist(me.x, me.y, to.x, to.y) || 1;
      input.moveX = (to.x - me.x) / len;
      input.moveY = (to.y - me.y) / len;
    }
    if (d < 1.9 && Math.abs(angleDiff(input.aim, me.facing)) < 0.8 && me.stamina > 24) input.attack = true;
    return input;
  };
}
