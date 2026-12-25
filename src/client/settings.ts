/** What the player has chosen, kept between visits where the browser allows it. */
import { CLASSES } from '../sim/data/classes';
import { DIFFICULTIES, type DifficultyId } from '../sim/data/difficulty';
import type { ClassId } from '../sim/types';
import { readBindings, type Bindings } from './input/bindings';

const KEY = 'realms-of-satis';

export interface Settings {
  /** 0..1 */
  volume: number;
  /** 0..1, on top of the volume. */
  music: number;
  difficulty: DifficultyId;
  classId: ClassId;
  bindings: Bindings;
}

/** Makes settings out of whatever was saved, by this version or any other. */
export function readSettings(raw: unknown): Settings {
  const saved = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const { volume, music, difficulty, classId } = saved;
  return {
    volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? volume : 0.8,
    music: typeof music === 'number' && music >= 0 && music <= 1 ? music : 0.7,
    difficulty: typeof difficulty === 'string' && Object.hasOwn(DIFFICULTIES, difficulty) ? (difficulty as DifficultyId) : 'knight',
    classId: typeof classId === 'string' && Object.hasOwn(CLASSES, classId) ? (classId as ClassId) : 'knight',
    bindings: readBindings(saved.bindings),
  };
}

function load(): Settings {
  try {
    return readSettings(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return readSettings({});
  }
}

export const settings: Settings = load();

export function saveSettings(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private windows may refuse. The choice still holds until the page closes.
  }
}
