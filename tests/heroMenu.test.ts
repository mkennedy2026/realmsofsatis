import { afterEach, expect, it, vi } from 'vitest';
import type { Look } from '../src/meta/characters';
import type { ClassId } from '../src/sim/types';

const render = vi.hoisted(() => vi.fn<(classId: ClassId, look: Look) => Promise<string>>());
const stand = vi.hoisted(() => vi.fn());
vi.mock('../src/client/world/heroPortrait', () => ({ heroPortrait: render, showStandingHero: stand }));

// This suite uses the real menu builders; only the Node DOM and WebGL renderer are substituted.
class Element {
  attrs: Record<string, string> = {};
  children: (Element | string)[] = [];
  listeners = new Map<string, (e: { key?: string }) => void>();
  value = '';
  constructor(readonly tag: string) {}
  setAttribute(key: string, value: string) { this.attrs[key] = value; }
  removeAttribute(key: string) { delete this.attrs[key]; }
  addEventListener(key: string, act: (e: { key?: string }) => void) { this.listeners.set(key, act); }
  append(...children: (Element | string)[]) { this.children.push(...children); }
  all(test: (e: Element) => boolean): Element[] {
    return [...(test(this) ? [this] : []), ...this.children.flatMap((c) => typeof c === 'string' ? [] : c.all(test))];
  }
  one(attr: string, value: string): Element { return this.all((e) => e.attrs[attr] === value)[0]; }
  click() { this.listeners.get('click')?.({}); }
}

const tree = (node: HTMLElement) => node as unknown as Element;
const useDom = () => vi.stubGlobal('document', { createElement: (tag: string) => new Element(tag) });
const actions = () => ({ redraw: vi.fn(), make: vi.fn(), back: vi.fn() });
const settle = () => new Promise<void>((done) => setTimeout(done, 0));
const classic: Look = { face: 0, hair: 4, beard: 4, skin: 1, hairColour: 2, cloth: 0 };
const firstBust = 'data:image/png;base64,YQ==';
const nextBust = 'data:image/png;base64,Yg==';
const staleBust = 'data:image/png;base64,Yw==';

afterEach(() => { vi.unstubAllGlobals(); render.mockReset(); stand.mockReset(); });

it('passes the full chosen look and hover kit to the live stand without changing what is worn', async () => {
  useDom();
  const { heroStand, syncHeroStand } = await import('../src/client/menu/stand');
  const worn = { suit: 'swornplate', weapon: 'shortsword', offhand: 'heater' } as const;
  const look = { ...classic, hairColour: 4 };
  const preview = heroStand('knight', worn, look);
  syncHeroStand(preview.node);
  const stage = tree(preview.node).one('class', 'figure');
  expect(stand).toHaveBeenLastCalledWith(stage, { classId: 'knight', look, ...worn });
  preview.show({ suit: 'scoutmail' });
  expect(stand).toHaveBeenLastCalledWith(stage, { classId: 'knight', look, ...worn, suit: 'scoutmail' });
  expect(stage.one('src', 'wardrobe/knight-scoutmail-shortsword-heater.webp')).toBeDefined();
  preview.show();
  expect(stand).toHaveBeenLastCalledWith(stage, { classId: 'knight', look, ...worn });
  syncHeroStand(null);
  expect(stand).toHaveBeenLastCalledWith(null);
});

it('submits the focused creator name with Enter without leaking the key to the game', async () => {
  const { Menu } = await import('../src/client/menu/menu');
  const make = vi.fn();
  const menu = { screen: 'title', page: 'creator', root: { classList: { contains: () => false } }, on: { touched: vi.fn() }, make };
  const key = Reflect.get(Menu.prototype, 'key');
  const event = { code: 'Enter', key: 'Enter', target: { tagName: 'INPUT', type: 'text' }, preventDefault: vi.fn(), stopPropagation: vi.fn() };
  key.call(menu, event);
  expect(make).toHaveBeenCalledTimes(1);
  expect(event.preventDefault).toHaveBeenCalledOnce();
  expect(event.stopPropagation).toHaveBeenCalledOnce();
  key.call(menu, { ...event, repeat: true });
  key.call(menu, { ...event, isComposing: true });
  expect(make).toHaveBeenCalledTimes(1);
});

it('starts a new Knight with the approved original look', async () => {
  const { freshDraft } = await import('../src/client/menu/heroes');
  expect(freshDraft()).toEqual({ name: '', classId: 'knight', look: classic });
});

it('updates the same preview and selected radio when a look control is activated', async () => {
  useDom();
  render.mockResolvedValue(firstBust);
  const { creatorPage, freshDraft } = await import('../src/client/menu/heroes');
  const draft = freshDraft();
  const on = actions();
  const page = tree(creatorPage(draft, '', on));
  const preview = page.one('aria-label', 'Hero preview');
  expect(preview).toBeDefined();
  await settle();
  expect(preview.one('src', firstBust)).toBeDefined();

  render.mockResolvedValue(nextBust);
  page.one('data-key', 'cloth-2').click();
  expect(draft.look.cloth).toBe(2);
  expect(on.redraw).not.toHaveBeenCalled();
  expect(page.one('data-key', 'cloth-0').attrs['aria-checked']).toBe('false');
  expect(page.one('data-key', 'cloth-2').attrs['aria-checked']).toBe('true');
  expect(preview.one('src', firstBust)).toBeDefined();
  await settle();
  expect(preview.one('src', nextBust)).toBeDefined();
  expect(render).toHaveBeenLastCalledWith('knight', { ...classic, cloth: 2 });
});

