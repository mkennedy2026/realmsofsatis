import { afterEach, expect, test, vi } from 'vitest';
import { codeOf, inviteAddress } from '../desktop/address';
import { escapeRouter } from '../desktop/escape';
import { MouseLook } from '../src/client/camera/mouseLook';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('Esc is claimed only while the focused window holds the mouse, and goes to the game once', () => {
  let press: (() => void) | null = null;
  const send = vi.fn();
  const router = escapeRouter({ claim: (p) => ((press = p), true), release: () => (press = null), send });
  router.focus(true);
  expect(press).toBeNull(); // menus and text boxes have their own Esc
  router.held(true);
  press!();
  expect(send).toHaveBeenCalledTimes(1);
  router.held(false);
  expect(press).toBeNull();
  router.held(true);
  router.focus(false); // alt-tab
  expect(press).toBeNull();
});

test('in the app the mouse is asked for through the main process, and a refusal is tried once more', async () => {
  vi.useFakeTimers();
  class Node extends EventTarget {
    hidden = false;
    textContent = '';
    style = {};
    classList = { add() {} };
    append() {}
    setAttribute() {}
  }
  const doc = Object.assign(new EventTarget(), { createElement: () => new Node(), createTextNode: () => new Node(), pointerLockElement: null as unknown, hasFocus: () => true, exitPointerLock: vi.fn() });
  const canvas = Object.assign(new Node(), { parentElement: new Node(), requestPointerLock: vi.fn(() => Promise.reject(new Error('cooldown'))) });
  const app = { giveMouse: vi.fn(() => void doc.dispatchEvent(new Event('satis-capture'))), mouseHeld: vi.fn() };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { satisDesktop: app }));
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  const look = new MouseLook(canvas as unknown as HTMLCanvasElement, () => {}, () => {});
  look.sync(true);
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1300);
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(5000);
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
  canvas.requestPointerLock.mockImplementation(() => Promise.resolve() as Promise<never>);
  look.capture();
  doc.pointerLockElement = canvas;
  doc.dispatchEvent(new Event('pointerlockchange'));
  expect(app.mouseHeld).toHaveBeenLastCalledWith(true);
});

test('an invite is a tunnel code, its link, or an address on the local network', () => {
  const full = 'https://bold-iron-keep-rat.trycloudflare.com/';
  expect(inviteAddress(' Bold-Iron-Keep-Rat ')).toBe(full);
  expect(inviteAddress(`join me: ${full}?host=abc`)).toBe(full);
  expect(codeOf(full)).toBe('bold-iron-keep-rat');
  expect(inviteAddress('192.168.1.20')).toBe('http://192.168.1.20:8080/');
  expect(inviteAddress('http://10.0.0.5:9000/')).toBe('http://10.0.0.5:9000/');
});

test('nothing else is loaded', () => {
  for (const bad of [
    '', 'hello', 'https://example.com/', 'http://bold-iron.trycloudflare.com/', 'https://bold-iron.trycloudflare.com.evil.com/',
    'https://bold-iron.trycloudflare.com@evil.com/', '8.8.8.8', 'http://172.32.0.1/', 'file:///c:/x', 'javascript:alert(1)', '192.168.1.1@evil.com',
  ]) expect(inviteAddress(bad), bad).toBeNull();
});
