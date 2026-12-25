/** The game's menus: title, pause, the inventory, the choice a chest offers, what is written on a scroll, the two endings, and the controls page. Ordinary HTML laid over the game. */
import './menu.css';
import { BOONS, type BoonId } from '../../sim/data/boons';
import { CLASSES, CLASS_IDS } from '../../sim/data/classes';
import { DIFFICULTIES, type DifficultyId } from '../../sim/data/difficulty';
import { NOTES, type NoteId } from '../../sim/data/notes';
import { LEVELS } from '../../sim/dungeon/levels';
import { ACTIONS, ACTION_NAMES, DEFAULT_BINDINGS, bind, copyBindings, hint, keyName, refused, type ActionId } from '../input/bindings';
import type { Item, Order } from '../../sim/types';
import { assetUrl } from '../assets';
import { saveSettings, settings } from '../settings';
import { bagPage, loadoutPicker, portrait } from './bag';
import { el } from './el';
import type { Pack } from './pack';

export type MenuScreen = 'title' | 'pause' | 'bag' | 'boon' | 'note' | 'victory' | 'defeat';

export interface MenuActions {
  play(): void;
  /** Another class has been picked, and saved in the settings. */
  picked(): void;
  resume(): void;
  /** Open the inventory. */
  bag(): void;
  /** Close it, and see to what was decided there. */
  packed(orders: Order[]): void;
  again(): void;
  leave(): void;
  volume(v: number): void;
  music(v: number): void;
  /** One of the offered boons, by its place in the list. */
  choose(index: number): void;
  /** Any click or key in the menu: a chance to start the sound. */
  touched(): void;
}

/** Fingers rather than a mouse. Some tablets call themselves computers, so ask about the pointer. */
export const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches;

type Page = 'main' | 'controls' | 'writings' | 'letter';

export class Menu {
  /** Names printed on this keyboard's keys, if the browser will say. */
  layout?: ReadonlyMap<string, string>;
  /** What the chest holds, for the boon screen. */
  offer: BoonId[] = [];
  /** The scroll or note in hand. */
  note: NoteId = 'carter';
  /** Everything read in this run, and how much there is to find. */
  read: readonly NoteId[] = [];
  writings = 0;
  /** How much of the level has been seen. */
  rooms = { found: 0, all: 0 };
  /** What you hold and carry, for the inventory. */
  pack: Pack | null = null;
  /** The level being played. */
  level = LEVELS[0];
  private readonly root = el('div', { id: 'menu', role: 'dialog', 'aria-modal': 'true', hidden: '' });
  private screen: MenuScreen | null = null;
  private page: Page = 'main';
  private left = 0;
  /** The thing being looked at in the inventory. */
  private picked: Item | null = null;
  private pickedAt = 0;
  private waiting: { action: ActionId; slot: 0 | 1 } | null = null;
  private said = '';
  /** Shown in place of the button that starts the game, while something is on its way. */
  private waitingFor = '';
  private timer = 0;

  constructor(private readonly on: MenuActions) {
    for (const name of ['portraits', 'arms']) this.root.style.setProperty(`--${name}`, assetUrl(`${name}.webp`));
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
    this.picked = this.pack?.bag.at(-1) ?? null; // what was picked up last
    this.root.hidden = false;
    this.root.className = screen;
    this.draw();
    clearTimeout(this.timer);
    if (screen === 'victory' || screen === 'defeat' || screen === 'boon' || screen === 'note') {
      // You may still be hammering the buttons when it appears.
      this.root.classList.add('late');
      this.timer = window.setTimeout(
        () => {
          this.root.classList.remove('late');
          if (screen !== 'boon') this.focusFirst(); // a stray Space must not choose for you
        },
        screen === 'boon' || screen === 'note' ? 350 : 800,
      );
    } else this.focusFirst();
  }

  /** Something is being fetched: says what, and holds the main button until it is here. */
  wait(what: string): void {
    this.waitingFor = what;
    if (this.screen) this.draw();
  }

