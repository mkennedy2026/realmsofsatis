import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Accounts } from '../server/accounts';
import { localKit, progress, selectHero } from '../src/client/progress';
import { settings } from '../src/client/settings';
import { defaultLook, LOOKS, type Character, type Look } from '../src/meta/characters';
import { fresh, fromCode, toCode } from '../src/meta/profile';
import { OnlineSession } from '../src/net/online';
import { EVERY, type ToHost, type ToPlayer } from '../src/net/protocol';
import { Room } from '../src/net/room';
import { LocalSession } from '../src/net/session';
import { CLASS_IDS } from '../src/sim/data/classes';

const original: Look = { face: 0, hair: 4, beard: 4, skin: 1, hairColour: 2, cloth: 0 };
const old: Look = { face: 3, hair: 0, beard: 0, skin: 4, hairColour: 5, cloth: 3 };
const hero = (id: string, look?: Look): Character => ({ id, classId: 'knight', xp: 0, learned: [], ability: null, look });
const initial = { characters: progress.characters, hero: settings.heroId, classId: settings.classId };
const dirs: string[] = [];
afterEach(() => {
  progress.characters = initial.characters;
  settings.heroId = initial.hero;
  settings.classId = initial.classId;
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('solo hero appearance', () => {
  it('uses the original art when a player has no saved look', () => {
    for (const classId of CLASS_IDS) expect(defaultLook(classId)).toEqual(original);
    expect(LOOKS.hair).toEqual(['Shaved', 'Cropped', 'Long', 'Braided', 'Original']);
    expect(LOOKS.beard).toEqual(['None', 'Stubble', 'Full', 'Forked', 'Original']);
    expect(new LocalSession().state.players[0].look).toEqual(original);
  });

  it('takes the selected hero’s explicit old appearance into camp and the run', () => {
    const a = hero('h1', old);
    const b = hero('h2');
    progress.characters = [a, b];
    selectHero(a);
    const session = new LocalSession(1, 'knight', undefined, localKit());
    expect(session.state.players[0].look).toEqual(old);
    expect(session.state.players[0].look).not.toBe(a.look);
    selectHero(b);
    expect(session.refit('knight', undefined, localKit())).toBe(true);
    expect(session.state.players[0].look).toEqual(original);
    selectHero(a);
    session.restart('lord', 'knight', undefined, localKit());
    expect(session.state.players[0].look).toEqual(old);
  });
});

async function account() {
  const dir = mkdtempSync(join(tmpdir(), 'satis-hero-look-'));
  dirs.push(dir);
  const file = join(dir, 'accounts.json');
  const accounts = new Accounts(file);
  await accounts.signIn({ name: 'Ann', password: 'test-only', create: true });
  return { accounts, file };
}

function connect(room: Room, token: string, host = false, selected?: string) {
  function send(message: ToPlayer) {
    session.receive(JSON.parse(JSON.stringify(message)) as ToPlayer);
  }
  // Exercise the untrusted wire boundary, including fields the real client never sends.
  const say = (message: unknown) => room.receive(send, JSON.parse(JSON.stringify(message)) as ToHost);
  const session = new OnlineSession({ send: say });
  say({ t: 'hello', version: 'v', token, hostKey: host ? 'key' : undefined, classId: 'knight', hero: selected, look: old, unlocked: { look: old } });
  return { session, say, drop: () => room.leave(send) };
}

const seen = (s: OnlineSession, id: string) => s.state.players.find((player) => player.playerId === id)?.look;
const broadcast = (room: Room) => { for (let i = 0; i < EVERY; i++) room.tick(); };

describe('hosted hero appearance', () => {
  it('validates each saved palette index without coercion and ignores unknown fields', async () => {
    const { accounts, file } = await account();
    accounts.save('Ann', { ...fresh(), characters: [{ ...hero('h1'), look: { face: '2', hair: 4, beard: 'length', skin: -1, hairColour: 1.5, cloth: 7, extra: true } }] });
    expect(new Accounts(file).of('Ann')[0].look).toEqual(original);
  });

  it('preserves explicit old looks through save codes and saves with no appearance field', async () => {
    const { accounts } = await account();
    const profile = { ...fresh(), characters: [hero('h1', old), hero('h2')] };
    const restored = fromCode(toCode(profile))!;
    expect(restored.characters.map((c) => c.look)).toEqual([old, undefined]);
    accounts.save('Ann', restored);
    accounts.save('Ann', { ...fresh(), characters: [hero('h1')] });
    expect(accounts.of('Ann')[0].look).toEqual(old);
  });

  it('uses the host’s selected records in snapshots and camp refit deltas, not client-supplied looks', async () => {
    const { accounts } = await account();
    accounts.save('Ann', { ...fresh(), characters: [hero('h1', old), hero('h2')] });
    const room = new Room('v', 'key', () => 12345, 1, accounts);
    const host = connect(room, 'Ann', true, 'h2');
    const guest = connect(room, 'Bo');
    const { localId } = host.session;
    expect(seen(host.session, localId)).toEqual(original);
    expect(seen(guest.session, localId)).toEqual(original);
    expect(seen(guest.session, guest.session.localId)).toEqual(original);
    broadcast(room);
    host.say({ t: 'loadout', classId: 'knight', hero: 'h1', look: original, unlocked: { look: original } });
    broadcast(room);
    expect(seen(host.session, localId)).toEqual(old);
    expect(seen(guest.session, localId)).toEqual(old);
    host.session.restart('lord');
    expect(seen(guest.session, localId)).toEqual(old);
  });

  it('keeps the run’s appearance when a guest reconnects', async () => {
    const { accounts } = await account();
    accounts.save('Ann', { ...fresh(), characters: [hero('h1', old), hero('h2')] });
    const room = new Room('v', 'key', () => 12345, 1, accounts);
    const host = connect(room, 'Bo', true);
    const guest = connect(room, 'Ann', false, 'h1');
    host.session.restart('knight');
    guest.drop();
    const back = connect(room, 'Ann', false, 'h2');
    expect(back.session.fresh).toBe(false);
    expect(seen(back.session, back.session.localId)).toEqual(old);
    broadcast(room);
    expect(seen(host.session, back.session.localId)).toEqual(old);
  });
});
