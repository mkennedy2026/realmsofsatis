/** Health, stamina, the map, announcements and the title and end screens. */
import Phaser from 'phaser';
import { CLASSES } from '../../sim/data/classes';
import { BOONS } from '../../sim/data/boons';
import { ENEMIES } from '../../sim/data/enemies';
import { LEVELS } from '../../sim/dungeon/levels';
import { NOTES as WRITINGS } from '../../sim/data/notes';
import { BAG } from '../../sim/gear';
import { kitOf } from '../../sim/items';
import { FRAGMENTS, explored, inReach } from '../../sim/loot';
import type { SimEvent } from '../../sim/types';
import { actionFor, hint } from '../input/bindings';
import { touchButtons } from '../input/controls';
import { Menu, type MenuScreen } from '../menu/menu';
import { Pack, glance, kindOf } from '../menu/pack';
import { RARITY_COLORS } from '../config';
import { Chart } from '../render/chart';
import { settings, startingGear } from '../settings';
import type { DungeonScene } from './DungeonScene';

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
};

/** The colour of what the use key would do. */
const USE = '#e3d7bd';

type Screen = MenuScreen | 'none' | 'map';

export class HudScene extends Phaser.Scene {
  private world!: DungeonScene;
  private bars!: Phaser.GameObjects.Graphics;
  private chart!: Chart;
  /** The rooms found so far, under the corner of the map. */
  private roomsLabel!: Phaser.GameObjects.Text;
  private pad!: Phaser.GameObjects.Graphics;
  private health!: Phaser.GameObjects.Text;
  private foes!: Phaser.GameObjects.Text;
  private heading!: Phaser.GameObjects.Text;
  private note!: Phaser.GameObjects.Text;
  private padLabels: Phaser.GameObjects.Text[] = [];
  private menu!: Menu;
  private drinkKey!: Phaser.GameObjects.Text;
  private screen: Screen = 'title';
  private openedAt = 0;
  private shownHp = 1;
  private shownBossHp = 1;
  private bossName!: Phaser.GameObjects.Text;
  private flaskCount = 0;
  /** The names of what the chests have given you. */
  private boons!: Phaser.GameObjects.Text;
  private useHint!: Phaser.GameObjects.Text;
  private keyLabel!: Phaser.GameObjects.Text;
  private bagLabel!: Phaser.GameObjects.Text;
  /** Under the name of something on the floor: what it is, against what you hold. */
  private dropNote!: Phaser.GameObjects.Text;
  /** Things picked up in this run. The first comes with a word on where it went. */
  private taken = 0;

  constructor() {
    super('hud');
  }