  /** A line of news on whatever page is up. */
  say(what: string): void {
    this.said = what;
    if (this.screen) this.draw();
  }

  hide(): void {
    this.said = '';
    clearTimeout(this.timer);
    this.screen = null;
    this.waiting = null;
    this.root.hidden = true;
    this.root.replaceChildren();
    window.focus();
  }

  private focusFirst(): void {
    (this.root.querySelector<HTMLElement>('.main') ?? this.root.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }

  private draw(): void {
    const keep = (document.activeElement as HTMLElement | null)?.dataset?.key;
    const page = this.screen === 'bag' ? this.inventoryPage() : this.page === 'controls' ? this.controlsPage() : this.page === 'writings' ? this.writingsPage() : this.page === 'letter' || this.screen === 'note' ? this.letterPage() : this.mainPage();
    if (this.screen === 'title') {
      // The way in stays at the foot of the screen, however much there is to scroll above it.
      const at = this.root.querySelector('.scroll')?.scrollTop ?? 0;
      const scroll = el('div', { class: 'scroll' }, page);
      this.root.replaceChildren(scroll, ...(this.page === 'main' ? [this.enter()] : []));
      scroll.scrollTop = at;
    } else this.root.replaceChildren(page);
    if (keep) this.root.querySelector<HTMLElement>(`[data-key="${keep}"]`)?.focus({ preventScroll: true });
  }

  private go(page: Page): void {
    this.page = page;
    this.waiting = null;
    this.said = '';
    this.draw();
    (this.root.querySelector('.scroll') ?? this.root).scrollTop = 0;
    this.focusFirst();
  }

  private mainPage(): HTMLElement {
    const page = el('section');
    const list = el('div', { class: 'list' });
    const item = (text: string, act: () => void, main = false) => list.append(el('button', { type: 'button', click: act, 'data-key': text, ...(main ? { class: 'main' } : {}) }, text));
    const touch = isTouchDevice();
    const controls = () => item(touch ? 'Sound' : 'Controls and sound', () => this.go('controls'));

    if (this.screen === 'title') {
      page.append(el('h1', {}, 'Realms of Satis'), el('p', { class: 'under' }, `Level ${this.level.number} of ${LEVELS.length}: ${this.level.name}`));
      page.className = 'title';
      controls();
      page.append(
        this.classes(),
        el('div', { class: 'columns' }, this.loadout(), el('div', {}, this.levels(), list), el('div', {}, this.keys(touch), ...(touch ? [el('p', {}, 'Left thumb moves. It plays best on a computer.')] : []))),
      );
    } else if (this.screen === 'pause') {
      page.append(el('h1', {}, 'Paused'), el('p', {}, `${CLASSES[settings.classId].name}. Difficulty: ${DIFFICULTIES[settings.difficulty].name}.`));
      item('Return to the fight', this.on.resume, true);
      item('Inventory', this.on.bag);
      if (this.read.length) item(`Writings (${this.read.length} of ${this.writings})`, () => this.go('writings'));
      controls();
      item('Start again', this.on.again);
      item('Leave to the title', this.on.leave);
      page.append(list);
    } else if (this.screen === 'boon') {
      page.append(
        el('h2', {}, 'Take one'),
        el('p', {}, isTouchDevice() ? 'It is yours until this run ends.' : 'It is yours until this run ends. Click one, or press 1, 2 or 3.'),
      );
      const boons = el('div', { class: 'boons' });
      this.offer.forEach((id, i) =>
        boons.append(el('button', { type: 'button', 'data-key': id, click: () => this.on.choose(i) }, el('strong', {}, BOONS[id].name), el('span', {}, BOONS[id].note))),
      );
      page.append(boons);
    } else {
      const won = this.screen === 'victory';
      page.append(
        el('h1', {}, won ? `Level ${this.level.number} cleared` : 'You have fallen'),
        el('p', {}, won ? `${this.level.name} is yours, and the Flying Dutchman has gone down for good. ${CLASSES[settings.classId].name}, difficulty ${DIFFICULTIES[settings.difficulty].name}.` : `${this.left} of the dungeon's crew still ${this.left === 1 ? 'stands' : 'stand'}.`),
      );
      const { found, all } = this.rooms;
      page.append(el('p', {}, `Rooms found: ${found} of ${all}.${this.writings ? ` Writings found: ${this.read.length} of ${this.writings}.` : ''}`));
      const next = LEVELS[this.level.number];
      if (won && next && !next.build) page.append(el('p', { class: 'next' }, `The stair goes down to level ${next.number}, which is still being dug.`));
      item(won ? 'Play again' : 'Try again', this.on.again, true);
      item('Leave to the title', this.on.leave);
      page.append(list);
    }
    return page;
  }

  /** The one button that matters on the title screen. */
  private enter(): HTMLElement {
    const go = () => !this.waitingFor && this.on.play();
    return el(
      'footer',
      {},
      ...(this.said ? [el('p', { class: 'said', role: 'status' }, this.said)] : []),
      el('button', { type: 'button', class: 'main enter', 'data-key': 'enter', click: go }, this.waitingFor || 'Enter the dungeon'),
    );
  }

  /** Four to choose between, each as they would go down. */
  private classes(): HTMLElement {
    const group = el('div', { class: 'classes', role: 'radiogroup', 'aria-label': 'Class' });
    for (const id of CLASS_IDS) {
      const choose = () => {
        if (settings.classId === id) return;
        settings.classId = id;
        saveSettings();
        this.draw();
        this.on.picked();
      };
      group.append(el('button', { type: 'button', role: 'radio', 'aria-checked': String(settings.classId === id), 'data-key': id === 'knight' ? 'class-knight' : id, click: choose }, portrait(id, settings.loadouts[id]), CLASSES[id].name));
    }
    return el('fieldset', {}, group, el('p', { class: 'note' }, CLASSES[settings.classId].note));
  }

  /** What to hold when you go down. */
  private loadout(): HTMLElement {
    const chosen = settings.loadouts[settings.classId];
    return loadoutPicker(settings.classId, chosen, (slot, id) => {
      chosen[slot] = id;
      saveSettings();
      this.draw();
      this.on.picked();
    });
  }

  private inventoryPage(): HTMLElement {
    const pack = this.pack!;
    const page = bagPage(pack, this.picked, isTouchDevice() ? '' : hint(settings.bindings, 'use', this.layout), {
      pick: (item) => {
        // Twice in quick succession puts it in your hand.
        const again = item === this.picked && performance.now() - this.pickedAt < 400;
        this.picked = item;
        this.pickedAt = performance.now();
        if (again) this.equip();
        else this.draw();
      },
      equip: () => this.equip(),
      drop: (item) => {
        const at = pack.bag.indexOf(item);
        pack.drop(item);
        this.picked = pack.bag[at] ?? pack.bag.at(-1) ?? null;
        this.draw();
      },
    });
    const list = el('div', { class: 'list' });
    list.append(el('button', { type: 'button', class: 'main', 'data-key': 'close', click: () => this.closeBag() }, 'Back to the fight'));
    page.append(list);
    return page;
  }

  private equip(): void {
    if (!this.picked || !this.pack!.bag.includes(this.picked)) return;
    this.pack!.equip(this.picked);
    this.on.touched();
    this.draw();
  }

  private closeBag(): void {
    this.on.packed(this.pack!.orders());
  }

  /** One scroll or note, as its writer left it. */
  private letterPage(): HTMLElement {
    const { title, text, hint: useful } = NOTES[this.note];
    const done = this.screen === 'note' ? this.on.resume : () => this.go('writings');
    const list = el('div', { class: 'list' });
    list.append(el('button', { type: 'button', class: 'main', 'data-key': 'close', click: done }, this.screen === 'note' ? 'Put it away' : 'Back'));
    return el('section', {}, el('article', { class: 'letter' }, el('h2', {}, title), ...text.map((t) => el('p', {}, t)), el('p', { class: 'useful' }, useful)), list);
  }

  /** Everything read so far, to look at again. */
  private writingsPage(): HTMLElement {
    const list = el('div', { class: 'list' });
    for (const id of this.read) {
      const open = () => {
        this.note = id;
        this.go('letter');
      };
      list.append(el('button', { type: 'button', 'data-key': id, click: open }, NOTES[id].title));
    }
    list.append(el('button', { type: 'button', class: 'main', 'data-key': 'back', click: () => this.go('main') }, 'Back'));
    return el('section', {}, el('h2', {}, 'Writings'), el('p', {}, `You have found ${this.read.length} of ${this.writings}.`), list);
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
    return el('fieldset', {}, el('p', { class: 'label' }, 'Difficulty'), group, el('p', { class: 'note' }, DIFFICULTIES[settings.difficulty].note));
  }

  private sound(): HTMLElement {
    const slider = (name: string, value: number, set: (v: number) => void) => {
      const shown = el('output', {}, `${Math.round(value * 100)}%`);
      const input = el('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(value * 100)), 'data-key': name });
      input.addEventListener('input', () => {
        shown.textContent = `${input.value}%`;
        set(Number(input.value) / 100);
      });
      return el('label', { class: 'sound' }, el('span', {}, name), input, shown);
    };
    return el('div', { class: 'sounds' }, slider('Sound', settings.volume, this.on.volume), slider('Music', settings.music, this.on.music));
  }

  /** What the buttons do for the class that is picked. */
  private keys(touch: boolean): HTMLElement {
    const b = settings.bindings;
    const name = (a: ActionId) => hint(b, a, this.layout);
    const { moves } = CLASSES[settings.classId];
    if (touch) {
      const pads = Object.values(moves).flatMap(({ pad, help }) => [el('dt', {}, pad.charAt(0) + pad.slice(1).toLowerCase()), el('dd', {}, help)]);
      return el('dl', { class: 'keys' }, ...pads);
    }
    const rows: [string, string][] = [
      [[name('up'), name('left'), name('down'), name('right')].join(' '), 'move'],
      ['Mouse', 'aim'],
      [name('attack'), moves.attack.help],
      [name('block'), moves.block.help],
      [name('dodge'), moves.dodge.help],
      [name('drink'), moves.drink.help],
      [name('use'), 'open, take or read'],
      [name('bag'), 'inventory'],
    ];
    return el('dl', { class: 'keys' }, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
  }

  private controlsPage(): HTMLElement {
    const page = el('section', { class: 'wide' }, el('h2', {}, isTouchDevice() ? 'Sound' : 'Controls and sound'), this.sound());
    const list = el('div', { class: 'list' });
    list.append(el('button', { type: 'button', class: 'main', 'data-key': 'back', click: () => this.go('main') }, 'Done'));
    if (isTouchDevice()) {
      page.append(list);
      return page;
    }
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
    list.append(el('button', { type: 'button', 'data-key': 'reset', click: reset }, 'Reset all keys'));
    page.append(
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
      if (this.page === 'letter') this.go('writings');
      else if (this.page !== 'main') this.go('main');
      else if (this.screen === 'bag') this.closeBag();
      else if (this.screen === 'pause' || this.screen === 'note') this.on.resume();
    } else if (settings.bindings.bag.includes(e.code) && this.page === 'main' && (this.screen === 'bag' || this.screen === 'pause')) {
      if (e.repeat) return;
      if (this.screen === 'bag') this.closeBag();
      else this.on.bag();
    } else if (this.screen === 'bag' && settings.bindings.use.includes(e.code)) {
      if (!e.repeat) this.equip();
    } else if (this.screen === 'note' && settings.bindings.use.includes(e.code)) {
      if (e.repeat) return;
      this.on.resume(); // the key that picked it up puts it away
    } else if (e.code === 'KeyR' && this.page === 'main' && (this.screen === 'pause' || this.screen === 'victory' || this.screen === 'defeat')) this.on.again();
    else if (this.screen === 'boon' && /^(Digit|Numpad)[1-3]$/.test(e.code) && this.offer[Number(e.code.slice(-1)) - 1]) this.on.choose(Number(e.code.slice(-1)) - 1);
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
