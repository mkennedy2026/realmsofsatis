/** The game's menus: title, pause, the two endings, and the controls page. Ordinary HTML laid over the game. */
import './menu.css';
import { DIFFICULTIES, type DifficultyId } from '../../sim/data/difficulty';
import { ACTIONS, ACTION_NAMES, DEFAULT_BINDINGS, bind, copyBindings, hint, keyName, refused, type ActionId } from '../input/bindings';
import { saveSettings, settings } from '../settings';

export type MenuScreen = 'title' | 'pause' | 'victory' | 'defeat';

export interface MenuActions {
  play(): void;
  resume(): void;
  again(): void;
  leave(): void;
  volume(v: number): void;
  /** Any click or key in the menu: a chance to start the sound. */
  touched(): void;
}

/** Fingers rather than a mouse. Some tablets call themselves computers, so ask about the pointer. */
export const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches;

type Child = Node | string;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string | (() => void)> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (typeof value === 'function') node.addEventListener(key, value);
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

export class Menu {
  /** Names printed on this keyboard's keys, if the browser will say. */
  layout?: ReadonlyMap<string, string>;
  private readonly root = el('div', { id: 'menu', role: 'dialog', 'aria-modal': 'true', hidden: '' });
  private screen: MenuScreen | null = null;
  private page: 'main' | 'controls' = 'main';
  private left = 0;
  private waiting: { action: ActionId; slot: 0 | 1 } | null = null;
  private said = '';
  private timer = 0;

