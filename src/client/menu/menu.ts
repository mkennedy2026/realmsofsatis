/** The game's menus: title, pause, the camp where coins are spent, the choice of a gift or a power, what is written on a scroll or a tablet, the two endings, and the controls page. Ordinary HTML laid over the game. */
import './menu.css';
import { characterOf, forget, keyOf, restyle, wornOf, heldBy, type Character, type Training } from '../../meta/characters';
import { fromCode, buy, heroPrice, hire, type Unlock } from '../../meta/profile';
import { BOONS, boonNote, type BoonId } from '../../sim/data/boons';
import { CLASSES } from '../../sim/data/classes';
import { DIFFICULTIES, type DifficultyId } from '../../sim/data/difficulty';
import { SKILLS } from '../../sim/data/skills';
import { NOTES, type NoteId } from '../../sim/data/notes';
import type { Standing } from '../../sim/data/xp';
import { LEVELS, deeperThan } from '../../sim/dungeon/levels';
import { ACTIONS, ACTION_NAMES, DEFAULT_BINDINGS, bind, copyBindings, hint, keyName, refused, type ActionId } from '../input/bindings';
import { isTouchDevice } from '../input/controls';
import { MenuPad, standardPad } from '../input/menuPad';
import type { ClassId, PlayerState } from '../../sim/types';
import { assetUrl } from '../assets';
import { activeHero, askToKeep, change, progress, replaceProgress, selectHero, who } from '../progress';
import { HUD_SIZE, PARTICLES, saveSettings, settings, type ParticlesId } from '../settings';
import { desktop } from '../desktop';
import { inviteAddress } from '../../net/invite';
import { SIGNS, signSvg } from '../signs';
import type { Member } from '../../net/protocol';
import { boughtLine, campPage, campState, coins, familyName, gem, isSkilled, learnedPage, pointsLeft, purse, type CampActions, type Tab } from './camp';
import { el } from './el';
import { creatorPage, freshDraft, heroSlots, runCharacterPage, type RunSummary } from './heroes';
import { type GearActions } from './gear';
import { dressOf, heroStand, syncHeroStand } from './stand';

/** RUSH as Rush. */
const titled = (pad: string): string => pad.charAt(0) + pad.slice(1).toLowerCase();

/** From package.json, put in by the build (see vite.config.ts). */
declare const __VERSION__: string;

export type MenuScreen = 'title' | 'pause' | 'boon' | 'note' | 'tablet' | 'camp' | 'victory' | 'defeat';

export interface MenuActions extends GearActions {
  play(): void;
  /** Who goes down, or with what, or what they have unlocked is no longer what it was. It has all been saved. */
  picked(): void;
  /** Something learned, or all of it forgotten, for the class that is picked. */
  train(order: Training): void;
  /** A save code has been taken up in place of what there was. */
  restored(characters: Character[]): void;
  /** A hero has been retired. */
  dismissed(key: string): void;
  /** The host has chosen another level for the party. */
  realm(level: number): void;
  /** Coins have changed hands. */
  bought(): void;
  resume(): void;
  again(): void;
  /** On from a level won to the one below it. */
  descend(): void;
  leave(): void;
  volume(v: number): void;
  music(v: number): void;
  /** How far back the camera stands, 0..1. */
  fov(v: number): void;
  cameraControls(): HTMLElement | undefined;
  shoulderCamera(): boolean;
  mapSize(v: number): void;
  /** One of the offered boons, by its place in the list, or 3 to see others. */
  choose(index: number): void;
  /** Any click or key in the menu: a chance to start the sound. */
  touched(): void;
}

type Page = 'main' | 'controls' | 'writings' | 'letter' | 'camp' | 'creator' | 'run-hero' | 'invite';