it('does not show a stale render when a slower look change finishes last', async () => {
  useDom();
  render.mockResolvedValue(firstBust);
  const { creatorPage, freshDraft } = await import('../src/client/menu/heroes');
  const page = tree(creatorPage(freshDraft(), '', actions()));
  await settle();

  let finishStale!: (image: string) => void;
  render.mockReturnValue(new Promise((resolve) => { finishStale = resolve; }));
  page.one('data-key', 'hair-1').click();
  await settle();
  render.mockResolvedValue(nextBust);
  page.one('data-key', 'hair-2').click();
  await settle();
  finishStale(staleBust);
  await settle();

  const preview = page.one('aria-label', 'Hero preview');
  expect(preview.one('src', nextBust)).toBeDefined();
  expect(preview.one('src', staleBust)).toBeUndefined();
});

it('keeps playable class artwork when the live renderer fails', async () => {
  useDom();
  render.mockRejectedValue(new Error('No WebGL context'));
  const { creatorPage, freshDraft } = await import('../src/client/menu/heroes');
  const draft = freshDraft();
  const page = tree(creatorPage(draft, '', actions()));
  await settle();
  const preview = page.one('aria-label', 'Hero preview');
  expect(preview.one('class', 'face').attrs['data-portrait']).toBe('fallback');
  page.one('data-key', 'face-1').click();
  expect(draft.look.face).toBe(1);
  await settle();
  expect(preview.one('class', 'face').attrs['data-portrait']).toBe('fallback');
});

it('renders saved looks for distinct same-class slots, the hero sheet, and the run sheet', async () => {
  useDom();
  render.mockImplementation(async (_, look) => look.face === 1 ? firstBust : nextBust);
  const { creatorPage, freshDraft, heroSlots, appearancePage, runCharacterPage } = await import('../src/client/menu/heroes');
  const { progress } = await import('../src/client/progress');
  const { outfit } = await import('../src/sim/items');
  const { usualWorn } = await import('../src/sim/data/worn');
  const first = { classId: 'knight' as const, xp: 0, learned: [], ability: null, id: 'hone', look: { ...classic, face: 1 } };
  const second = { ...first, id: 'htwo', look: { ...classic, face: 2 } };
  const saved = progress.characters;
  try {
    progress.characters = [first, second];
    const slots = tree(heroSlots(second, vi.fn(), vi.fn()));
    const sheet = tree(appearancePage(second, '', false, { restyle: vi.fn(), retire: vi.fn() }));
    const inRun = tree(runCharacterPage({ classId: 'knight', gear: outfit('knight'), worn: usualWorn('knight'), boons: [], skills: [], ability: null, look: first.look }, vi.fn()));
    await settle();
    expect(slots.one('data-key', 'hero-hone').one('src', firstBust)).toBeDefined();
    expect(slots.one('data-key', 'hero-htwo').one('src', nextBust)).toBeDefined();
    expect(sheet.one('data-key', 'face-2').attrs['aria-checked']).toBe('true');
    expect(inRun.one('src', firstBust)).toBeDefined();
    // Other classes remain available; their static card art still uses the legacy sprite sheet.
    const creator = tree(creatorPage(freshDraft(), '', actions()));
    expect(creator.one('data-key', 'make-warlock').one('class', 'face')).toBeDefined();
  } finally {
    progress.characters = saved;
  }
});

it('uses the latest authoritative look for the party portrait without requesting it every frame', async () => {
  const { PartyView } = await import('../src/client/hud/party');
  const { outfit } = await import('../src/sim/items');
  class Picture { src = ''; complete = true; naturalWidth = 1000; naturalHeight = 1652; }
  vi.stubGlobal('Image', Picture);
  vi.stubGlobal('document', { baseURI: 'http://localhost/' });
  render.mockImplementation(async (_, look) => look.face === 1 ? firstBust : nextBust);
  const drawImage = vi.fn();
  const panel = new PartyView({ drawImage } as unknown as CanvasRenderingContext2D, {} as never, {} as never, 'serif');
  const draw = Reflect.get(panel, 'face').bind(panel);
  const player = { id: 42, classId: 'knight', gear: outfit('knight'), look: { ...classic, face: 1 } };
  draw(player, 0, 0, 40, 50);
  await settle();
  drawImage.mockClear();
  draw({ ...player, look: { ...player.look } }, 0, 0, 40, 50);
  expect(drawImage.mock.calls.map(([img]) => img.src)).toEqual([firstBust]);
  expect(render).toHaveBeenCalledTimes(1);

  draw({ ...player, look: { ...classic, face: 2 } }, 0, 0, 40, 50);
  await settle();
  drawImage.mockClear();
  draw({ ...player, look: { ...classic, face: 2 } }, 0, 0, 40, 50);
  expect(drawImage.mock.calls.map(([img]) => img.src)).toEqual([nextBust]);
  expect(render).toHaveBeenCalledTimes(2);
});

it('restyles a hero without changing their class, and keeps the old name over a blank one', async () => {
  const { restyle } = await import('../src/meta/characters');
  const all = [{ classId: 'mage' as const, id: 'h1', name: 'Ann', xp: 5, learned: [], ability: null }];
  expect(restyle(all, 'h1', { name: '  ', look: { ...classic, face: 3, hair: 99 } })).toBe(true);
  expect(all[0]).toMatchObject({ classId: 'mage', name: 'Ann', xp: 5, look: { face: 3, hair: 4 } });
  expect(restyle(all, 'nobody', { name: 'Bo' })).toBe(false);
});
