/** The map: a corner of it on the screen while you play, and a page of its own to look at. Nothing is on it until somebody has been there. */
import { Pen, type Words } from './pen';
import { hidden } from '../../sim/combat';
import { regionsOf, type Regions } from '../../sim/dungeon/regions';
import type { Barrier, Dungeon, Room } from '../../sim/dungeon/types';
import { FRAGMENTS, explored } from '../../sim/loot';
import type { PlayerState, WorldState } from '../../sim/types';
import { CLASSES } from '../../sim/data/classes';
import { wordsFor } from './realm';

/** Pixels of the drawing to a tile. */
const FINE = 4;
/** Tiles the corner shows, across and down. */
const [ACROSS, DOWN] = [46, 42];
const PASSAGE = '#4a4338';
const QUIET = '#7d735f';
const DANGER = '#6d3129';
const EDGE = '#a4977c';
const GOLD = 0xd8a94e;
// One high-contrast colour per seat in a full party, independent of hero class.
const PARTY_INK = [0x76dcff, 0xffc26f, 0x9cf19d, 0xff92c4, 0xc7acff];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Label = (size: number, color: string) => Words;

const INK = 0x0c0908;
const playerArrow = (g: Pen, at: { x: number; y: number }, facing: number, r: number, ink: number): void => {
  const c = Math.cos(facing) * r, s = Math.sin(facing) * r;
  // Facing is 0 east, +pi/2 south, the same coordinate system as the map.
  const point = (forward: number, side: number) => ({ x: at.x + c * forward - s * side, y: at.y + s * forward + c * side });
  const points = [point(1, 0), point(-0.67, 0.64), point(-0.37, 0), point(-0.67, -0.64)];
  g.lineStyle(r * 0.32, INK).strokePoints(points, true).fillStyle(ink).fillPoints(points);
};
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

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const middle = (r: Room): [number, number] => [(r.x0 + r.x1 + 1) / 2, (r.y0 + r.y1 + 1) / 2];

export class Chart {
  private d!: Dungeon;
  private regions!: Regions;
  /** Rooms and passages somebody in the party has set foot in. */
  private readonly found = new Set<number>();
  private stubs = new Set<number>();
  private stamp = '';
  /** What has been found, drawn small: the corner and the page both show pieces of it. */
  private readonly drawn = document.createElement('canvas');
  private readonly names: Words[] = [];
  private readonly playerNames: Words[] = [];
  private readonly playerInk = new Map<string, number>();
  private readonly title: Words;
  private readonly count: Words;
  private readonly legend: Words;
  private readonly words: Words[];

  constructor(
    private readonly pen: Pen,
    private readonly size: () => { width: number; height: number },
    private readonly label: Label,
  ) {
    this.title = label(22, '#e3d7bd').setOrigin(0.5, 0);
    this.count = label(14, '#c9b27a').setOrigin(0.5, 0).setAlign('center');
    this.legend = label(13, '#a89d87').setOrigin(0.5, 1).setAlign('center');
    this.words = MEANINGS.map(([word]) => label(13, '#c9bda3').setOrigin(0, 0.5).setText(word));
  }

  /** A clean sheet for a new game. */
  begin(d: Dungeon): void {
    this.words.at(-1)!.setText(wordsFor(d).door);
    this.found.clear();
    this.playerInk.clear();
    this.stamp = '';
    if (d === this.d) return;
    this.d = d;
    this.regions = regionsOf(d);
    this.drawn.width = d.width * FINE;
    this.drawn.height = d.height * FINE;
  }

  /** Notes where everyone is, and draws whatever that has added. */
  look(state: WorldState): void {
    const present = new Set(state.players.map(p => p.playerId));
    for (const id of this.playerInk.keys()) if (!present.has(id)) this.playerInk.delete(id);
    const used = new Set(this.playerInk.values());
    for (const p of state.players) {
      if (!this.playerInk.has(p.playerId)) {
        const ink = PARTY_INK.find(c => !used.has(c)) ?? PARTY_INK[0];
        this.playerInk.set(p.playerId, ink);
        used.add(ink);
      }
      const here = this.regions.of[Math.floor(p.y) * this.d.width + Math.floor(p.x)];
      if (here >= 0) this.found.add(here);
    }
    for (const r of state.rooms) if (r.entered) this.found.add(r.id);
    const stamp = `${this.found.size}:${state.opened.join(',')}:${state.rooms.map((r) => (r.cleared ? 2 : r.entered ? 1 : 0)).join('')}`;
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    this.draw(state);
  }