/** What a run came to. */
export interface Homecoming {
  purse: number;
  triumph: number;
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
  /** Read the current host state when opening or refreshing the sheet. */
  runSnapshot: (() => { hero: PlayerState; stats: RunSummary } | null) | null = null;
  /** For the two endings. */
  home: Homecoming | null = null;
  /** The scroll or note in hand. */
  note: NoteId = 'carter';
  /** Everything read in this run, and how much there is to find. */
  read: readonly NoteId[] = [];
  writings = 0;
  /** How much of the level has been seen. */
  rooms = { found: 0, all: 0 };
  /** The level being played. */
  level = LEVELS[0];
  private readonly root = el('div', { id: 'menu', role: 'dialog', 'aria-modal': 'true', hidden: '' });
  private readonly pad = new MenuPad();
  private screen: MenuScreen | null = null;
  private page: Page = 'main';
  private left = 0;
  private tab: Tab = 'arm';
  private camp = campState();
  private draft = freshDraft();
  /** Retiring has been asked for once. */
  private retiring = false;
  /** What has been typed for an invite, kept while the page is redrawn around it. */
  private invite = '';
  private waiting: { action: ActionId; slot: 0 | 1 } | null = null;
  private said = '';
  /** Shown in place of the button that starts the game, while something is on its way. */
  private waitingFor = '';
  private timer = 0;

  /** Set when playing in a party on a host program. */
  party: { host: boolean; started: boolean; members: Member[]; cut: boolean } | null = null;

  constructor(private readonly on: MenuActions) {
    this.root.style.setProperty('--portraits', assetUrl('portraits.webp'));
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
  show(screen: MenuScreen, left = 0, tab: Tab = 'arm'): void {
    this.screen = screen;
    this.page = 'main';
    this.tab = tab;
    this.camp = campState();
    this.left = left;
    this.waiting = null;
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
    if (this.page === 'camp' || this.screen === 'camp') this.camp.said = what;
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
    syncHeroStand(null);
    this.root.replaceChildren();
    window.focus();
  }

  private focusable(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea, summary')];
  }

  private moveFocus(step: number): void {
    const all = this.focusable();
    const active = document.activeElement;
    const at = all.indexOf(active as HTMLElement);
    const target = at >= 0 ? all[(at + step + all.length) % all.length] : this.root.contains(active)
      ? (step > 0 ? all : [...all].reverse()).find((node) => active!.compareDocumentPosition(node) & (step > 0 ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING))
      : undefined;
    (target ?? (step > 0 ? all[0] : all.at(-1)))?.focus();
  }

  private back(): void {
    if (this.page === 'letter') this.go('writings');
    else if (this.page !== 'main') this.go('main');
    else if (this.screen === 'pause' || this.screen === 'note' || this.screen === 'tablet' || this.screen === 'camp') this.on.resume();
  }

  /** Gamepad focus follows the same order as the arrow keys. */
  readPad(): void {
    const pad = standardPad();
    const pressed = this.pad.read(pad ?? undefined);
    if (!pressed.length || !this.screen || this.waiting || this.root.classList.contains('late')) return;
    this.on.touched();
    for (const key of pressed) {
      if (key === 'previous' || key === 'next') this.moveFocus(key === 'next' ? 1 : -1);
      else if (key === 'back') this.back();
      else {
        const focused = document.activeElement;
        if ((focused instanceof HTMLButtonElement || focused instanceof HTMLElement && focused.tagName === 'SUMMARY') && this.root.contains(focused)) focused.click();
        else if (!this.root.contains(focused)) this.moveFocus(1);
      }
    }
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
    } else {
      const at = this.root.scrollTop;
      this.root.replaceChildren(page);
      this.root.scrollTop = at;
    }
    syncHeroStand(this.root.querySelector<HTMLElement>('.stand'));
    // In the bottom left corner of the two screens the game can always be got back to, so a report can say which game it was.
    if ((this.screen === 'title' || this.screen === 'pause') && this.page === 'main') this.root.append(el('small', { class: 'version' }, `v${__VERSION__}`));
    const held = keep ? this.root.querySelector<HTMLElement>(`[data-key="${keep}"]`) : null;
    held?.focus({ preventScroll: true });
    if (held instanceof HTMLInputElement && held.type === 'text') held.setSelectionRange(held.value.length, held.value.length);
  }

  private content(): HTMLElement {
    if (this.screen === 'tablet') return this.tabletPage();
    if (this.screen === 'camp' || this.page === 'camp') return this.campPage();
    if (this.page === 'controls') return this.controlsPage();
    if (this.page === 'invite') return this.invitePage();
    if (this.page === 'writings') return this.writingsPage();
    if (this.page === 'run-hero' && this.me) {
      const current = this.runSnapshot?.();
      return runCharacterPage(current?.hero ?? this.me, () => this.go('main'), current?.stats);
    }
    if (this.page === 'creator') return creatorPage(this.draft, this.said, { redraw: () => this.draw(), make: () => this.make(), back: () => this.go('main') });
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
    const other = classId === settings.classId ? undefined : progress.characters.find((c) => c.classId === classId);
    if (other) this.trade.pick(other);
    this.go('camp');
  }

