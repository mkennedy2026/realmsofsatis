import { expect, it, vi } from 'vitest';
import { readSettings, saveSettings, settings } from '../src/client/settings';
import { hudCorners, bossBarLayout } from '../src/client/hud/layout';

it('defaults to 125%, accepts saved endpoints, and ignores bad saves', () => {
  expect(readSettings({}).hudSize).toBe(1.25);
  for (const hudSize of [0.8, 1.25, 1.75]) expect(readSettings(JSON.parse(JSON.stringify({ hudSize }))).hudSize).toBe(hudSize);
  for (const hudSize of [0, -1, 5, NaN, '1.5']) expect(readSettings({ hudSize }).hudSize).toBe(1.25);
});

it('saves the live HUD size in the normal settings record', () => {
  const setItem = vi.fn();
  vi.stubGlobal('localStorage', { setItem });
  const previous = settings.hudSize;
  try {
    settings.hudSize = 1.6;
    saveSettings();
    expect(setItem.mock.calls[0][0]).toBe('realms-of-satis');
    expect(readSettings(JSON.parse(setItem.mock.calls[0][1])).hudSize).toBe(1.6);
  } finally {
    settings.hudSize = previous;
    vi.unstubAllGlobals();
  }
});

it.each([[1280, 800], [640, 300], [320, 560]])('keeps the top-left meters, boss and map apart at %s x %s', (w, h) => {
  const baseline = hudCorners(w, h, 1, 0.8, 215);
  const large = hudCorners(w, h, 1, 1.75, 215);
  expect(large.unit).toBeGreaterThanOrEqual(baseline.unit);
  if (w > 1000) expect(large.unit).toBe(1.75);
  const mapLeft = w - 14 - large.mapMaxWidth - 4;
  expect(large.leftEdge).toBeLessThan(mapLeft);
  const foot = large.unit * 215;
  const mapFoot = Math.min(190, h - 67);
  for (const touch of [false, true]) {
    const boss = bossBarLayout(w, h, 1, touch, large.leftEdge, mapLeft, foot, mapFoot);
    if (boss.y < Math.max(foot, mapFoot) + 22) {
      expect(boss.x - 3).toBeGreaterThanOrEqual(large.leftEdge);
      expect(boss.x + boss.w + 3).toBeLessThanOrEqual(mapLeft);
    }
    expect(boss.y + 16).toBeLessThan(h);
  }
});