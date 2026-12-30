/**
 * Accounts, kept in one file on the host's computer. A password is never written down, only a
 * salted scrypt of it. The coins and unlocks of an account are the browser's own word for them: this
 * is a game among friends, and the checking is only that they are well formed. For gear, the host
 * validates the equipped choices against those unlocks and keeps marks and use itself, as with XP.
 */
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { MAX_HEROES, cleanCharacters, keyOf, teach, type Character, type RunWear } from '../src/meta/characters';
import { START, cleanProfile, count, fitted, fresh, settle, type Profile } from '../src/meta/profile';
import type { Book } from '../src/net/room';
import type { Refusal } from '../src/net/protocol';

interface Account {
  name: string;
  salt: string;
  hash: string;
  profile: Profile;
}

export type Signed = { ok: true; name: string; key: string; profile: Profile } | { ok: false; why: Refusal };

const NAME = /^[A-Za-z0-9 _-]{2,20}$/;
const SHORTEST = 4;

const hashed = (password: string, salt: string): Promise<Buffer> => new Promise((resolve, reject) => scrypt(password, salt, 32, (e, key) => (e ? reject(e) : resolve(key))));

/**
 * The browser may name its heroes, change their appearance and make new ones, which start with nothing. What they
 * have learned stays as the host has it, and none is taken away here: that has to be asked for.
 */
function merged(kept: Character[], next: Profile): Character[] {
  const sent = next.characters;
  const theirs = new Map(sent.map((c) => [keyOf(c), c]));
  const known = new Set(kept.map(keyOf));
  const dressed = kept.map((c) => {
    const s = theirs.get(keyOf(c));
    return s && s.classId === c.classId ? { ...c, ...(s.name ? { name: s.name } : {}), ...(s.look ? { look: s.look } : {}), ...(!c.arms && s.arms ? { arms: fitted(next, s).arms } : {}) } : c;
  });
  const made = sent.filter((c) => c.id && !known.has(c.id)).map((c): Character => ({
    id: c.id, classId: c.classId, name: c.name, look: c.look,
    ...(c.arms ? { arms: fitted(next, c).arms } : {}), xp: 0, learned: [], ability: null,
  }));
  return [...dressed, ...made].slice(0, MAX_HEROES);
}

export class Accounts implements Book {
  private readonly all = new Map<string, Account>();
  /** Keys given out since the program started, and whose they are. */
  private readonly keys = new Map<string, string>();

  constructor(private readonly file: string) {
    if (!existsSync(file)) return;
    // A file that will not read is left alone and the program stops: better that than writing over everyone's progress.
    const text = readFileSync(file, 'utf8');
    // As it was before there were skills, set aside once, in case it is ever wanted.
    const aside = file.replace(/(\.json)?$/, '-before-skills.json');
    if (!text.includes('"learned"') && !existsSync(aside)) copyFileSync(file, aside);
    const before = file.replace(/(\.json)?$/, '-before-heroes.json');
    if (!text.includes('"look"') && !existsSync(before)) copyFileSync(file, before);
    const accounts = JSON.parse(text) as Account[];
    const migrate = accounts.some((a) => a.profile?.gearVersion !== START);
    const gear = file.replace(/(\.json)?$/, '-before-gear.json');
    if (migrate && !existsSync(gear)) copyFileSync(file, gear);
    let recovered = false;
    for (const a of accounts) {
      // The name and password stay good. What came before the last fresh start is only in the file set aside.
      const profile = a.profile?.gearVersion === START ? cleanProfile(a.profile) : fresh();
      // Only a run read from the host's own disk may contain XP. Browser saves journal the purse alone.
      if (profile.run?.classId && profile.run.xp) {
        settle(profile);
        recovered = true;
      }
      this.all.set(a.name.toLowerCase(), { ...a, profile });
    }
    if (migrate || recovered) this.write();
  }

  /** Set while a write that failed waits to be tried again. */
  private again: ReturnType<typeof setTimeout> | null = null;

  private write(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    // Whole or not at all.
    writeFileSync(`${this.file}.new`, JSON.stringify([...this.all.values()], null, 1), { mode: 0o600 });
    // Something else on the computer may have the file open for a moment. It is all still in memory: the next change writes it again.
    for (let tries = 1; ; tries++) {
      try {
        return renameSync(`${this.file}.new`, this.file);
      } catch (e) {
        if (tries < 5) continue;
        console.error('Progress could not be written just now:', e instanceof Error ? e.message : e);
        if (!this.again) this.again = setTimeout(() => { this.again = null; this.write(); }, 500);
        return;
      }
    }
  }

  async signIn({ name, password, key, create }: { name: unknown; password?: unknown; key?: unknown; create?: unknown }): Promise<Signed> {
    if (typeof name !== 'string' || !NAME.test(name.trim())) return { ok: false, why: 'name' };
    const id = name.trim().toLowerCase();
    if (create === true) {
      if (typeof password !== 'string' || password.length < SHORTEST || password.length > 200) return { ok: false, why: 'short' };
      if (this.all.has(id)) return { ok: false, why: 'taken' };
      const salt = randomBytes(16).toString('hex');
      const hash = (await hashed(password, salt)).toString('hex');
      if (this.all.has(id)) return { ok: false, why: 'taken' };
      this.all.set(id, { name: name.trim(), salt, hash, profile: fresh() });
      this.write();
    } else {
      const account = this.all.get(id);
      if (typeof key !== 'string' || this.keys.get(key) !== id) {
        if (!account) return { ok: false, why: 'unknown' };
        if (typeof password !== 'string' || password.length > 200 || !timingSafeEqual(await hashed(password, account.salt), Buffer.from(account.hash, 'hex'))) return { ok: false, why: 'password' };
      }
    }
    const account = this.all.get(id);
    if (!account) return { ok: false, why: 'unknown' };
    const next = randomBytes(18).toString('hex');
    this.keys.set(next, id);
    return { ok: true, name: account.name, key: next, profile: account.profile };
  }

  save(name: string, profile: unknown): void {
    const account = this.all.get(name.toLowerCase());
    if (!account || typeof profile !== 'object' || !profile) return;
    const next = cleanProfile(profile);
    account.profile = { ...next, characters: merged(account.profile.characters, next) };
    if (account.profile.run) account.profile.run = { coins: account.profile.run.coins, classId: null, xp: 0, brought: null };
    this.write();
  }

  profile(name: string): Profile | undefined {
    return this.all.get(name.toLowerCase())?.profile;
  }

  of(name: string): Character[] {
    return this.profile(name)?.characters ?? [];
  }

  teach(name: string, who: string, xp: number, worn?: RunWear): void {
    const account = this.all.get(name.toLowerCase());
    if (!account) return;
    teach(account.profile.characters, who, xp, worn);
    this.write();
  }

  set(name: string, characters: unknown): void {
    const account = this.all.get(name.toLowerCase());
    if (!account) return;
    account.profile.characters = cleanCharacters(characters, count);
    this.write();
  }
}
