/** The computer player, taught what is new in Dongs Depths: rings to roll through, cracks to step off, and valves to bring the king to. */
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

    for (const h of s.hazards) {
      if (h.kind === 'shock') {
        const gap = Math.hypot(me.x - h.x, me.y - h.y) - h.r;
        if (gap > 0 && gap < 1.3 && !me.dodgeHeld && me.stamina > 30) return go(Math.atan2(h.y - me.y, h.x - me.x), { block: false, dodge: true });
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
    const close = Math.hypot(valve.x - king.x, valve.y - king.y) - king.radius < 5.8;
    const there = far(valve) < 1;
    return go(Math.atan2(valve.y - me.y, valve.x - me.x), { ...(there ? { moveX: 0, moveY: 0 } : {}), use: far(valve) < 1.2 && close && !valve.on && !me.useHeld });
  };
}
