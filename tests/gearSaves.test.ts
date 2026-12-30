import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Accounts } from '../server/accounts';
import { Room, type Send } from '../src/net/room';
import type { ToPlayer } from '../src/net/protocol';
import * as heroes from '../src/meta/characters';
import { carry, cleanProfile, finish, fresh, fromCode, setOut, settle, toCode } from '../src/meta/profile';
import { plain } from '../src/sim/items';

const knight = (): heroes.Character => ({ classId: 'knight', xp: 0, learned: [], ability: null });

describe('camp gear', () => {
  it('refuses locked or wrong-class gear without changing the hero', () => {
    const p = fresh();
    const c = knight();
    p.characters.push(c);
    expect(heroes.wear?.(p, 'knight', { suit: 'scoutmail' })).toBe(false);
    expect(heroes.wear(p, 'knight', { weapon: 'shortsword' })).toBe(false);
    p.owned.push('suit:scoutmail', 'suit:emberrobe', 'arm:shortsword', 'raise:brute');
    expect(heroes.wear(p, 'knight', { suit: 'emberrobe' })).toBe(false);
    expect(heroes.wear(p, 'knight', { raise: 'brute' })).toBe(false);
    expect(heroes.wear(p, 'knight', { suit: 'scoutmail', weapon: 'shortsword' })).toBe(true);
    expect(heroes.wornOf(c).suit).toBe('scoutmail');
    expect(c.arms?.weapon).toBe('shortsword');
  });

  it('allows marks only for ranks earned, with rank III independent of II', () => {
    const c = knight();
    expect(heroes.mark?.([c], 'knight', 'swornplate', 2, 0)).toBe(false);
    c.mastery = { swornplate: { use: 900, marks: [] } };
    expect(heroes.useOf(c, 'swornplate')).toBe(900);
    expect(heroes.mark([c], 'knight', 'swornplate', 3, 1)).toBe(true);
    expect(heroes.wornOf(c).marks.suit?.[0]).toBeUndefined();
    expect(heroes.wornOf(c).marks.suit?.[1]).toBe(1);
  });
});

describe('runs', () => {
  it('recovers once and credits what was worn at departure, not what was later selected', () => {
    const p = fresh();
    const c = knight();
    p.characters.push(c);
    p.owned.push('arm:shortsword', 'suit:scoutmail');
    heroes.wear(p, 'knight', { weapon: 'shortsword', suit: 'scoutmail' });
    setOut(p, false, 'knight');
    carry(p, 14, 250);
    heroes.wear(p, 'knight', { suit: 'swornplate', weapon: 'armingsword' });
    const recovered = cleanProfile(JSON.parse(JSON.stringify(p)));
    expect(settle(recovered)).toBe(14);
    expect(settle(recovered)).toBe(0);
    const hero = recovered.characters[0];
    expect(hero.xp).toBe(250);
    expect(['shortsword', 'scoutmail', 'heater', 'swornplate', 'armingsword'].map((id) => heroes.useOf(hero, id as never))).toEqual([250, 250, 250, 0, 0]);
  });

  it('credits the raise instead of the grimoire at finish', () => {
    const p = fresh();
    p.owned.push('class:warlock', 'raise:brute');
    p.characters.push({ ...knight(), classId: 'warlock' });
    heroes.wear(p, 'warlock', { raise: 'brute' });
    setOut(p, false, 'warlock');
    finish(p, 50, true, 901);
    settle(p);
    const hero = p.characters[0];
    expect([hero.xp, ...(['bonevestment', 'skullcrook', 'brute', 'grimoire'] as const).map((id) => heroes.useOf(hero, id))]).toEqual([901, 901, 901, 901, 0]);
  });
});

it('refunds retired purchases and a legacy item without repeating the refund', () => {
  const p = cleanProfile({ ...fresh(), coins: 20, owned: ['perk:strongbox', 'perk:satchel', 'arm:deathshead', 'arm:soullantern'], kept: { ...plain('heater'), rarity: 'rare' } });
  expect(p).toMatchObject({ coins: 920, owned: [], kept: null });
  expect(cleanProfile(p)).toEqual(p);
});

