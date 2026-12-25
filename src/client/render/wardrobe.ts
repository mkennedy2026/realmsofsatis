/**
 * The pictures of those who can be played. Each class is drawn bare-handed, and each thing it can
 * hold on a sheet of its own with the same frames, to be laid over it. They are fetched as they
 * are needed: a class with what it holds before a game, and what is found once it is in a bag.
 */
import type Phaser from 'phaser';
import { usable } from '../../sim/data/arms';
import type { ClassId, Gear, PlayerState } from '../../sim/types';
import { ASSETS, assetName } from '../assets';
import { heldSheet, outfitSheets } from './frames';

/** Milliseconds before asking again for something that would not come. */
const REST = 15000;

export class Wardrobe {
  private readonly coming = new Map<string, Promise<boolean>>();
  private readonly fronts = new Map<string, ReadonlySet<string>>();

  constructor(private readonly scene: Phaser.Scene) {}

  /** Whether everything to draw this class with this in its hands is here. */
  ready(classId: ClassId, gear: Gear): boolean {
    return outfitSheets(classId, gear).every((key) => this.scene.textures.exists(key));
  }

  /** Gets it. False if some of it would not come. */
  async fetch(classId: ClassId, gear: Gear): Promise<boolean> {
    const here = await Promise.all(outfitSheets(classId, gear).map((key) => this.get(key, 2)));
    return here.every(Boolean);
  }

  /** Quietly gets whatever someone could put in their hands next. */
  keepUp(p: PlayerState): void {
    for (const item of [p.gear.weapon, p.gear.offhand, ...p.bag]) {
      if (!usable(item.base, p.classId)) continue;
      const key = heldSheet(p.classId, item.base);
      if (!this.scene.textures.exists(key) && !this.coming.has(key)) void this.get(key, 1, REST);
    }
  }

  /** Whether a sheet is here and has this frame. Things out of sight behind their owner have none. */
  has(key: string, frame: string): boolean {
    return this.scene.textures.exists(key) && this.scene.textures.get(key).has(frame);
  }

  /** Whether the offhand passes in front of the weapon in this frame. */
  offhandInFront(p: PlayerState, frame: string): boolean {
    const key = heldSheet(p.classId, p.gear.offhand.base);
    let set = this.fronts.get(key);
    if (!set) {
      const sheet = this.scene.cache.json.get(p.classId) as { front?: Record<string, string[]> } | undefined;
      if (!sheet) return false;
      this.fronts.set(key, (set = new Set(sheet.front?.[p.gear.offhand.base])));
    }
    return set.has(frame);
  }

  private get(key: string, tries: number, rest = 0): Promise<boolean> {
    if (this.scene.textures.exists(key)) return Promise.resolve(true);
    let promise = this.coming.get(key);
    if (!promise) {
      promise = this.load(key, tries);
      this.coming.set(key, promise);
      void promise.then((here) => (here || !rest ? this.coming.delete(key) : setTimeout(() => this.coming.delete(key), rest)));
    }
    return promise;
  }

  /** Phaser asks several times itself each time it is told to. */
  private async load(key: string, tries: number): Promise<boolean> {
    const { load, textures, cache } = this.scene;
    for (let i = 0; i < tries && !textures.exists(key); i++) {
      if (i) await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** i));
      await new Promise<void>((resolve) => {
        cache.json.remove(key); // left behind if only its picture was lost
        load.once('complete', () => resolve());
        load.setPath(ASSETS).multiatlas(key, assetName(`${key}.json`));
        load.start();
      });
    }
    return textures.exists(key);
  }
}
