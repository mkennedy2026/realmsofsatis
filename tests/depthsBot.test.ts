/** The computer player of Dongs Depths: it has to get off burning ground wherever it happens to be standing. */
import { describe, expect, it } from 'vitest';
import type { Hazard } from '../src/sim/types';
import { ROOM, arena } from './arena';
import { makeDepthsBot } from './depthsBot';

type Line = Pick<Hazard, 'x' | 'y' | 'toX' | 'toY'>;

/** Stands the bot by a wall, lays a burning crack beside it, and lets it play. */
function burn(at: { x: number; y: number }, line: Line) {
  const s = arena({ classId: 'archer', at });
  const bot = makeDepthsBot(s.sim, 'p1');
  s.sim.state.hazards.push({ id: 999, kind: 'fissure', ...line, r: 0.55, grows: 0, warn: 0.4, left: 4, total: 4, damage: 9, by: -1, struck: [] });
  for (let i = 0; i < 4 * 60; i++) s.sim.step({ p1: bot() });
  return s.me.maxHp - s.me.hp;
}

describe('the bot on a burning crack', () => {
  it('crosses it when the far side from it is solid wall', () => {
    const y = ROOM.y0 + 0.9;
    expect(burn({ x: 18, y: ROOM.y0 + 0.4 }, { x: 8, y, toX: 28, toY: y })).toBe(0);
  });

  it('gets out of a corner', () => {
    const y = ROOM.y0 + 0.9;
    expect(burn({ x: ROOM.x0 + 0.4, y: ROOM.y0 + 0.4 }, { x: ROOM.x0, y, toX: 20, toY: y })).toBe(0);
  });
});
