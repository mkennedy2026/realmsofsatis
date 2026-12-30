/** Health, stamina, the map, announcements, what is underfoot and the title and end screens. */
import { CLASSES } from '../../sim/data/classes';
import { BOONS, boonNote } from '../../sim/data/boons';
import { ENEMIES } from '../../sim/data/enemies';
import { CURSED_COINS } from '../../sim/data/coins';
import { CURSED_FOR, CURSES, ELITES, MODS } from '../../sim/data/hazards';
import { STATIONS } from '../../sim/data/perks';
import { LEVELS } from '../../sim/dungeon/levels';
import { NOTES as WRITINGS } from '../../sim/data/notes';
import { HINTS } from '../../sim/data/hints';
import { BAG } from '../../sim/gear';
import { kitOf } from '../../sim/items';
import { FRAGMENTS, explored, inReach } from '../../sim/loot';
import { tollOf, wareName } from '../../sim/things';
import type { EnemyTypeId, PlayerState, SimEvent, Ware, WorldState } from '../../sim/types';
import { actionFor, hint } from '../input/bindings';
import { touchButtons } from '../input/controls';
import { coins, isSkilled, type Tab } from '../menu/camp';
import { Menu, type MenuScreen } from '../menu/menu';
import { Pack, glance, gives, kindOf } from '../menu/pack';
import { FAMILY_COLORS, RARITY_COLORS, familiesOf } from '../config';
import { Chart } from './chart';
import { Compare } from './compare';
import { PartyView } from './party';
import { fallenNear, means } from '../../sim/revive';
import { BossCard, bossIntroOf, prefersReducedMotion } from './bossIntro';
import { wordsFor } from './realm';
import { Pen, Words } from './pen';
import { train } from '../../meta/characters';
import { change, progress, rescued, watchProgress, who } from '../progress';
import { SIGNS } from '../signs';
import { settings, saveSettings } from '../settings';
import type { Game } from '../game';

const TITLE = 'Cinzel, "Trajan Pro", Georgia, serif';
const BODY = 'Georgia, "Times New Roman", serif';

const NOTES: Record<string, string> = {
  'The Flooded Gatehouse': 'The sea has been here. Something stirs.',
  "The Crew's Quarters": 'A crossbow! Put a shield or a pillar in the way.',
  'The Bone Locker': 'Rings on the water, and nothing to make them.',
  'The Bilge': 'His armour turns blows from the front. Get round him.',
  "The Wreckers' Camp": 'They circle. Keep your shield toward them.',
  'The Drowned Chapel': 'A draught comes through the north wall, where the stones have cracked.',
  "The Smugglers' Hoard": 'Nobody has stood here in a hundred years.',
  "The Captain's Hall": 'The Flying Dutchman. His anchor cannot be parried.',
  'The Powder Store': 'Barrels to put between you and the bolts.',
  'The Long Gallery': 'A long way to walk with a crossbow at the far end. Go from pillar to pillar.',
  'The Cistern': 'They keep to the water. Make them come out of it.',
  'The Armoury': 'He will not leave his post. Mind his shoulder if you shoot at him.',
  'The Cellars': 'There is a way round on either side.',
  'The Great Mess': 'More of them than you would like. Do not let them get round you.',
  'The Rope Walk': 'Narrow, and nowhere to hide from a bolt but the masts.',
  'The Sunken Landing': 'Rings on the water. Stay on the boards.',
  'The Ossuary': 'Back away from bones and they will leap.',
  'The Guardroom': 'Deal with the crossbows first.',
  'The Sea Cave': 'Keep out of the pools.',
  'The Lamp Room': 'Strike a lamp and it burns for a while. Have all four alight at once.',
  'The Bell Room': 'Four bells, and one right order. It is carved on a tablet in some other room.',
  'The Weighing Room': 'Three plates, all to be held down at once. Push the blocks. If you leave they go back.',
  'The Spiked Floor': 'Stand at the edge and watch. The stones that hold are shown for a moment.',
  "The Trader's Den": 'He takes coins, and asks no questions.',
  'The Relic Vault': 'A power is in here, and arms in the vault beside it. Open one and the other shuts for good.',
  'The Arms Vault': 'Arms are in here, and a power in the vault beside it. Open one and the other shuts for good.',
  'The Blood Altar': 'It gives a power, and takes a fifth of your health until the run ends.',
  'The Spring': 'Clean water. One drink, and it mends everything.',
  'The Counting Room': 'A thief! Bring him down before he is away with the takings.',
  "The Warlord's Hold": 'He charges if you stand off. Keep close, and keep moving.',
  "The Bonecaller's Pit": 'He raises the dead for as long as he stands. Get to him.',
  'The Iron Court': 'Two of them. When one falls, the other loses all patience.',
  'The Forgotten Shaft': 'He comes up under your feet. Leave the ground that shakes.',
  "King Dong's Throne Room": 'The Lord Under the Mountain. Watch the floor.',
};

/** Said when one of them has had enough. */
const RAGES: Partial<Record<EnemyTypeId, string>> = {
  dutchman: 'Every gun on the ghost ship answers him.',
  warlord: 'He is hurt, and done with waiting.',
  bonecaller: 'The whole floor begins to stir.',
  twin: 'The other one saw that.',
  minerboss: 'The roof of the shaft begins to give.',
  kingdong: 'The mountain answers its lord.',
};

/** What each trade in the camp is called. */
const TRADES: Record<(typeof STATIONS)[number], string> = { class: 'Choose who goes in', arm: 'Choose your arms', power: 'Learn new powers', perk: 'Buy comforts' };

/** The colour of what the use key would do. */
const USE = '#e3d7bd';

type Screen = MenuScreen | 'none' | 'map';

