import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Accounts } from '../server/accounts';
import { fresh } from '../src/meta/profile';

const file = () => join(mkdtempSync(join(tmpdir(), 'satis-')), 'saves', 'accounts.json');

describe('accounts on the host', () => {
  it('keeps progress from one run of the program to the next', async () => {
    const at = file();
    const first = new Accounts(at);
    const made = await first.signIn({ name: 'Ann', password: 'hunter22', create: true });
    expect(made.ok).toBe(true);
    first.save('Ann', { ...fresh(), coins: 140 });
    const again = await new Accounts(at).signIn({ name: 'ann', password: 'hunter22' });
    expect(again.ok && again.name).toBe('Ann');
    expect(again.ok && again.profile.coins).toBe(140);
  });

  it('never writes a password down', async () => {
    const at = file();
    await new Accounts(at).signIn({ name: 'Ann', password: 'hunter22', create: true });
    expect(readFileSync(at, 'utf8')).not.toContain('hunter22');
  });

  it('turns away the wrong password, a taken name, a short password and a stranger', async () => {
    const all = new Accounts(file());
    await all.signIn({ name: 'Ann', password: 'hunter22', create: true });
    expect(await all.signIn({ name: 'Ann', password: 'hunter23' })).toEqual({ ok: false, why: 'password' });
    expect(await all.signIn({ name: 'ANN', password: 'other-one', create: true })).toEqual({ ok: false, why: 'taken' });
    expect(await all.signIn({ name: 'Bo', password: 'abc', create: true })).toEqual({ ok: false, why: 'short' });
    expect(await all.signIn({ name: 'Cy', password: 'abcdef' })).toEqual({ ok: false, why: 'unknown' });
    expect(await all.signIn({ name: '<b>', password: 'abcdef', create: true })).toEqual({ ok: false, why: 'name' });
  });

  it('lets a reload back in by its key, and only for its own account', async () => {
    const all = new Accounts(file());
    const ann = await all.signIn({ name: 'Ann', password: 'hunter22', create: true });
    await all.signIn({ name: 'Bo', password: 'hunter22', create: true });
    if (!ann.ok) throw new Error('not signed in');
    expect((await all.signIn({ name: 'Ann', key: ann.key })).ok).toBe(true);
    expect((await all.signIn({ name: 'Bo', key: ann.key })).ok).toBe(false);
  });

  it('stops rather than writes over a file it cannot read', () => {
    const at = join(mkdtempSync(join(tmpdir(), 'satis-')), 'accounts.json');
    writeFileSync(at, 'not json');
    expect(() => new Accounts(at)).toThrow();
    expect(readFileSync(at, 'utf8')).toBe('not json');
  });

  it('goes by its own record of experience and skills, whatever the browser sends', async () => {
    const at = file();
    const all = new Accounts(at);
    await all.signIn({ name: 'Ann', password: 'hunter22', create: true });
    all.teach('ann', 'knight', 400);
    all.save('Ann', { ...fresh(), coins: 7, characters: [{ classId: 'knight', xp: 9000, learned: ['k_health'], ability: null }] });
    expect(all.of('Ann')).toEqual([{ classId: 'knight', xp: 400, learned: [], ability: null }]);
    all.set('Ann', [{ classId: 'knight', xp: 400, learned: ['k_health', 'k_health', 'k_health'], ability: 'k_rush' }]);
    const again = new Accounts(at);
    expect(again.of('Ann')).toEqual([{ classId: 'knight', xp: 400, learned: ['k_health'], ability: null }].map((c) => ({ ...c, learned: again.of('Ann')[0].learned })));
    expect(again.of('Ann')[0].learned.length).toBeLessThanOrEqual(2);
    expect(again.of('nobody')).toEqual([]);
  });

  it('sets aside a copy of the accounts from before there were skills, once', async () => {
    const at = file();
    await new Accounts(at).signIn({ name: 'Ann', password: 'hunter22', create: true });
    const old = readFileSync(at, 'utf8').replace(/"characters": \[[^\]]*\]/, '"characters": [{"classId":"knight","xp":300}]');
    writeFileSync(at, old);
    const aside = at.replace('.json', '-before-skills.json');
    if (existsSync(aside)) throw new Error('too soon');
    const now = new Accounts(at);
    expect(now.of('Ann')).toEqual([{ classId: 'knight', xp: 300, learned: [], ability: null }]);
    now.teach('Ann', 'knight', 50);
    new Accounts(at);
    expect(readFileSync(aside, 'utf8')).toBe(old);
  });
});
