/** The marks cut into bells, plates, flags and stones, and into the tablet that says in what order to ring. Lines in a box from -1 to 1. */
type Point = readonly [number, number];
export interface Sign {
  name: string;
  lines: readonly (readonly Point[])[];
}

const arc = (cx: number, cy: number, r: number, from: number, to: number, n = 12): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });

export const SIGNS: readonly Sign[] = [
  { name: 'the moon', lines: [[...arc(0.1, 0, 0.9, 55, 305), ...arc(0.42, 0, 0.72, 270, 90)]] },
  { name: 'the anchor', lines: [[[0, -0.55], [0, 0.85]], [[-0.45, -0.25], [0.45, -0.25]], arc(0, 0.1, 0.75, 0, 180), arc(0, -0.75, 0.2, 0, 360)] },
  { name: 'the wave', lines: [0, 0.6].map((dy) => [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9].map((x, i): Point => [x, dy - 0.3 + (i % 2 ? -0.28 : 0.28)])) },
  { name: 'the eye', lines: [[...arc(0, 0.55, 1.05, 212, 328), ...arc(0, -0.55, 1.05, 32, 148)], arc(0, 0, 0.26, 0, 360)] },
  { name: 'the key', lines: [arc(0, -0.48, 0.38, 0, 360), [[0, -0.1], [0, 0.9]], [[0, 0.5], [0.4, 0.5]], [[0, 0.85], [0.4, 0.85]]] },
  { name: 'the crown', lines: [[[-0.75, 0.55], [-0.85, -0.55], [-0.4, 0], [0, -0.75], [0.4, 0], [0.85, -0.55], [0.75, 0.55], [-0.75, 0.55]]] },
  { name: 'the star', lines: [[0, 144, 288, 72, 216, 0].map((a): Point => [Math.sin((a * Math.PI) / 180) * 0.92, -Math.cos((a * Math.PI) / 180) * 0.92])] },
  { name: 'the tower', lines: [[[-0.55, 0.85], [-0.55, -0.8], [-0.2, -0.8], [-0.2, -0.45], [0.2, -0.45], [0.2, -0.8], [0.55, -0.8], [0.55, 0.85], [-0.55, 0.85]], [[-0.16, 0.85], [-0.16, 0.3], ...arc(0, 0.3, 0.16, 180, 360), [0.16, 0.85]]] },
  { name: 'the sword', lines: [[[0, -0.9], [0, 0.45]], [[-0.48, 0.45], [0.48, 0.45]], [[0, 0.45], [0, 0.72]], arc(0, 0.84, 0.12, 0, 360)] },
  { name: 'the hourglass', lines: [[[-0.6, -0.82], [0.6, -0.82], [-0.6, 0.82], [0.6, 0.82], [-0.6, -0.82]]] },
  { name: 'the tree', lines: [[[0, 0.9], [0, -0.85]], [[-0.55, -0.45], [0, -0.05], [0.55, -0.45]], [[-0.7, 0], [0, 0.45], [0.7, 0]]] },
  { name: 'the rings', lines: [arc(-0.32, 0, 0.52, 0, 360), arc(0.32, 0, 0.52, 0, 360)] },
];

/** The same as a picture for a page. */
export function signSvg(mark: number): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '-1.2 -1.2 2.4 2.4');
  svg.setAttribute('class', 'sign');
  svg.setAttribute('aria-hidden', 'true');
  for (const line of SIGNS[mark].lines) {
    const p = document.createElementNS(ns, 'polyline');
    p.setAttribute('points', line.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' '));
    svg.append(p);
  }
  return svg;
}