  private draw(state: WorldState): void {
    const ctx = this.drawn.getContext('2d')!;
    const { width, height } = this.d;
    const { of } = this.regions;
    ctx.clearRect(0, 0, width * FINE, height * FINE);
    const guarded = new Set(state.enemies.map((e) => e.roomId));
    const closed = new Set<number>();
    for (const b of this.d.barriers) {
      if (b.kind !== 'cracked' || state.opened.includes(b.id)) continue;
      for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) closed.add(y * width + x);
    }
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height || closed.has(y * width + x) ? -1 : of[y * width + x]);
    // Preview only the first three passage tiles, without discovering the passage or its destination.
    this.stubs = new Set<number>();
    const rooms = this.d.rooms.length;
    let edge: number[] = [];
    for (let i = 0; i < of.length; i++) {
      if (of[i] >= 0 && of[i] < rooms && this.found.has(of[i]) && !closed.has(i)) edge.push(i);
    }
    for (let depth = 0; depth < 3 && edge.length; depth++) {
      const next: number[] = [];
      for (const i of edge) {
        for (const j of [i - 1, i + 1, i - width, i + width]) {
          if (j < 0 || j >= of.length || of[j] < rooms || Math.abs(j % width - i % width) > 1) continue;
          if (closed.has(j) || this.stubs.has(j)) continue;
          this.stubs.add(j);
          next.push(j);
        }
      }
      edge = next;
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const region = at(x, y);
        if (region < 0 || (!this.found.has(region) && !this.stubs.has(y * width + x))) continue;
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
  }

  /** The last door: known once you have been in the room it opens from, or hold the whole key. */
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
      else if (this.d.puzzles.some((p) => p.roomId === room.id && !state.puzzles[p.id].solved && !state.puzzles[p.id].failed)) yield { room, seen, draw: riddle };
    }
  }

  /** The part of the map you are in, drawn down from the given corner. Returns where it is, so that it can be tapped. */
  drawCorner(state: WorldState, me: { x: number; y: number }, right: number, top: number, u: number, visible: boolean, size = 0.4, maxWidth = Infinity, maxHeight = Infinity): Rect {
    const s = Math.min(2.3 * u * (0.6 + size), maxWidth / ACROSS, maxHeight / DOWN);
    const area = { x: right - ACROSS * s, y: top, w: ACROSS * s, h: DOWN * s };
    if (!visible) return area;
    const [x0, y0] = [me.x - ACROSS / 2, me.y - DOWN / 2];
    const [cx0, cy0, cx1, cy1] = [Math.max(0, x0), Math.max(0, y0), Math.min(this.d.width, x0 + ACROSS), Math.min(this.d.height, y0 + DOWN)];
    const g = this.pen;
    g.fillStyle(0x0c0908, 0.6).fillRect(area.x - 4 * u, area.y - 4 * u, area.w + 8 * u, area.h + 8 * u);
    g.g.drawImage(this.drawn, cx0 * FINE, cy0 * FINE, (cx1 - cx0) * FINE, (cy1 - cy0) * FINE, area.x + (cx0 - x0) * s, area.y + (cy0 - y0) * s, (cx1 - cx0) * s, (cy1 - cy0) * s);
    const spot = (x: number, y: number) => ({ x: area.x + (x - x0) * s, y: area.y + (y - y0) * s });
    const inside = (x: number, y: number) => x > x0 && x < x0 + ACROSS && y > y0 && y < y0 + DOWN;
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
      const at = spot(clamp((gate.x0 + gate.x1 + 1) / 2, x0 + 1.5, x0 + ACROSS - 1.5), clamp(gate.y0 + 0.5, y0 + 1.5, y0 + DOWN - 1.5));
      keyhole(g, at.x, at.y, 2.6 * u);
    }
    for (const p of state.players) {
      const at = spot(p.x, p.y);
      if (inside(p.x, p.y)) playerArrow(g, at, p.facing, 4.3 * u, this.playerInk.get(p.playerId) ?? PARTY_INK[0]);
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
      let x = (this.size().width - row.width) / 2;
      const y = foot - (rows.length - r - 0.5) * line;
      for (const i of row.words) {
        MEANINGS[i][1](this.pen, x + 5 * u, y, 3 * u);
        this.words[i].setPosition(x + icon, y).draw();
        x += icon + this.words[i].width + gap;
      }
    });
    return rows.length * line;
  }

  /** The whole of what has been found, over everything else. close: how to put it away again. */
  drawPage(state: WorldState, name: string, close: string, u: number, playerName: (p: PlayerState) => string): void {
    const { width, height } = this.size();
    const g = this.pen;
    const m = 16 * u;
    const { found, all } = explored(state, this.d);
    g.fillStyle(0x0b0908, 0.94).fillRect(0, 0, width, height);
    this.title.setFontSize(Math.round(22 * u)).setPosition(width / 2, m).setText(name);
    this.count
      .setFontSize(Math.round(14 * u))
      .setPosition(width / 2, m + 30 * u)
      .setWrap(width - 2 * m)
      .setText(found < all ? `Rooms found: ${found} of ${all}. ${wordsFor(this.d).improves}` : `Rooms found: all ${all}. ${wordsFor(this.d).explored}`);
    this.legend
      .setFontSize(Math.round(13 * u))
      .setPosition(width / 2, height - m)
      .setWrap(width - 2 * m)
      .setText(close);
    for (const t of [this.title, this.count, this.legend]) t.draw();
    const key = this.explain(height - m - this.legend.height - 6 * u, u, width - 2 * m);

    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const { of } = this.regions;
    const take = (x: number, y: number) => {
      box.x0 = Math.min(box.x0, x - 2);
      box.y0 = Math.min(box.y0, y - 2);
      box.x1 = Math.max(box.x1, x + 3);
      box.y1 = Math.max(box.y1, y + 3);
    };
    for (let i = 0; i < of.length; i++) if (this.found.has(of[i]) || this.stubs.has(i)) take(i % this.d.width, Math.floor(i / this.d.width));
    const gate = this.gate(state);
    if (gate) take((gate.x0 + gate.x1 + 1) / 2, gate.y0);
    for (const { room } of this.sights(state)) take(...middle(room));
    if (!Number.isFinite(box.x0)) return;
    const [top, bottom] = [m + 36 * u + this.count.height, height - m - this.legend.height - key - 14 * u];
    const s = Math.min((width - 2 * m) / (box.x1 - box.x0), (bottom - top) / (box.y1 - box.y0), 9 * u);
    const ox = width / 2 - ((box.x0 + box.x1) / 2) * s;
    const oy = (top + bottom) / 2 - ((box.y0 + box.y1) / 2) * s;
    g.g.drawImage(this.drawn, ox, oy, this.d.width * s, this.d.height * s);

    const spot = (x: number, y: number) => ({ x: ox + x * s, y: oy + y * s });
    state.rooms.forEach((r, i) => {
      const t = (this.names[i] ??= this.label(11, '#efe5cf').setOrigin(0.5).setAlign('center'));
      const room = this.d.rooms[r.id];
      const at = spot(...middle(room));
      t.setVisible(r.entered)
        .setFontSize(Math.round(clamp(s * 2, 9 * u, 13 * u)))
        .setWrap(Math.max(56 * u, (room.x1 - room.x0) * s))
        .setPosition(at.x, at.y)
        .setText(room.name)
        .draw();
    });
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
    const names: { x: number; y: number; w: number }[] = [];
    const line = 18 * u;
    state.players.forEach((p, i) => {
      const at = spot(p.x, p.y);
      const ink = this.playerInk.get(p.playerId) ?? PARTY_INK[0];
      playerArrow(g, at, p.facing, 8 * u, ink);
      const words = (this.playerNames[i] ??= this.label(13, '#fff').setOrigin(0.5, 1).setAlign('center'));
      words.setColor(`#${ink.toString(16).padStart(6, '0')}`).setFontSize(Math.round(13 * u)).setText(playerName(p) || CLASSES[p.classId].name);
      const w = words.width + 4 * u;
      const x = clamp(at.x, m + w / 2, width - m - w / 2);
      let y = at.y - 10 * u;
      while (names.some(n => Math.abs(x - n.x) < (w + n.w) / 2 && Math.abs(y - n.y) < line)) y -= line;
      names.push({ x, y, w });
      words.setPosition(x, y).draw();
    });
  }
}