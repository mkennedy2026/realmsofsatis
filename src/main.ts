import '@fontsource/cinzel/latin-600.css';
import '@fontsource/cinzel/latin-700.css';
import Phaser from 'phaser';
import { BootScene } from './client/scenes/BootScene';
import { DungeonScene } from './client/scenes/DungeonScene';
import { HudScene } from './client/scenes/HudScene';

/** Canvas pixels per CSS pixel: sharp on dense screens without drawing needless millions. */
function density(): number {
  const wanted = Math.min(window.devicePixelRatio || 1, 2);
  return Math.max(1, Math.min(wanted, 1440 / window.innerHeight, 2560 / window.innerWidth));
}

function size() {
  const r = density();
  return { width: Math.max(2, Math.round(window.innerWidth * r)), height: Math.max(2, Math.round(window.innerHeight * r)), zoom: 1 / r };
}

async function start(): Promise<void> {
  // Canvas text needs the font in hand before it is drawn.
  try {
    await Promise.race([
      Promise.all([document.fonts.load('600 20px Cinzel'), document.fonts.load('700 40px Cinzel')]),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  } catch {
    // Fall back to a system serif.
  }
  document.getElementById('loading')?.remove();

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#050405',
    scale: { mode: Phaser.Scale.NONE, ...size() },
    loader: { imageLoadType: 'HTMLImageElement' },
    input: { activePointers: 3 },
    scene: [BootScene, DungeonScene, HudScene],
  });

  window.addEventListener('resize', () => {
    const s = size();
    game.scale.zoom = s.zoom;
    game.scale.resize(s.width, s.height);
  });

  // A handle for automated play-testing.
  (window as unknown as { realmsOfSatis: Phaser.Game }).realmsOfSatis = game;
}

void start();
