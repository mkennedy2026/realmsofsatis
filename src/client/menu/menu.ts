/** The game's menus: title, pause, the inventory, the camp where coins are spent, the choice of a gift or a power, what is written on a scroll or a tablet, the two endings, and the controls page. Ordinary HTML laid over the game. */
import './menu.css';
import { characterOf, forget, keyOf, makeHero, nameOf, type Character, type Training } from '../../meta/characters';
import { fromCode, has, buy, keep, kindOf as unlockKind, type Unlock } from '../../meta/profile';
import { BASES, type BaseId } from '../../sim/data/arms';
import { BOONS, boonNote, type BoonId } from '../../sim/data/boons';
import { CLASSES } from '../../sim/data/classes';
import { CURSES } from '../../sim/data/hazards';
import { DIFFICULTIES, type DifficultyId } from '../../sim/data/difficulty';
import { SKILLS } from '../../sim/data/skills';
import { NOTES, type NoteId } from '../../sim/data/notes';
import type { Standing } from '../../sim/data/xp';
import { LEVELS } from '../../sim/dungeon/levels';
import { ACTIONS, ACTION_NAMES, DEFAULT_BINDINGS, bind, copyBindings, hint, keyName, refused, type ActionId } from '../input/bindings';
import { isTouchDevice } from '../input/controls';
import type { ClassId, Item, Order, PlayerState, Slot } from '../../sim/types';
import { assetUrl } from '../assets';
import { activeHero, askToKeep, change, progress, replaceProgress, selectHero, who } from '../progress';
import { PARTICLES, saveSettings, settings, type ParticlesId } from '../settings';
import { SIGNS, signSvg } from '../signs';
import { bagPage } from './bag';
import type { Member } from '../../net/protocol';
import { armsPicker, boonList, boughtLine, campPage, campState, coins, familyName, gem, isSkilled, keepPage, learnedPage, pointsLeft, type CampActions, type Tab } from './camp';
import { el } from './el';
import { creatorPage, freshDraft, heroPage, heroSlots } from './heroes';
import type { Pack } from './pack';

/** RUSH as Rush. */
const titled = (pad: string): string => pad.charAt(0) + pad.slice(1).toLowerCase();

/** From package.json, put in by the build (see vite.config.ts). */
declare const __VERSION__: string;

export type MenuScreen = 'title' | 'pause' | 'bag' | 'boon' | 'note' | 'tablet' | 'camp' | 'victory' | 'defeat';

export interface MenuActions {
  play(): void;
  /** Who goes down, or with what, or what they have unlocked is no longer what it was. It has all been saved. */
  picked(): void;
  /** Something learned, or all of it forgotten, for the class that is picked. */
  train(order: Training): void;
  /** A save code has been taken up in place of what there was. */
  restored(characters: Character[]): void;
  /** A hero has been retired. */
  dismissed(key: string): void;
  /** Coins have changed hands. */
  bought(): void;
  resume(): void;
  /** Open the inventory. */
  bag(): void;
  /** Close it, and see to what was decided there. */
  packed(orders: Order[]): void;
  again(): void;
  leave(): void;
  volume(v: number): void;
  music(v: number): void;
  /** How far back the camera stands, 0..1. */
  fov(v: number): void;
  mapSize(v: number): void;
  /** One of the offered boons, by its place in the list, or 3 to see others. */
  choose(index: number): void;
  /** Any click or key in the menu: a chance to start the sound. */
  touched(): void;
}

type Page = 'main' | 'controls' | 'writings' | 'letter' | 'boons' | 'camp' | 'creator' | 'hero';

/** What a run came to. */
export interface Homecoming {
  purse: number;
  triumph: number;
  /** All that was carried out, to pick something for the strongbox from, and what is in there already. */
  things: Item[];
  before: Item | null;
  /** What was learned, the level it began from and where it stands now. */
  learned: { xp: number; from: number; now: Standing };
}

export class Menu {
  /** Names printed on this keyboard's keys, if the browser will say. */
  layout?: ReadonlyMap<string, string>;
  /** What there is to choose from, for the boon screen, and how often others may be asked for. */
  offer: BoonId[] = [];
  rerolls = 0;
  /** Marks in order, for the tablet screen. */
  order: number[] = [];
  /** Whoever is playing. */
  me: PlayerState | null = null;
  /** For the two endings. */
  home: Homecoming | null = null;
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
  private tab: Tab = 'class';
  private camp = campState();
  private draft = freshDraft();
  /** Retiring has been asked for once. */
  private retiring = false;
  /** The thing being looked at in the inventory, or for the strongbox. */
  private picked: Item | null = null;
  private pickedAt = 0;
  private waiting: { action: ActionId; slot: 0 | 1 } | null = null;
  private said = '';
  /** Shown in place of the button that starts the game, while something is on its way. */
  private waitingFor = '';
  private timer = 0;

