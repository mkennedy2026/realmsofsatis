/** The marks cut into the bells, and into the tablet that says in what order to ring them. Lines in a box from -1 to 1. */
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
