/**
 * Chromium takes an Esc pressed while the page holds the mouse for itself, before the page or the
 * app's key events see it, and will then not give the mouse back without a click. So while (and only
 * while) our focused window holds the mouse, Esc is claimed from the system and handed to the game,
 * which lets go of the mouse itself and may then take it again.
 */
export interface EscapeKeys {
  claim(pressed: () => void): boolean;
  release(): void;
  /** Hands the game an Escape. */
  send(): void;
}

export function escapeRouter(keys: EscapeKeys) {
  let held = false;
  let focused = false;
  let claimed = false;
  let kept = false;
  const settle = () => {
    const wanted = held && focused && !kept;
    if (wanted && !claimed) claimed = keys.claim(() => claimed && keys.send());
    else if (!wanted && claimed) {
      claimed = false;
      keys.release();
    }
  };
  return {
    /** The page has taken or let go of the mouse. */
    held(now: boolean) {
      held = now;
      settle();
    },
    /** In full screen the page itself keeps Esc, so nothing need be claimed. */
    kept(now: boolean) {
      kept = now;
      settle();
    },
    focus(now: boolean) {
      focused = now;
      settle();
    },
  };
}
