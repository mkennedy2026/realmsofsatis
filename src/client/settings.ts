/** What the player has chosen, kept between visits where the browser allows it. */
import { BASES, USUAL, usable, type BaseId } from '../sim/data/arms';
import { CLASSES, CLASS_IDS } from '../sim/data/classes';
import { DIFFICULTIES, type DifficultyId } from '../sim/data/difficulty';
import type { ClassId, Slot } from '../sim/types';
import { readBindings, type Bindings } from './input/bindings';

const KEY = 'realms-of-satis';
export const HUD_SIZE = { min: 0.8, max: 1.75, initial: 1.25 } as const;

/** How much flies about. most: never more than this many at once; scale: of what a blow throws at High. */
export const PARTICLES = {
  off: { name: 'Off', most: 0, scale: 0 },
  low: { name: 'Low', most: 250, scale: 0.35 },
  medium: { name: 'Medium', most: 500, scale: 0.65 },
  high: { name: 'High', most: 900, scale: 1 },
  ultra: { name: 'Ultra', most: 1800, scale: 1.9 },
} as const;
export type ParticlesId = keyof typeof PARTICLES;

export interface Settings {
  particles: ParticlesId;
  /** 0..1 */
  volume: number;
  /** 0..1, on top of the volume. */
  music: number;
  /** How far back the camera stands: 0 closest, 1 furthest. */
  fov: number;
  /** How big the corner map is drawn: 0 smallest, 1 largest. */
  mapSize: number;
  /** Scale of the top-left character HUD. */
  hudSize: number;
  difficulty: DifficultyId;
  classId: ClassId;
  /** Which hero was last picked. */
  heroId: string;
  /** What each class goes down with. */
  loadouts: Record<ClassId, Record<Slot, BaseId>>;
  /** Whether what is in the strongbox comes along. */
  brings: boolean;
  bindings: Bindings;
}

function readLoadouts(raw: unknown): Settings['loadouts'] {
  const saved = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, Partial<Record<Slot, unknown>> | null>;
  const get = (classId: ClassId, slot: Slot): BaseId => {
    const id = Object.hasOwn(saved, classId) ? saved[classId]?.[slot] : null;
    const known = typeof id === 'string' && Object.hasOwn(BASES, id) ? (id as BaseId) : null;
    return known && BASES[known].slot === slot && usable(known, classId) ? known : USUAL[classId][slot];
  };
  return Object.fromEntries(CLASS_IDS.map((c) => [c, { weapon: get(c, 'weapon'), offhand: get(c, 'offhand') }])) as Settings['loadouts'];
}

/** Makes settings out of whatever was saved, by this version or any other. */
export function readSettings(raw: unknown): Settings {
  const saved = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const { volume, music, fov, mapSize, hudSize, difficulty, classId, particles } = saved;
  return {
    particles: typeof particles === 'string' && Object.hasOwn(PARTICLES, particles) ? (particles as ParticlesId) : 'ultra',
    volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? volume : 0.8,
    music: typeof music === 'number' && music >= 0 && music <= 1 ? music : 0.7,
    fov: typeof fov === 'number' && fov >= 0 && fov <= 1 ? fov : 0.5,
    mapSize: typeof mapSize === 'number' && mapSize >= 0 && mapSize <= 1 ? mapSize : 0.4,
    hudSize: typeof hudSize === 'number' && hudSize >= HUD_SIZE.min && hudSize <= HUD_SIZE.max ? hudSize : HUD_SIZE.initial,
    difficulty: typeof difficulty === 'string' && Object.hasOwn(DIFFICULTIES, difficulty) ? (difficulty as DifficultyId) : 'squire',
    classId: typeof classId === 'string' && Object.hasOwn(CLASSES, classId) ? (classId as ClassId) : 'knight',
    heroId: typeof saved.heroId === 'string' ? saved.heroId.slice(0, 16) : '',
    loadouts: readLoadouts(saved.loadouts),
    brings: saved.brings !== false,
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
