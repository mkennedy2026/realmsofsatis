import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Accounts } from '../server/accounts';
import { MAX_HEROES, characterOf, cleanCharacters, forget, keyOf, makeHero, teach, train, type Character } from '../src/meta/characters';
import { cleanProfile, count, fresh, fromCode, setOut, settle, toCode } from '../src/meta/profile';

const look = { face: 1, hair: 2, beard: 3, skin: 4, hairColour: 5, cloth: 2 };
const old = { coins: 50, characters: [{ classId: 'knight', xp: 900, learned: ['k_health'] }, { classId: 'mage', xp: 500 }] };

describe('hero slots', () => {
  it('takes every class of an old save as a hero, with nothing lost', () => {
    const p = cleanProfile(old);
    expect(p.coins).toBe(50);
    expect(p.characters.map((c) => [keyOf(c), c.xp, c.learned])).toEqual([['knight', 900, ['k_health']], ['mage', 500, []]]);
    expect(cleanProfile(p)).toEqual(p);
  });

  it('gives a run broken off by an older version to the hero of that class', () => {
    const p = cleanProfile({ ...old, run: { coins: 3, classId: 'archer', xp: 70 } });
    settle(p);
    expect(characterOf(p.characters, 'archer').xp).toBe(70);
  });

  it('keeps two heroes of one class apart, and no more than five in all', () => {
    const all: Character[] = [];
    const a = makeHero(all, { name: ' Aldric ', classId: 'knight', look }, 'h1')!;
    makeHero(all, { name: 'Bram', classId: 'knight', look }, 'h2');
    expect(a.name).toBe('Aldric');
    teach(all, 'h2', 900);
    expect([characterOf(all, 'h1').xp, characterOf(all, 'h2').xp]).toEqual([0, 900]);
    expect(train(all, 'h2', { act: 'learn', id: 'k_health' })).toBe(true);
    expect(characterOf(all, 'h1').learned).toEqual([]);
    expect(cleanCharacters(all, count)).toEqual(all);
    for (const id of ['h3', 'h4', 'h5']) expect(makeHero(all, { name: id, classId: 'mage', look }, id)).not.toBeNull();
    expect(makeHero(all, { name: 'six', classId: 'mage', look }, 'h6')).toBeNull();
    expect(all).toHaveLength(MAX_HEROES);
    expect(forget(all, 'h3')).toBe(true);
    expect(all.map(keyOf)).toEqual(['h1', 'h2', 'h4', 'h5']);
    expect(makeHero([], { name: '  ', classId: 'mage', look }, 'h9')).toBeNull();
  });

  it('gives what a run taught to the hero who ran it', () => {
    const p = fresh();
    makeHero(p.characters, { name: 'A', classId: 'knight', look }, 'h1');
    makeHero(p.characters, { name: 'B', classId: 'knight', look }, 'h2');
    setOut(p, false, 'knight', 'h2');
    p.run!.xp = 40;
    const again = cleanProfile(p);
    settle(again);
    expect(again.characters.map((c) => c.xp)).toEqual([0, 40]);
  });

  it('carries heroes in a save code, and still reads an old one', () => {
    const p = cleanProfile(old);
    makeHero(p.characters, { name: 'Sera ✦', classId: 'mage', look, arms: { weapon: 'wand', offhand: 'charm' } }, 'h1');
    expect(fromCode(toCode(p))!.characters).toEqual(p.characters);
    // Written by 1.16.0: coins 50, a level or two of knight and mage.
    const before = toCode(cleanProfile(old));
    expect(fromCode(before)!.characters).toEqual(cleanProfile(old).characters);
  });

  it('lets a host add, rename and dismiss heroes without taking the browser’s word for experience', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'satis-')), 'accounts.json');
    const all = new Accounts(file);
    await all.signIn({ name: 'Ann', password: 'hunter22', create: true });
    all.teach('Ann', 'knight', 400);
    const mine = cleanCharacters(all.of('Ann'), count);
    const sent = structuredClone(mine);
    sent[0].name = 'Old Sir';
    makeHero(sent, { name: 'New', classId: 'knight', look }, 'h1');
    sent[1].xp = 9999;
    all.save('Ann', { ...fresh(), characters: sent });
    expect(all.of('Ann').map((c) => [keyOf(c), c.xp, c.name])).toEqual([['knight', 400, 'Old Sir'], ['h1', 0, 'New']]);
    all.save('Ann', { ...fresh(), characters: [] });
    expect(all.of('Ann')).toHaveLength(2);
  });

  it('sets the accounts from before there were heroes aside, once', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'satis-')), 'accounts.json');
    writeFileSync(file, JSON.stringify([{ name: 'Ann', salt: 'a', hash: 'b', profile: old }]));
    new Accounts(file);
    expect(existsSync(file.replace('.json', '-before-heroes.json'))).toBe(true);
  });
});
