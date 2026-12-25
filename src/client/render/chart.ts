/** The map: a corner of it on the screen while you play, and a page of its own to look at. Nothing is on it until somebody has been there. */
import Phaser from 'phaser';
import { hidden } from '../../sim/combat';
import { regionsOf, type Regions } from '../../sim/dungeon/regions';
import type { Barrier, Dungeon, Room } from '../../sim/dungeon/types';
import { FRAGMENTS, explored } from '../../sim/loot';
import type { WorldState } from '../../sim/types';

/** Pixels of the drawing to a tile. */
const FINE = 4;
/** Tiles the corner shows, across and down. */
const [ACROSS, DOWN] = [46, 42];
const KEY = 'chart';
const PASSAGE = '#4a4338';
const QUIET = '#7d735f';
const DANGER = '#6d3129';
const EDGE = '#a4977c';
const GOLD = 0xd8a94e;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Label = (size: number, color: string) => Phaser.GameObjects.Text;
type Pen = Phaser.GameObjects.Graphics;

const INK = 0x0c0908;
const chest = (g: Pen, x: number, y: number, r: number): void => {
  g.fillStyle(INK, 0.9).fillRect(x - r * 1.5, y - r * 1.3, r * 3, r * 2.6);
  g.fillStyle(GOLD, 1).fillRect(x - r, y - r * 0.8, r * 2, r * 1.6);
};
/** A keyhole in a dark disc. */
const keyhole = (g: Pen, x: number, y: number, r: number): void => {
  g.fillStyle(INK, 1).fillCircle(x, y, r * 1.5).lineStyle(r * 0.35, GOLD, 1).strokeCircle(x, y, r * 1.5);
  g.fillStyle(GOLD, 1).fillCircle(x, y - r * 0.3, r * 0.5).fillTriangle(x, y - r * 0.3, x - r * 0.5, y + r * 0.8, x + r * 0.5, y + r * 0.8);
};
/** Three coins in a heap. */
const purse = (g: Pen, x: number, y: number, r: number): void => {
  for (const [dx, dy] of [[-0.75, 0.5], [0.75, 0.5], [0, -0.55]]) g.fillStyle(INK, 1).fillCircle(x + dx * r, y + dy * r, r * 1.05).fillStyle(GOLD, 1).fillCircle(x + dx * r, y + dy * r, r * 0.72);
};
/** Four stones, three of them down. */
const riddle = (g: Pen, x: number, y: number, r: number): void => {
  g.fillStyle(INK, 1).fillRect(x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2);
  for (const [i, [dx, dy]] of [[-1, -1], [1, -1], [-1, 1], [1, 1]].entries()) g.fillStyle(0x9fc3cc, i < 3 ? 1 : 0.4).fillRect(x + dx * r * 0.68 - r * 0.5, y + dy * r * 0.68 - r * 0.5, r, r);
};
const skull = (g: Pen, x: number, y: number, r: number): void => {
  g.fillStyle(INK, 1).fillCircle(x, y - r * 0.2, r * 1.65).fillRect(x - r, y + r * 0.5, r * 2, r * 1.3);
  g.fillStyle(0xe0d3b6, 1).fillCircle(x, y - r * 0.25, r * 1.2).fillRect(x - r * 0.62, y + r * 0.5, r * 1.24, r * 0.9);
  g.fillStyle(INK, 1).fillCircle(x - r * 0.48, y - r * 0.1, r * 0.36).fillCircle(x + r * 0.48, y - r * 0.1, r * 0.36).fillRect(x - r * 0.08, y + r * 0.85, r * 0.16, r * 0.55);
};
const danger = (g: Pen, x: number, y: number, r: number): void => {
  g.fillStyle(0x6d3129, 1).fillRect(x - r * 1.4, y - r * 1.1, r * 2.8, r * 2.2).lineStyle(Math.max(1, r * 0.2), 0xa4977c, 1).strokeRect(x - r * 1.4, y - r * 1.1, r * 2.8, r * 2.2);
};
/** What the marks on the map mean. */
const MEANINGS: [string, typeof chest][] = [['Chest', chest], ['Merchant', purse], ['Puzzle', riddle], ['Lair', skull], ['Foes left', danger], ["The captain's door", keyhole]];

const middle = (r: Room): [number, number] => [(r.x0 + r.x1 + 1) / 2, (r.y0 + r.y1 + 1) / 2];

