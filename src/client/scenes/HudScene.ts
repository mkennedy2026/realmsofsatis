/** Health, stamina, the map, announcements and the title and end screens. */
import Phaser from 'phaser';
import { isFloorTile } from '../../sim/dungeon/types';
import type { SimEvent } from '../../sim/types';
import { touchButtons } from '../input/controls';
import type { DungeonScene } from './DungeonScene';

const TITLE = 'Cinzel, "Trajan Pro", Georgia, serif';
const BODY = 'Georgia, "Times New Roman", serif';

const NOTES: Record<string, string> = {
  'The Undercroft': 'His armour turns blows from the front. Get round him.',
  'The Great Hall': 'Step back from a greatsword. A shield will not take many.',
  'The Entry Hall': 'Something stirs.',
  "The Outlaws' Camp": 'They circle. Keep your shield toward them.',
};

type Screen = 'title' | 'none' | 'pause' | 'victory' | 'defeat';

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
  private overlay?: Phaser.GameObjects.Container;
  private screen: Screen = 'title';
  private mapStamp = '';
  private shownHp = 1;

  constructor() {
    super('hud');
  }

  create(): void {
    this.world = this.scene.get('dungeon') as DungeonScene;
    this.bars = this.add.graphics();
    this.map = this.add.graphics();
    this.dots = this.add.graphics();
    this.pad = this.add.graphics();
    const text = (size: number, color: string, font = TITLE) =>
      this.add.text(0, 0, '', { fontFamily: font, fontSize: `${size}px`, color, fontStyle: '600' }).setShadow(0, 2, '#000', 4, false, true);
    this.health = text(12, '#cbbfa6');
    this.foes = text(13, '#cbbfa6').setOrigin(1, 0);
    this.heading = text(30, '#e3d7bd').setOrigin(0.5).setAlpha(0);
    this.note = text(15, '#b9ad97', BODY).setOrigin(0.5).setAlpha(0).setFontStyle('italic');
    this.padLabels = ['STRIKE', 'SHIELD'].map((s) => text(11, '#d8ccb2').setOrigin(0.5).setText(s).setVisible(false));

    this.world.events.on('sim', this.onSim, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.world.events.off('sim', this.onSim, this));
    this.scale.on(Phaser.Scale.Events.RESIZE, () => {
      this.mapStamp = '';
      this.show(this.screen);
    });

    this.input.on('pointerup', () => this.advance());
    const keys = this.input.keyboard!;
    keys.on('keydown-ENTER', () => this.advance());
    keys.on('keydown-SPACE', () => this.screen === 'title' && this.advance());
    keys.on('keydown-R', () => (this.screen === 'victory' || this.screen === 'defeat' || this.screen === 'pause') && this.again());
    for (const key of ['keydown-P', 'keydown-ESC']) keys.on(key, () => this.togglePause());
    this.game.events.on(Phaser.Core.Events.HIDDEN, () => this.screen === 'none' && this.togglePause());

    this.show('title');
  }

  private advance(): void {
    if (this.screen === 'title') {
      this.show('none');
      this.world.begin();
    } else if (this.screen === 'pause') {
      this.togglePause();
    } else if ((this.screen === 'victory' || this.screen === 'defeat') && this.overlay?.alpha === 1) {
      this.again();
    }
  }

  private again(): void {
    this.show('none');
    this.shownHp = 1;
    this.mapStamp = '';
    this.world.restart();
  }

  private togglePause(): void {
    if (this.screen === 'none') {
      this.world.paused = true;
      this.show('pause');
    } else if (this.screen === 'pause') {
      this.world.controls.swallow();
      this.world.paused = false;
      this.show('none');
    }
  }

  private onSim(ev: SimEvent): void {
    if (ev.type === 'roomEntered') {
      const name = this.world.session.dungeon.rooms[ev.roomId].name;
      this.announce(name, NOTES[name] ?? '');
    } else if (ev.type === 'roomCleared') {
      this.announce('', 'The room is yours. You catch your breath.');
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
    if (title) show(this.heading, title, 2200);
    show(this.note, note, title ? 3000 : 2200);
  }

  private show(screen: Screen): void {
    this.screen = screen;
    this.overlay?.destroy();
    this.overlay = undefined;
    if (screen === 'none') return;

    const { width, height } = this.scale;
    const u = this.world.unit();
    const box = this.add.container(0, 0).setDepth(10);
    const shade = this.add.rectangle(0, 0, width, height, 0x060405, screen === 'title' ? 0.7 : 0.82).setOrigin(0);
    box.add(shade);
    const wrap = Math.min(width - 32 * u, 640 * u);
    const lines: { text: string; size: number; color: string; font?: string; gap: number }[] = [];
    // Some tablets call themselves desktops, so ask about the pointer as well.
    const touchDevice = !this.sys.game.device.os.desktop || window.matchMedia('(pointer: coarse)').matches;

    if (screen === 'title') {
      lines.push({ text: 'REALMS OF SATIS', size: Math.min(50, (width / u) * 0.072), color: '#e6d9bd', gap: 0 });
      lines.push({ text: 'The Keep in the Pine Wood', size: 17, color: '#a8261b', gap: 4 });
      if (touchDevice) {
        lines.push({ text: 'Left thumb moves. STRIKE and SHIELD on the right.\nBest played on a computer with keyboard and mouse.', size: 14, color: '#c5b9a1', font: BODY, gap: 30 });
      } else {
        lines.push({ text: 'WASD  move        Mouse  aim\nLeft click  strike        Right click  raise shield\nP  pause', size: 15, color: '#c5b9a1', font: BODY, gap: 30 });
      }
      lines.push({ text: 'Put down everything that walks in the keep.\nClearing a room restores some of your health.', size: 13, color: '#8f8573', font: BODY, gap: 20 });
      lines.push({ text: touchDevice ? 'TAP TO BEGIN' : 'CLICK TO BEGIN', size: 17, color: '#e6d9bd', gap: 34 });
    } else if (screen === 'pause') {
      lines.push({ text: 'PAUSED', size: 34, color: '#e6d9bd', gap: 0 });
      lines.push({ text: touchDevice ? 'Tap to return' : 'Click or press P to return.  R starts again.', size: 14, color: '#c5b9a1', font: BODY, gap: 18 });
    } else {
      const won = screen === 'victory';
      lines.push({ text: won ? 'THE KEEP IS YOURS' : 'YOU HAVE FALLEN', size: Math.min(40, (width / u) * 0.075), color: won ? '#e6d9bd' : '#b22a1e', gap: 0 });
      const left = this.world.session.state.enemies.filter((e) => e.action !== 'dead').length;
      lines.push({ text: won ? 'Nothing stirs in the dark.' : `${left} of the keep's defenders still stand.`, size: 15, color: '#c5b9a1', font: BODY, gap: 14 });
      lines.push({ text: touchDevice ? 'TAP TO PLAY AGAIN' : 'CLICK OR PRESS R TO PLAY AGAIN', size: 14, color: '#e6d9bd', gap: 30 });
    }

    const made = lines.map((l) =>
      this.add
        .text(width / 2, 0, l.text, {
          fontFamily: l.font ?? TITLE, fontSize: `${Math.round(l.size * u)}px`, color: l.color, align: 'center',
          fontStyle: l.font ? 'normal' : '700', lineSpacing: 6 * u, wordWrap: { width: wrap },
        })
        .setOrigin(0.5, 0),
    );
    const total = made.reduce((sum, t, i) => sum + t.height + lines[i].gap * u, 0);
    let y = Math.max(12, (height - total) / 2);
    made.forEach((t, i) => {
      y += lines[i].gap * u;
      t.setY(y);
      y += t.height;
      box.add(t);
    });
    this.overlay = box;
    if (screen === 'victory' || screen === 'defeat') {
      box.setAlpha(0);
      this.tweens.add({ targets: box, alpha: 1, duration: 700 });
    }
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
    }

    const left = state.enemies.filter((e) => e.action !== 'dead').length;
    this.foes.setVisible(playing).setFontSize(13 * u).setPosition(width - m, m - 2 * u).setText(`FOES  ${left}`);
    this.drawMap(width - m, m + 22 * u, u, playing);

    const top = height * (height > width ? 0.17 : 0.16);
    this.heading.setFontSize(Math.round(Math.min(30 * u, width * 0.065))).setPosition(width / 2, top);
    this.note.setFontSize(Math.round(15 * u)).setPosition(width / 2, top + 34 * u).setWordWrapWidth(width - 30 * u).setAlign('center');

    this.drawPad(u, playing && this.world.controls.touch && this.screen === 'none');
  }

  private drawMap(right: number, top: number, u: number, visible: boolean): void {
    const d = this.world.session.dungeon;
    const state = this.world.session.state;
    const s = 1.9 * u;
    // Only the part of the grid the keep occupies.
    const [x0, y0, w, h] = [4, 3, 54, 56];
    const ox = right - w * s;
    this.map.setVisible(visible);
    this.dots.setVisible(visible);
    const stamp = `${state.rooms.map((r) => (r.cleared ? 2 : r.entered ? 1 : 0)).join('')}:${ox}:${s}`;
    if (stamp !== this.mapStamp) {
      this.mapStamp = stamp;
      this.map.clear();
      const guarded = new Set(state.enemies.map((e) => e.roomId));
      this.map.fillStyle(0x0c0908, 0.55).fillRect(ox - 4 * u, top - 4 * u, w * s + 8 * u, h * s + 8 * u);
      for (let ty = y0; ty < y0 + h; ty++) {
        for (let tx = x0; tx < x0 + w; tx++) {
          if (!isFloorTile(d.tiles[ty * d.width + tx])) continue;
          const room = d.rooms.find((r) => tx >= r.x0 && tx <= r.x1 && ty >= r.y0 && ty <= r.y1);
          const rs = room && state.rooms[room.id];
          // A room nobody guards is as good as cleared once you have seen it.
          const safe = rs && (rs.cleared || (rs.entered && !guarded.has(room!.id)));
          const color = !room ? 0x4a4338 : safe ? 0x7d735f : rs!.entered ? 0x6d3129 : 0x39332b;
          this.map.fillStyle(color, 0.95).fillRect(ox + (tx - x0) * s, top + (ty - y0) * s, s + 0.5, s + 0.5);
        }
      }
    }
    this.dots.clear();
    if (!visible) return;
    for (const e of state.enemies) {
      if (e.action === 'dead' || !state.rooms[e.roomId].entered) continue;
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
    const { attack, block } = touchButtons(width, height, u);
    const controls = this.world.controls;
    [attack, block].forEach((b, i) => {
      const on = i === 0 ? controls.attackPointer !== null : controls.blockPointer !== null;
      g.fillStyle(i === 0 ? 0x5c140f : 0x2b2620, on ? 0.85 : 0.5).fillCircle(b.x, b.y, b.r);
      g.lineStyle(2 * u, 0x9a8c70, 0.8).strokeCircle(b.x, b.y, b.r);
      this.padLabels[i].setFontSize(11 * u).setPosition(b.x, b.y);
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
