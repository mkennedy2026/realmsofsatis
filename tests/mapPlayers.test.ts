import { expect, it, vi } from 'vitest';
import { Chart } from '../src/client/hud/chart';
import { Pen, Words } from '../src/client/hud/pen';
import { arena } from './arena';

it('shows larger, named party arrows on the page, with the same colours and facing on the corner map', () => {
  const { d, sim, me } = arena();
  const ally = sim.addPlayer('p2');
  Object.assign(ally, { x: me.x + 5, y: me.y, facing: Math.PI / 2 });
  me.facing = 0;
  const labels: { text: string; x: number; y: number }[] = [];
  const arrows: { color: string; points: { x: number; y: number }[] }[] = [];
  let path: { x: number; y: number }[] = [];
  const point = (x: number, y: number) => { path.push({ x, y }); };
  const canvas = {
    fillStyle: '', measureText: (text: string) => ({ width: text.length * 7 }),
    fillText: (text: string, x: number, y: number) => labels.push({ text, x, y }),
    moveTo: point, lineTo: point, beginPath: () => { path = []; },
    fill(this: { fillStyle: string }) { if (path.length === 4) arrows.push({ color: this.fillStyle, points: path }); },
    closePath() {}, drawImage() {}, clearRect() {}, fillRect() {}, strokeRect() {}, arc() {}, stroke() {}, save() {}, restore() {},
  } as unknown as CanvasRenderingContext2D;
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => canvas }) });
  let chart: Chart;
  try {
    chart = new Chart(new Pen(canvas), () => ({ width: 800, height: 650 }), (size, color) => new Words(canvas, size, color, 'serif'));
  } finally {
    vi.unstubAllGlobals();
  }
  chart.begin(d);
  chart.look(sim.state);
  chart.drawCorner(sim.state, me, 800, 0, 1, true);
  const corner = arrows.splice(0);
  expect(corner).toHaveLength(2);
  expect(corner[0].color).not.toBe(corner[1].color);
  expect(labels).toHaveLength(0);
  chart.drawPage(sim.state, 'Test map', 'Close', 1, p => p === me ? 'First hero' : 'Second hero');
  expect(arrows.map(a => a.color)).toEqual(corner.map(a => a.color));
  for (const [i, name] of ['First hero', 'Second hero'].entries()) {
    const axis = i === 0 ? 'x' : 'y';
    const extent = (points: typeof path) => points[0][axis] - Math.min(...points.slice(1).map(p => p[axis]));
    expect(extent(corner[i].points)).toBeGreaterThan(0);
    expect(extent(arrows[i].points)).toBeGreaterThan(extent(corner[i].points));
    expect(labels.find(label => label.text === name)!.y).toBeLessThan(Math.min(...arrows[i].points.map(p => p.y)));
  }
});