  create(): void {
    this.world = this.scene.get('dungeon') as DungeonScene;
    this.bars = this.add.graphics();
    this.pad = this.add.graphics();
    const text = (size: number, color: string, font = TITLE) =>
      this.add.text(0, 0, '', { fontFamily: font, fontSize: `${size}px`, color, fontStyle: '600' }).setShadow(0, 2, '#000', 4, false, true);
    this.chart = new Chart(this, (size, color) => text(size, color, BODY));
    this.roomsLabel = text(12, '#a89d87', BODY).setOrigin(1, 0);
    this.bossName = text(16, '#d9ccb0').setOrigin(0.5, 1);
    this.drinkKey = text(11, '#a89d87', BODY).setOrigin(0, 0.5);
    this.boons = text(12, '#c9b27a', BODY).setLineSpacing(2);
    this.keyLabel = text(11, '#a89d87', BODY).setOrigin(0, 0.5);
    this.bagLabel = text(12, '#a89d87', BODY).setOrigin(0, 0.5);
    this.useHint = text(15, USE, BODY).setOrigin(0.5);
    this.dropNote = text(13, '#c5b9a1', BODY).setOrigin(0.5, 0).setAlign('center');
    this.health = text(12, '#cbbfa6');
    this.foes = text(13, '#cbbfa6').setOrigin(1, 0);
    this.heading = text(30, '#e3d7bd').setOrigin(0.5).setAlpha(0);
    this.note = text(15, '#b9ad97', BODY).setOrigin(0.5).setAlpha(0).setFontStyle('italic');
    this.padLabels = ['STRIKE', 'SHIELD', 'ROLL', 'DRINK', 'OPEN', 'BAG'].map((s) => text(11, '#d8ccb2').setOrigin(0.5).setText(s).setVisible(false));

    this.world.events.on('sim', this.onSim, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.world.events.off('sim', this.onSim, this));

    this.menu = new Menu({
      play: () => void this.play(),
      again: () => void this.play(),
      picked: () => void this.showClass(),
      resume: () => this.resume(),
      bag: () => this.openBag(),
      packed: (orders) => {
        this.resume();
        this.world.controls.orders.push(...orders);
      },
      leave: () => {
        this.world.leave();
        this.forget();
        this.show('title');
      },
      volume: (v) => this.world.setVolume(v),
      music: (v) => this.world.setMusic(v),
      choose: (index) => {
        this.resume();
        this.world.controls.choice = index;
      },
      touched: () => {
        this.world.audio.unlock();
        this.world.audio.play('click');
      },
    });
    this.world.controls.onMenuKey = (action) => {
      if (action === 'pause') this.pause();
      else if (action === 'bag') this.openBag();
      else if (action === 'map') this.openMap();
      else if (action === 'mute') this.announce('', this.world.toggleSound() ? 'Sound on' : 'Sound off');
    };
    this.game.events.on(Phaser.Core.Events.HIDDEN, () => this.pause());
    // The map is not one of the menus, so it is put away here.
    window.addEventListener('keydown', (e) => {
      if (this.screen !== 'map' || e.repeat || performance.now() - this.openedAt < 80) return;
      if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter' || actionFor(settings.bindings, e.code) === 'map') {
        e.preventDefault();
        this.resume();
      }
    });
    this.input.on('pointerup', () => {
      if (this.screen === 'map' && performance.now() - this.openedAt > 250) this.resume();
    });

