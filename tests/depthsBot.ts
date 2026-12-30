/** The computer player, taught what is new in Dongs Depths: rings to roll through, cracks to step off, and valves to bring the king to. */
import { AVALANCHE, BREATH, CHAINS } from '../src/sim/kingSpecials';
import { angleDiff, dist } from '../src/sim/math';
import { onGuard } from '../src/sim/senses';
import type { Hazard, PlayerInput, PlayerState } from '../src/sim/types';
import { isValve } from '../src/sim/valves';
import type { Simulation } from '../src/sim/world';
import { makeBot } from './bot';

/** The heading with the shortest open walk off a crack or a patch. Straight away from it may well be into a wall. */
function wayOff(sim: Simulation, h: Hazard, me: PlayerState, away: number): number {
  const [dx, dy] = [h.toX - h.x, h.toY - h.y];
  const gap = (x: number, y: number) => {
    const k = Math.max(0, Math.min(1, ((x - h.x) * dx + (y - h.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - h.x - dx * k, y - h.y - dy * k);
  };
  let [best, shortest] = [away, Infinity];
  // Outwards from straight away, so that it is the choice among equals.
  for (let i = 0; i < 16; i++) {
    const angle = away + (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI) / 8;
    for (let far = 0.25; far < Math.min(shortest, 4); far += 0.25) {
      const [x, y] = [me.x + Math.cos(angle) * far, me.y + Math.sin(angle) * far];
      if (!sim.map.isFree(x, y, me.radius * 0.9)) break;
      if (gap(x, y) >= h.r + 0.5) [best, shortest] = [angle, far];
    }
  }
  return best;
}

export function makeDepthsBot(sim: Simulation, playerId: string): () => PlayerInput {
  const base = makeBot(sim, playerId);
  return () => {
    const s = sim.state;
    // It lets sleeping guards lie.
    const all = s.enemies;
    s.enemies = all.filter((e) => !onGuard(e, s));
    const input = base();
    s.enemies = all;
    const me = s.players.find((p) => p.playerId === playerId)!;
    if (me.action === 'dead') return input;
    const go = (angle: number, more: Partial<PlayerInput>): PlayerInput => ({ ...input, attack: false, moveX: Math.cos(angle), moveY: Math.sin(angle), ...more });

    const canRoll = !me.dodgeHeld && me.stamina > 30;
    const chooseWay = (heading: number) => {
      for (const off of [0, -0.45, 0.45, -0.9, 0.9, -1.55, 1.55, Math.PI]) {
        const a = heading + off;
        if ([0.65, 1.3, 1.95].every(r => sim.map.isFree(me.x + Math.cos(a) * r, me.y + Math.sin(a) * r, me.radius))) return a;
      }
      return heading;
    };
    const ruler = s.enemies.find(e => e.action === 'kingSpecial' && e.special?.phase !== 'rest');
    const move = ruler?.special;
    if (ruler && move && !input.drink) {
      const dx = me.x - ruler.x, dy = me.y - ruler.y;
      const far = Math.hypot(dx, dy), out = Math.atan2(dy, dx), t = ruler.actionTime;
      const evade = (a: number, dodge = false) => go(chooseWay(a), { block: false, dodge: dodge && canRoll });
      if (move.kind === 'charge') {
        const depth = dx * Math.cos(move.facing) + dy * Math.sin(move.facing);
        const off = dy * Math.cos(move.facing) - dx * Math.sin(move.facing);
        if (depth > -0.3 && Math.abs(off) < ruler.radius + me.radius + 0.52) {
          const away = move.facing + (off >= 0 ? Math.PI / 2 : -Math.PI / 2);
          return evade(away, t > AVALANCHE.windup - 0.14 && depth < 3.6);
        }
      }
      if (move.kind === 'chains' && sim.map.clearShot(ruler.x, ruler.y, me.x, me.y)) {
        if (t >= CHAINS.windup - 0.11 && t < CHAINS.windup + CHAINS.travel && far < CHAINS.range + 0.2) return evade(out, true);
        if (t >= CHAINS.reel && far < CHAINS.r + me.radius + 0.72) return evade(out, t > CHAINS.slam - 0.26);
      }
      if (move.kind === 'breath' && far < BREATH.reach + 0.6 && sim.map.clearShot(ruler.x, ruler.y, me.x, me.y)) {
        const off = angleDiff(out, move.facing);
        const leading = angleDiff(out, ruler.facing);
        if (Math.abs(off) < BREATH.sweep + BREATH.half + 0.17 && (move.phase !== 'active' || leading > -BREATH.half - 0.14)) {
          return evade(far > 3.2 ? out : out + Math.sign(off || -1) * 1.42, move.phase === 'active' && Math.abs(leading) < BREATH.half + 0.11);
        }
      }
    }
    const falling = s.shells.filter(b => (b.kingDrop !== undefined || b.kingRock !== undefined) && b.left < (b.kingDrop !== undefined ? 0.49 : 0.85))
      .sort((a, b) => a.left - b.left).find(b => dist(me.x, me.y, b.x, b.y) < b.r + me.radius + 0.35);
    if (falling) return go(chooseWay(Math.atan2(me.y - falling.y, me.x - falling.x)), { block: false, dodge: canRoll && falling.left < 0.39 });

    for (const h of s.hazards) {
      if (h.friendly) continue;
      if (h.kind === 'shock') {
        const gap = Math.hypot(me.x - h.x, me.y - h.y) - h.r;
        if (h.warn < 0.12 && sim.map.clearShot(h.x, h.y, me.x, me.y) && gap > 0 && gap < 1.3 && !me.dodgeHeld && me.stamina > 30) return go(Math.atan2(h.y - me.y, h.x - me.x), { block: false, dodge: true });
        continue;
      }
      const [dx, dy] = [h.toX - h.x, h.toY - h.y];
      const k = Math.max(0, Math.min(1, ((me.x - h.x) * dx + (me.y - h.y) * dy) / (dx * dx + dy * dy || 1)));
      const [px, py] = [h.x + dx * k, h.y + dy * k];
      const gap = Math.hypot(me.x - px, me.y - py);
      if (gap < h.r + 0.5) return go(wayOff(sim, h, me, gap < 0.05 ? Math.atan2(dx, -dy) : Math.atan2(me.y - py, me.x - px)), {});
    }

    const king = s.enemies.find((e) => e.molten && e.action !== 'dead');
    if (!king || input.dodge || input.block || input.drink) return input;
    const far = (t: { x: number; y: number }) => Math.hypot(t.x - me.x, t.y - me.y);
    const [valve] = s.things.filter((t) => isValve(t) && t.roomId === king.roomId).sort((a, b) => a.left - b.left || far(a) - far(b));
    if (!valve) return input;
    const close = Math.hypot(valve.x - king.x, valve.y - king.y) - king.radius < 5.8;
    const there = far(valve) < 1;
    return go(Math.atan2(valve.y - me.y, valve.x - me.x), { ...(there ? { moveX: 0, moveY: 0 } : {}), use: far(valve) < 1.2 && close && !valve.on && !me.useHeld });
  };
}