  private make(): void {
    const { name, look, classId } = this.draft;
    const hero = change((p) => hire(p, { name, look, classId, arms: settings.loadouts[classId] }));
    if (!hero) return this.say(progress.coins < heroPrice(progress) ? `Another hero costs ${heroPrice(progress)} coins.` : 'Give your hero a name.');
    askToKeep();
    selectHero(hero);
    this.draft = freshDraft();
    this.go('main');
    this.on.picked();
  }

  private retire(): void {
    const hero = activeHero();
    if (!hero) return;
    if (!this.retiring) {
      this.retiring = true;
      return this.draw();
    }
    const key = keyOf(hero);
    change((p) => forget(p.characters, key));
    this.on.dismissed(key);
    this.go('main');
    this.on.picked();
  }

  /** Straight to one of the pages about your hero, or the camp. */
  private open(tab: Tab): void {
    this.tab = tab;
    this.go('camp');
  }

  /** A friend's computer runs the game, so joining is going to the page it serves. */
  private invitePage(): HTMLElement {
    const form = this.joinForm();
    form.prepend(el('h2', {}, 'Join a friend’s game'));
    form.append(el('button', { type: 'button', 'data-key': 'back', click: () => this.go('main') }, 'Back'));
    return form;
  }

  private joinForm(): HTMLElement {
    const form = el('form', { class: 'join' });
    const said = el('p', { role: 'status' }, '');
    const code = el('input', { type: 'text', 'data-key': 'invite', placeholder: 'Invite code or link', 'aria-label': 'Invite code or link', autocomplete: 'off', spellcheck: 'false', maxlength: '500', required: '' });
    code.value = this.invite;
    code.addEventListener('input', () => (this.invite = code.value));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const address = inviteAddress(code.value);
      if (address) location.assign(address);
      else said.textContent = 'That is not an invite code. Copy the whole code your friend sent and paste it here.';
    });
    form.append(
      el('p', {}, 'Your friend hosts from the Windows app and sends you a code. Only join people you know. A new code can take a few minutes to start working: if the page does not load, go back and try again.'),
      code,
      el('button', { type: 'submit', class: 'join-go' }, 'Join'),
      said,
    );
    return form;
  }

  /** The landing screen: hero; level, difficulty and friends; how to play and settings. */
  private landing(): HTMLElement {
    const hero = activeHero();
    const app = desktop();
    const button = (key: string, text: string, click: () => void) => el('button', { type: 'button', class: 'buy plain', 'data-key': key, click }, text);
    const box = (name: string, title: string, ...children: (Node | string)[]) => el('div', { class: `box ${name}` }, el('h2', {}, title), ...children);
    const stand = hero ? heroStand(hero.classId, dressOf(wornOf(hero), heldBy(hero)), hero.look) : null;
    const free = hero ? pointsLeft(settings.classId) : 0;
    const slots = heroSlots(hero, (picked) => {
      selectHero(picked);
      this.draw();
      this.on.picked();
    }, () => this.go('creator'));
    const yours = box('hero', 'Your hero', ...(stand ? [stand.node] : [el('p', {}, 'Make a hero to begin.')]), slots,
      ...(hero ? [el('div', { class: 'pair-buttons' }, button('character', free ? `Armory & skills (${free} to spend)` : 'Armory & skills', () => this.open(free ? 'skill' : 'arm')), button('appearance', 'Edit appearance', () => this.open('look')))] : []));

    const leads = !this.party || (this.party.host && !this.party.started && !this.party.cut);
    const realms = el('div', { class: 'realms', role: 'radiogroup', 'aria-label': 'Starting level' }, ...LEVELS.map((realm) => {
      const here = realm.number === this.level.number;
      return el('button', { type: 'button', role: 'radio', 'aria-checked': String(here), 'data-key': `realm-${realm.number}`, ...(realm.build && (leads || here) ? {} : { disabled: '' }), click: () => void (here || this.on.realm(realm.number)) },
        el('b', {}, String(realm.number)), el('span', {}, realm.build ? realm.name : 'Not yet open'), el('small', {}, here ? 'Selected' : ''));
    }));
    const play: Node[] = [];
    if (this.party) play.push(el('p', { class: 'party', role: 'status' }, `In the party: ${this.party.members.map((p) => `${p.name}, level ${p.level} ${CLASSES[p.classId].name}${p.host ? ' (host)' : ''}`).join(' · ')}`));
    else if (app) play.push(button('friends', 'Play with friends', () => app.friends()));
    else play.push(this.joinForm());
    if (app && !this.party) play.push(button('full', 'Full screen (F11)', () => app.fullScreen()), button('quit', 'Quit game', () => app.quit()));

    return el('section', { class: 'title landing' },
      el('header', {}, el('h1', {}, 'Realms of Satis'), el('div', { class: 'bank' }, purse(), el('button', { type: 'button', class: 'way', 'data-key': 'Camp', click: () => this.open('power') }, 'Camp: powers, comforts, save code'))),
      el('div', { class: 'col' }, yours),
      el('div', { class: 'col' }, box('start', 'Starting level', realms), box('difficulty', 'Difficulty', this.levels()), box('friends', app ? 'Play with friends' : 'Join a friend’s game', ...play)),
      el('div', { class: 'col' },
        box('how', 'Instructions', this.keys(isTouchDevice()), ...(isTouchDevice() ? [el('p', {}, 'Left thumb moves. It plays best on a computer.')] : [])),
        box('settings', 'Settings', this.sound(), button('controls', 'All settings and key bindings', () => this.go('controls')))));
  }

  private mainPage(): HTMLElement {
    if (this.screen === 'title') return this.landing();
    const page = el('section');
    const list = el('div', { class: 'list' });
    const item = (text: string, act: () => void, main = false) => list.append(el('button', { type: 'button', click: act, 'data-key': text, ...(main ? { class: 'main' } : {}) }, text));
    const controls = () => item(isTouchDevice() ? 'Sound' : 'Controls and sound', () => this.go('controls'));

    if (this.screen === 'pause') {
      page.append(el('h1', {}, this.party ? 'The fight goes on' : 'Paused'), el('p', {}, `${CLASSES[settings.classId].name}. Difficulty: ${DIFFICULTIES[settings.difficulty].name}.`));
      item('Return to the fight', this.on.resume, true);
      if (this.me) item('Run summary', () => this.go('run-hero'));
      if (this.read.length) item(`Writings (${this.read.length} of ${this.writings})`, () => this.go('writings'));
      controls();
      if (!this.party || this.party.host) item('Start again', this.on.again);
      item('Leave to the title', this.on.leave);
      const camera = this.on.cameraControls();
      if (camera) page.append(el('div', { class: 'shoulder-settings' }, camera));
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
      const deeper = won && deeperThan(this.level.number) !== undefined;
      if (won && next && !next.build) page.append(el('p', { class: 'next' }, `The stair goes down to level ${next.number}, which is still being dug.`));
      if (this.home) {
        const { purse, triumph, learned } = this.home;
        page.append(learnedPage(CLASSES[this.me?.classId ?? settings.classId].name, learned));
        page.append(el('p', { class: 'purse' }, deeper
          ? `Your powers, gear and ${coins(purse)} go down with you. ${triumph} coins for the win are yours already.`
          : `You brought home ${coins(purse)}${triumph ? `, and ${triumph} more for the win` : ''}. You have ${coins(progress.coins)}.`));
      }
      if (!this.party || this.party.host) {
        if (deeper) item(`Go down to ${next.name}`, this.on.descend, true);
        item(won ? 'Play again from the start' : 'Try again', this.on.again, !deeper);
      } else page.append(el('p', {}, deeper ? `The host can lead the way down to ${next.name}.` : 'The host can begin another run.'));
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
      this.retiring = false;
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
    restyle: (order) => {
      const hero = activeHero();
      if (!hero || !change((p) => restyle(p.characters, keyOf(hero), order))) return;
      this.draw();
      this.on.picked();
    },
    retire: () => this.retire(),
    pick: (hero) => {
      selectHero(hero);
      this.settle();
    },
    make: () => (this.screen === 'title' ? this.go('creator') : this.answer('New heroes are made on the title screen.')),
    wear: (hero, choice, purchase) => this.on.wear(hero, choice, purchase),
    mark: (hero, choice) => this.on.mark(hero, choice),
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
      this.answer(this.camp.found ? '' : 'That is not a whole code. Copy all of it, from SATIS2 to the last letter.');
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

  /** Saves what was chosen, and lets it be seen. */
  private settle(): void {
    saveSettings();
    this.draw();
    this.on.picked();
  }

  private buy(what: Unlock): void {
    if (!change((p) => buy(p, what))) return this.draw();
    askToKeep();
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
    const locked = this.screen !== 'title' || this.party ? 'Looks can be changed from the title screen, when you are not in a party.' : '';
    const page = campPage(this.tab, this.camp, this.trade, locked, this.retiring);
    const out = this.screen === 'camp' ? this.on.resume : () => this.go('main');
    page.append(el('div', { class: 'list' }, el('button', { type: 'button', class: 'main', 'data-key': 'back', click: out }, this.screen === 'camp' ? 'Back to camp' : 'Back')));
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
    const slider = (name: string, value: number, set: (v: number) => void, min = 0, max = 1) => {
      const shown = el('output', {}, `${Math.round(value * 100)}%`);
      const input = el('input', { type: 'range', min: String(min * 100), max: String(max * 100), step: '5', value: String(Math.round(value * 100)), 'data-key': name });
      input.addEventListener('input', () => {
        shown.textContent = `${input.value}%`;
        set(Number(input.value) / 100);
      });
      return el('label', { class: 'sound' }, el('span', {}, name), input, shown);
    };
    return el('div', { class: 'sounds' }, slider('Sound', settings.volume, this.on.volume), slider('Music', settings.music, this.on.music), this.on.cameraControls() ?? slider('FOV', settings.fov, this.on.fov), slider('Map size', settings.mapSize, this.on.mapSize),
      slider('HUD size', settings.hudSize, v => { settings.hudSize = v; saveSettings(); }, HUD_SIZE.min, HUD_SIZE.max));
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
      [[name('up'), name('left'), name('down'), name('right')].join(' '), this.on.shoulderCamera() ? 'move relative to the camera' : 'move'],
      ['Mouse', this.on.shoulderCamera() ? 'look and aim' : 'aim'],
      [name('attack'), moves.attack.help],
      [name('block'), moves.block.help],
      [name('dodge'), moves.dodge.help],
      [name('drink'), moves.drink.help],
      ...(ability ? [[name('ability'), ability.toLowerCase()] as [string, string]] : []),
      [name('use'), 'open, take or read'],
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
    if (this.on.shoulderCamera()) page.append(el('p', {}, 'Click the game to capture the mouse, then move it to look and aim. Movement follows the camera, even in a hosted party. Camera distance and Look sensitivity are in Settings. Ranged attacks follow the reticle and travel at chest height.'));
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
    if (typing && e.code !== 'Escape') {
      // This listener captures keydown before it reaches the name field.
      if (this.page === 'creator' && e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        if (!e.repeat) this.make();
      }
      e.stopPropagation();
      return;
    }
    const slider = tagName === 'INPUT';
    // 1, 2 and 3 turn between the Armory, Skills and Appearance.
    const turn = (['arm', 'skill', 'look'] as const)[['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
    if (turn && !e.repeat && (this.screen === 'camp' || this.page === 'camp')) {
      e.preventDefault();
      e.stopPropagation();
      return this.trade.tab(turn);
    }
    if (e.code === 'Escape' || settings.bindings.pause.includes(e.code)) {
      if (e.repeat) return;
      this.back();
    } else if ((this.screen === 'note' || this.screen === 'tablet') && settings.bindings.use.includes(e.code)) {
      if (e.repeat) return;
      this.on.resume(); // the key that picked it up puts it away
    } else if (e.code === 'KeyR' && this.page === 'main' && (this.screen === 'pause' || this.screen === 'victory' || this.screen === 'defeat')) {
      // With a way down on offer, R takes it: it must not throw the run away.
      if (this.screen === 'victory' && deeperThan(this.level.number)) this.on.descend();
      else this.on.again();
    }
    else if (this.screen === 'boon' && e.code === 'KeyR' && this.rerolls) this.on.choose(3);
    else if (this.screen === 'boon' && /^(Digit|Numpad)[1-3]$/.test(e.code) && this.offer[Number(e.code.slice(-1)) - 1]) this.on.choose(Number(e.code.slice(-1)) - 1);
    else if (/^Arrow/.test(e.code) && !(slider && /Left|Right/.test(e.code))) {
      this.moveFocus(/Down|Right/.test(e.code) ? 1 : -1);
    } else return;
    e.preventDefault();
    e.stopPropagation(); // the same press must not reach the game as well
  }
}