    this.forget();
    this.show('title');
  }

  private forget(): void {
    this.shownHp = 1;
    this.chart.begin(this.world.session.dungeon);
    this.flaskCount = 0;
    this.taken = 0;
  }

  /** Puts the class and arms just picked behind the title screen, once their pictures are here. */
  private async showClass(): Promise<void> {
    const { classId } = settings;
    const gear = startingGear(classId);
    const here = await this.world.wardrobe.fetch(classId, gear);
    const { weapon, offhand } = startingGear(settings.classId);
    const wanted = settings.classId === classId && weapon.base === gear.weapon.base && offhand.base === gear.offhand.base;
    if (here && this.screen === 'title' && wanted) {
      this.world.leave();
      this.forget();
    }
  }

  private async play(): Promise<void> {
    const { classId } = settings;
    const gear = startingGear(classId);
    if (!this.world.wardrobe.ready(classId, gear)) {
      this.menu.wait(`Fetching the ${CLASSES[classId].name.toLowerCase()}`);
      const here = await this.world.wardrobe.fetch(classId, gear);
      this.menu.wait('');
      if (!here) return this.menu.say('That did not download. Check your connection and try again.');
      if (this.screen === 'none') return; // pressed twice
    }
    this.show('none');
    this.world.restart();
    this.forget();
  }

  private pause(): void {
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

  private onSim(ev: SimEvent): void {
    if (ev.type === 'roomEntered') {
      const { name } = this.world.session.dungeon.rooms[ev.roomId];
      const { level } = this.world.session;
      if (ev.roomId === 0) this.announce(LEVELS[level - 1].name, `Level ${level} of ${LEVELS.length}. Three key fragments open the captain's door.`);
      else this.announce(name, NOTES[name] ?? '');
    } else if (ev.type === 'roomCleared') {
      const barred = this.world.session.dungeon.barriers.some((b) => b.kind === 'bars' && b.roomId === ev.roomId);
      this.announce('', barred ? 'The gates go up. You catch your breath.' : 'The room is yours. You catch your breath.');
    } else if (ev.type === 'locked') {
      this.announce(this.world.session.dungeon.rooms[ev.roomId].name, 'The gates drop. Nobody leaves until one side is dead.');
    } else if (ev.type === 'explored') {
      this.announce('Every room found', 'The captain will leave you his best.');
    } else if (ev.type === 'fragment') {
      this.announce(`Key fragment ${ev.count} of ${FRAGMENTS}`, ev.count < FRAGMENTS ? '' : `The key is whole. The captain's door is on your map, north of ${this.gateRoom()}.`);
    } else if (ev.type === 'denied' && ev.actorId === this.world.me().id) {
      const { fragments } = this.world.session.state;
      if (ev.why === 'bag') this.announce('', `Your bag is full. Drop something first${this.world.controls.touch ? '' : ` (${hint(settings.bindings, 'bag', this.menu.layout)})`}.`);
      else this.announce('', ev.why === 'foes' ? 'It will not open while anything in this room still moves.' : `The lock has three sockets. You have ${fragments} of ${FRAGMENTS} fragments.`);
    } else if (ev.type === 'offer' && ev.actorId === this.world.me().id) {
      this.world.paused = true;
      this.menu.offer = ev.options;
      this.show('boon');
    } else if (ev.type === 'note' && ev.actorId === this.world.me().id) {
      this.world.paused = true;
      this.menu.note = ev.id;
      this.show('note');
    } else if (ev.type === 'boon' && ev.actorId === this.world.me().id) {
      this.announce('', `${BOONS[ev.id].name}. ${BOONS[ev.id].note}`);
    } else if (ev.type === 'taken' && ev.actorId === this.world.me().id) {
      const where = this.world.controls.touch ? 'Look in your bag to use it.' : `Press ${hint(settings.bindings, 'bag', this.menu.layout)} to look at it, or to use it.`;
      this.announce('', `${ev.item.name}. ${kindOf(ev.item)}.${this.taken++ ? '' : ` ${where}`}`);
    } else if (ev.type === 'mimic') {
      this.announce('', 'That is not a chest.');
    } else if (ev.type === 'barrierOpened') {
      this.announce('', ev.kind === 'gate' ? 'The captain is waiting.' : 'The wall gives way.');
    } else if (ev.type === 'enraged') {
      this.announce('', 'Every gun on the ghost ship answers him.');
    } else if (ev.type === 'exitOpened') {
      this.announce('The Dutchman is drowned', 'Under the great hatch, a stair goes down.');
    } else if (ev.type === 'victory' || ev.type === 'defeat') {
      this.time.delayedCall(ev.type === 'defeat' ? 1400 : 1800, () => {
        const phase = this.world.session.state.phase;
        if (phase !== 'playing') this.show(phase);
      });
    }
  }

  /** The room the captain's door opens from. */
  private gateRoom(): string {
    const { barriers, rooms } = this.world.session.dungeon;
    const name = rooms[barriers.find((b) => b.kind === 'gate')?.roomId ?? 0].name;
    return name.replace(/^The /, 'the ');
  }

  private announce(title: string, note: string): void {
    const show = (t: Phaser.GameObjects.Text, value: string, hold: number) => {
      this.tweens.killTweensOf(t);
      t.setText(value).setAlpha(0);
      if (value) this.tweens.add({ targets: t, alpha: 1, duration: 450, hold, yoyo: true });
    };
    show(this.heading, title, 2200);
    show(this.note, note, title ? 3000 : 2200);
  }

  private show(screen: Screen): void {
    this.screen = screen;
    this.world.controls.release();
    this.world.controls.menuOpen = screen !== 'none';
    this.menu.read = this.world.session.state.read;
    this.menu.writings = this.world.session.dungeon.notes.length;
    this.menu.rooms = explored(this.world.session.state, this.world.session.dungeon);
    if (screen === 'none' || screen === 'map') this.menu.hide();
    else this.menu.show(screen, this.world.session.state.enemies.filter((e) => e.action !== 'dead').length);
  }

  override update(): void {
    const { width, height } = this.scale;
    const u = this.world.unit();
    const state = this.world.session.state;
    const me = this.world.me();
    const playing = this.screen !== 'title';
    const m = 14 * u;
    const barW = Math.min(230 * u, width * 0.46);

    this.bars.clear();
    this.drinkKey.setVisible(playing);
    this.health.setVisible(playing).setFontSize(12 * u).setPosition(m, m - 2 * u).setText('VIGOUR');
    if (playing) {
      const frame = (y: number, h: number) => {
        this.bars.fillStyle(0x0c0908, 0.88).fillRect(m - 3 * u, y - 3 * u, barW + 6 * u, h + 6 * u);
        this.bars.lineStyle(1.5 * u, 0x6d6253, 1).strokeRect(m - 3 * u, y - 3 * u, barW + 6 * u, h + 6 * u);
      };
      const y = m + 17 * u;
      const hp = me.hp / me.maxHp;
      // The pale part drains after a blow, showing how much it took.
      this.shownHp = hp > this.shownHp ? hp : Math.max(hp, this.shownHp - 0.006);
      frame(y, 14 * u);
      this.bars.fillStyle(0x2a100e, 1).fillRect(m, y, barW, 14 * u);
      this.bars.fillStyle(0xc9a58a, 0.7).fillRect(m, y, barW * this.shownHp, 14 * u);
      this.bars.fillStyle(0x8e1b12, 1).fillRect(m, y, barW * hp, 14 * u);
      this.bars.fillStyle(0xffffff, 0.09).fillRect(m, y, barW * hp, 5 * u);
      frame(y + 23 * u, 5 * u);
      this.bars.fillStyle(0x1d180f, 1).fillRect(m, y + 23 * u, barW, 5 * u);
      this.bars.fillStyle(0x9a8448, 1).fillRect(m, y + 23 * u, (barW * me.stamina) / me.maxStamina, 5 * u);
      // Under it, for a class with a skill in place of a shield: how soon it can be used again.
      const { skill } = kitOf(me);
      if (skill) {
        const ready = 1 - me.skillRest / skill.rest;
        this.bars.fillStyle(0x0c0908, 0.88).fillRect(m - 3 * u, y + 31 * u, barW + 6 * u, 5 * u);
        this.bars.fillStyle(ready >= 1 ? 0x7f98a6 : 0x4a565e, 1).fillRect(m, y + 31.5 * u, barW * ready, 3 * u);
      }
      for (let i = 0; i < this.flaskCount; i++) this[CLASSES[me.classId].flask.prayer ? 'drawPrayer' : 'drawFlask'](m + (8 + i * 21) * u, y + 48 * u, u, i < me.flasks);
      this.drinkKey.setFontSize(Math.round(12 * u)).setPosition(m + (6 + this.flaskCount * 21) * u, y + 46 * u).setText(this.world.controls.touch ? '' : hint(settings.bindings, 'drink', this.menu.layout));
    }

    this.flaskCount = Math.max(this.flaskCount, me.flasks);
    this.drawErrand(m, m + 82 * u, u, playing);
    const left = state.enemies.filter((e) => e.action !== 'dead').length;
    this.foes.setVisible(playing).setFontSize(13 * u).setPosition(width - m, m - 2 * u).setText(`FOES  ${left}`);
    if (playing) this.chart.look(state);
    const area = this.chart.drawCorner(state, this.world.session.positionOf(me), width - m, m + 22 * u, u, playing);
    this.world.controls.mapArea = playing ? area : null;
    const { found, all } = explored(state, this.world.session.dungeon);
    this.roomsLabel
      .setVisible(playing)
      .setFontSize(Math.round(12 * u))
      .setPosition(width - m, area.y + area.h + 8 * u)
      .setText(`${this.world.controls.touch ? '' : `${hint(settings.bindings, 'map', this.menu.layout)}   `}Rooms ${found} of ${all}`);
    const touch = this.world.controls.touch;
    this.chart.drawPage(state, LEVELS[this.world.session.level - 1].name, touch ? 'Tap to put the map away.' : `Click, or press ${hint(settings.bindings, 'map', this.menu.layout)}, to put the map away.`, u, this.screen === 'map');

    // On a narrow screen, below what hangs in the corners rather than across it.
    const corners = width < 640 * u ? Math.max(this.boons.getBounds().bottom, this.roomsLabel.getBounds().bottom) + 24 * u : 0;
    const barred = this.drawBoss(width, height, u, playing, corners);
    const top = Math.max(height * 0.16, corners, barred + 34 * u);
    this.heading.setVisible(playing).setFontSize(Math.round(Math.min(30 * u, width * 0.065))).setPosition(width / 2, top);
    this.note.setVisible(playing).setFontSize(Math.round(15 * u)).setPosition(width / 2, top + 34 * u).setWordWrapWidth(width - 30 * u).setAlign('center');

    this.drawPad(u, playing && this.world.controls.touch && this.screen === 'none');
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
        g.fillStyle(i < state.fragments ? 0xc79a45 : 0x2c2620, 1)
          .slice(cx, cy, r, from, from + (Math.PI * 2) / FRAGMENTS - 0.24)
          .fillPath();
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
    this.boons
      .setVisible(visible)
      .setFontSize(Math.round(12 * u))
      .setPosition(x, below + 20 * u)
      .setText(me.boons.map((id) => BOONS[id].name).join('\n'));

    const usable = visible && this.screen === 'none' && state.phase === 'playing' && me.action !== 'dead' ? inReach(state, dungeon, me.x, me.y, me.bag.length >= BAG) : null;
    controls.canUse = usable !== null;
    this.padLabels[4].setText(usable && 'note' in usable ? 'READ' : usable && 'drop' in usable ? 'TAKE' : 'OPEN');
    const { width, height } = this.scale;
    const item = usable && 'drop' in usable ? usable.drop.item : null;
    // On a touch screen the button says what to do, and only a thing on the floor needs naming.
    const hintY = controls.touch ? touchButtons(width, height, u).use.y - 74 * u : height * 0.68;
    this.dropNote
      .setVisible(item !== null)
      .setFontSize(Math.round(14 * u))
      .setPosition(width / 2, hintY + 13 * u)
      .setWordWrapWidth(width - 24 * u)
      .setText(item ? glance(me.classId, me.gear, item) : '');
    const keyed = controls.touch ? '' : `${hint(settings.bindings, 'use', this.menu.layout)}   `;
    this.useHint
      .setVisible(usable !== null && (!controls.touch || item !== null))
      .setColor(item ? `#${RARITY_COLORS[item.rarity].toString(16)}` : USE)
      .setFontSize(Math.round(17 * u))
      .setPosition(width / 2, hintY)
      .setText(usable ? `${keyed}${'drop' in usable ? usable.drop.item.name : 'gate' in usable ? 'Unlock the door' : 'note' in usable ? `Read ${WRITINGS[usable.note.id].look === 'scroll' ? 'the scroll' : 'the note'}` : 'Open the chest'}` : '');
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
    this.bossName.setText(ENEMIES[boss.type].name).setFontSize(Math.round(16 * u)).setPosition(width / 2, y - 6 * u);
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
    const g = this.pad;
    g.clear();
    for (const l of this.padLabels) l.setVisible(visible);
    if (!visible) return;
    const { width, height } = this.scale;
    const buttons = touchButtons(width, height, u);
    const controls = this.world.controls;
    const { moves, skill } = CLASSES[this.world.me().classId];
    const tired = skill !== undefined && this.world.me().skillRest > 0;
    (['attack', 'block', 'dodge', 'drink', 'use', 'bag'] as const).forEach((name, i) => {
      if (name === 'use' && !controls.canUse) return void this.padLabels[i].setVisible(false);
      const b = buttons[name];
      const on = name !== 'bag' && controls.fingers[name] !== null;
      g.fillStyle(i === 0 ? 0x5c140f : 0x2b2620, on ? 0.85 : 0.5).fillCircle(b.x, b.y, b.r);
      g.lineStyle(2 * u, 0x9a8c70, 0.8).strokeCircle(b.x, b.y, b.r);
      this.padLabels[i].setFontSize(11 * u).setPosition(b.x, b.y).setAlpha(name === 'block' && tired ? 0.35 : 1);
      if (name !== 'use' && name !== 'bag') this.padLabels[i].setText(moves[name].pad);
    });
    const stick = controls.stick;
    const ox = stick?.ox ?? 82 * u;
    const oy = stick?.oy ?? height - 92 * u;
    g.fillStyle(0x15110e, 0.4).fillCircle(ox, oy, 52 * u);
    g.lineStyle(2 * u, 0x9a8c70, 0.6).strokeCircle(ox, oy, 52 * u);
    const dx = stick ? Phaser.Math.Clamp(stick.x - ox, -46 * u, 46 * u) : 0;
    const dy = stick ? Phaser.Math.Clamp(stick.y - oy, -46 * u, 46 * u) : 0;
    g.fillStyle(0x9a8c70, 0.55).fillCircle(ox + dx, oy + dy, 22 * u);
  }
}
