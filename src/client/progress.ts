/** The player's own record of coins and unlocks, kept in this browser. What it means is in src/meta/profile.ts. */
import type { BaseId } from '../sim/data/arms';
import type { ClassId, Gear, Slot } from '../sim/types';
import type { Unlocked } from '../sim/world';
import { characterOf, cleanCharacters, keyOf, wornOf, type Character } from '../meta/characters';
import { START, boonsOf, count, cleanProfile, fitted, fresh, gearFor, has, perksOf, setOut, settle, type Profile } from '../meta/profile';
import { saveSettings, settings } from './settings';

const KEY = 'realms-of-satis-progress';
const GEAR_BACKUP = `${KEY}-before-gear`;

/** Where progress is kept when it belongs to an account on a host's computer and not to this browser. */
let account: ((p: Profile) => void) | null = null;

function beforeGear(saved: string): unknown {
  try {
    const previous = JSON.parse(saved) as Partial<Profile> | null;
    return previous && typeof previous === 'object' && previous.gearVersion !== START ? previous : null;
  } catch {
    return null;
  }
}

function backupGear(saved: string): void {
  if (localStorage.getItem(GEAR_BACKUP) === null) localStorage.setItem(GEAR_BACKUP, saved);
}

/** A record from before the last fresh start is kept under another name, and everyone begins again. */
function setAside(): void {
  try {
    const saved = localStorage.getItem(KEY);
    if (!saved) return;
    if (!saved.includes('"look"') && localStorage.getItem(`${KEY}-before-heroes`) === null) localStorage.setItem(`${KEY}-before-heroes`, saved);
    const previous = beforeGear(saved);
    if (previous) {
      backupGear(saved);
      localStorage.setItem(KEY, JSON.stringify(fresh()));
    }
  } catch {
    // Nothing is kept here anyway.
  }
}
setAside();

function read(): Profile | null {
  if (account) return null;
  try {
    const saved = localStorage.getItem(KEY);
    return saved === null || beforeGear(saved) ? null : cleanProfile(JSON.parse(saved));
  } catch {
    return null;
  }
}

/** Always the same object, so that anyone may hold on to it. */
export const progress: Profile = read() ?? fresh();

/** False once the browser has refused to keep anything, as private windows may. */
export let keeping = true;

function write(): void {
  if (account) return account(progress);
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && beforeGear(saved)) backupGear(saved);
    localStorage.setItem(KEY, JSON.stringify(progress));
    keeping = true;
  } catch {
    keeping = false;
  }
}

/** Every change goes through here. It starts from what is saved, in case another tab has been at it. */
export function change<T>(act: (p: Profile) => T): T {
  if (keeping) Object.assign(progress, read() ?? progress);
  fitSettings();
  const result = act(progress);
  write();
  fitSettings();
  return result;
}

/** In place of all there is. */
export function replaceProgress(p: Profile): void {
  Object.assign(progress, cleanProfile(p));
  write();
  fitSettings();
}

/** Nobody goes down as someone they have not unlocked, or with something they have not. */
function fitSettings(): void {
  const { loadouts } = settings;
  let changed = false;
  // A hero from before there were heroes goes down with what their class did.
  for (const hero of progress.characters) hero.arms ??= { ...loadouts[hero.classId] };
  const hero = activeHero() ?? progress.characters.find((c) => c.classId === settings.classId) ?? progress.characters[0];
  if (hero) {
    changed = settings.heroId !== keyOf(hero) || settings.classId !== hero.classId || JSON.stringify(loadouts[hero.classId]) !== JSON.stringify(hero.arms);
    settings.heroId = keyOf(hero);
    settings.classId = hero.classId;
    loadouts[hero.classId] = { ...hero.arms! };
  } else if (!has(progress, `class:${settings.classId}`)) {
    settings.classId = 'knight';
    changed = true;
  }
  for (const [classId, arms] of Object.entries(loadouts) as [ClassId, Record<Slot, BaseId>][]) {
    const good = fitted(progress, { ...characterOf([], classId), arms }).arms!;
    for (const slot of ['weapon', 'offhand'] as const) {
      if (good[slot] === arms[slot]) continue;
      arms[slot] = good[slot];
      changed = true;
    }
  }
  if (changed) saveSettings();
}

/** The hero who has been picked, if there is one of the class that is picked. */
export const activeHero = (): Character | undefined => progress.characters.find((c) => keyOf(c) === settings.heroId && c.classId === settings.classId);

/** What the record of whoever plays this class is known by: the picked hero, or else the first of the class. */
export function who(classId: ClassId = settings.classId): string {
  const mine = activeHero();
  const hero = mine?.classId === classId ? mine : progress.characters.find((c) => c.classId === classId);
  return hero ? keyOf(hero) : classId;
}

export function selectHero(hero: Character): void {
  settings.heroId = keyOf(hero);
  settings.classId = hero.classId;
  if (hero.arms) settings.loadouts[hero.classId] = { ...hero.arms };
  saveSettings();
}

/** Coins from a run that was cut short by the page closing. */
export let rescued = progress.run ? change(settle) : 0;
fitSettings();

/**
 * Takes up an account in place of what this browser holds, which is left as it is.
 * Every change from here on is handed to `save`.
 */
export function useAccount(profile: unknown, save: (p: Profile) => void): void {
  account = save;
  keeping = true;
  Object.assign(progress, cleanProfile(profile));
  rescued = progress.run ? change(settle) : 0;
  fitSettings();
}

/** Asks the browser not to clear this away when it is short of room. It may well say no. */
export function askToKeep(): void {
  void navigator.storage?.persist?.().catch(() => false);
}

/** Tells of changes made in another tab. */
export function watchProgress(changed: () => void): void {
  window.addEventListener('storage', (e) => {
    if (account || e.key !== KEY) return;
    Object.assign(progress, read() ?? fresh());
    fitSettings();
    changed();
  });
}

const fittedHero = (classId: ClassId): Character => {
  const c = characterOf(progress.characters, who(classId));
  return fitted(progress, { ...c, arms: c.arms ?? settings.loadouts[classId] });
};

/** The plain arms of the selected hero. */
export const startingGear = (classId: ClassId): Gear => gearFor(progress, classId, fittedHero(classId).arms!);

/** What they have unlocked and learned that the game itself needs to know of. */
export function unlocked(classId: ClassId = settings.classId): Omit<Unlocked, 'look'> {
  const c = fittedHero(classId);
  const { xp, learned, ability } = c;
  return { known: boonsOf(progress), perks: perksOf(progress), xp, skills: { learned, ability }, worn: wornOf(c) };
}

/** In solo the browser keeps the selected hero's record; in multiplayer the host does. */
export function localKit(classId: ClassId = settings.classId): Unlocked {
  return { ...unlocked(classId), look: characterOf(progress.characters, who(classId)).look };
}

/** The host has said what each class has learned. It is the host's to keep, so it is only taken note of here. */
export function taught(characters: unknown): void {
  progress.characters = cleanCharacters(characters, count);
  fitSettings();
}

/** Sets out and snapshots the actual local kit. In a party the host alone journals experience and use. */
export function depart(classId: ClassId): Gear {
  return change((p) => {
    settle(p);
    const gear = startingGear(classId);
    setOut(p, false, account ? null : classId, account ? undefined : who(classId), { weapon: gear.weapon.base, offhand: gear.offhand.base });
    return gear;
  });
}
