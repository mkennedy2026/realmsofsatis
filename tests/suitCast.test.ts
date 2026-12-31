import { BufferGeometry, Texture } from 'three';
import { beforeEach, expect, it, vi } from 'vitest';
import { loadCast, suitPack, present } from '../src/client/world/cast';
import { model, skin, type Model } from '../src/client/world/load';
import { WorldView } from '../src/client/world/view';

vi.mock(import('../src/client/world/load'), async original => ({ ...(await original()), model: vi.fn(), skin: vi.fn() }));
const pack = (hideHair = false): Model<unknown> => {
  const body = new BufferGeometry();
  const low = new BufferGeometry();
  return { parts: {}, meta: { bones: [], hideHair, cloth: [] }, geometry: name => name === 'body' ? body : low };
};
const env = new Texture();
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(model).mockImplementation(async name => {
    if (name.endsWith('_head')) throw new Error('No head fixture');
    return pack();
  });
  vi.mocked(skin).mockResolvedValue({ map: env, normalMap: env, detail: env });
});

it('uses class packs for usual suits, and keys alternate suits by class', () => {
  expect(suitPack('knight', 'swornplate')).toBe('knight');
  expect(suitPack('knight', 'scoutmail')).toBe('knight_scoutmail');
  expect(suitPack('paladin', 'scoutmail')).toBe('paladin');
});

it('uses the requested suit body and hood flag without loading the ordinary body', async () => {
  const hood = pack(true);
  vi.mocked(model).mockImplementation(async name => {
    if (name.endsWith('_head')) throw new Error('No head fixture');
    return name === 'warlock_ironcowl' ? hood : pack();
  });
  const c = await loadCast('warlock', env, 'ironcowl');
  expect(c.body).toBe(hood.geometry('body'));
  expect(c.hideHair).toBe(true);
  expect(model).not.toHaveBeenCalledWith('warlock');
});

it('uses the ordinary body if any requested suit atlas is unavailable', async () => {
  const ordinary = pack();
  vi.mocked(model).mockImplementation(async name => name === 'knight' ? ordinary : pack());
  vi.mocked(skin).mockImplementation(async name => {
    if (name === 'knight_bastionplate') throw new Error('Missing atlas');
    return { map: env, normalMap: env, detail: env };
  });
  const c = await loadCast('knight', env, 'bastionplate');
  expect(c.body).toBe(ordinary.geometry('body'));
  expect(c.hideHair).toBe(false);
});

it('loads only the suits the party wears, even for multiple players of the same class', async () => {
  const light = pack();
  const heavy = pack();
  vi.mocked(model).mockImplementation(async name => {
    if (name.endsWith('_head')) throw new Error('No head fixture');
    if (name === 'paladin_pilgrimmail') return light;
    if (name === 'paladin_reliquaryplate') return heavy;
    throw new Error(`Unexpected model: ${name}`);
  });
  const view: WorldView = Object.assign(Object.create(WorldView.prototype), { stage: { env } });
  const pilgrim = { classId: 'paladin', worn: { suit: 'pilgrimmail', marks: {} } } as const;
  const reliquary = { classId: 'paladin', worn: { suit: 'reliquaryplate', marks: {} } } as const;
  await view.fetchHeroes([pilgrim, reliquary, pilgrim]);
  expect(present('paladin', 'pilgrimmail')?.body).toBe(light.geometry('body'));
  expect(present('paladin', 'reliquaryplate')?.body).toBe(heavy.geometry('body'));
  expect(vi.mocked(model).mock.calls.map(([name]) => name).filter(name => !name.endsWith('_head')).sort())
    .toEqual(['paladin_pilgrimmail', 'paladin_reliquaryplate']);
});
