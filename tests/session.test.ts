import { describe, expect, it } from 'vitest';
import { LocalSession } from '../src/net/session';
import { plain } from '../src/sim/items';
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
    expect(session.dungeon.tiles).toBe(shown.tiles); // the same map, furnished for the difficulty chosen
    expect(session.state.players.map((p) => p.classId)).toEqual(['archer']);
    expect(session.state.difficulty).toBe('lord');
  });

  it('lets you change who you are in the camp, and not once you have gone in', () => {
    const session = new LocalSession(1, 'knight', undefined, { known: ['heart'] });
    for (let i = 0; i < 40; i++) session.update(1 / 60, { ...NO_INPUT, moveX: 1, use: true });
    const before = session.state.players[0];
    expect(before.known).toEqual(['heart']);
    expect(session.refit('mage', { weapon: plain('wand') }, { known: ['heart', 'pitch'], perks: ['dice'] })).toBe(true);
    const [me, ...others] = session.state.players;
    expect(others).toEqual([]);
    expect([me.classId, me.gear.weapon.base, me.gear.offhand.base, me.x, me.y, me.useHeld]).toEqual(['mage', 'wand', 'tome', before.x, before.y, true]);
    expect([me.known, me.perks]).toEqual([['heart', 'pitch'], ['dice']]);
    expect(session.state.enemies.some((e) => e.id === me.id)).toBe(false);
    session.update(1 / 60, NO_INPUT);
    session.state.rooms[1].entered = true;
    expect(session.refit('knight')).toBe(false);
    expect(session.state.players[0].classId).toBe('mage');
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

  it('hears an answer once, however slowly the screen is drawn', () => {
    const session = new LocalSession(1, 'knight', undefined, { perks: ['dice'] });
    const me = session.state.players[0];
    me.offer = ['heart', 'lungs', 'edge'];
    session.update(5 / 60, { ...NO_INPUT, choose: 3 });
    expect(me.rerolls).toBe(1);
    expect(me.offer).toHaveLength(3);
    for (const id of ['heart', 'lungs', 'edge']) expect(me.offer).not.toContain(id);
  });

  it('does not run on to catch up after the tab has been out of sight', () => {
    const session = new LocalSession();
    session.update(3600, NO_INPUT);
    expect(session.state.tick).toBeLessThan(8);
  });
});
