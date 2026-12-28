/** Which keys and mouse buttons do what. Pure data and rules, so it can be tested without a browser. */

export const ACTIONS = ['up', 'down', 'left', 'right', 'attack', 'block', 'dodge', 'drink', 'ability', 'use', 'bag', 'map', 'pause', 'mute'] as const;
export type ActionId = (typeof ACTIONS)[number];

export const ACTION_NAMES: Record<ActionId, string> = {
  up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right',
  attack: 'Strike (hold for heavy)', block: 'Shield, ward or kick', dodge: 'Dodge', drink: 'Drink or pray', ability: 'Ability',
  use: 'Open, take or read', bag: 'Inventory', map: 'Map', pause: 'Pause', mute: 'Sound on or off',
};

/**
 * Two slots for each action. A key is named by its place on the keyboard
 * (KeyboardEvent.code), a mouse button as Mouse0 (left), Mouse1 (middle), Mouse2 (right)...
 */
export type Bindings = Record<ActionId, [string | null, string | null]>;

export const DEFAULT_BINDINGS: Bindings = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  attack: ['Mouse0', 'KeyJ'],
  block: ['Mouse2', 'ShiftLeft'],
  dodge: ['Space', 'KeyK'],
  drink: ['KeyQ', null],
  ability: ['KeyR', 'KeyC'],
  use: ['KeyE', 'KeyF'],
  bag: ['KeyI', 'KeyB'],
  map: ['KeyM', 'KeyG'],
  pause: ['KeyP', null],
  mute: ['KeyN', null],
};

export const copyBindings = (b: Bindings): Bindings => Object.fromEntries(ACTIONS.map((a) => [a, [...b[a]]])) as Bindings;

/** Keys the browser or the menu needs for itself. */
export function refused(code: string): boolean {
  return /^(Escape|Meta|Control|Alt|F\d|Tab$|ContextMenu|PrintScreen|Unidentified|$)/.test(code);
}

/** Gives a key to an action, taking it from whatever had it. Returns the action that lost it, if any. */
export function bind(b: Bindings, action: ActionId, slot: 0 | 1, code: string): ActionId | null {
  let loser: ActionId | null = null;
  for (const a of ACTIONS) {
    for (const s of [0, 1] as const) {
      if (b[a][s] !== code || (a === action && s === slot)) continue;
      b[a][s] = null;
      if (a !== action) loser = a;
    }
  }
  b[action][slot] = code;
  return loser;
}

export function actionFor(b: Bindings, code: string): ActionId | null {
  return ACTIONS.find((a) => b[a].includes(code)) ?? null;
}

/** Reads saved bindings, keeping only what makes sense. Anything unusable falls back to the defaults. */
export function readBindings(raw: unknown): Bindings {
  const out = copyBindings(DEFAULT_BINDINGS);
  if (typeof raw !== 'object' || raw === null) return out;
  const seen = new Set<string>();
  if (!('up' in raw)) return out;
  const taken = new Set(Object.values(raw).flat());
  for (const a of ACTIONS) {
    let slots = (raw as Record<string, unknown>)[a];
    // An action newer than the save: its usual keys, unless they are already spoken for.
    if (slots === undefined) slots = [...DEFAULT_BINDINGS[a].filter((code) => !taken.has(code)), null, null].slice(0, 2);
    if (!Array.isArray(slots) || slots.length !== 2) return copyBindings(DEFAULT_BINDINGS);
    slots.forEach((code, s) => {
      const ok = typeof code === 'string' && code.length < 24 && !refused(code) && !seen.has(code);
      if (ok) seen.add(code);
      out[a][s] = ok ? code : null;
    });
  }
  return out;
}

const NAMED: Record<string, string> = {
  Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse back', Mouse4: 'Mouse forward',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift',
  Enter: 'Enter', Backspace: 'Backspace', CapsLock: 'Caps Lock', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
  Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<',
};

/** layout: what is printed on this keyboard's keys, where the browser can tell us. */
export function keyName(code: string | null, layout?: ReadonlyMap<string, string>): string {
  if (!code) return '';
  if (NAMED[code] && !layout?.get(code)) return NAMED[code];
  const printed = layout?.get(code);
  if (printed) return printed.toUpperCase();
  return code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ').replace(/([a-z])([A-Z])/g, '$1 $2');
}

/** The name to show in a hint: the first slot that has something in it. */
export function hint(b: Bindings, action: ActionId, layout?: ReadonlyMap<string, string>): string {
  return keyName(b[action][0] ?? b[action][1], layout) || 'no key';
}