  /** Set when playing in a party on a host program. */
  party: { host: boolean; started: boolean; members: Member[]; cut: boolean } | null = null;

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
  show(screen: MenuScreen, left = 0, tab: Tab = 'class'): void {
    this.screen = screen;
    this.page = 'main';
    this.tab = tab;
    this.camp = campState();
    this.left = left;
    this.waiting = null;
    this.picked = screen === 'bag' ? (this.pack?.bag.at(-1) ?? null) : null; // what was picked up last
    this.root.hidden = false;
    this.root.className = screen;
    this.draw();
    clearTimeout(this.timer);
    if (screen === 'victory' || screen === 'defeat' || screen === 'boon' || screen === 'note' || screen === 'tablet') {
      // You may still be hammering the buttons when it appears.
      this.root.classList.add('late');
      this.timer = window.setTimeout(
        () => {
          this.root.classList.remove('late');
          if (screen !== 'boon') this.focusFirst(); // a stray Space must not choose for you
        },
        screen === 'victory' || screen === 'defeat' ? 800 : 350,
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

  /** Something it shows has changed behind its back. */
  refresh(): void {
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
    const page = this.content();
    if (this.screen === 'title') {
      // The way in stays at the foot of the screen, however much there is to scroll above it.
      const at = this.root.querySelector('.scroll')?.scrollTop ?? 0;
      const scroll = el('div', { class: 'scroll' }, page);
      this.root.replaceChildren(scroll, ...(this.page === 'main' ? [this.enter()] : []));
      scroll.scrollTop = at;
    } else this.root.replaceChildren(page);
    // In the bottom left corner of the two screens the game can always be got back to, so a report can say which game it was.
    if ((this.screen === 'title' || this.screen === 'pause') && this.page === 'main') this.root.append(el('small', { class: 'version' }, `v${__VERSION__}`));
    const held = keep ? this.root.querySelector<HTMLElement>(`[data-key="${keep}"]`) : null;
    held?.focus({ preventScroll: true });
    if (held instanceof HTMLInputElement && held.type === 'text') held.setSelectionRange(held.value.length, held.value.length);
  }

  private content(): HTMLElement {
    if (this.screen === 'bag') return this.inventoryPage();
    if (this.screen === 'tablet') return this.tabletPage();
    if (this.screen === 'camp' || this.page === 'camp') return this.campPage();
    if (this.page === 'controls') return this.controlsPage();
    if (this.page === 'writings') return this.writingsPage();
    if (this.page === 'boons') return this.boonsPage();
    if (this.page === 'creator') return creatorPage(this.draft, this.said, { redraw: () => this.draw(), make: () => this.make(), back: () => this.go('main') });
    if (this.page === 'hero' && activeHero()) return this.characterPage();
    return this.page === 'letter' || this.screen === 'note' ? this.letterPage() : this.mainPage();
  }

  private go(page: Page): void {
    this.page = page;
    this.waiting = null;
    this.said = '';
    this.retiring = false;
    this.camp = campState();
    this.draw();
    (this.root.querySelector('.scroll') ?? this.root).scrollTop = 0;
    this.focusFirst();
  }

  /** Straight to what can be learned, for whoever has just been played if that is someone else. */
  private toSkills(classId: ClassId = settings.classId): void {
    this.tab = 'skill';
    if (classId !== settings.classId) this.trade.choose(classId);
    this.go('camp');
  }

  private make(): void {
    const { name, look, classId } = this.draft;
    const hero = has(progress, `class:${classId}`) ? change((p) => makeHero(p.characters, { name, look, classId, arms: settings.loadouts[classId] })) : null;
    if (!hero) return this.say('Give your hero a name.');
    askToKeep();
    selectHero(hero);
    this.draft = freshDraft();
    this.go('main');
    this.on.picked();
  }

  private characterPage(): HTMLElement {
    const hero = activeHero()!;
    return heroPage(hero, armsPicker(this.camp, this.trade), pointsLeft(hero.classId), this.retiring, {
      back: () => this.go('main'),
      skills: () => this.toSkills(),
      retire: () => {
        if (!this.retiring) {
          this.retiring = true;
          return this.draw();
        }
        const key = keyOf(hero);
        change((p) => forget(p.characters, key));
        this.on.dismissed(key);
        this.go('main');
        this.on.picked();
      },
    });
  }

  private mainPage(): HTMLElement {
    const page = el('section');
    const list = el('div', { class: 'list' });
    const item = (text: string, act: () => void, main = false) => list.append(el('button', { type: 'button', click: act, 'data-key': text, ...(main ? { class: 'main' } : {}) }, text));
    const touch = isTouchDevice();
    const controls = () => item(touch ? 'Sound' : 'Controls and sound', () => this.go('controls'));

    if (this.screen === 'title') {
      page.append(
        el('h1', {}, 'Realms of Satis'),
        el('p', { class: 'under' }, `Level ${this.level.number} of ${LEVELS.length}: ${this.level.name}`),
        el('button', { type: 'button', class: 'way', 'data-key': 'Camp', click: () => this.go('camp') }, `Camp: ${coins(progress.coins)}`),
      );
      const hero = activeHero();
      page.append(heroSlots(hero, (picked) => {
        selectHero(picked);
        this.draw();
        this.on.picked();
      }, () => this.go('creator')));
      if (hero) page.append(el('button', { type: 'button', class: 'points', 'data-key': 'character', click: () => this.go('hero') }, `${nameOf(hero)}: character screen`));
      const free = pointsLeft(settings.classId);
      if (free) page.append(el('button', { type: 'button', class: 'points', 'data-key': 'points', click: () => this.toSkills() }, `${CLASSES[settings.classId].name}: ${free} skill ${free === 1 ? 'point' : 'points'} to spend`));
      page.className = 'title';
      if (this.party) {
        const who = this.party.members.map((m) => `${m.name}, level ${m.level} ${CLASSES[m.classId].name}${m.host ? ' (host)' : ''}`);
        page.append(el('p', { class: 'party', role: 'status' }, `In the party: ${who.join(' · ')}`));
      }
      if (!this.party) for (const realm of LEVELS) {
        if (realm.build && realm.number !== this.level.number) item(`Switch to ${realm.name}`, () => {
          const url = new URL(location.href);
          url.searchParams.set('realm', String(realm.number));
          location.assign(url.href);
        });
      }
      controls();
      page.append(
        el('div', { class: 'columns' }, hero ? armsPicker(this.camp, this.trade) : el('p', {}, 'Make a hero to begin.'), el('div', {}, this.levels(), list), el('div', {}, this.keys(touch), ...(touch ? [el('p', {}, 'Left thumb moves. It plays best on a computer.')] : []))),
      );
    } else if (this.screen === 'pause') {
      page.append(el('h1', {}, this.party ? 'The fight goes on' : 'Paused'), el('p', {}, `${CLASSES[settings.classId].name}. Difficulty: ${DIFFICULTIES[settings.difficulty].name}.`));
      item('Return to the fight', this.on.resume, true);
      item('Inventory', this.on.bag);
      if (this.me?.boons.length) item(`Gifts and powers (${this.me.boons.length})`, () => this.go('boons'));
      if (this.read.length) item(`Writings (${this.read.length} of ${this.writings})`, () => this.go('writings'));
      controls();
      if (!this.party || this.party.host) item('Start again', this.on.again);
      item('Leave to the title', this.on.leave);
      page.append(list);
    } else if (this.screen === 'boon') {
      page.append(
        el('h2', {}, this.offer.some((id) => BOONS[id].kind === 'power') ? 'Take a power' : 'Take a gift'),
        el('p', {}, isTouchDevice() ? 'It is yours until this run ends.' : `It is yours until this run ends. Click one, or press ${this.offer.length > 1 ? `1 to ${this.offer.length}` : '1'}.`),
      );
      const boons = el('div', { class: 'boons' });
      const skilled = isSkilled(this.me?.classId ?? settings.classId);
      const mine = new Set(this.me?.boons.flatMap((id) => BOONS[id].family ?? []));
      this.offer.forEach((id, i) => {
        const { kind, family } = BOONS[id];
        const kin = kind === 'gift' ? [] : [el('span', { class: 'kin' }, `${familyName(id)}${family && mine.has(family) ? ', like one you have' : ''}`)];
        boons.append(el('button', { type: 'button', 'data-key': id, click: () => this.on.choose(i) }, el('strong', {}, ...(kind === 'gift' ? [] : [gem(id)]), BOONS[id].name), ...kin, el('span', {}, boonNote(id, skilled))));
      });
      page.append(boons);
      if (this.rerolls) {
        list.append(el('button', { type: 'button', 'data-key': 'others', click: () => this.on.choose(3) }, isTouchDevice() ? `Roll the dice (${this.rerolls} left)` : `Roll the dice for others (${this.rerolls} left, press R)`));
        page.append(list);
      }
    } else {
      const won = this.screen === 'victory';
      page.classList.add('wide');
      page.append(
        el('h1', {}, won ? `Level ${this.level.number} cleared` : 'You have fallen'),
        el('p', {}, won ? `${this.level.name} is yours. ${this.level.number === 2 ? 'King Dong' : 'The Flying Dutchman'} has fallen. ${CLASSES[settings.classId].name}, difficulty ${DIFFICULTIES[settings.difficulty].name}.` : `${this.left} of the ${this.level.number === 2 ? 'mine’s defenders' : 'dungeon’s crew'} still ${this.left === 1 ? 'stands' : 'stand'}.`),
      );
      const { found, all } = this.rooms;
      page.append(el('p', {}, `Rooms found: ${found} of ${all}.${this.writings ? ` Writings found: ${this.read.length} of ${this.writings}.` : ''}`));
      const next = LEVELS[this.level.number];
      if (won && next && !next.build) page.append(el('p', { class: 'next' }, `The stair goes down to level ${next.number}, which is still being dug.`));
      if (this.home) {
        const { purse, triumph, things, before, learned } = this.home;
        page.append(learnedPage(CLASSES[this.me?.classId ?? settings.classId].name, learned));
        page.append(el('p', { class: 'purse' }, `You brought home ${coins(purse)}${triumph ? `, and ${triumph} more for the win` : ''}. You have ${coins(progress.coins)}.`));
        if (has(progress, 'perk:strongbox') && things.length) {
          page.append(
            keepPage(things, this.picked, before, this.me?.classId ?? settings.classId, (thing) => {
              this.picked = this.picked === thing ? null : thing;
              change((p) => keep(p, this.picked ?? before));
              this.draw();
            }),
          );
        }
      }
      if (!this.party || this.party.host) item(won ? 'Play again' : 'Try again', this.on.again, true);
      else page.append(el('p', {}, 'The host can begin another run.'));
      const free = pointsLeft(this.me?.classId ?? settings.classId);
      if (free) item(`Spend skill points (${free})`, () => this.toSkills(this.me?.classId));
      item('Spend coins at the camp', () => this.go('camp'));
      item('Leave to the title', this.on.leave);
      page.append(list);
    }
    return page;
  }

  /** The one button that matters on the title screen. */
  private enter(): HTMLElement {
    const { party } = this;
    const waits = !!party && !party.host && !party.started && !party.cut;
    const nobody = !progress.characters.length && !party?.cut && !waits;
    const go = () => (nobody ? this.go('creator') : !this.waitingFor && this.on.play());
    const label = nobody ? 'Make your first hero' : !party ? 'Enter the dungeon' : party.cut ? 'Lost the host. Reconnect' : party.started ? 'Join the run' : party.host ? 'Enter the dungeon' : 'Waiting for the host';
    return el(
      'footer',
      {},
      ...(this.said ? [el('p', { class: 'said', role: 'status' }, this.said)] : []),
      el('button', { type: 'button', class: 'main enter', 'data-key': 'enter', click: go, ...(waits ? { disabled: '' } : {}) }, this.waitingFor || label),
    );
  }

  /** What the pages that sell and choose things can ask for. */
  private readonly trade: CampActions = {
    tab: (tab) => {
      this.tab = tab;
      this.camp = campState();
      this.draw();
      (this.root.querySelector('.scroll') ?? this.root).scrollTop = 0;
    },
    eye: (what) => {
      this.camp.eyed = this.camp.eyed === what ? null : what;
      this.camp.said = '';
      this.draw();
    },
    buy: (what) => this.buy(what),
    choose: (id) => {
      this.camp.eyed = null;
      if (settings.classId === id) return this.draw();
      const hero = progress.characters.find((c) => c.classId === id);
      if (hero) selectHero(hero);
      else if (progress.characters.length) return this.answer(`You have no ${CLASSES[id].name.toLowerCase()} yet. Make one on the title screen.`);
      else settings.classId = id;
      this.settle();
    },
    hold: (slot, id) => {
      this.camp.eyed = null;
      this.arm(slot, id);
      this.settle();
    },
    bring: (on) => {
      settings.brings = on;
      this.settle();
    },
    train: (order, line) => {
      this.on.train(order);
      this.answer(line);
    },
    copy: (from) => {
      from.focus();
      from.select();
      const done = (well: boolean) => this.answer(well ? 'Copied.' : 'Your browser will not copy it by itself. The code is selected: copy it from there.');
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(from.value).then(() => done(true), () => done(document.execCommand('copy')));
      else done(document.execCommand('copy'));
    },
    read: (code) => {
      this.camp.found = fromCode(code);
      this.answer(this.camp.found ? '' : 'That is not a whole code. Copy all of it, from SATIS1 to the last letter.');
    },
    accept: (yes) => {
      const { found } = this.camp;
      this.camp = campState();
      if (yes && found) {
        replaceProgress(found);
        askToKeep();
        this.on.restored(found.characters);
        this.on.bought();
        this.on.picked();
      }
      this.answer(yes ? 'Done. It is all yours again.' : 'Nothing has changed.');
    },
  };

  /** Puts something in the picked hero's hand, to stay there. */
  private arm(slot: Slot, id: BaseId): void {
    const arms = { ...settings.loadouts[settings.classId], [slot]: id };
    const key = who();
    change((p) => {
      const hero = p.characters.find((c) => keyOf(c) === key);
      if (hero) hero.arms = arms;
    });
    settings.loadouts[settings.classId] = { ...arms };
  }

  /** Saves what was chosen, and lets it be seen. */
  private settle(): void {
    saveSettings();
    this.draw();
    this.on.picked();
  }

  private buy(what: Unlock): void {
    if (!change((p) => buy(p, what))) return this.draw();
    askToKeep();
    const id = what.slice(what.indexOf(':') + 1);
    // Whatever has just been bought is what you want to go down as, or with.
    if (unlockKind(what) === 'class' && !progress.characters.length) settings.classId = id as ClassId;
    else if (unlockKind(what) === 'arm' && BASES[id as BaseId].for.includes(settings.classId)) this.arm(BASES[id as BaseId].slot, id as BaseId);
    this.camp.eyed = null;
    this.on.bought();
    this.settle();
    this.answer(boughtLine(what));
  }

  /** A line of news at the foot of the camp's pages, or over the button on the title screen. */
  private answer(line: string): void {
    this.camp.said = line;
    if (this.screen === 'title' && this.page === 'main') this.said = line;
    this.draw();
  }

  private campPage(): HTMLElement {
    const page = campPage(this.tab, this.camp, this.trade);
    const out = this.screen === 'camp' ? this.on.resume : () => this.go('main');
    page.append(el('div', { class: 'list' }, el('button', { type: 'button', class: 'main', 'data-key': 'back', click: out }, this.screen === 'camp' ? 'Back to the road' : 'Back')));
    return page;
  }

  /** The marks in the order they are carved. */
  private tabletPage(): HTMLElement {
    const marks = this.order.map((m, i) => el('li', {}, signSvg(m), el('span', {}, `${i + 1}. ${SIGNS[m].name.replace(/^the /, '')}`)));
    return el(
      'section',
      {},
      el('article', { class: 'slab' }, el('h2', {}, 'A stone tablet'), el('ol', { class: 'marks' }, ...marks)),
      el('p', {}, 'Four marks, cut deep, one after another. The same marks are on the bells in the Bell Room.'),
      el('div', { class: 'list' }, el('button', { type: 'button', class: 'main', 'data-key': 'close', click: this.on.resume }, 'Leave it')),
    );
  }

  /** What this run has given so far. */
  private boonsPage(): HTMLElement {
    const me = this.me!;
    const page = el('section', { class: 'wide' }, el('h2', {}, 'Gifts and powers'), boonList(me.boons, me.classId));
    if (me.curse) page.append(el('p', { class: 'short' }, `Cursed with ${CURSES[me.curse.id].name.toLowerCase()}: ${CURSES[me.curse.id].note}. It lifts after ${me.curse.rooms} more ${me.curse.rooms === 1 ? 'room' : 'rooms'} cleared.`));
    page.append(el('div', { class: 'list' }, el('button', { type: 'button', class: 'main', 'data-key': 'back', click: () => this.go('main') }, 'Back')));
    return page;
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

  private particles(): HTMLElement {
    const group = el('div', { class: 'levels', role: 'radiogroup', 'aria-label': 'Particles' });
    for (const [id, { name }] of Object.entries(PARTICLES)) {
      const choose = () => {
        settings.particles = id as ParticlesId;
        saveSettings();
        this.draw();
      };
      group.append(el('button', { type: 'button', role: 'radio', 'aria-checked': String(settings.particles === id), 'data-key': `particles-${id}`, click: choose }, name));
    }
    return el('fieldset', {}, el('p', { class: 'label' }, 'Particles'), group);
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
    return el('div', { class: 'sounds' }, slider('Sound', settings.volume, this.on.volume), slider('Music', settings.music, this.on.music), slider('FOV', settings.fov, this.on.fov), slider('Map size', settings.mapSize, this.on.mapSize));
  }

  /** What the buttons do for the class that is picked. */
  private keys(touch: boolean): HTMLElement {
    const b = settings.bindings;
    const name = (a: ActionId) => hint(b, a, this.layout);
    const { moves } = CLASSES[settings.classId];
    const learned = characterOf(progress.characters, who()).ability;
    const ability = learned && SKILLS[learned].name;
    if (touch) {
      const pads = Object.values(moves).flatMap(({ pad, help }) => [el('dt', {}, titled(pad)), el('dd', {}, help)]);
      if (learned) pads.push(el('dt', {}, titled(SKILLS[learned].ability!.pad)), el('dd', {}, ability!.toLowerCase()));
      return el('dl', { class: 'keys' }, ...pads);
    }
    const rows: [string, string][] = [
      [[name('up'), name('left'), name('down'), name('right')].join(' '), 'move'],
      ['Mouse', 'aim'],
      [name('attack'), moves.attack.help],
      [name('block'), moves.block.help],
      [name('dodge'), moves.dodge.help],
      [name('drink'), moves.drink.help],
      ...(ability ? [[name('ability'), ability.toLowerCase()] as [string, string]] : []),
      [name('use'), 'open, take or read'],
      [name('bag'), 'inventory'],
    ];
    return el('dl', { class: 'keys' }, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
  }

  private controlsPage(): HTMLElement {
    const page = el('section', { class: 'wide' }, el('h2', {}, isTouchDevice() ? 'Sound' : 'Controls and sound'), this.sound(), this.particles());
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
    const { tagName } = (e.target as HTMLElement | null) ?? {};
    if (tagName === 'TEXTAREA' && e.code !== 'Escape') return void e.stopPropagation(); // someone is typing
    this.on.touched();
    const typing = tagName === 'INPUT' && (e.target as HTMLInputElement).type === 'text';
    if (typing && e.code !== 'Escape') return void e.stopPropagation();
    const slider = tagName === 'INPUT';
    if (e.code === 'Escape' || settings.bindings.pause.includes(e.code)) {
      if (e.repeat) return;
      if (this.page === 'letter') this.go('writings');
      else if (this.page !== 'main') this.go('main');
      else if (this.screen === 'bag') this.closeBag();
      else if (this.screen === 'pause' || this.screen === 'note' || this.screen === 'tablet' || this.screen === 'camp') this.on.resume();
    } else if (settings.bindings.bag.includes(e.code) && this.page === 'main' && (this.screen === 'bag' || this.screen === 'pause')) {
      if (e.repeat) return;
      if (this.screen === 'bag') this.closeBag();
      else this.on.bag();
    } else if (this.screen === 'bag' && settings.bindings.use.includes(e.code)) {
      if (!e.repeat) this.equip();
    } else if ((this.screen === 'note' || this.screen === 'tablet') && settings.bindings.use.includes(e.code)) {
      if (e.repeat) return;
      this.on.resume(); // the key that picked it up puts it away
    } else if (e.code === 'KeyR' && this.page === 'main' && (this.screen === 'pause' || this.screen === 'victory' || this.screen === 'defeat')) this.on.again();
    else if (this.screen === 'boon' && e.code === 'KeyR' && this.rerolls) this.on.choose(3);
    else if (this.screen === 'boon' && /^(Digit|Numpad)[1-3]$/.test(e.code) && this.offer[Number(e.code.slice(-1)) - 1]) this.on.choose(Number(e.code.slice(-1)) - 1);
    else if (/^Arrow/.test(e.code) && !(slider && /Left|Right/.test(e.code))) {
      const all = [...this.root.querySelectorAll<HTMLElement>('button, input, textarea, summary')];
      const at = all.indexOf(document.activeElement as HTMLElement);
      const step = /Down|Right/.test(e.code) ? 1 : -1;
      all[(at + step + all.length) % all.length]?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation(); // the same press must not reach the game as well
  }
}
