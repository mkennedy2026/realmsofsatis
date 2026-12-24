import Phaser from 'phaser';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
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
    this.load.on('loaderror', (file: Phaser.Loader.File) => console.error('Failed to load', file.key));

    this.load.setPath('assets/');
    for (const atlas of ['knight', 'skeleton', 'bandit', 'armored', 'props']) this.load.multiatlas(atlas, `${atlas}.json`);
    for (const image of ['floor_flagstone', 'floor_planks', 'floor_earth', 'wall_cap', 'wall_face']) this.load.image(image, `${image}.webp`);
    this.load.spritesheet('flame', 'flame.webp', { frameWidth: 56, frameHeight: 88 });
    this.load.spritesheet('blood', 'blood.webp', { frameWidth: 128, frameHeight: 128 });
  }

  create(): void {
    this.scene.start('dungeon');
  }
}
