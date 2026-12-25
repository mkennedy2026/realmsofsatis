import { describe, expect, it } from 'vitest';
import { LocalSession } from '../src/net/session';
import { NO_INPUT } from '../src/sim/types';

describe('a game on this computer', () => {
  it('is set in a new dungeon every time', () => {
    const session = new LocalSession();
    const first = session.dungeon;
    session.update(0.1, NO_INPUT);
    session.restart('knight', 'knight');
    expect(session.dungeon.seed).not.toBe(first.seed);
    expect(session.dungeon.tiles).not.toEqual(first.tiles);
    expect(session.state.level).toBe(1);
  });

  it('starts in the dungeon seen behind the title, whatever is chosen there', () => {
    const session = new LocalSession();
    const shown = session.dungeon;
    session.restart('squire', 'mage');
    session.restart('lord', 'archer');
    expect(session.dungeon).toBe(shown);
    expect(session.state.players.map((p) => p.classId)).toEqual(['archer']);
    expect(session.state.difficulty).toBe('lord');
  });

  it('draws people between where they were and where they are', () => {
    const session = new LocalSession();
    const me = session.state.players[0];
    const from = me.x;
    session.update(1 / 60 + 1 / 120, { ...NO_INPUT, moveX: 1 });
    expect(me.x).toBeGreaterThan(from);
    expect(session.positionOf(me).x).toBeGreaterThan(from);
    expect(session.positionOf(me).x).toBeLessThan(me.x);
  });

  it('does not run on to catch up after the tab has been out of sight', () => {
    const session = new LocalSession();
    session.update(3600, NO_INPUT);
    expect(session.state.tick).toBeLessThan(8);
  });
});
