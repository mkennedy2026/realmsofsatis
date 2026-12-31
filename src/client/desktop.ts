/**
 * What the Windows app adds to the game. In a browser, and on a page loaded from a friend's
 * computer, there is none of this and `desktop` is undefined.
 */
export interface Desktop {
  friends(): void;
  fullScreen(): void;
  quit(): void;
  /** Sends the page a 'satis-capture' event that counts as a click, so the mouse may be taken. */
  giveMouse(): void;
  /** Says whether the page holds the mouse, which decides who gets Esc. */
  mouseHeld(held: boolean): void;
}

export const desktop = (): Desktop | undefined => (globalThis as { window?: { satisDesktop?: Desktop } }).window?.satisDesktop;