/** What the use key would do: the line, a word more about it, the word for a touch button, and a colour. */
interface Prompt {
  text: string;
  more?: string;
  pad: string;
  color?: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export class Hud {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly bars: Pen;
  private readonly chart: Chart;
  private readonly partyView: PartyView;
  private tallyLabel!: Words;
  private stoneLabel!: Words;
  private readonly compare: Compare;
  /** The rooms found so far, under the corner of the map. */
  private roomsLabel!: Words;
  /** All the words that are kept between frames, in the order they are written. */
  private readonly words: Words[] = [];
  /** The name over each of a party, by who they are. */
  private readonly names = new Map<string, Words>();
  /** Words that rise off something in the world and fade. */
  private readonly floats: { words: Words; x: number; y: number; lift: number; since: number }[] = [];
  private announced = { at: 0, title: 2200, note: 2200 };
  private health!: Words;
  private foes!: Words;
  private level!: Words;
  private xpLabel!: Words;
  private healthLabel!: Words;
  private stamina!: Words;
  private staminaLabel!: Words;
  /** The ability's key, and how soon it can be used again. */
  private abilityLabel!: Words;
  private heading!: Words;
  private note!: Words;
  private padLabels: Words[] = [];
  private menu!: Menu;
  private drinkKey!: Words;
  screen: Screen = 'title';
  private openedAt = 0;
  private shownHp = 1;
  private shownBossHp = 1;
  /** The level last shown, 0 before any has been, and how much of the gauge was full. */
  private shownLevel = 0;
  private shownXp = 0;
  /** How far down the screen the key, the purse and the powers reach. */
  private errandFoot = 0;
  /** Whether the window that compares things is up. */
  private compared = false;
  private bossName!: Words;
  private readonly card: BossCard;
  /** The flask on the floor they were last told they have no room for. */
  private passed = -1;
  /** Coins, and any curse. */
  private purse!: Words;
  private curse!: Words;
  private useHint!: Words;
  private keyLabel!: Words;
  private bagLabel!: Words;
  /** Under the name of something on the floor: what it is, against what you hold. */
  private dropNote!: Words;
  /** Things picked up in this run. The first comes with a word on where it went. */
  private taken = 0;
  /** Those among the foes who have been introduced. */
  private readonly met = new Set<number>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly world: Game,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.bars = new Pen(this.ctx);
    const make = (size: number, color: string, font = TITLE) => new Words(this.ctx, size, color, font);
    const text = (size: number, color: string, font = TITLE) => {
      const w = make(size, color, font);
      this.words.push(w);
      return w;
    };
    this.chart = new Chart(this.bars, () => canvas, (size, color) => make(size, color, BODY));
    this.partyView = new PartyView(this.ctx, this.bars, world, BODY);
    this.card = new BossCard(this.ctx);
    this.compare = new Compare(this.bars, (size, color, title) => make(size, color, title ? TITLE : BODY));
    this.tallyLabel = text(15, '#ffdf94', BODY).setOrigin(0.5, 0.5);
    this.stoneLabel = text(12, '#9fc4d8', BODY).setOrigin(0, 0);
    this.roomsLabel = text(12, '#a89d87', BODY).setOrigin(1, 0);
    this.bossName = text(16, '#d9ccb0').setOrigin(0.5, 1);
    this.drinkKey = text(11, '#a89d87', BODY).setOrigin(0, 0.5);
    this.purse = text(13, '#d9b765', BODY).setOrigin(0, 0.5);
    this.curse = text(12, '#d9705c', BODY).setOrigin(0, 0);
    this.keyLabel = text(11, '#a89d87', BODY).setOrigin(0, 0.5);
    this.bagLabel = text(12, '#a89d87', BODY).setOrigin(0, 0.5);
    this.useHint = text(15, USE, BODY).setOrigin(0.5);
    this.dropNote = text(13, '#c5b9a1', BODY).setOrigin(0.5, 0).setAlign('center');
    this.health = text(12, '#cbbfa6');
    this.healthLabel = text(12, '#d99a8c', BODY).setOrigin(1, 0);
    this.stamina = text(12, '#cbbfa6');
    this.staminaLabel = text(12, '#c4b274', BODY).setOrigin(1, 0);
    this.abilityLabel = text(12, '#f0e2bf', BODY).setOrigin(1, 0);
    this.foes = text(13, '#cbbfa6').setOrigin(1, 0);
    this.level = text(12, '#cbbfa6').setOrigin(0, 1);
    this.xpLabel = text(12, '#c9b3da', BODY).setOrigin(1, 1);
    this.heading = text(30, '#e3d7bd').setOrigin(0.5).setAlpha(0);
    this.note = text(15, '#b9ad97', BODY).setOrigin(0.5).setAlpha(0).setItalic().setAlign('center');
    this.padLabels = ['STRIKE', 'SHIELD', 'ROLL', 'DRINK', 'OPEN', 'BAG', 'ABILITY'].map((s) => make(11, '#d8ccb2').setOrigin(0.5).setText(s).setVisible(false));

    this.menu = new Menu({
      play: () => void this.play(),
      again: () => void this.play(),
      picked: () => void (this.screen === 'camp' ? this.refit() : this.showClass()),
      bought: () => this.world.audio.play('coins'),
      train: (order) => {
        const { online } = this.world;
        // The host does it there, and its answer is what is shown.
        if (online) return online.train(settings.classId, order, who());
        change((p) => train(p.characters, who(), order));
        void (this.screen === 'camp' ? this.refit() : this.showClass());
      },
      dismissed: (key) => this.world.online?.dismiss(key),
      restored: (characters) => this.world.online?.restore(characters),
      resume: () => this.resume(),
      bag: () => this.openBag(),
      packed: (orders) => {
        this.resume();
        this.world.controls.orders.push(...orders);
      },
      leave: () => void this.leave(),
      volume: (v) => this.world.setVolume(v),
      fov: (v) => this.world.setFov(v),
      mapSize: (v) => {
        settings.mapSize = v;
        saveSettings();
      },
      music: (v) => this.world.setMusic(v),
      choose: (index) => {
        this.resume();
        this.choiceSentUntil = performance.now() + 1200;
        this.world.controls.choice = index;
      },
      touched: () => {
        this.world.audio.unlock();
        this.world.audio.play('click');
      },
    });
    this.tellMenu();
    this.world.controls.onTap = (x, y) => this.screen === 'none' && !!this.world.online && this.partyView.tap(x, y);
    this.world.controls.onWatch = (way) => this.world.watchNext(way);
    this.world.controls.onMenuKey = (action) => {
      if (action === 'pause') this.pause();
      else if (action === 'bag') this.openBag();
      else if (action === 'map') this.openMap();
      else if (action === 'mute') this.announce('', this.world.toggleSound() ? 'Sound on' : 'Sound off');
    };
    document.addEventListener('visibilitychange', () => document.hidden && this.pause());
    // The map is not one of the menus, so it is put away here.
    window.addEventListener('keydown', (e) => {
      if (this.screen !== 'map' || e.repeat || performance.now() - this.openedAt < 80) return;
      if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter' || actionFor(settings.bindings, e.code) === 'map') {
        e.preventDefault();
        this.resume();
      }
    });
    canvas.addEventListener('pointerup', () => {
      if (this.screen === 'map' && performance.now() - this.openedAt > 250) this.resume();
    });
  }

  /** Puts the title screen up. */
  open(): void {
    watchProgress(() => {
      if (this.screen === 'title') void this.showClass().then(() => this.screen === 'title' && this.menu.refresh());
    });
    this.forget();
    this.show('title');
    if (rescued) this.menu.say(`Your last run was cut short. Its ${coins(rescued)} came home.`);
  }

  /** Who is in the party has changed, or whether the host has begun. */
  party(): void {
    const { online } = this.world;
    if (!online) return;
    this.menu.party = { host: online.host, started: online.started, members: online.members, cut: this.world.cut };
    this.menu.refresh();
  }

  /** The host has begun a run, or you have stepped into one. */
  begin(): void {
    this.menu.wait('');
    this.show('none');
    this.forget();
    this.onSim({ type: 'roomEntered', roomId: 0 });
  }

  /** The host has called the run off. */
  title(): void {
    this.forget();
    this.show('title');
  }

  lost(): void {
    this.show('title');
    this.party();
  }

  private async leave(): Promise<void> {
    this.show('title');
    await this.world.leave();
    this.forget();
  }

  forget(): void {
    this.shownHp = 1;
    this.shownLevel = 0;
    this.chart.begin(this.world.session.dungeon);
    this.passed = -1;
    this.taken = 0;
    this.met.clear();
    this.world.audio.forgetEntrances();
  }

  /** The level being played, which on a host is not known until its world has arrived. */
  private tellMenu(): void {
    this.menu.level = LEVELS[this.world.session.level - 1];
  }

  /** Puts the class and arms just picked behind the title screen, once their figure is here. */
  private async showClass(): Promise<void> {
    if (!(await this.world.fetch(settings.classId))) return;
    // The host has to hear of it too.
    if (this.world.online) this.world.refit();
    this.world.show();
  }

  /** The same in the camp, where the game has begun but nobody has gone in. */
  private async refit(): Promise<void> {
    const { classId } = settings;
    if (!(await this.world.fetch(classId))) return this.menu.say('That did not download. Check your connection and try again.');
    if (this.screen === 'camp' && settings.classId === classId) this.world.refit();
  }

  private async play(): Promise<void> {
    if (this.world.cut) return location.reload();
    if (this.world.busy) return; // pressed twice
    const { online } = this.world;
    if (online?.started && !this.world.started) {
      // A run is under way: step into it, do not begin another.
      this.world.stepIn();
      return this.begin();
    }
    // A guest begins nothing.
    if (online && !online.host) return;
    const { classId } = settings;
    this.menu.wait(`Fetching the ${CLASSES[classId].name.toLowerCase()}`);
    const here = await this.world.fetch(classId);
    this.menu.wait('');
    if (!here) return this.menu.say('That did not download. Check your connection and try again.');
    if (this.screen === 'none') return;
    this.menu.wait('Building the dungeon');
    await this.world.restart();
    // In a party the new dungeon comes from the host, and begin() follows it.
    if (online) return;
    this.begin();
  }

  pause(): void {
    if (this.screen !== 'none') return;
    this.world.paused = true;
    this.show('pause');
  }

  private openBag(): void {
    const me = this.world.me();
    if ((this.screen !== 'none' && this.screen !== 'pause') || me.action === 'dead' || this.world.session.state.phase !== 'playing') return;
    this.world.paused = true;
    this.menu.pack = new Pack(me.classId, me);
    this.show('bag');
  }

  private openMap(): void {
    if (this.screen !== 'none' || this.world.session.state.phase !== 'playing') return;
    this.world.paused = true;
    this.openedAt = performance.now();
    this.world.audio.play('paper');
    this.show('map');
  }

  private resume(): void {
    this.show('none');
    this.world.controls.swallow();
    this.world.paused = false;
  }

  onSim(ev: SimEvent): void {
    const { state, dungeon, level } = this.world.session;
    const me = this.world.me();
    const mine = 'actorId' in ev && ev.actorId === me.id;
    const room = 'roomId' in ev ? dungeon.rooms[ev.roomId] : null;
    const who = (id: number) => this.world.online?.members.find((o) => o.id === state.players.find((p) => p.id === id)?.playerId)?.name;
    if (ev.type === 'death' && who(ev.actorId)) {
      this.announce('', mine ? 'You have fallen. A companion can bring you back.' : `${who(ev.actorId)} has fallen.`);
    } else if (ev.type === 'revived') {
      this.announce('', mine ? `${who(ev.by)} brought you back.` : `${who(ev.actorId)} is back.`);
    } else if (ev.type === 'stone') {
      this.announce('', mine ? 'You have the revival stone. It brings back one who has fallen.' : `${who(ev.actorId)} found the revival stone.`);
    } else if (ev.type === 'roomEntered') {
      if (ev.roomId === 0) return this.announce(LEVELS[level - 1].name, `Level ${level} of ${LEVELS.length}. ${wordsFor(dungeon).opening}`);
      const { name, mod } = room!;
      if (dungeon.puzzles.some(p => p.roomId === ev.roomId && p.kind === 'count' && !state.puzzles[p.id].solved)) {
        return this.announce(name, 'Strike the bell once per lit candle group, then wait. Count gold rings, not flames.');
      }
      const known = name === 'The Bell Room' && dungeon.puzzles.some((p) => p.roomId === ev.roomId && state.puzzles[p.id].known);
      this.announce(name, mod ? `${MODS[mod].name}. ${MODS[mod].note}` : known ? 'Ring them in the order you read on the tablet.' : (NOTES[name] ?? ''));
    } else if (ev.type === 'roomCleared') {
      const barred = dungeon.barriers.some((b) => b.kind === 'bars' && b.roomId === ev.roomId);
      this.announce('', `${barred ? 'The gates go up.' : 'The room is yours.'}${ev.mends ? ' You catch your breath, and some of your wounds close.' : ''}`);
    } else if (ev.type === 'locked') {
      const { name, mod, role } = room!;
      if (ev.admitting) return this.announce(name, 'The other gates drop. Follow the first player through the open entrance.');
      this.announce(name, `The gates drop. ${mod ? MODS[mod].note : role === 'lair' && NOTES[name] ? NOTES[name] : 'Nobody leaves until one side is dead.'}`);
    } else if (ev.type === 'explored') {
      this.announce('Every room found', wordsFor(dungeon).explored);
    } else if (ev.type === 'fragment') {
      this.announce(`Key fragment ${ev.count} of ${FRAGMENTS}`, ev.count < FRAGMENTS ? '' : `The key is whole. ${wordsFor(dungeon).door} is on your map, north of ${this.gateRoom()}.`);
    } else if (ev.type === 'denied' && mine) {
      this.announce('', this.refusal(ev.why, me));
    } else if (ev.type === 'offer' && mine) {
      this.world.paused = true;
      this.menu.offer = ev.options;
      this.menu.rerolls = me.rerolls;
      this.show('boon');
    } else if (ev.type === 'note' && mine) {
      this.world.paused = true;
      this.menu.note = ev.id;
      this.show('note');
    } else if (ev.type === 'tablet' && mine) {
      this.world.paused = true;
      this.menu.order = dungeon.puzzles[ev.puzzle].order;
      this.world.audio.play('paper');
      this.show('tablet');
    } else if (ev.type === 'station' && mine) {
      this.world.paused = true;
      this.show('camp', STATIONS[ev.mark]);
    } else if (ev.type === 'boon' && mine) {
      this.announce('', `${BOONS[ev.id].name}. ${boonNote(ev.id, isSkilled(me.classId))}`);
    } else if (ev.type === 'taken' && mine) {
      this.announce('', `${ev.item.name}. ${kindOf(ev.item)}${gives(ev.item)}.${this.whereItWent()}`);
    } else if (ev.type === 'bought' && mine) {
      const { ware } = ev;
      this.announce('', ware.kind === 'item' ? `${ware.item.name} is in your bag.${this.whereItWent()}` : ware.kind === 'boon' ? `${BOONS[ware.id].name}. ${boonNote(ware.id, isSkilled(me.classId))}` : `One more ${CLASSES[me.classId].flask.prayer ? 'prayer' : 'flask'}.`);
    } else if (ev.type === 'cursed' && mine) {
      this.announce(CURSES[ev.id].name, `You are cursed: ${CURSES[ev.id].note}. It lifts once you have cleared ${CURSED_FOR} rooms.`);
    } else if (ev.type === 'lifted' && mine) {
      this.announce('', 'The curse has lifted.');
    } else if (ev.type === 'drank' && mine) {
      this.announce('', 'You are whole again.');
    } else if (ev.type === 'flask' && mine) {
      this.float(CLASSES[me.classId].flask.prayer ? '+1 prayer' : '+1 flask', ev.x, ev.y, '#d99a8c');
    } else if (ev.type === 'coins' && (mine || (ev.actorId === -1 && me.action !== 'dead'))) {
      this.float(`+${ev.amount}`, ev.x, ev.y, '#e8c27a');
    } else if (ev.type === 'xp') {
      // Above the coins that come from the same foe.
      this.float(`+${ev.amount} XP`, ev.x, ev.y, '#c9b3da', 20);
    } else if (ev.type === 'scrap' && mine) {
      const spot = dungeon.puzzles[ev.puzzle];
      this.announce('A scrap of paper', HINTS[spot.kind][ev.mark]);
      this.world.audio.play('paper');
    } else if (ev.type === 'restored') {
      this.announce('', 'The stones settle back as they were.');
    } else if (ev.type === 'doused') {
      this.announce('', 'The flame has died.');
    } else if (ev.type === 'solved') {
      this.announce('Solved', 'The chest is unsealed.');
    } else if (ev.type === 'shown') {
      this.announce('', 'Remember the way.');
    } else if (ev.type === 'undone') {
      const { kind } = dungeon.puzzles[ev.puzzle];
      if (kind === 'count') return this.announce('Wrong count', 'Start again. Each gold ring counts once.');
      this.announce('', kind === 'bells' || kind === 'echo' ? 'Wrong bell. Something heard it.' : 'That was not the way. Something heard it.');
    } else if (ev.type === 'escaped') {
      this.announce('', 'He is gone, and the coins with him.');
    } else if (ev.type === 'alert') {
      const foe = state.enemies.find((e) => e.id === ev.actorId);
      if (foe?.elite && !this.met.has(foe.id)) {
        this.met.add(foe.id);
        this.announce('', `${ELITES[foe.elite].name} ${ENEMIES[foe.type].name.toLowerCase()}. ${ELITES[foe.elite].note}`);
      }
    } else if (ev.type === 'mimic') {
      this.announce('', 'That is not a chest.');
    } else if (ev.type === 'barrierOpened') {
      this.announce('', ev.kind === 'gate' ? wordsFor(dungeon).waiting : 'The wall gives way.');
    } else if (ev.type === 'enraged') {
      this.announce('', RAGES[state.enemies.find((e) => e.id === ev.actorId)?.type ?? 'dutchman'] ?? '');
    } else if (ev.type === 'exitOpened') {
      const [title, note] = wordsFor(dungeon).fallen;
      this.announce(title, note);
    } else if (ev.type === 'victory' || ev.type === 'defeat') {
      setTimeout(() => {
        const { phase } = this.world.session.state;
        if (phase !== 'playing') this.show(phase);
      }, ev.type === 'defeat' ? 1400 : 1800);
    }
  }

  /** Said with the first thing that goes into the bag. */
  private whereItWent(): string {
    if (this.taken++) return '';
    return this.world.controls.touch ? ' Look in your bag to use it.' : ` Press ${hint(settings.bindings, 'bag', this.menu.layout)} to look at it, or to use it.`;
  }

  /** Why something would not be opened, bought or used. */
  private refusal(why: Extract<SimEvent, { type: 'denied' }>['why'], me: PlayerState): string {
    const { state, dungeon } = this.world.session;
    const near = inReach(state, dungeon, me);
    switch (why) {
      case 'bag': return `Your bag is full. Drop something first${this.world.controls.touch ? '' : ` (${hint(settings.bindings, 'bag', this.menu.layout)})`}.`;
      case 'foes': return 'It will not open while anything in this room still moves.';
      case 'fragments': return `The lock has three sockets. You have ${state.fragments} of ${FRAGMENTS} fragments.`;
      case 'sealed': return 'It is sealed. Something in this room will open it.';
      case 'shut': return 'This one shut for good when you opened the other.';
      case 'coins': return `You have ${coins(me.coins)}, and that is not enough.`;
      case 'cursed': return 'You are cursed already. One at a time.';
      case 'blood': return 'You have not enough health left to give.';
      case 'whole': return near && 'thing' in near && near.thing.kind === 'ware' ? 'You have that already.' : 'You are not hurt. It will still be here when you are.';
      case 'begun': return 'Too late for that now.';
      case 'stone': return 'You need a revival stone.';
      case 'flasks': return `You can carry no more than ${me.flaskCap}.`;
    }
  }

  /** The room the captain's door opens from. */
  private gateRoom(): string {
    const { barriers, rooms } = this.world.session.dungeon;
    const name = rooms[barriers.find((b) => b.kind === 'gate')?.roomId ?? 0].name;
    return name.replace(/^The /, 'the ');
  }

  private announce(title: string, note: string): void {
    this.heading.setText(title);
    this.note.setText(note);
    this.announced = { at: performance.now(), title: 2200, note: title ? 3000 : 2200 };
  }

  /** lift: how far above the usual height it starts. */
  private float(text: string, x: number, y: number, color: string, lift = 0): void {
    const words = new Words(this.ctx, 17, color, BODY, 700).setOrigin(0.5).setText(text);
    this.floats.push({ words, x, y, lift, since: performance.now() });
  }

  /** In over half a second, held, and out again. */
  private fade(since: number, hold: number): number {
    const t = performance.now() - since;
    return clamp(Math.min(t / 450, (900 + hold - t) / 450), 0, 1);
  }

  private show(screen: Screen, tab?: Tab): void {
    this.screen = screen;
    this.tellMenu();
    this.menu.me = this.world.me();
    this.menu.home = this.world.home;
    this.world.controls.release();
    this.world.controls.menuOpen = screen !== 'none';
    this.menu.read = this.world.session.state.read;
    this.menu.writings = this.world.session.dungeon.notes.length;
    this.menu.rooms = explored(this.world.session.state, this.world.session.dungeon);
    if (screen === 'none' || screen === 'map') this.menu.hide();
    else this.menu.show(screen, this.world.session.state.enemies.filter((e) => e.action !== 'dead').length, tab);
  }

  private choiceSentUntil = 0;

  private restoreOffer(me: PlayerState, phase: WorldState['phase']): void {
    if (!me.offer || me.action === 'dead' || phase !== 'playing') {
      this.choiceSentUntil = 0;
      if (this.screen === 'boon') this.resume();
      return;
    }
    if (this.screen !== 'none' || performance.now() < this.choiceSentUntil) return;
    this.world.paused = true;
    this.menu.offer = me.offer;
    this.menu.rerolls = me.rerolls;
    this.show('boon');
  }

  update(): void {
    const { width, height } = this.canvas;
    this.ctx.clearRect(0, 0, width, height);
    const u = this.world.unit();
    const state = this.world.session.state;
    const me = this.world.me();
    // Under everything else, so that no name lies across a gauge.
    this.drawNames(u);
    this.restoreOffer(me, state.phase);
    const playing = this.screen !== 'title';
    const m = 14 * u;
    const barW = Math.min(230 * u, width * 0.46);

    // A party's likenesses go above everything of your own, which moves down to make room.
    const top0 = m + (playing && this.world.online ? this.partyView.row(m, m - 6 * u, barW, u) : 0);
    this.drinkKey.setVisible(playing);
    // Each gauge is named on the left, with what you have of it on the right.
    this.health.setVisible(playing).setFontSize(12 * u).setPosition(m, top0 - 2 * u).setText('HEALTH');
    this.healthLabel.setVisible(playing).setFontSize(Math.round(12 * u)).setPosition(m + barW, top0 - 2 * u).setText(`${Math.ceil(me.hp)} / ${Math.round(me.maxHp)}`);
    this.stamina.setVisible(playing).setFontSize(12 * u).setPosition(m, top0 + 35 * u).setText('STAMINA');
    this.staminaLabel.setVisible(playing).setFontSize(Math.round(12 * u)).setPosition(m + barW, top0 + 35 * u).setText(`${Math.floor(me.stamina)} / ${Math.round(me.maxStamina)}`);
    if (playing) {
      const frame = (y: number, h: number) => {
        this.bars.fillStyle(0x0c0908, 0.88).fillRect(m - 3 * u, y - 3 * u, barW + 6 * u, h + 6 * u);
        this.bars.lineStyle(1.5 * u, 0x6d6253, 1).strokeRect(m - 3 * u, y - 3 * u, barW + 6 * u, h + 6 * u);
      };
      const y = top0 + 17 * u;
      const hp = me.hp / me.maxHp;
      // The pale part drains after a blow, showing how much it took.
      this.shownHp = hp > this.shownHp ? hp : Math.max(hp, this.shownHp - 0.006);
      frame(y, 14 * u);
      this.bars.fillStyle(0x2a100e, 1).fillRect(m, y, barW, 14 * u);
      this.bars.fillStyle(0xc9a58a, 0.7).fillRect(m, y, barW * this.shownHp, 14 * u);
      this.bars.fillStyle(0x8e1b12, 1).fillRect(m, y, barW * hp, 14 * u);
      this.bars.fillStyle(0xffffff, 0.09).fillRect(m, y, barW * hp, 5 * u);
      frame(y + 37 * u, 5 * u);
      this.bars.fillStyle(0x1d180f, 1).fillRect(m, y + 37 * u, barW, 5 * u);
      this.bars.fillStyle(0x9a8448, 1).fillRect(m, y + 37 * u, (barW * me.stamina) / me.maxStamina, 5 * u);
      // Under it, for a class with a skill in place of a shield: how soon it can be used again.
      const { skill } = kitOf(me);
      if (skill) {
        const ready = 1 - me.skillRest / skill.rest;
        this.bars.fillStyle(0x0c0908, 0.88).fillRect(m - 3 * u, y + 45 * u, barW + 6 * u, 5 * u);
        this.bars.fillStyle(ready >= 1 ? 0x7f98a6 : 0x4a565e, 1).fillRect(m, y + 45.5 * u, barW * ready, 3 * u);
      }
      const step = Math.min(21, 126 / me.flaskCap);
      for (let i = 0; i < me.flaskCap; i++) this[CLASSES[me.classId].flask.prayer ? 'drawPrayer' : 'drawFlask'](m + (8 + i * step) * u, y + 62 * u, u, i < me.flasks);
      this.drinkKey.setFontSize(Math.round(12 * u)).setPosition(m + (6 + me.flaskCap * step) * u, y + 60 * u).setText(this.world.controls.touch ? '' : hint(settings.bindings, 'drink', this.menu.layout));
    }

    const { ability } = kitOf(me);
    this.world.controls.canAct = playing && ability !== null;
    this.abilityLabel.setVisible(playing && ability !== null && !this.world.controls.touch);
    if (ability) {
      const waits = me.abilityRest > 0;
      this.abilityLabel
        .setFontSize(Math.round(12 * u))
        .setPosition(m + barW, top0 + 77 * u)
        .setColor(waits || me.stamina < ability.stamina ? '#8d836f' : '#f0e2bf')
        .setText(`${hint(settings.bindings, 'ability', this.menu.layout)}  ${ability.pad}${waits ? ` ${Math.ceil(me.abilityRest)}` : ''}`);
    }
    this.mindPhials(state, me, playing);
    const learning = this.drawLearning(m, top0, barW, u, playing);
    this.drawErrand(m, top0 + (learning ? 128 : 96) * u, u, playing);
    const left = state.enemies.filter((e) => e.action !== 'dead').length;
    this.foes.setVisible(playing).setFontSize(13 * u).setPosition(width - m, m - 2 * u).setText(`FOES  ${left}`);
    if (playing) this.chart.look(state);
    const area = this.chart.drawCorner(state, this.world.session.positionOf(this.world.watchedPlayer() ?? me), width - m, m + 22 * u, u, playing, settings.mapSize);
    this.world.controls.mapArea = playing ? area : null;
    const { found, all } = explored(state, this.world.session.dungeon);
    this.roomsLabel
      .setVisible(playing)
      .setFontSize(Math.round(12 * u))
      .setPosition(width - m, area.y + area.h + 8 * u)
      .setText(`${this.world.controls.touch ? '' : `${hint(settings.bindings, 'map', this.menu.layout)}   `}Rooms ${found} of ${all}`);
    // On a narrow screen, below what hangs in the corners rather than across it.
    const corners = width < 640 * u ? Math.max(this.errandFoot, this.roomsLabel.bottom) + 24 * u : 0;
    const barred = this.drawBoss(width, height, u, playing, corners);
    const top = Math.max(height * 0.16, corners, barred + 34 * u);
    const open = playing && this.screen === 'none';
    this.heading.setVisible(open).setFontSize(Math.round(Math.min(30 * u, width * 0.065))).setPosition(width / 2, top);
    this.note.setVisible(open).setFontSize(Math.round(15 * u)).setPosition(width / 2, top + 34 * u).setWrap(width - 30 * u);

    // A boss making his entrance has the middle of the screen to himself.
    const entrance = open && state.phase === 'playing' ? bossIntroOf(state) : null;
    this.heading.setAlpha(entrance ? 0 : this.fade(this.announced.at, this.announced.title));
    this.note.setAlpha(entrance ? 0 : this.fade(this.announced.at, this.announced.note));

    this.drawPad(u, open && this.world.controls.touch);
    for (const w of this.words) w.draw();
    if (entrance) {
      this.world.audio.entrance(entrance.key);
      this.card.draw(entrance, width, height, u, prefersReducedMotion());
    }
    if (open && this.world.online) {
      this.partyView.raising(width, height, u);
      this.partyView.watching(width, height, u, this.world.controls.touch);
    }
    this.drawFloats();
    for (const w of this.padLabels) w.draw();
    if (this.screen === 'map') {
      const touch = this.world.controls.touch;
      this.chart.drawPage(state, LEVELS[this.world.session.level - 1].name, touch ? 'Tap to put the map away.' : `Click, or press ${hint(settings.bindings, 'map', this.menu.layout)}, to put the map away.`, u);
    }
  }

  /** Says once of each flask walked over why it stays where it is. */
  private mindPhials(state: WorldState, me: PlayerState, playing: boolean): void {
    if (!playing || me.action === 'dead' || me.flasks < me.flaskCap) return;
    const under = state.phials.find((o) => (o.for === undefined || o.for === me.id) && Math.hypot(o.x - me.x, o.y - me.y) < 0.65);
    if (!under || under.id === this.passed) return;
    this.passed = under.id;
    this.announce('', `${this.refusal('flasks', me)} It will still be here.`);
  }

  /** The level, and under the flasks a thin line for how far it is to the next. True if there is anything to show. */
  private drawLearning(x: number, top: number, w: number, u: number, playing: boolean): boolean {
    const now = this.world.standing();
    this.level.setVisible(playing);
    this.xpLabel.setVisible(playing);
    if (!playing) return false;
    const { level, into, next } = now;
    if (level !== this.shownLevel) {
      if (this.shownLevel && level > this.shownLevel) {
        this.announce('Level up', `Your ${CLASSES[this.world.me().classId].name} is now level ${level}, with a skill point to spend at the camp.`);
        this.world.audio.play('levelUp');
      }
      this.shownXp = this.shownLevel ? 0 : into / (next || 1);
      this.shownLevel = level;
    }
    const full = next ? into / next : 1;
    // What has just been learned shows pale for a moment, and then settles.
    this.shownXp = Math.min(full, this.shownXp + Math.max(0.0008, (full - this.shownXp) * 0.03));
    const y = top + 110 * u;
    this.level.setFontSize(12 * u).setPosition(x, y - 4 * u).setText(`LEVEL ${level}`);
    this.xpLabel.setFontSize(Math.round(12 * u)).setPosition(x + w, y - 4 * u).setText(next ? `${into} / ${next} XP` : 'Highest level');
    this.bars.fillStyle(0x0c0908, 0.88).fillRect(x - 3 * u, y - 2 * u, w + 6 * u, 7 * u);
    this.bars.fillStyle(0xd9cba6, 0.9).fillRect(x, y, w * full, 3 * u);
    this.bars.fillStyle(0x7d6a8a, 1).fillRect(x, y, w * this.shownXp, 3 * u);
    return true;
  }

  /** Who is who, over their heads. */
  private drawNames(u: number): void {
    const { online, session, view } = this.world;
    if (!online || this.screen !== 'none') return;
    // Where names have already been written, so that a crowd's do not lie across one another.
    const taken: { x: number; y: number; w: number }[] = [];
    const line = 15 * u;
    for (const p of session.state.players) {
      const member = online.members.find((m) => m.id === p.playerId);
      const head = view.headOf(p.id);
      if (!member || head === null) continue;
      let words = this.names.get(member.name);
      if (!words) this.names.set(member.name, (words = new Words(this.ctx, 13, '#d8ccb2', BODY, 700).setOrigin(0.5, 1).setText(member.name)));
      const spot = session.positionOf(p);
      const down = p.action === 'dead';
      const at = this.world.screenOf(spot.x, down ? 0.6 : head + 0.36, spot.y);
      words.setFontSize(Math.round(13 * u));
      const w = words.width + 8 * u;
      let y = at.y;
      // A name that would cross another moves up a line.
      for (let hit = true; hit; ) {
        hit = taken.some((t) => Math.abs(t.x - at.x) < (t.w + w) / 2 && Math.abs(t.y - y) < line);
        if (hit) y -= line;
      }
      taken.push({ x: at.x, y, w });
      words
        .setColor(p.playerId === session.localId ? '#f0e2bf' : '#a9d39a')
        .setPosition(at.x, y)
        .setAlpha(down ? 0.55 : 1)
        .draw();
    }
  }

  private drawFloats(): void {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      const t = (performance.now() - f.since) / 1100;
      if (t >= 1) {
        this.floats.splice(i, 1);
        continue;
      }
      const at = this.world.screenOf(f.x, 1.5, f.y);
      f.words.setFontSize(Math.round(17 * this.world.unit())).setPosition(at.x, at.y - (f.lift + 34 * (1 - (1 - t) ** 3)) * this.world.unit()).setAlpha((1 - t) / 0.4).draw();
    }
  }

  /** The key so far, what the chests have given, and what is in reach to open. */
  private drawErrand(x: number, y: number, u: number, visible: boolean): void {
    const { state, dungeon } = this.world.session;
    const me = this.world.me();
    const g = this.bars;
    const unlocked = dungeon.barriers.every((b) => b.kind !== 'gate' || state.opened.includes(b.id));
    const key = visible && !unlocked;
    this.keyLabel.setVisible(key);
    if (key) {
      const [cx, cy, r] = [x + 14 * u, y + 10 * u, 13 * u];
      g.fillStyle(0x0c0908, 0.88).fillCircle(cx, cy, r + 3 * u);
      for (let i = 0; i < FRAGMENTS; i++) {
        const from = -Math.PI / 2 + (i * Math.PI * 2) / FRAGMENTS + 0.12;
        g.fillStyle(i < state.fragments ? 0xc79a45 : 0x2c2620, 1).fillSlice(cx, cy, r, from, from + (Math.PI * 2) / FRAGMENTS - 0.24);
      }
      g.fillStyle(0x0c0908, 1).fillCircle(cx, cy, 4 * u);
      g.lineStyle(1.5 * u, 0x6d6253, 1).strokeCircle(cx, cy, r + 3 * u);
      this.keyLabel.setFontSize(Math.round(13 * u)).setPosition(x + 36 * u, cy).setText(`Key ${state.fragments} of ${FRAGMENTS}`);
    }
    const { controls } = this.world;
    const below = y + (key ? 32 : 0) * u;
    this.bagLabel
      .setVisible(visible)
      .setFontSize(Math.round(12 * u))
      .setPosition(x, below + 8 * u)
      .setText(`${controls.touch ? '' : `${hint(settings.bindings, 'bag', this.menu.layout)}   `}Bag ${me.bag.length} of ${BAG}`);
    let foot = below + 26 * u;
    this.purse.setVisible(visible).setFontSize(Math.round(13 * u)).setPosition(x + 17 * u, foot).setText(String(me.coins));
    if (visible) this.drawCoin(x + 7 * u, foot, 5.5 * u);
    foot += 14 * u;
    this.curse
      .setVisible(visible && me.curse !== null)
      .setFontSize(Math.round(12 * u))
      .setPosition(x, foot - 2 * u)
      .setText(me.curse ? `${CURSES[me.curse.id].name}, ${me.curse.rooms} to clear` : '');
    if (me.curse) foot += 18 * u;
    // A stone for each power. What they do is in the pause menu.
    const powers = me.boons.filter((id) => BOONS[id].kind === 'power');
    if (visible && powers.length) {
      powers.forEach((id, i) => this.drawGem(x + (8 + (i % 8) * 17) * u, foot + (8 + Math.floor(i / 8) * 18) * u, 6.5 * u, familiesOf(id).map((f) => FAMILY_COLORS[f])));
      foot += Math.ceil(powers.length / 8) * 18 * u;
    }
    // The stone, and a paladin's rite, matter only when there is someone to lose.
    const party = state.party > 1;
    const rite = party && me.classId === 'paladin' && me.perks.includes('rite');
    const lines = [...(state.stones ? ['Revival stone'] : []), ...(rite ? [me.riteRest > 0 ? `Rite in ${Math.floor(me.riteRest / 60)}:${String(Math.floor(me.riteRest % 60)).padStart(2, '0')}` : 'Rite ready'] : [])];
    this.stoneLabel.setVisible(visible && lines.length > 0).setFontSize(Math.round(12 * u)).setPosition(x, foot - 4 * u).setText(lines.join('  ·  '));
    if (visible && lines.length) foot += 18 * u;
    this.errandFoot = foot;

    const fallen = visible && this.screen === 'none' && state.phase === 'playing' && me.action !== 'dead' ? fallenNear(state, me) : null;
    const usable = visible && this.screen === 'none' && state.phase === 'playing' && me.action !== 'dead' ? inReach(state, dungeon, me) : null;
    const offered = !usable ? null : 'drop' in usable ? { item: usable.drop.item } : 'thing' in usable && usable.thing.kind === 'ware' && usable.thing.ware!.kind === 'item' ? { item: usable.thing.ware!.item, price: usable.thing.ware!.price } : null;
    this.compared = offered ? this.compare.draw(me, offered.item, offered.price, x, this.errandFoot + 8 * u, u) : false;
    controls.canUse = usable !== null || fallen !== null;
    // Someone lying here who can be raised comes before anything else in reach. While they are being raised the bar says it all.
    const name = fallen && this.world.online?.members.find((o) => o.id === fallen.playerId)?.name;
    const how = fallen && means(me, state);
    const prompt: Prompt | null = fallen && (how || !usable)
      ? me.raising ? null : { text: how ? `Hold to bring back ${name}` : `${name} has fallen`, more: how === 'rite' ? 'Your rite. It will be three minutes before you can again.' : how === 'stone' ? 'It takes the revival stone.' : 'You need a revival stone.', pad: 'RAISE' }
      : usable && this.promptFor(usable, me);
    this.padLabels[4].setText(prompt?.pad ?? (fallen ? 'RAISE' : ''));
    const { width, height } = this.canvas;
    // On a touch screen the button says what to do, and only what has more to say needs naming.
    const { use } = touchButtons(width, height, u);
    const onButton = controls.touch && use.x === width / 2;
    this.dropNote
      .setVisible(prompt?.more !== undefined)
      .setFontSize(Math.round(14 * u))
      .setWrap(Math.min(width - (controls.touch && !onButton ? 480 : 24) * u, 560 * u))
      .setText(prompt?.more ?? '');
    // The window at the side says it all already.
    if (this.compared) this.dropNote.setVisible(false);
    const hintY = onButton ? use.y - use.r - 22 * u - this.dropNote.height : height * 0.68;
    this.dropNote.setPosition(width / 2, hintY + 13 * u);
    const keyed = controls.touch ? '' : `${hint(settings.bindings, 'use', this.menu.layout)}   `;
    this.useHint
      .setVisible(prompt !== null && (!controls.touch || prompt.more !== undefined))
      .setColor(prompt?.color !== undefined ? `#${prompt.color.toString(16).padStart(6, '0')}` : USE)
      .setFontSize(Math.round(17 * u))
      .setPosition(width / 2, hintY)
      .setText(prompt ? `${keyed}${prompt.text}` : '');
    this.tallyLabel.setVisible(false);
    if (visible && this.screen === 'none' && !prompt && me.action !== 'dead') {
      const tally = dungeon.puzzles.find(p => {
        if (p.kind !== 'count' || state.puzzles[p.id].solved) return false;
        const r = dungeon.rooms[p.roomId];
        return me.x >= r.x0 && me.x < r.x1 + 1 && me.y >= r.y0 && me.y < r.y1 + 1;
      });
      if (tally) {
        const { step, left } = state.puzzles[tally.id];
        const line = step ? `${step} strike${step === 1 ? '' : 's'}  ·  Checking in ${left.toFixed(1)}s` : 'One strike per lit candle group. Then wait.';
        const y = height - (controls.touch ? 0.36 * height : 70 * u);
        const w = Math.min(382 * u, width - 12 * u);
        this.bars.fillStyle(0x100d08, 0.87).fillRect((width - w) / 2, y - 17 * u, w, 34 * u);
        this.tallyLabel.setVisible(true).setPosition(width / 2, y).setFontSize(Math.min(15 * u, w / 23)).setText(line);
      }
    }
    this.drawOrder(width, u, visible && this.screen === 'none');
  }

  private promptFor(it: NonNullable<ReturnType<typeof inReach>>, me: PlayerState): Prompt {
    if ('drop' in it) return { text: it.drop.item.name, more: glance(me.classId, me.gear, it.drop.item), pad: 'TAKE', color: RARITY_COLORS[it.drop.item.rarity] };
    if ('gate' in it) return { text: 'Unlock the door', pad: 'OPEN' };
    if ('note' in it) return { text: `Read ${WRITINGS[it.note.id].look === 'scroll' ? 'the scroll' : 'the note'}`, pad: 'READ' };
    if ('chest' in it) {
      const { kind, curse, roomId } = it.chest;
      if (kind === 'cursed') return { text: 'Open the cursed chest', more: `Good arms, a power and ${CURSED_COINS} coins. In return ${CURSES[curse!].note}, until you have cleared ${CURSED_FOR} rooms.`, pad: 'OPEN', color: 0xd9705c };
      const vault = this.world.session.dungeon.forks.some((pair) => pair.includes(roomId)) && !this.world.session.state.rooms[roomId].shut;
      return { text: 'Open the chest', pad: 'OPEN', ...(vault ? { more: 'The other vault will shut for good.' } : {}) };
    }
    const { thing } = it;
    if (thing.kind === 'revival') return { text: 'Take the revival stone', more: 'It will bring back one who has fallen.', pad: 'TAKE', color: 0x9fc4d8 };
    if (thing.kind === 'ware') return { text: `${wareName(thing.ware!)}, ${coins(thing.ware!.price)}`, more: this.wareNote(thing.ware!, me), pad: 'BUY', color: thing.ware!.kind === 'item' ? RARITY_COLORS[thing.ware!.item.rarity] : undefined };
    if (thing.kind === 'altar') return { text: `Give ${tollOf(me)} of your ${me.maxHp} health for a power`, more: 'You will not get it back until the run ends.', pad: 'GIVE', color: 0xd9705c };
    if (thing.kind === 'fountain') return { text: 'Drink from the spring', more: 'It mends everything, once.', pad: 'DRINK' };
    if (thing.kind === 'tablet') return { text: 'Read the tablet', pad: 'READ' };
    if (thing.kind === 'slab') return { text: 'Turn over the stone', pad: 'FLIP' };
    if (thing.kind === 'lever') return { text: 'Pull the lever', pad: 'PULL' };
    if (thing.kind === 'skull') return { text: 'Pick up the skull', pad: 'TAKE' };
    if (thing.kind === 'ossuary') return { text: 'Lay the skulls to rest', pad: 'LAY' };
    if (thing.kind === 'scrap') return { text: 'Read the scrap of paper', pad: 'READ' };
    if (thing.kind === 'station') return { text: TRADES[STATIONS[thing.mark]], more: `You have ${coins(progress.coins)} to spend here.`, pad: 'TRADE' };
    return { text: 'Take a power', pad: 'TAKE' };
  }

  private wareNote(ware: Ware, me: PlayerState): string {
    if (ware.kind === 'item') return glance(me.classId, me.gear, ware.item);
    return ware.kind === 'boon' ? boonNote(ware.id, isSkilled(me.classId)) : CLASSES[me.classId].flask.prayer ? 'One more prayer.' : 'One more flask to drink from.';
  }

  /** Among the bells, for someone who has read the tablet: the marks in order, and how far along they are. */
  private drawOrder(width: number, u: number, visible: boolean): void {
    const { state, dungeon } = this.world.session;
    const me = this.world.me();
    const spot = dungeon.puzzles.find((p) => p.kind === 'bells' && state.puzzles[p.id].known && !state.puzzles[p.id].solved);
    const room = spot && dungeon.rooms[spot.roomId];
    if (!visible || !spot || !room || me.x < room.x0 || me.x > room.x1 + 1 || me.y < room.y0 || me.y > room.y1 + 1) return;
    const g = this.bars;
    const { step } = state.puzzles[spot.id];
    const [r, gap] = [13 * u, 40 * u];
    const y = this.canvas.height - (this.world.controls.touch ? 290 : 60) * u;
    const x = width / 2 - ((spot.order.length - 1) * gap) / 2;
    g.fillStyle(0x0c0908, 0.82).fillRect(x - 24 * u, y - 22 * u, (spot.order.length - 1) * gap + 48 * u, 44 * u);
    spot.order.forEach((mark, i) => {
      g.lineStyle(2 * u, i < step ? 0xd9b765 : 0x9a8c70, i < step ? 1 : 0.9);
      for (const line of SIGNS[mark].lines) g.strokePoints(line.map(([px, py]) => ({ x: x + i * gap + px * r, y: y + py * r })));
    });
  }

  private drawCoin(x: number, y: number, r: number): void {
    this.bars.fillStyle(0x0c0908, 0.9).fillCircle(x, y, r * 1.35).fillStyle(0xb98f3c, 1).fillCircle(x, y, r).fillStyle(0x6e5120, 1).fillCircle(x, y, r * 0.55).fillStyle(0xe2c06e, 1).fillCircle(x - r * 0.25, y - r * 0.3, r * 0.28);
  }

  /** Cut square and set on its point. A pair is halved. */
  private drawGem(x: number, y: number, r: number, [a, b = a]: number[]): void {
    const g = this.bars;
    const k = r * 1.4;
    g.fillStyle(0x0c0908, 0.9).fillTriangle(x - k, y, x, y - k, x + k, y).fillTriangle(x - k, y, x, y + k, x + k, y);
    g.fillStyle(a, 1).fillTriangle(x - r, y, x, y - r, x, y + r).fillStyle(b, 1).fillTriangle(x + r, y, x, y - r, x, y + r);
    g.fillStyle(0xffffff, 0.28).fillTriangle(x - r * 0.6, y - r * 0.1, x, y - r * 0.8, x, y - r * 0.1);
  }

  /** Returns how far down the screen the bar reaches if it hangs at the top, or 0. */
  private drawBoss(width: number, height: number, u: number, visible: boolean, corners: number): number {
    const boss = this.world.boss();
    this.bossName.setVisible(visible && boss !== null);
    if (!boss || !visible) {
      this.shownBossHp = 1;
      return 0;
    }
    // Clear of the thumbs on a touch screen
    const { touch } = this.world.controls;
    // Across the top it has to fit between your own health and the map.
    const w = touch && !corners ? Math.min(520 * u, width - 540 * u) : Math.min(520 * u, width * 0.72);
    const x = (width - w) / 2;
    const y = touch ? Math.max(corners, 30 * u) : height - 40 * u;
    const hp = boss.hp / boss.maxHp;
    this.shownBossHp = hp > this.shownBossHp ? hp : Math.max(hp, this.shownBossHp - 0.004);
    const g = this.bars;
    g.fillStyle(0x0c0908, 0.9).fillRect(x - 3 * u, y - 3 * u, w + 6 * u, 16 * u);
    g.lineStyle(1.5 * u, boss.enraged ? 0xa8442e : 0x6d6253, 1).strokeRect(x - 3 * u, y - 3 * u, w + 6 * u, 16 * u);
    g.fillStyle(0x2a100e, 1).fillRect(x, y, w, 10 * u);
    g.fillStyle(0xc9a58a, 0.7).fillRect(x, y, w * this.shownBossHp, 10 * u);
    g.fillStyle(boss.enraged ? 0xb52a14 : 0x8e1b12, 1).fillRect(x, y, w * hp, 10 * u);
    g.fillStyle(0x0c0908, 0.8).fillRect(x + w / 2 - u, y, 2 * u, 10 * u); // where he turns
    this.bossName.setText(boss.name).setFontSize(Math.round(16 * u)).setPosition(width / 2, y - 6 * u);
    return touch ? y + 16 * u : 0;
  }

  /** One prayer left to a paladin: a small gilt cross. */
  private drawPrayer(x: number, y: number, u: number, full: boolean): void {
    const g = this.bars;
    g.fillStyle(0x0c0908, 0.85).fillRect(x - 4 * u, y - 15 * u, 8 * u, 24 * u).fillRect(x - 9 * u, y - 10 * u, 18 * u, 8 * u);
    g.fillStyle(full ? 0xc79a45 : 0x332b20, 1).fillRect(x - 2 * u, y - 13 * u, 4 * u, 20 * u).fillRect(x - 7 * u, y - 8 * u, 14 * u, 4 * u);
  }

  private drawFlask(x: number, y: number, u: number, full: boolean): void {
    const g = this.bars;
    g.fillStyle(0x0c0908, 0.85).fillCircle(x, y, 8.5 * u).fillRect(x - 3.5 * u, y - 14 * u, 7 * u, 8 * u);
    g.fillStyle(full ? 0x9c2a1c : 0x2a211c, 1).fillCircle(x, y, 6.5 * u);
    if (full) g.fillStyle(0xe08a5c, 0.55).fillCircle(x - 2 * u, y - 2 * u, 2 * u);
    g.fillStyle(full ? 0x8a7448 : 0x3a332b, 1).fillRect(x - 2 * u, y - 12.5 * u, 4 * u, 6 * u);
  }

  private drawPad(u: number, visible: boolean): void {
    const g = this.bars;
    for (const l of this.padLabels) l.setVisible(visible);
    if (!visible) return;
    const { width, height } = this.canvas;
    const buttons = touchButtons(width, height, u);
    const controls = this.world.controls;
    const { moves, skill } = CLASSES[this.world.me().classId];
    const tired = skill !== undefined && this.world.me().skillRest > 0;
    const me = this.world.me();
    const { ability } = kitOf(me);
    (['attack', 'block', 'dodge', 'drink', 'use', 'bag', 'ability'] as const).forEach((name, i) => {
      if ((name === 'use' && !controls.canUse) || (name === 'ability' && !ability)) return void this.padLabels[i].setVisible(false);
      const b = buttons[name];
      const on = name !== 'bag' && controls.fingers[name] !== null;
      g.fillStyle(i === 0 ? 0x5c140f : 0x2b2620, on ? 0.85 : 0.5).fillCircle(b.x, b.y, b.r);
      g.lineStyle(2 * u, 0x9a8c70, 0.8).strokeCircle(b.x, b.y, b.r);
      this.padLabels[i].setFontSize(11 * u).setPosition(b.x, b.y).setAlpha(name === 'block' && tired ? 0.35 : 1);
      if (name === 'ability') {
        const { pad, rest } = ability!;
        const waits = me.abilityRest > 0;
        // The rim fills as it comes back.
        if (waits) g.lineStyle(4 * u, 0x7f98a6, 0.9).strokeShare(b.x, b.y, b.r, 1 - me.abilityRest / rest);
        this.padLabels[i].setText(waits ? String(Math.ceil(me.abilityRest)) : pad).setAlpha(!waits && me.stamina < ability!.stamina ? 0.45 : 1);
      } else if (name !== 'use' && name !== 'bag') this.padLabels[i].setText(moves[name].pad);
    });
    const stick = controls.stick;
    const ox = stick?.ox ?? 82 * u;
    const oy = stick?.oy ?? height - 92 * u;
    g.fillStyle(0x15110e, 0.4).fillCircle(ox, oy, 52 * u);
    g.lineStyle(2 * u, 0x9a8c70, 0.6).strokeCircle(ox, oy, 52 * u);
    const dx = stick ? clamp(stick.x - ox, -46 * u, 46 * u) : 0;
    const dy = stick ? clamp(stick.y - oy, -46 * u, 46 * u) : 0;
    g.fillStyle(0x9a8c70, 0.55).fillCircle(ox + dx, oy + dy, 22 * u);
  }
}
