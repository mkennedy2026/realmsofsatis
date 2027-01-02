import { afterEach, expect, it, vi } from 'vitest';
import { characterOf } from '../src/meta/characters';
import { fresh } from '../src/meta/profile';

// The test runner is plain Node. Implement only what the shared el() helper uses.
class Element {
  attrs: Record<string, string> = {};
  children: (Element | string)[] = [];
  click?: () => void;
  constructor(readonly tag: string) {}
  setAttribute(key: string, value: string) { this.attrs[key] = value; }
  addEventListener(_key: string, act: () => void) { this.click = act; }
  append(...children: (Element | string)[]) { this.children.push(...children); }
  get text(): string { return this.children.map((c) => typeof c === 'string' ? c : c.text).join(' '); }
  all(test: (e: Element) => boolean): Element[] {
    return [...(test(this) ? [this] : []), ...this.children.flatMap((c) => typeof c === 'string' ? [] : c.all(test))];
  }
}
const asTree = (node: HTMLElement) => node as unknown as Element;
const useDom = () => vi.stubGlobal('document', { createElement: (tag: string) => new Element(tag) });
afterEach(() => vi.unstubAllGlobals());

it('shows three makes in each column and offers to buy and wear an affordable suit', async () => {
  useDom();
  const { gearPanel } = await import('../src/client/menu/gear');
  const profile = fresh();
  const hero = characterOf([], 'knight');
  const wear = vi.fn();
  const actions = { wear, mark: vi.fn() };
  const panel = () => asTree(gearPanel(hero, profile, actions));
  const columns = panel().all((e) => e.attrs.class === 'gear-column');
  expect(columns.map((e) => e.all((card) => 'data-gear' in card.attrs).length)).toEqual([3, 3, 3]);
  expect(panel().all((e) => e.tag === 'button' && e.text === '70 coins')).toHaveLength(0);
  profile.coins = 70;
  const scout = panel().all((e) => e.attrs['data-gear'] === 'scoutmail')[0];
  expect(scout.text).toContain('Rank I');
  scout.all((e) => e.tag === 'button' && e.text === '70 coins')[0].click!();
  expect(wear).toHaveBeenCalledWith('knight', { suit: 'scoutmail' }, 'suit:scoutmail');
});
it('shows the actual warlock kit, marks, powers and skills without any changing controls in a run', async () => {
  useDom();
  const { runCharacterPage } = await import('../src/client/menu/heroes');
  const { outfit } = await import('../src/sim/items');
  const { usualWorn } = await import('../src/sim/data/worn');
  const page = asTree(runCharacterPage({ classId: 'warlock', gear: outfit('warlock'),
    worn: { ...usualWorn('warlock'), raise: 'wraiths', marks: { raise: [1] } },
    boons: [], skills: [], ability: null }, () => {}));
  expect(page.text).toContain('Wraiths');
  expect(page.text).toContain('Restless');
  expect(page.text).toContain('Black Grimoire');
  expect(page.text).toContain('Gear is fixed until the run ends.');
  expect(page.text).toContain('Gifts and powers');
  expect(page.text).toContain('Skills');
  expect(page.all((e) => e.tag === 'button').map((e) => e.text)).toEqual(['Back']);
});

it('shows the run health, flask supply, XP progress, gold and acquired buffs together', async () => {
  useDom();
  const { runCharacterPage } = await import('../src/client/menu/heroes');
  const { outfit } = await import('../src/sim/items');
  const { usualWorn } = await import('../src/sim/data/worn');
  const { BOONS } = await import('../src/sim/data/boons');
  const boon = 'gravebound';
  const page = asTree(runCharacterPage({ classId: 'warlock', gear: outfit('warlock'), worn: usualWorn('warlock'), boons: [boon], skills: [], ability: null }, () => {}, {
    hp: 72, maxHp: 100, flasks: 2, flaskCap: 3, coins: 37, banked: 128, xp: { level: 4, into: 22, next: 310 },
  }));
  for (const value of ['72 / 100 HP', '2 / 3', 'Level 4', '22 / 310 XP', '37 gold', '128 gold', BOONS[boon].name]) expect(page.text).toContain(value);
});

it('offers both marks of each reached rank and previews later marks with XP remaining', async () => {
  useDom();
  const { gearPanel } = await import('../src/client/menu/gear');
  const hero = { ...characterOf([], 'mage'), mastery: { emberrobe: { use: 300, marks: [0] as [0] } } };
  const mark = vi.fn();
  const tree = asTree(gearPanel(hero, fresh(), { wear: vi.fn(), mark }));
  const at = (key: string) => tree.all((e) => e.attrs['data-key'] === key)[0];
  expect(at('mark-emberrobe-2-0').attrs['aria-pressed']).toBe('true');
  expect(at('mark-emberrobe-2-1').attrs['aria-pressed']).toBe('false');
  at('mark-emberrobe-2-1').click!();
  expect(mark).toHaveBeenCalledWith('mage', { id: 'emberrobe', rank: 2, pick: 1 });
  expect(at('mark-emberrobe-3-0')).toBeUndefined();
  const future = tree.all((e) => e.attrs['aria-label'] === 'Ember Robes: Rank III marks')[0];
  expect(future.text).toContain('600 more XP');
  expect(future.text).toContain('Tempered');
  expect(future.text).toContain('Easy');
});

it('hands hosted wear and mark choices to the host without redrawing a local guess', async () => {
  const { Hud } = await import('../src/client/hud/hud');
  const submit = Reflect.get(Hud.prototype, 'changeGear');
  const host = vi.fn();
  const menu = { say: vi.fn(), refresh: vi.fn() };
  const hud = { world: { online: { gear: host }, session: {}, started: false }, menu };
  submit.call(hud, 'hero-two', { wear: { suit: 'scoutmail' } });
  submit.call(hud, 'hero-two', { mark: { id: 'swornplate', rank: 2, pick: 0 } });
  expect(host.mock.calls).toEqual([
    [{ hero: 'hero-two', wear: { suit: 'scoutmail' } }],
    [{ hero: 'hero-two', mark: { id: 'swornplate', rank: 2, pick: 0 } }],
  ]);
  expect(menu.refresh).not.toHaveBeenCalled();
  expect(menu.say).not.toHaveBeenCalled();
});
