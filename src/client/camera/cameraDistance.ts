import { el } from '../menu/el';
import { FAR_FOLLOW, followDistance, NEAR_FOLLOW } from './shoulder';
import './cameraDistance.css';

const DISTANCE_KEY = 'satis-camera-follow';
const LOOK_KEY = 'satis-look-sensitivity';

function stored(key: string): number | null {
  try {
    const text = localStorage.getItem(key);
    const value = Number(text);
    if (text !== null && Number.isFinite(value)) return value;
  } catch { /* optional storage */ }
  return null;
}

function store(key: string, value: number): void {
  try { localStorage.setItem(key, String(value)); } catch { /* optional storage */ }
}

export function savedCameraDistance(): number {
  const value = stored(DISTANCE_KEY);
  if (value !== null) return Math.max(0, Math.min(1, value));
  return (3.5 - NEAR_FOLLOW) / (FAR_FOLLOW - NEAR_FOLLOW);
}

/** How fast the mouse turns the view, as a multiple of the usual. */
export function savedLookSensitivity(): number {
  return Math.max(0.2, Math.min(3, stored(LOOK_KEY) ?? 1));
}

export function lookSensitivityControl(id: string, value: number, onChange: (value: number) => void): HTMLElement {
  const input = el('input', { type: 'range', min: '20', max: '300', step: '5', value: String(Math.round(value * 100)), id, 'data-key': 'Look sensitivity' });
  const readout = el('output', { for: id });
  const refresh = (v: number) => { readout.value = `${v.toFixed(2)}×`; };
  refresh(value);
  input.addEventListener('input', () => {
    const v = Number(input.value) / 100;
    refresh(v);
    onChange(v);
    store(LOOK_KEY, v);
  });
  return el('div', { class: 'satis-camera-distance' },
    el('div', { class: 'distance-label' }, el('label', { for: id }, 'Look sensitivity'), readout),
    input, el('div', { class: 'distance-scale' }, el('span', {}, 'Slower'), el('span', {}, 'Faster')));
}

export function cameraDistanceControl(id: string, distance: number, onChange: (distance: number) => void): HTMLElement {
  const input = el('input', { type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(distance * 100)), id, 'data-key': 'Camera distance' });
  const readout = el('output', { for: id });
  const refresh = (value: number) => { readout.value = `${followDistance(value).toFixed(1)} m`; };
  refresh(distance);
  input.addEventListener('input', () => {
    const value = Number(input.value) / 100;
    refresh(value);
    onChange(value);
    store(DISTANCE_KEY, value);
  });
  return el('div', { class: 'satis-camera-distance' },
    el('div', { class: 'distance-label' }, el('label', { for: id }, 'Camera distance'), readout),
    input, el('div', { class: 'distance-scale' }, el('span', {}, 'Closer'), el('span', {}, 'Farther')));
}
