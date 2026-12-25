/** Health, stamina, the map, announcements and the title and end screens. */
import Phaser from 'phaser';
import { regionsOf, type Regions } from '../../sim/dungeon/regions';
import { hidden } from '../../sim/combat';
import { CLASSES } from '../../sim/data/classes';
import { BOONS } from '../../sim/data/boons';
import { ENEMIES } from '../../sim/data/enemies';
import { LEVELS } from '../../sim/dungeon/levels';
import { NOTES as WRITINGS } from '../../sim/data/notes';
import { BAG } from '../../sim/gear';
import { kitOf } from '../../sim/items';
import { FRAGMENTS, inReach } from '../../sim/loot';
import type { SimEvent } from '../../sim/types';
import { hint } from '../input/bindings';
import { touchButtons } from '../input/controls';
import { Menu, type MenuScreen } from '../menu/menu';
import { Pack, glance, kindOf } from '../menu/pack';
import { RARITY_COLORS } from '../config';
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
};

/** The colour of what the use key would do. */
const USE = '#e3d7bd';

type Screen = MenuScreen | 'none';

export class HudScene extends Phaser.Scene {
  private world!: DungeonScene;
  private bars!: Phaser.GameObjects.Graphics;
  private map!: Phaser.GameObjects.Graphics;
  private dots!: Phaser.GameObjects.Graphics;
  private pad!: Phaser.GameObjects.Graphics;
  private health!: Phaser.GameObjects.Text;
  private foes!: Phaser.GameObjects.Text;
  private heading!: Phaser.GameObjects.Text;
  private note!: Phaser.GameObjects.Text;
  private padLabels: Phaser.GameObjects.Text[] = [];
  private menu!: Menu;
  private drinkKey!: Phaser.GameObjects.Text;
  private screen: Screen = 'title';
  private mapStamp = '';
  private regions!: Regions;
  /** Rooms and passages somebody in the party has set foot in. */
  private readonly discovered = new Set<number>();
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
    this.regions = regionsOf(this.world.session.dungeon);
    this.bars = this.add.graphics();
    this.map = this.add.graphics();
    this.dots = this.add.graphics();
    this.pad = this.add.graphics();
    const text = (size: number, color: string, font = TITLE) =>
      this.add.text(0, 0, '', { fontFamily: font, fontSize: `${size}px`, color, fontStyle: '600' }).setShadow(0, 2, '#000', 4, false, true);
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
    this.scale.on(Phaser.Scale.Events.RESIZE, () => (this.mapStamp = ''));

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
      else if (action === 'mute') this.announce('', this.world.toggleSound() ? 'Sound on' : 'Sound off');
    };
    this.game.events.on(Phaser.Core.Events.HIDDEN, () => this.pause());

    this.show('title');
  }

  private forget(): void {
    this.shownHp = 1;
    this.discovered.clear();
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
    if (here && this.screen === 'title' && wanted) this.world.leave();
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
    this.forget();
    this.show('none');
    this.world.restart();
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
      this.announce('', 'The room is yours. You catch your breath.');
    } else if (ev.type === 'fragment') {
      this.announce(`Key fragment ${ev.count} of ${FRAGMENTS}`, ev.count < FRAGMENTS ? '' : "The key is whole. The captain's door is north of the Bilge.");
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
    if (screen === 'none') this.menu.hide();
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
    this.drawBoss(width, height, u, playing);
    const left = state.enemies.filter((e) => e.action !== 'dead').length;
    this.foes.setVisible(playing).setFontSize(13 * u).setPosition(width - m, m - 2 * u).setText(`FOES  ${left}`);
    this.drawMap(width - m, m + 22 * u, u, playing);

    const top = height * (height > width ? 0.17 : 0.16);
    this.heading.setFontSize(Math.round(Math.min(30 * u, width * 0.065))).setPosition(width / 2, top);
    this.note.setFontSize(Math.round(15 * u)).setPosition(width / 2, top + 34 * u).setWordWrapWidth(width - 30 * u).setAlign('center');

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

    const usable = visible && this.screen === 'none' && state.phase === 'playing' && me.action !== 'dead' ? inReach(state, dungeon, me.x, me.y) : null;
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

  private drawBoss(width: number, height: number, u: number, visible: boolean): void {
    const boss = this.world.boss();
    this.bossName.setVisible(visible && boss !== null);
    if (!boss || !visible) {
      this.shownBossHp = 1;
      return;
    }
    const w = Math.min(520 * u, width * 0.72);
    const x = (width - w) / 2;
    // Clear of the thumbs on a touch screen
    const y = this.world.controls.touch ? 104 * u : height - 40 * u;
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

  private drawMap(right: number, top: number, u: number, visible: boolean): void {
    const d = this.world.session.dungeon;
    const state = this.world.session.state;
    const s = 1.9 * u;
    // Only the part of the grid the level occupies.
    const [x0, y0, w, h] = [4, 3, 54, 56];
    const ox = right - w * s;
    this.map.setVisible(visible);
    this.dots.setVisible(visible);
    for (const p of state.players) {
      const here = this.regions.of[Math.floor(p.y) * d.width + Math.floor(p.x)];
      if (here >= 0 && this.world.started) this.discovered.add(here);
    }
    for (const r of state.rooms) if (r.entered) this.discovered.add(r.id);
    const stamp = `${this.discovered.size}:${state.rooms.map((r) => (r.cleared ? 2 : r.entered ? 1 : 0)).join('')}:${ox}:${s}`;
    if (stamp !== this.mapStamp) {
      this.mapStamp = stamp;
      this.map.clear();
      const guarded = new Set(state.enemies.map((e) => e.roomId));
      this.map.fillStyle(0x0c0908, 0.55).fillRect(ox - 4 * u, top - 4 * u, w * s + 8 * u, h * s + 8 * u);
      for (let ty = y0; ty < y0 + h; ty++) {
        for (let tx = x0; tx < x0 + w; tx++) {
          // Nothing is drawn, not even an outline, until you have been there.
          const region = this.regions.of[ty * d.width + tx];
          if (!this.discovered.has(region)) continue;
          const room = state.rooms[region]; // passages have no room
          // A room nobody guards is as good as cleared once you have seen it.
          const color = !room ? 0x4a4338 : room.cleared || !guarded.has(room.id) ? 0x7d735f : 0x6d3129;
          this.map.fillStyle(color, 0.95).fillRect(ox + (tx - x0) * s, top + (ty - y0) * s, s + 0.5, s + 0.5);
        }
      }
    }
    this.dots.clear();
    if (!visible) return;
    for (const e of state.enemies) {
      if (e.action === 'dead' || hidden(e) || !state.rooms[e.roomId].entered) continue;
      this.dots.fillStyle(0xd2402c, 1).fillRect(ox + (e.x - x0) * s - u, top + (e.y - y0) * s - u, 2.4 * u, 2.4 * u);
    }
    for (const p of state.players) {
      this.dots.fillStyle(0xf0e2b8, 1).fillCircle(ox + (p.x - x0) * s, top + (p.y - y0) * s, 2.6 * u);
    }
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
