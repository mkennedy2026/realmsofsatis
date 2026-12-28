/**
 * Accounts, kept in one file on the host's computer. A password is never written down, only a
 * salted scrypt of it. What an account has earned is the browser's own word for it: this is a game
 * among friends, and the checking is only that it is well formed.
 */
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { cleanProfile, fresh, type Profile } from '../src/meta/profile';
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

export class Accounts {
  private readonly all = new Map<string, Account>();
  /** Keys given out since the program started, and whose they are. */
  private readonly keys = new Map<string, string>();

  constructor(private readonly file: string) {
    if (!existsSync(file)) return;
    // A file that will not read is left alone and the program stops: better that than writing over everyone's progress.
    for (const a of JSON.parse(readFileSync(file, 'utf8')) as Account[]) this.all.set(a.name.toLowerCase(), { ...a, profile: cleanProfile(a.profile) });
  }

  private write(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    // Whole or not at all.
    writeFileSync(`${this.file}.new`, JSON.stringify([...this.all.values()], null, 1), { mode: 0o600 });
    renameSync(`${this.file}.new`, this.file);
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
    account.profile = cleanProfile(profile);
    this.write();
  }
}
