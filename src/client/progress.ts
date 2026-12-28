/** The player's own record of coins and unlocks, kept in this browser. What it means is in src/meta/profile.ts. */
import { USUAL, choices, usable, type BaseId } from '../sim/data/arms';
import type { ClassId, Gear, Slot } from '../sim/types';
import type { Unlocked } from '../sim/world';
import { characterOf, cleanCharacters } from '../meta/characters';
import { boonsOf, count, cleanProfile, fresh, gearFor, has, perksOf, setOut, settle, type Profile } from '../meta/profile';
import { saveSettings, settings } from './settings';

const KEY = 'realms-of-satis-progress';

/** Where progress is kept when it belongs to an account on a host's computer and not to this browser. */
let account: ((p: Profile) => void) | null = null;

function read(): Profile | null {
  if (account) return null;
  try {
    const saved = localStorage.getItem(KEY);
    return saved === null ? null : cleanProfile(JSON.parse(saved));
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
    localStorage.setItem(KEY, JSON.stringify(progress));
    keeping = true;
  } catch {
    keeping = false;
  }
}

/** Every change goes through here. It starts from what is saved, in case another tab has been at it. */
export function change<T>(act: (p: Profile) => T): T {
  if (keeping) Object.assign(progress, read() ?? progress);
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
  if (!has(progress, `class:${settings.classId}`)) {
    settings.classId = 'knight';
    changed = true;
  }
  for (const [classId, arms] of Object.entries(loadouts) as [ClassId, Record<Slot, BaseId>][]) {
    for (const slot of ['weapon', 'offhand'] as const) {
      if (has(progress, `arm:${arms[slot]}`) && choices(classId, slot).includes(arms[slot])) continue;
      arms[slot] = USUAL[classId][slot];
      changed = true;
    }
  }
  if (changed) saveSettings();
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
    changed();
  });
}

/** Whether what is in the strongbox would go down with this class. */
export const bringing = (classId: ClassId): boolean => settings.brings && progress.kept !== null && usable(progress.kept.base, classId);

/** What someone of this class takes down with them. */
export const startingGear = (classId: ClassId): Gear => gearFor(progress, classId, settings.loadouts[classId], bringing(classId));

/** What they have unlocked and learned that the game itself needs to know of. */
export function unlocked(classId: ClassId = settings.classId): Unlocked {
  const { xp, learned, ability } = characterOf(progress.characters, classId);
  return { known: boonsOf(progress), perks: perksOf(progress), xp, skills: { learned, ability } };
}

/** The host has said what each class has learned. It is the host's to keep, so it is only taken note of here. */
export function taught(characters: unknown): void {
  progress.characters = cleanCharacters(characters, count);
}

/** Sets out: whatever run came before is over, and what comes along has left the strongbox. */
export function depart(classId: ClassId): Gear {
  return change((p) => {
    settle(p);
    const gear = startingGear(classId);
    setOut(p, bringing(classId), classId);
    return gear;
  });
}