  constructor(private readonly on: MenuActions) {
    document.body.append(this.root);
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.root.addEventListener('pointerup', () => this.on.touched());
    window.addEventListener('keydown', (e) => this.key(e), true);
    window.addEventListener('mousedown', (e) => this.captureMouse(e), true);
    const keyboard = (navigator as { keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> } }).keyboard;
    keyboard?.getLayoutMap?.().then(
      (map) => {
        this.layout = map;
        if (this.screen) this.draw();
      },
      () => {}, // not allowed inside some frames; the usual names will do
    );
  }

  /** left: foes still standing, for the defeat screen. */
  show(screen: MenuScreen, left = 0): void {
    this.screen = screen;
    this.page = 'main';
    this.left = left;
    this.waiting = null;
    this.root.hidden = false;
    this.root.className = screen;
    this.draw();
    clearTimeout(this.timer);
    if (screen === 'victory' || screen === 'defeat') {
      // You may still be hammering the buttons when it appears.
      this.root.classList.add('late');
      this.timer = window.setTimeout(() => {
        this.root.classList.remove('late');
        this.focusFirst();
      }, 800);
    } else this.focusFirst();
  }

  hide(): void {
    clearTimeout(this.timer);
    this.screen = null;
    this.waiting = null;
    this.root.hidden = true;
    this.root.replaceChildren();
    window.focus();
  }

  private focusFirst(): void {
    this.root.querySelector<HTMLElement>('.main, button')?.focus({ preventScroll: true });
  }

  private draw(): void {
    const keep = (document.activeElement as HTMLElement | null)?.dataset?.key;
    this.root.replaceChildren(this.page === 'controls' ? this.controlsPage() : this.mainPage());
    if (keep) this.root.querySelector<HTMLElement>(`[data-key="${keep}"]`)?.focus({ preventScroll: true });
  }

  private go(page: 'main' | 'controls'): void {
    this.page = page;
    this.waiting = null;
    this.said = '';
    this.draw();
    this.root.scrollTop = 0;
    this.focusFirst();
  }

  private mainPage(): HTMLElement {
    const page = el('section');
    const list = el('div', { class: 'list' });
    const item = (text: string, act: () => void, main = false) => list.append(el('button', { type: 'button', click: act, 'data-key': text, ...(main ? { class: 'main' } : {}) }, text));
    const touch = isTouchDevice();
    const controls = () => !touch && item('Controls', () => this.go('controls'));

    if (this.screen === 'title') {
      page.append(el('h1', {}, 'Realms of Satis'), el('p', { class: 'under' }, 'The Keep in the Pine Wood'));
      item('Enter the keep', this.on.play, true);
      controls();
      page.append(list, this.levels(), this.sound(), touch ? el('p', {}, 'Left thumb moves, buttons on the right fight. It plays best on a computer.') : this.keys());
    } else if (this.screen === 'pause') {
      page.append(el('h1', {}, 'Paused'), el('p', {}, `Difficulty: ${DIFFICULTIES[settings.difficulty].name}`));
      item('Return to the fight', this.on.resume, true);
      controls();
      item('Start again', this.on.again);
      item('Leave to the title', this.on.leave);
      page.append(list, this.sound());
    } else {
      const won = this.screen === 'victory';
      page.append(
        el('h1', {}, won ? 'The keep is yours' : 'You have fallen'),
        el('p', {}, won ? `The Warlord is dead, and nothing stirs in the dark. Difficulty: ${DIFFICULTIES[settings.difficulty].name}.` : `${this.left} of the keep's defenders still ${this.left === 1 ? 'stands' : 'stand'}.`),
      );
      item(won ? 'Play again' : 'Try again', this.on.again, true);
      item('Leave to the title', this.on.leave);
      page.append(list);
    }
    return page;
  }

  private levels(): HTMLElement {
    const group = el('div', { class: 'levels', role: 'radiogroup', 'aria-label': 'Difficulty' });
    for (const d of Object.values(DIFFICULTIES)) {
      const choose = () => {
        settings.difficulty = d.id as DifficultyId;
        saveSettings();
        this.draw();
      };
      group.append(el('button', { type: 'button', role: 'radio', 'aria-checked': String(settings.difficulty === d.id), 'data-key': d.id, click: choose }, d.name));
    }
    return el('fieldset', {}, group, el('p', { class: 'note' }, DIFFICULTIES[settings.difficulty].note));
  }

  private sound(): HTMLElement {
    const shown = el('output', {}, `${Math.round(settings.volume * 100)}%`);
    const slider = el('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(settings.volume * 100)), 'data-key': 'sound' });
    slider.addEventListener('input', () => {
      shown.textContent = `${slider.value}%`;
      this.on.volume(Number(slider.value) / 100);
    });
    return el('label', { class: 'sound' }, 'Sound', slider, shown);
  }

  private keys(): HTMLElement {
    const b = settings.bindings;
    const name = (a: ActionId) => hint(b, a, this.layout);
    const rows: [string, string][] = [
      [[name('up'), name('left'), name('down'), name('right')].join(' '), 'move'],
      ['Mouse', 'aim'],
      [name('attack'), 'strike, or hold for a heavy blow'],
      [name('block'), 'shield, or parry just as a blow lands'],
      [name('dodge'), 'roll'],
      [name('drink'), 'drink a flask'],
    ];
    return el('dl', { class: 'keys' }, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
  }

  private controlsPage(): HTMLElement {
    const body = el('tbody');
    for (const action of ACTIONS) {
      const slots = settings.bindings[action];
      const row = el('tr', slots.some(Boolean) ? {} : { class: 'bare' }, el('th', { scope: 'row' }, ACTION_NAMES[action]));
      for (const slot of [0, 1] as const) {
        const waiting = this.waiting?.action === action && this.waiting.slot === slot;
        const text = waiting ? 'Press a key' : keyName(slots[slot], this.layout) || 'None';
        const listen = () => {
          this.waiting = { action, slot };
          this.said = '';
          this.draw();
        };
        const button = el('button', { type: 'button', 'data-key': `${action}${slot}`, 'aria-label': `${ACTION_NAMES[action]}, ${slot ? 'second' : 'first'} key: ${text}`, click: listen }, text);
        button.className = waiting ? 'waiting' : slots[slot] ? '' : 'empty';
        row.append(el('td', {}, button));
      }
      body.append(row);
    }
    const reset = () => {
      settings.bindings = copyBindings(DEFAULT_BINDINGS);
      this.waiting = null;
      this.said = 'All keys are back to how they started.';
      saveSettings();
      this.draw();
    };
    const list = el('div', { class: 'list' });
    list.append(
      el('button', { type: 'button', class: 'main', 'data-key': 'back', click: () => this.go('main') }, 'Done'),
      el('button', { type: 'button', 'data-key': 'reset', click: reset }, 'Reset all keys'),
    );
    const page = el('section', { class: 'wide' });
    page.append(
      el('h2', {}, 'Controls'),
      el('p', {}, 'Pick a box, then press a key or mouse button. Delete empties it, Esc cancels.'),
      el('table', {}, body),
      el('p', { class: 'said', role: 'status' }, this.said),
      list,
    );
    return page;
  }

  /** The key or button that was pressed while a box was waiting for one. */
  private take(code: string): void {
    const { action, slot } = this.waiting!;
    if (code === 'Escape') this.said = '';
    else if (code === 'Delete') {
      settings.bindings[action][slot] = null;
      this.said = settings.bindings[action].some(Boolean) ? '' : `${ACTION_NAMES[action]} has no key now.`;
    } else if (refused(code)) {
      this.said = 'The browser needs that key. Try another.';
      this.draw();
      return;
    } else {
      const loser = bind(settings.bindings, action, slot, code);
      const bare = loser && !settings.bindings[loser].some(Boolean);
      this.said = loser ? `${keyName(code, this.layout)} was taken from “${ACTION_NAMES[loser]}”${bare ? ', which has no key now' : ''}.` : '';
    }
    this.waiting = null;
    saveSettings();
    this.draw();
  }

  private captureMouse(e: MouseEvent): void {
    if (!this.waiting) return;
    e.preventDefault();
    e.stopPropagation();
    // The click that ends this press must not open the box again.
    const eat = (c: Event) => {
      c.preventDefault();
      c.stopPropagation();
    };
    for (const type of ['click', 'auxclick', 'contextmenu']) window.addEventListener(type, eat, { capture: true, once: true });
    setTimeout(() => ['click', 'auxclick', 'contextmenu'].forEach((type) => window.removeEventListener(type, eat, true)), 400);
    this.take(`Mouse${e.button}`);
  }

  private key(e: KeyboardEvent): void {
    if (!this.screen) return;
    if (this.waiting) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) this.take(e.code);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || this.root.classList.contains('late')) return;
    this.on.touched();
    const slider = (e.target as HTMLElement | null)?.tagName === 'INPUT';
    if (e.code === 'Escape' || settings.bindings.pause.includes(e.code)) {
      if (e.repeat) return;
      if (this.page === 'controls') this.go('main');
      else if (this.screen === 'pause') this.on.resume();
    } else if (e.code === 'KeyR' && this.page === 'main' && this.screen !== 'title') this.on.again();
    else if (/^Arrow/.test(e.code) && !(slider && /Left|Right/.test(e.code))) {
      const all = [...this.root.querySelectorAll<HTMLElement>('button, input')];
      const at = all.indexOf(document.activeElement as HTMLElement);
      const step = /Down|Right/.test(e.code) ? 1 : -1;
      all[(at + step + all.length) % all.length]?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation(); // the same press must not reach the game as well
  }
}