export class Chart {
  private d!: Dungeon;
  private regions!: Regions;
  /** Rooms and passages somebody in the party has set foot in. */
  private readonly found = new Set<number>();
  private stamp = '';
  private readonly back: Phaser.GameObjects.Graphics;
  private readonly corner: Phaser.GameObjects.Image;
  private readonly marks: Phaser.GameObjects.Graphics;
  private readonly sheet: Phaser.GameObjects.Graphics;
  private readonly whole: Phaser.GameObjects.Image;
  private readonly pins: Phaser.GameObjects.Graphics;
  private readonly names: Phaser.GameObjects.Text[] = [];
  private readonly title: Phaser.GameObjects.Text;
  private readonly count: Phaser.GameObjects.Text;
  private readonly legend: Phaser.GameObjects.Text;
  private readonly words: Phaser.GameObjects.Text[];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly label: Label,
  ) {
    this.back = scene.add.graphics();
    this.corner = scene.add.image(0, 0, '__DEFAULT').setOrigin(0).setVisible(false);
    this.marks = scene.add.graphics();
    this.sheet = scene.add.graphics().setDepth(50);
    this.whole = scene.add.image(0, 0, '__DEFAULT').setOrigin(0).setDepth(51).setVisible(false);
    this.pins = scene.add.graphics().setDepth(52);
    this.title = label(22, '#e3d7bd').setOrigin(0.5, 0).setDepth(53).setVisible(false);
    this.count = label(14, '#c9b27a').setOrigin(0.5, 0).setDepth(53).setAlign('center').setVisible(false);
    this.legend = label(13, '#a89d87').setOrigin(0.5, 1).setDepth(53).setAlign('center').setVisible(false);
    this.words = MEANINGS.map(([word]) => label(13, '#c9bda3').setOrigin(0, 0.5).setDepth(53).setText(word).setVisible(false));
  }

  /** A clean sheet for a new game. */
  begin(d: Dungeon): void {
    this.found.clear();
    this.stamp = '';
    if (d === this.d) return;
    this.d = d;
    this.regions = regionsOf(d);
    for (const image of [this.corner, this.whole]) image.setTexture('__DEFAULT');
    if (this.scene.textures.exists(KEY)) this.scene.textures.remove(KEY);
    this.scene.textures.createCanvas(KEY, d.width * FINE, d.height * FINE);
    for (const image of [this.corner, this.whole]) image.setTexture(KEY);
  }

  /** Notes where everyone is, and draws whatever that has added. */
  look(state: WorldState): void {
    for (const p of state.players) {
      const here = this.regions.of[Math.floor(p.y) * this.d.width + Math.floor(p.x)];
      if (here >= 0) this.found.add(here);
    }
    for (const r of state.rooms) if (r.entered) this.found.add(r.id);
    const stamp = `${this.found.size}:${state.rooms.map((r) => (r.cleared ? 2 : r.entered ? 1 : 0)).join('')}`;
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    this.draw(state);
  }

  private draw(state: WorldState): void {
    const texture = this.scene.textures.get(KEY) as Phaser.Textures.CanvasTexture;
    const ctx = texture.context;
    const { width, height } = this.d;
    const { of } = this.regions;
    ctx.clearRect(0, 0, width * FINE, height * FINE);
    const guarded = new Set(state.enemies.map((e) => e.roomId));
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? -1 : of[y * width + x]);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const region = at(x, y);
        if (region < 0 || !this.found.has(region)) continue;
        const room = state.rooms[region]; // passages have no room
        // A room nobody guards is as good as cleared once you have seen it.
        ctx.fillStyle = !room ? PASSAGE : room.cleared || !guarded.has(room.id) ? QUIET : DANGER;
        ctx.fillRect(x * FINE, y * FINE, FINE, FINE);
        ctx.fillStyle = EDGE;
        if (at(x, y - 1) < 0) ctx.fillRect(x * FINE, y * FINE, FINE, 1);
        if (at(x, y + 1) < 0) ctx.fillRect(x * FINE, (y + 1) * FINE - 1, FINE, 1);
        if (at(x - 1, y) < 0) ctx.fillRect(x * FINE, y * FINE, 1, FINE);
        if (at(x + 1, y) < 0) ctx.fillRect((x + 1) * FINE - 1, y * FINE, 1, FINE);
      }
    }
    texture.refresh();
  }

  /** The captain's door: known once you have been in the room it opens from, or hold the whole key. */
  private gate(state: WorldState): Barrier | null {
    const gate = this.d.barriers.find((b) => b.kind === 'gate');
    if (!gate || state.opened.includes(gate.id)) return null;
    return state.fragments >= FRAGMENTS || (gate.roomId !== undefined && state.rooms[gate.roomId].entered) ? gate : null;
  }

  /** Rooms worth a mark of their own: those that have been found, or all of them for someone with a chart. */
  private *sights(state: WorldState): Generator<{ room: Room; seen: boolean; draw: typeof chest }> {
    const charted = state.players.some((p) => p.perks.includes('chart'));
    for (const room of this.d.rooms) {
      const { entered: seen, cleared } = state.rooms[room.id];
      if (!seen && !charted) continue;
      if (room.role === 'merchant') yield { room, seen, draw: purse };
      else if (room.role === 'lair' && !cleared) yield { room, seen, draw: skull };
      else if (this.d.puzzles.some((p) => p.roomId === room.id && !state.puzzles[p.id].solved)) yield { room, seen, draw: riddle };
    }
  }

  /** The part of the map you are in, drawn down from the given corner. Returns where it is, so that it can be tapped. */
  drawCorner(state: WorldState, me: { x: number; y: number }, right: number, top: number, u: number, visible: boolean): Rect {
    const s = 2.3 * u;
    const area = { x: right - ACROSS * s, y: top, w: ACROSS * s, h: DOWN * s };
    this.back.clear();
    this.marks.clear();
    this.corner.setVisible(visible);
    if (!visible) return area;
    const [x0, y0] = [me.x - ACROSS / 2, me.y - DOWN / 2];
    const [cx0, cy0, cx1, cy1] = [Math.max(0, x0), Math.max(0, y0), Math.min(this.d.width, x0 + ACROSS), Math.min(this.d.height, y0 + DOWN)];
    this.back.fillStyle(0x0c0908, 0.6).fillRect(area.x - 4 * u, area.y - 4 * u, area.w + 8 * u, area.h + 8 * u);
    this.corner
      .setScale(s / FINE)
      .setPosition(area.x - x0 * s, area.y - y0 * s)
      .setCrop(cx0 * FINE, cy0 * FINE, (cx1 - cx0) * FINE, (cy1 - cy0) * FINE);
    const spot = (x: number, y: number) => ({ x: area.x + (x - x0) * s, y: area.y + (y - y0) * s });
    const inside = (x: number, y: number) => x > x0 && x < x0 + ACROSS && y > y0 && y < y0 + DOWN;
    const g = this.marks;
    for (const { room, draw } of this.sights(state)) {
      const [x, y] = middle(room);
      const at = spot(x, y);
      if (inside(x, y)) draw(g, at.x, at.y, 2.5 * u);
    }
    this.pinChests(state, g, 1.7 * u, spot, inside);
    for (const e of state.enemies) {
      if (e.action === 'dead' || hidden(e) || !state.rooms[e.roomId].entered || !inside(e.x, e.y)) continue;
      const at = spot(e.x, e.y);
      g.fillStyle(0xd2402c, 1).fillRect(at.x - 1.2 * u, at.y - 1.2 * u, 2.4 * u, 2.4 * u);
    }
    const gate = this.gate(state);
    if (gate) {
      // Held at the edge when it is further off, to say which way.
      const at = spot(Phaser.Math.Clamp((gate.x0 + gate.x1 + 1) / 2, x0 + 1.5, x0 + ACROSS - 1.5), Phaser.Math.Clamp(gate.y0 + 0.5, y0 + 1.5, y0 + DOWN - 1.5));
      keyhole(g, at.x, at.y, 2.6 * u);
    }
    for (const p of state.players) {
      const at = spot(p.x, p.y);
      if (inside(p.x, p.y)) g.fillStyle(0xf0e2b8, 1).fillCircle(at.x, at.y, 2.6 * u);
    }
    return area;
  }

  private pinChests(state: WorldState, g: Pen, r: number, spot: (x: number, y: number) => { x: number; y: number }, inside: (x: number, y: number) => boolean): void {
    for (const c of state.chests) {
      if (c.open || !state.rooms[c.roomId].entered || !inside(c.x, c.y)) continue;
      const at = spot(c.x, c.y);
      chest(g, at.x, at.y, r);
    }
  }

  /** What each mark means, in as many rows as it takes, standing on the given line. Returns how tall it is. */
  private explain(foot: number, u: number, room: number): number {
    const [icon, gap, line] = [15 * u, 18 * u, 22 * u];
    const rows: { width: number; words: number[] }[] = [];
    this.words.forEach((t, i) => {
      const w = icon + t.setFontSize(Math.round(13 * u)).width;
      const row = rows.at(-1);
      if (row && row.width + gap + w <= room) {
        row.width += gap + w;
        row.words.push(i);
      } else rows.push({ width: w, words: [i] });
    });
    rows.forEach((row, r) => {
      let x = (this.scene.scale.width - row.width) / 2;
      const y = foot - (rows.length - r - 0.5) * line;
      for (const i of row.words) {
        MEANINGS[i][1](this.pins, x + 5 * u, y, 3 * u);
        x += icon + this.words[i].setPosition(x + icon, y).width + gap;
      }
    });
    return rows.length * line;
  }

  /** The whole of what has been found, over everything else. close: how to put it away again. */
  drawPage(state: WorldState, name: string, close: string, u: number, visible: boolean): void {
    this.sheet.clear();
    this.pins.clear();
    for (const part of [this.whole, this.title, this.count, this.legend, ...this.words]) part.setVisible(visible);
    if (!visible) {
      for (const t of this.names) t.setVisible(false);
      return;
    }
    const { width, height } = this.scene.scale;
    const m = 16 * u;
    const { found, all } = explored(state, this.d);
    this.sheet.fillStyle(0x0b0908, 0.94).fillRect(0, 0, width, height);
    this.title.setFontSize(Math.round(22 * u)).setPosition(width / 2, m).setText(name);
    this.count
      .setFontSize(Math.round(14 * u))
      .setPosition(width / 2, m + 30 * u)
      .setWordWrapWidth(width - 2 * m)
      .setText(found < all ? `Rooms found: ${found} of ${all}. Every one you find improves what the captain leaves behind.` : `Rooms found: all ${all}. The captain will leave you his best.`);
    this.legend
      .setFontSize(Math.round(13 * u))
      .setPosition(width / 2, height - m)
      .setWordWrapWidth(width - 2 * m)
      .setText(close);
    const key = this.explain(height - m - this.legend.height - 6 * u, u, width - 2 * m);

    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const { of } = this.regions;
    const take = (x: number, y: number) => {
      box.x0 = Math.min(box.x0, x - 2);
      box.y0 = Math.min(box.y0, y - 2);
      box.x1 = Math.max(box.x1, x + 3);
      box.y1 = Math.max(box.y1, y + 3);
    };
    for (let i = 0; i < of.length; i++) if (this.found.has(of[i])) take(i % this.d.width, Math.floor(i / this.d.width));
    const gate = this.gate(state);
    if (gate) take((gate.x0 + gate.x1 + 1) / 2, gate.y0);
    for (const { room } of this.sights(state)) take(...middle(room));
    if (!Number.isFinite(box.x0)) return;
    const [top, bottom] = [m + 36 * u + this.count.height, height - m - this.legend.height - key - 14 * u];
    const s = Math.min((width - 2 * m) / (box.x1 - box.x0), (bottom - top) / (box.y1 - box.y0), 9 * u);
    const ox = width / 2 - ((box.x0 + box.x1) / 2) * s;
    const oy = (top + bottom) / 2 - ((box.y0 + box.y1) / 2) * s;
    this.whole.setScale(s / FINE).setPosition(ox, oy);

    const spot = (x: number, y: number) => ({ x: ox + x * s, y: oy + y * s });
    state.rooms.forEach((r, i) => {
      const t = (this.names[i] ??= this.label(11, '#efe5cf').setOrigin(0.5).setAlign('center').setDepth(53));
      const room = this.d.rooms[r.id];
      const at = spot(...middle(room));
      t.setVisible(r.entered)
        .setFontSize(Math.round(Phaser.Math.Clamp(s * 2, 9 * u, 13 * u)))
        .setWordWrapWidth(Math.max(56 * u, (room.x1 - room.x0) * s))
        .setPosition(at.x, at.y)
        .setText(room.name);
    });
    for (const t of this.names.slice(state.rooms.length)) t.setVisible(false);
    const g = this.pins;
    for (const { room, seen, draw } of this.sights(state)) {
      const at = spot(...middle(room));
      // Over the name if it has one, or under it if there is a chest in the way.
      const off = seen ? this.names[room.id].height / 2 + 9 * u : 0;
      const shut = state.chests.filter((c) => c.roomId === room.id && !c.open).map((c) => spot(c.x, c.y));
      const clear = (y: number) => Math.min(...shut.map((c) => Math.hypot(c.x - at.x, c.y - y)), Infinity);
      draw(g, at.x, clear(at.y - off) >= Math.min(clear(at.y + off), 12 * u) ? at.y - off : at.y + off, 4.2 * u);
    }
    this.pinChests(state, g, 3.2 * u, spot, () => true);
    if (gate) {
      const at = spot((gate.x0 + gate.x1 + 1) / 2, gate.y0 + 0.5);
      keyhole(g, at.x, at.y, 5 * u);
    }
    for (const p of state.players) {
      const at = spot(p.x, p.y);
      g.fillStyle(0x0c0908, 0.9).fillCircle(at.x, at.y, 5.4 * u).fillStyle(0xf0e2b8, 1).fillCircle(at.x, at.y, 3.8 * u);
    }
  }
}