it('refuses codes from before the fresh start, and reads every layout of its own', () => {
  const simple = 'SATIS2-WzcsMTIsMywxLCI4Il0.1130hax';
  const skilled = 'SATIS2-WzksMTUsMiwxLCI4MDAwMDAwMDAwMTBjNCIsWyJoZWF0ZXIiLCJyYXJlIiwiT2xkIFNoaWVsZCIsNC41LHt9LFtdXSx7ImtuaWdodCI6WzkwMCwiQSIsIiJdfV0.094szw7';
  const named = 'SATIS2-WzUsNiwxLDAsIiIsW10sW1sia25pZ2h0Iiw5MDAsIkEiLCIiLCJoMSIsIkFubiIsWzAsMCwwLDAsMCwwXSxbImFybWluZ3N3b3JkIiwiaGVhdGVyIl1dXV0.1nfds1s';
  for (const old of [simple, skilled, named]) expect(fromCode(old.replace('SATIS2', 'SATIS1'))).toBeNull();
  expect(fromCode(simple)).toMatchObject({ coins: 7, owned: ['class:archer'], characters: [] });
  const restored = fromCode(skilled)!;
  expect(restored).toMatchObject({ coins: 909, earned: 15, runs: 2, wins: 1, owned: ['class:archer'], kept: null, characters: [{ classId: 'knight', xp: 900, learned: ['k_health'] }] });
  expect(fromCode(toCode(restored))).toEqual(restored);
  expect(fromCode(named)).toMatchObject({ characters: [{ id: 'h1', name: 'Ann', learned: ['k_health'], arms: { weapon: 'armingsword', offhand: 'heater' } }] });
});

it('round-trips extra gear and earned rank choices in a code', () => {
  const p = fresh();
  p.owned.push('class:warlock', 'suit:ironcowl', 'raise:brute');
  const c: heroes.Character = { ...knight(), classId: 'warlock', xp: 900 };
  p.characters.push(c);
  heroes.wear(p, 'warlock', { suit: 'ironcowl', raise: 'brute' });
  c.mastery = { brute: { use: 900, marks: [0, 1] }, ironcowl: { use: 250, marks: [1, 1] } };
  const result = fromCode(toCode(p))!;
  expect(result.owned).toEqual(p.owned);
  expect(heroes.wornOf(result.characters[0])).toEqual({ suit: 'ironcowl', raise: 'brute', marks: { suit: [1], raise: [0, 1] } });
  expect(heroes.useOf(result.characters[0], 'brute')).toBe(900);
});

it('sets an old browser profile aside and begins again, once', async () => {
  const key = 'realms-of-satis-progress';
  const old = JSON.stringify({ coins: 8, owned: ['perk:satchel'], kept: plain('heater'), characters: [], run: { coins: 12, xp: 60, classId: 'knight' } });
  const store = new Map([[key, old]]);
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  try {
    vi.resetModules();
    const first = await import('../src/client/progress');
    expect(store.get(`${key}-before-gear`)).toBe(old);
    expect(first.progress).toMatchObject({ coins: 0, run: null, owned: [], characters: [] });
    vi.resetModules();
    const later = await import('../src/client/progress');
    expect(later.progress).toEqual(first.progress);
    expect(store.get(`${key}-before-gear`)).toBe(old);
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});

it('leaves the old browser record alone if there is not room to back it up', async () => {
  const key = 'realms-of-satis-progress';
  const old = JSON.stringify({ coins: 8, owned: ['perk:satchel'] });
  const store = new Map([[key, old]]);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (k.endsWith('-before-gear')) throw new Error('Quota');
      store.set(k, v);
    },
  });
  try {
    vi.resetModules();
    const current = await import('../src/client/progress');
    current.change((p) => { p.coins++; });
    expect(store.get(key)).toBe(old);
    expect(current.keeping).toBe(false);
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});

