import { afterEach, expect, it, vi } from 'vitest';
import { MouseLook } from '../src/client/camera/mouseLook';

class NodeStub extends EventTarget {
  children: Array<NodeStub | string> = [];
  hidden = false;
  style: Record<string, string> = {};
  append(...children: Array<NodeStub | string>) { this.children.push(...children); }
  setAttribute(k: string) { if (k === 'hidden') this.hidden = true; }
}

afterEach(() => vi.unstubAllGlobals());

function fixture() {
  const onFallback = vi.fn();
  const onLost = vi.fn();
  const doc = Object.assign(new EventTarget(), { pointerLockElement: null, createElement: () => new NodeStub() });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', new EventTarget());
  const canvas = Object.assign(new NodeStub(), { parentElement: new NodeStub(), requestPointerLock: vi.fn().mockRejectedValue(new Error('Denied')) });
  return { onFallback, onLost, canvas };
}

it('shows a capture prompt after a failed recapture and offers overhead if the explicit retry is blocked', async () => {
  const { onFallback, onLost, canvas } = fixture();
  const look = new MouseLook(canvas as unknown as HTMLCanvasElement, onLost, onFallback);
  look.sync(true);
  look.capture();
  await Promise.resolve();
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);
  expect(onFallback).not.toHaveBeenCalled();
  const [prompt] = canvas.parentElement.children as NodeStub[];
  expect(prompt.hidden).toBe(false);
  const captureButton = prompt.children[2] as NodeStub;
  captureButton.dispatchEvent(new Event('click'));
  await Promise.resolve();
  expect(onFallback).toHaveBeenCalledTimes(1);
});

it('keeps the capture prompt out of menus and cutscenes, and keeps an existing lock through the intro', () => {
  const doc = Object.assign(new EventTarget(), {
    pointerLockElement: null as NodeStub | null,
    createElement: () => new NodeStub(),
    exitPointerLock: vi.fn(() => {
      doc.pointerLockElement = null;
      doc.dispatchEvent(new Event('pointerlockchange'));
    }),
  });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', { getItem: () => null });
  const canvas = Object.assign(new NodeStub(), {
    parentElement: new NodeStub(),
    requestPointerLock() {
      doc.pointerLockElement = canvas;
      doc.dispatchEvent(new Event('pointerlockchange'));
    },
  });
  const pause = vi.fn();
  const look = new MouseLook(canvas as unknown as HTMLCanvasElement, pause, vi.fn());
  const [prompt] = canvas.parentElement.children as NodeStub[];
  const button = prompt.children[2] as NodeStub;
  expect(prompt.hidden).toBe(true);
  look.sync(true);
  expect(prompt.hidden).toBe(false);
  look.sync(false); // Power-pick menu.
  expect(prompt.hidden).toBe(true);
  look.sync(true);
  button.dispatchEvent(new Event('click'));
  expect(look.locked).toBe(true);
  expect(prompt.hidden).toBe(true);
  look.sync(true, true);
  expect(look.locked).toBe(true);
  expect(doc.exitPointerLock).not.toHaveBeenCalled();
  const before = look.view;
  const move = () => doc.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: 25, movementY: 10 }));
  move();
  expect(look.view).toEqual(before);
  look.sync(true);
  move();
  expect(look.view).not.toEqual(before);
  doc.exitPointerLock();
  expect(pause).toHaveBeenCalledTimes(1);
  expect(prompt.hidden).toBe(false);
});

it('keeps the shoulder view when the browser refuses a re-lock just after Esc', async () => {
  const { onFallback, canvas } = fixture();
  const doc = document as unknown as EventTarget & { pointerLockElement: unknown };
  const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000);
  const look = new MouseLook(canvas as unknown as HTMLCanvasElement, vi.fn(), onFallback);
  look.sync(true);
  doc.pointerLockElement = canvas;
  doc.dispatchEvent(new Event('pointerlockchange'));
  doc.pointerLockElement = null;
  doc.dispatchEvent(new Event('pointerlockchange'));
  look.capture(true);
  await Promise.resolve();
  expect(onFallback).not.toHaveBeenCalled();
  clock.mockReturnValue(12_000);
  look.capture(true);
  await Promise.resolve();
  expect(onFallback).toHaveBeenCalledTimes(1);
  clock.mockRestore();
});
