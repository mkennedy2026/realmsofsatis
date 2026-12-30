import '@fontsource/cinzel/latin-600.css';
import '@fontsource/cinzel/latin-700.css';
import { Game } from './client/game';
import { hosted, join } from './client/join';
import { watch } from './client/world/load';
import { WorldView } from './client/world/view';

async function start(): Promise<void> {
  const loading = document.getElementById('loading')!;
  const bar = loading.querySelector<HTMLElement>('i')!;
  let most = 0;
  watch((share) => (bar.style.width = `${(most = Math.max(most, share)) * 100}%`));
  const root = document.getElementById('game')!;
  const world = document.createElement('canvas');
  const over = document.createElement('canvas');
  root.append(world, over);
  try {
    // Canvas text needs the font in hand before it is drawn.
    await Promise.race([Promise.all([document.fonts.load('600 20px Cinzel'), document.fonts.load('700 40px Cinzel')]), new Promise((resolve) => setTimeout(resolve, 2500))]).catch(() => {});
    const view = new WorldView(world);
    await view.load();
    // Served by a host program, this is a game for a party, and everyone signs in first.
    const party = (await hosted()) ? await join(loading) : null;
    const game = new Game(view, over, party?.session);
    await game.start();
    party?.onLost(() => game.lost());
    loading.remove();
    // A handle for automated play-testing, left out of what is published.
    if (import.meta.env.DEV) (window as unknown as { realmsOfSatis: Game }).realmsOfSatis = game;
  } catch (e) {
    console.error(e);
    // The game never starts with pieces missing.
    loading.querySelector('p')!.textContent = 'Part of the game did not load. Check your connection, then click or tap to try again.';
    window.addEventListener('pointerup', () => location.reload(), { once: true });
  }
}

void start();