it('sets old accounts aside and begins them again, keeping who they are', () => {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'satis-gear-'));
  try {
    const file = join(dir, 'accounts.json');
    const old = JSON.stringify([{ name: 'Ann', salt: '', hash: '', profile: { coins: 5, owned: ['perk:strongbox'], kept: plain('heater'), characters: [{ ...knight(), xp: 100 }], run: { coins: 9, classId: 'knight', xp: 25 } } }]);
    writeFileSync(file, old);
    new Accounts(file);
    expect(readFileSync(join(dir, 'accounts-before-gear.json'), 'utf8')).toBe(old);
    const saved = readFileSync(file, 'utf8');
    expect(JSON.parse(saved)[0]).toMatchObject({ name: 'Ann', profile: { coins: 0, owned: [], kept: null, run: null, characters: [] } });
    new Accounts(file);
    expect(readFileSync(file, 'utf8')).toBe(saved);
    expect(readFileSync(join(dir, 'accounts-before-gear.json'), 'utf8')).toBe(old);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('hosts only record-owned gear and credits the same kit across reconnect and close', async () => {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'satis-gear-'));
  try {
    const file = join(dir, 'accounts.json');
    const accounts = new Accounts(file);
    await accounts.signIn({ name: 'Ann', password: 'satis-test', create: true });
    const sent: heroes.Character = { ...knight(), id: 'h1', xp: 900, suit: 'bastionplate', arms: { weapon: 'broadsword', offhand: 'tower' }, mastery: { swornplate: { use: 900, marks: [1, 1] } } };
    accounts.save('Ann', { ...fresh(), owned: ['suit:scoutmail', 'arm:shortsword'], characters: [sent] });
    expect(accounts.of('Ann')[0]).toMatchObject({ xp: 0 });
    expect(heroes.useOf(accounts.of('Ann')[0], 'swornplate')).toBe(0);
    const room = new Room('v', 'key', () => 1929, 1, accounts);
    const messages: ToPlayer[] = [];
    const from: Send = (m) => messages.push(m);
    const hello = { t: 'hello', version: 'v', token: 'Ann', hostKey: 'key', classId: 'knight', hero: 'h1', brought: { weapon: plain('broadsword') }, unlocked: { worn: { suit: 'bastionplate', marks: { suit: [1, 1] } } } } as const;
    room.receive(from, hello);
    expect(room.state.players[0].worn).toEqual({ suit: 'swornplate', marks: {} });
    expect(room.state.players[0].gear.weapon.base).toBe('armingsword');
    room.receive(from, { t: 'restore', characters: [sent] });
    room.receive(from, { t: 'gear', hero: 'h1', mark: { id: 'swornplate', rank: 2, pick: 1 } });
    room.receive(from, { t: 'gear', hero: 'h1', wear: { suit: 'bastionplate', weapon: 'broadsword' } });
    expect(messages.at(-1)?.t).toBe('record');
    expect(heroes.useOf(accounts.of('Ann')[0], 'swornplate')).toBe(0);
    expect(room.state.players[0].worn).toEqual({ suit: 'swornplate', marks: {} });
    room.receive(from, { t: 'gear', hero: 'h1', wear: { suit: 'scoutmail', weapon: 'shortsword' } });
    room.receive(from, { t: 'start', difficulty: 'knight' });
    room.state.rooms.find((r) => r.id > 0)!.entered = true;
    room.state.xp = 250;
    room.tick();
    expect(heroes.useOf(new Accounts(file).of('Ann')[0], 'scoutmail')).toBe(250);
    room.receive(from, { t: 'gear', hero: 'h1', wear: { suit: 'swornplate' } });
    room.receive((() => {}) as Send, { ...hello, token: 'Other', hostKey: 'nobody' });
    room.leave(from);
    room.receive(from, hello);
    expect(room.state.players.find((one) => one.worn.suit === 'scoutmail')?.gear.weapon.base).toBe('shortsword');
    room.state.xp = 280;
    room.close();
    room.close();
    const actual = new Accounts(file).of('Ann')[0];
    expect((['scoutmail', 'shortsword', 'heater', 'swornplate'] as const).map((id) => heroes.useOf(actual, id))).toEqual([280, 280, 280, 0]);
    room.receive(from, { t: 'stop' });
    room.receive(from, { t: 'gear', hero: 'h1', mark: { id: 'scoutmail', rank: 2, pick: 1 } });
    room.receive(from, { t: 'gear', hero: 'h1', mark: { id: 'scoutmail', rank: 3, pick: 0 } });
    expect(heroes.wornOf(new Accounts(file).of('Ann')[0]).marks.suit).toEqual([1]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
