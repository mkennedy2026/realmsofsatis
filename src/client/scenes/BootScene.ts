/** Loads the art. A dropped download is tried again; the game never starts with pieces missing. */
import Phaser from 'phaser';
import { ASSETS, assetName } from '../assets';
import { TRICK_SHEETS, outfitSheets } from '../render/frames';
import { startingGear } from '../progress';
import { settings } from '../settings';

/** Of the classes and their arms, only what was last played: the rest is fetched when it is picked (see Wardrobe). */
const ATLASES = [...outfitSheets(settings.classId, startingGear(settings.classId)), 'skeleton', 'bandit', 'crossbow', 'armored', 'mimic', 'sailor', 'dutchman', 'anchor', 'props', 'relics', 'writings', 'warlord', 'twin', 'thief', 'bonecaller', ...TRICK_SHEETS];
const IMAGES = ['floor_flagstone', 'floor_planks', 'floor_earth', 'wall_cap', 'wall_face'];
const SHEETS = { arms: { frameWidth: 128, frameHeight: 128 }, flame: { frameWidth: 56, frameHeight: 88 }, blood: { frameWidth: 128, frameHeight: 128 }, ironwork: { frameWidth: 128, frameHeight: 224 } };
const TRIES = 4;

export class BootScene extends Phaser.Scene {
  private attempt = 1;

  constructor() {
    super('boot');
  }

  init(data: { attempt?: number }): void {
    this.attempt = data.attempt ?? 1;
  }

  private missing(): string[] {
    return [...ATLASES, ...IMAGES, ...Object.keys(SHEETS)].filter((key) => !this.textures.exists(key));
  }

  preload(): void {
    const { width, height } = this.scale;
    const bar = this.add.graphics();
    this.load.on('progress', (p: number) => {
      const w = Math.min(width * 0.6, 420);
      bar.clear();
      bar.fillStyle(0x241c18).fillRect((width - w) / 2, height / 2, w, 6);
      bar.fillStyle(0x7d1a14).fillRect((width - w) / 2, height / 2, w * p, 6);
    });

    this.load.setPath(ASSETS);
    const wanted = new Set(this.missing());
    for (const key of ATLASES) {
      if (!wanted.has(key)) continue;
      this.cache.json.remove(key); // left behind if only its picture was lost
      this.load.multiatlas(key, assetName(`${key}.json`));
    }
    for (const key of IMAGES) if (wanted.has(key)) this.load.image(key, assetName(`${key}.webp`));
    for (const [key, frame] of Object.entries(SHEETS)) if (wanted.has(key)) this.load.spritesheet(key, assetName(`${key}.webp`), frame);
  }

  create(): void {
    if (this.missing().length === 0) {
      this.scene.start('dungeon');
    } else if (this.attempt < TRIES) {
      this.time.delayedCall(400 * 2 ** this.attempt, () => this.scene.restart({ attempt: this.attempt + 1 }));
    } else {
      const { width, height } = this.scale;
      this.add
        .text(width / 2, height / 2 - 40, 'Part of the game did not download.\nCheck your connection, then click or tap to try again.', {
          fontFamily: 'Georgia, serif', fontSize: `${Math.round(16 / this.scale.zoom)}px`, color: '#c5b9a1', align: 'center', wordWrap: { width: width * 0.9 },
        })
        .setOrigin(0.5, 1);
      this.input.once('pointerup', () => this.scene.restart({ attempt: 1 }));
    }
  }
}
