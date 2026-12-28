/**
 * What the heads-up display is drawn with: shapes and words on a plain canvas laid over the world, all of it
 * afresh every frame. Sizes are in the canvas's own pixels.
 */

export type Point = { x: number; y: number };

const css = (color: number, alpha: number): string => `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${alpha})`;

export class Pen {
  constructor(readonly g: CanvasRenderingContext2D) {}

  fillStyle(color: number, alpha = 1): this {
    this.g.fillStyle = css(color, alpha);
    return this;
  }
  lineStyle(width: number, color: number, alpha = 1): this {
    this.g.lineWidth = width;
    this.g.strokeStyle = css(color, alpha);
    return this;
  }
  fillRect(x: number, y: number, w: number, h: number): this {
    this.g.fillRect(x, y, w, h);
    return this;
  }
  strokeRect(x: number, y: number, w: number, h: number): this {
    this.g.strokeRect(x, y, w, h);
    return this;
  }
  private round(x: number, y: number, r: number): void {
    this.g.beginPath();
    this.g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  }
  fillCircle(x: number, y: number, r: number): this {
    this.round(x, y, r);
    this.g.fill();
    return this;
  }
  strokeCircle(x: number, y: number, r: number): this {
    this.round(x, y, r);
    this.g.stroke();
    return this;
  }
  /** Part of a ring, clockwise from the top. share: how much of it, 0..1. */
  strokeShare(x: number, y: number, r: number, share: number): this {
    this.g.beginPath();
    this.g.arc(x, y, Math.max(0, r), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share);
    this.g.stroke();
    return this;
  }
  private path(points: readonly Point[], close: boolean): void {
    this.g.beginPath();
    points.forEach((p, i) => (i ? this.g.lineTo(p.x, p.y) : this.g.moveTo(p.x, p.y)));
    if (close) this.g.closePath();
  }
  fillPoints(points: readonly Point[]): this {
    this.path(points, true);
    this.g.fill();
    return this;
  }
  strokePoints(points: readonly Point[], close = false): this {
    this.path(points, close);
    this.g.stroke();
    return this;
  }
  fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number): this {
    return this.fillPoints([{ x: x0, y: y0 }, { x: x1, y: y1 }, { x: x2, y: y2 }]);
  }
  lineBetween(x0: number, y0: number, x1: number, y1: number): this {
    return this.strokePoints([{ x: x0, y: y0 }, { x: x1, y: y1 }]);
  }
  /** A slice of a pie, filled. */
  fillSlice(x: number, y: number, r: number, from: number, to: number): this {
    this.g.beginPath();
    this.g.moveTo(x, y);
    this.g.arc(x, y, r, from, to);
    this.g.closePath();
    this.g.fill();
    return this;
  }
}

/** Some words, kept between frames and written again in each. */
export class Words {
  text = '';
  size: number;
  color: string;
  x = 0;
  y = 0;
  alpha = 1;
  visible = true;
  private ox = 0;
  private oy = 0;
  private wrap = 0;
  private align: CanvasTextAlign = 'left';
  private italic = false;
  private lines: string[] = [];
  private measured = '';
  private wide = 0;

  constructor(
    private readonly g: CanvasRenderingContext2D,
    size: number,
    color: string,
    private readonly font: string,
    private readonly weight = 600,
  ) {
    this.size = size;
    this.color = color;
  }

  setText(text: string): this {
    this.text = text;
    return this;
  }
  setPosition(x: number, y: number): this {
    this.x = x;
    this.y = y;
    return this;
  }
  /** Which point of the block of words sits at its place: 0..1 across and down. */
  setOrigin(x: number, y = x): this {
    this.ox = x;
    this.oy = y;
    return this;
  }
  setFontSize(size: number): this {
    this.size = size;
    return this;
  }
  setColor(color: string): this {
    this.color = color;
    return this;
  }
  setAlpha(alpha: number): this {
    this.alpha = alpha;
    return this;
  }
  setVisible(visible: boolean): this {
    this.visible = visible;
    return this;
  }
  setWrap(width: number): this {
    this.wrap = width;
    return this;
  }
  setAlign(align: CanvasTextAlign): this {
    this.align = align;
    return this;
  }
  setItalic(): this {
    this.italic = true;
    return this;
  }

  private face(): string {
    return `${this.italic ? 'italic ' : ''}${this.weight} ${this.size}px ${this.font}`;
  }

  /** Breaks the words into lines, only when something about them has changed. */
  private layout(): void {
    const face = this.face();
    const key = `${face}|${this.wrap}|${this.text}`;
    if (key === this.measured) return;
    this.measured = key;
    this.g.font = face;
    this.lines = [];
    for (const part of this.text.split('\n')) {
      let line = '';
      for (const word of this.wrap > 0 ? part.split(' ') : [part]) {
        const next = line ? `${line} ${word}` : word;
        if (line && this.wrap > 0 && this.g.measureText(next).width > this.wrap) {
          this.lines.push(line);
          line = word;
        } else line = next;
      }
      this.lines.push(line);
    }
    this.wide = Math.max(0, ...this.lines.map((l) => this.g.measureText(l).width));
  }

  get width(): number {
    this.layout();
    return this.wide;
  }
  get height(): number {
    this.layout();
    return this.text ? this.lines.length * this.size * 1.3 : 0;
  }
  get bottom(): number {
    return this.y + this.height * (1 - this.oy);
  }

  draw(): void {
    if (!this.visible || this.alpha <= 0.01 || !this.text) return;
    this.layout();
    const { g } = this;
    const left = this.x - this.wide * this.ox;
    const top = this.y - this.height * this.oy;
    g.save();
    g.globalAlpha = Math.min(1, this.alpha);
    g.font = this.face();
    g.fillStyle = this.color;
    g.textBaseline = 'middle';
    g.textAlign = this.align;
    g.shadowColor = '#000';
    g.shadowBlur = 4;
    g.shadowOffsetY = 2;
    const x = this.align === 'center' ? left + this.wide / 2 : left;
    this.lines.forEach((line, i) => g.fillText(line, x, top + (i + 0.5) * this.size * 1.3));
    g.restore();
  }
}
