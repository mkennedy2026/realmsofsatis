/**
 * Where coins from past runs are spent: heroes, arms, powers and comforts, and the code
 * that carries all of it elsewhere. The same pages open from the title screen and from the
 * trades in the camp outside the dungeon.
 */
import { BOONS, BOON_IDS, FAMILIES, GIFT_IDS, POWER_IDS, boonNote, type BoonId, type Family, type PowerId } from '../../sim/data/boons';
import { CLASSES } from '../../sim/data/classes';
import { pointsAt } from '../../sim/build';
import { SKILLS, SKILL_TIERS, skillNote } from '../../sim/data/skills';
import { PERKS, PERK_IDS } from '../../sim/data/perks';
import { standing, type Standing } from '../../sim/data/xp';
import { characterOf, heldBy, nameOf, wornOf, type Character, type Training } from '../../meta/characters';
import { HERO_PRICE, POWERS_FOR_SALE, ROLL, has, kindOf as unlockKind, priceOf, refusal, toCode, unlockName, wants, type Profile, type Unlock } from '../../meta/profile';
import type { ClassId } from '../../sim/types';
import type { Look } from '../../meta/characters';
import { familiesOf } from '../config';
import { activeHero, keeping, progress, who } from '../progress';
import { settings } from '../settings';
import { portrait } from './portrait';
import { gearPanel, type GearActions } from './gear';
import { dressOf, heroStand, icon } from './stand';
import { campTree } from './campTree';
import { appearancePage, heroSlots } from './heroes';
import { comparePanel, type Piece } from './compare';
import { el } from './el';

export const TABS = ['class', 'skill', 'arm', 'look', 'power', 'perk', 'save'] as const;
export type Tab = (typeof TABS)[number];
const TAB_NAMES: Record<Tab, string> = { class: 'Heroes', skill: 'Skills', arm: 'Armory', look: 'Appearance', power: 'Powers', perk: 'Comforts', save: 'Save code' };

export const coins = (n: number): string => `${n.toLocaleString('en')} ${n === 1 ? 'coin' : 'coins'}`;

export interface CampActions extends GearActions {
  /** Turn to another page. */
  tab(tab: Tab): void;
  /** Look at something that is still locked. */
  eye(what: Unlock | null): void;
  buy(what: Unlock): void;
  /** Go down as this hero. */
  pick(hero: Character): void;
  /** Begin on a new one. */
  make(): void;
  /** Learn something, put it on the button, or forget it all. line: what to say of it. */
  train(order: Training, line: string): void;
  copy(from: HTMLTextAreaElement): void;
  /** Change how a hero looks or what they are called. */
  restyle(change: { look?: Look; name?: string }): void;
  retire(): void;
  /** Read a code that was typed or pasted. */
  read(code: string): void;
  /** Put what it holds in place of what there is, or leave it. */
  accept(yes: boolean): void;
}

/** What a page knows between one drawing and the next. */
export interface CampState {
  eyed: Unlock | null;
  /** What was typed for a code, and what it turned out to hold. */
  typed: string;
  found: Profile | null;
  said: string;
}
export const campState = (): CampState => ({ eyed: null, typed: '', found: null, said: '' });

/** The button that buys something, or what stands in the way. listed: one of many, so that it need not repeat what is in your purse. */
export function offerLine(what: Unlock, on: CampActions, listed = false): HTMLElement {
  const why = refusal(progress, what);
  if (why === 'class') return el('p', { class: 'short' }, `Unlock the ${CLASSES[wants(progress, what)!].name.toLowerCase()} first.`);
  if (why === 'coins') return el('p', { class: 'short' }, `Costs ${coins(priceOf(what))}${listed ? '' : `. You have ${progress.coins.toLocaleString('en')}.`}`);
  return el('button', { type: 'button', class: 'buy', 'data-key': `buy-${what}`, click: () => on.buy(what) }, `Unlock for ${coins(priceOf(what))}`);
}

const familyClass = (id: BoonId): string => familiesOf(id).join(' ');
/** "Fire", "Fire and cold", or whose it is. */
export function familyName(id: BoonId): string {
  const b = BOONS[id];
  return b.pair ? `${FAMILIES[b.pair[0]]} and ${FAMILIES[b.pair[1]].toLowerCase()}` : b.family ? FAMILIES[b.family] : b.only ? CLASSES[b.only].name : 'Gift';
}
/** A stone in the colour of its family, or halved for a pair. */
export function gem(id: BoonId): HTMLElement {
  const [a, b = a] = familiesOf(id);
  return el('i', { class: 'gem', 'aria-hidden': 'true', ...(a ? { style: `--a: var(--${a}); --b: var(--${b})` } : {}) });
}

/** Whether this class has a skill where others raise a shield, for the wording of some powers. */
export const isSkilled = (classId: ClassId): boolean => CLASSES[classId].skill !== undefined;

function powersPage(on: CampActions): HTMLElement[] {
  const card = (id: PowerId) => {
    const what: Unlock = `power:${id}`;
    const owned = has(progress, what);
    return el(
      'li',
      { class: owned ? 'had' : '' },
      gem(id),
      el('div', {}, el('strong', {}, BOONS[id].name), el('span', { class: 'kin' }, familyName(id)), el('p', {}, boonNote(id, isSkilled(settings.classId)))),
      owned ? el('span', { class: 'tick' }, 'Known') : offerLine(what, on, true),
    );
  };
  const order: (Family | null)[] = ['fire', 'cold', 'blood', 'storm', null];
  const rank = (id: PowerId) => order.indexOf(BOONS[id].family ?? null) + (BOONS[id].only ? 1 : 0);
  const sorted = [...POWERS_FOR_SALE].sort((a, b) => Number(has(progress, `power:${a}`)) - Number(has(progress, `power:${b}`)) || rank(a) - rank(b));
  const known = POWER_IDS.filter((id) => has(progress, `power:${id}`));
  return [
    el('p', {}, `Unlocking a power means it can turn up in the dungeon. You know ${known.length} of ${POWER_IDS.length} powers, and all ${GIFT_IDS.length} gifts. Powers of two families are only offered once you hold one of each.`),
    el('ul', { class: 'wares' }, ...sorted.map(card)),
    el('details', {}, el('summary', {}, `Powers you knew from the start`), el('ul', { class: 'wares' }, ...known.filter((id) => !POWERS_FOR_SALE.includes(id)).map(card))),
  ];
}

/** Points this class has earned and not yet spent. */
export function pointsLeft(classId: ClassId): number {
  const { xp, learned } = characterOf(progress.characters, who(classId));
  return pointsAt(standing(xp).level) - learned.length;
}

const points = (n: number): string => `${n} ${n === 1 ? 'point' : 'points'}`;

/** Show each tier as one decision, with its alternatives grouped together. */
function skillsPage(on: CampActions): HTMLElement[] {
  const { classId } = settings;
  const hero = characterOf(progress.characters, who(classId));
  const { name, level, free, refund, active, paths } = campTree(hero);
  type Tier = (typeof paths)[number]['tiers'][number];
  const card = ({ id, state, action }: Tier['choices'][number]) => {
    const { name: called, ability } = SKILLS[id];
    const key = { 'data-key': `skill-${id}` };
    const badge = id === active ? 'Equipped' : state === 'selected' ? 'Selected' : state === 'excluded' ? 'Excluded' : '';
    const label = action === 'choose' ? 'Equip' : 'Learn';
    const button = action ? el('button', {
      ...key, type: 'button', class: `buy${action === 'choose' ? ' plain' : ''}`, 'aria-label': `${label} ${called}`,
      click: () => on.train({ act: action, id }, action === 'choose' ? `${called} is on your ability button.` : `You learned ${called}.`),
    }, label) : null;
    const shape = SKILL_TIERS[classId].some((path) => (path[4] as readonly string[]).includes(id)) ? 'cap' : ability ? 'active' : 'passive';
    const li = el('li', { class: `skill-choice ${state}${ability ? ' able' : ''}`, ...(!action && state === 'selected' ? { ...key, tabindex: '-1' } : { tabindex: '0' }) },
      el('span', { class: `badge ${shape}` }, icon(id)),
      el('div', { class: 'skill-name' }, el('strong', {}, called), ...(badge ? [el('span', { class: 'skill-badge' }, badge)] : [])),
      el('p', {}, skillNote(id)),
      ...(ability ? [el('small', { class: 'ability-cost' }, `${ability.stamina} stamina · ${ability.rest}s cooldown`)] : []),
      ...(button ? [button] : []),
    );
    const read = () => detail.replaceChildren(el('strong', {}, called), el('span', {}, skillNote(id)), ...(ability ? [el('small', {}, `${ability.stamina} stamina · ${ability.rest}s cooldown`)] : []));
    li.addEventListener('pointerenter', read);
    li.addEventListener('focusin', read);
    return li;
  };
  const detail = el('p', { class: 'skill-detail' }, 'Point at a skill to read it. Circles are passives, squares are abilities, hexagons are capstones.');
  const tier = ({ index, choices }: Tier) => {
    const kind = index === 2 ? 'Ability' : index === 4 ? 'Capstone' : choices.length > 1 ? 'Pick one' : 'Passive';
    const state = choices[0].state;
    const rule = state === 'locked' ? `Pick in tier ${index} first` : state === 'no-points' ? 'No points left' : '';
    return el('li', { class: 'skill-tier', 'data-tier': String(index) },
      el('div', { class: 'tier-head' }, el('h4', {}, `Tier ${index + 1} · ${kind}`), ...(rule ? [el('span', {}, rule)] : [])),
      el('ul', { class: 'tier-choices' }, ...choices.map(card)),
    );
  };
  const headings = paths.map(({ title }, i) => el('h3', { id: `skill-path-${i}`, tabindex: '-1' }, title));
  const jumps = el('nav', { class: 'path-jumps', 'aria-label': 'Jump to skill path' }, ...paths.map(({ title }, i) =>
    el('button', { type: 'button', click: () => {
      headings[i].focus({ preventScroll: true });
      headings[i].scrollIntoView({ block: 'start' });
    } }, title),
  ));
  const reset = refund ? [el('button', {
    type: 'button', class: 'buy plain', 'data-key': 'forget', click: () => on.train({ act: 'reset' }, `${name} recovered ${points(refund)}.`),
  }, `Refund all (${points(refund)})`)] : [];
  return [
    el('div', { class: 'skill-summary' },
      portrait(classId, heldBy(hero), hero.look),
      el('div', {}, el('h3', { ...(!refund ? { 'data-key': 'forget', tabindex: '-1' } : {}) }, name),
        el('p', { class: 'skill-identity' }, `${CLASSES[classId].name} · Level ${level}`),
        el('p', { class: 'skill-active' }, 'Active ability: ', el('strong', {}, active ? SKILLS[active].name : 'None')),
      ),
      el('div', { class: 'skill-budget' }, el('strong', {}, `${points(free)} to spend`), ...reset),
    ),
    el('p', { class: 'skill-rules' }, 'Earn 1 point every 2 levels, up to 10. Spend 1 per tier, in order within each path. Refund all picks for free at camp.'),
    jumps,
    detail,
    el('div', { class: 'branches' }, ...paths.map(({ spent, tiers }, i) =>
      el('section', { class: 'branch', 'aria-labelledby': headings[i].id },
        el('header', {}, headings[i], el('span', { class: 'spent' }, `${spent} / ${tiers.length} spent`)),
        el('ol', { class: 'skill-tiers' }, ...tiers.map(tier)),
      ),
    )),
  ];
}

function perksPage(on: CampActions): HTMLElement[] {
  return [
    el('p', {}, 'Bought once, and yours in every run from then on.'),
    el(
      'ul',
      { class: 'wares' },
      ...PERK_IDS.map((id) => {
        const owned = has(progress, `perk:${id}`);
        return el('li', { class: owned ? 'had' : '' }, el('i', { class: 'gem', 'aria-hidden': 'true' }), el('div', {}, el('strong', {}, PERKS[id].name), el('p', {}, PERKS[id].note)), owned ? el('span', { class: 'tick' }, 'Yours') : offerLine(`perk:${id}`, on, true));
      }),
    ),
  ];
}

const holds = (p: Profile): string => {
  const levels = p.characters.map((c) => `${c.name ? `${nameOf(c)}, ` : ''}a level ${standing(c.xp).level} ${CLASSES[c.classId].name}`);
  const all = [coins(p.coins), `${p.owned.length} of ${ROLL.length} unlocks`, ...levels];
  return `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
};

function savePage(state: CampState, on: CampActions): HTMLElement[] {
  const mine = el('textarea', { class: 'code', readonly: '', rows: '3', 'aria-label': 'Your save code', 'data-key': 'code', spellcheck: 'false' });
  mine.value = toCode(progress);
  const theirs = el('textarea', { class: 'code', rows: '3', 'aria-label': 'A save code to read', 'data-key': 'typed', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', placeholder: 'SATIS1-' });
  theirs.value = state.typed;
  theirs.addEventListener('input', () => (state.typed = theirs.value));
  const { found } = state;
  return [
    el('p', {}, keeping ? 'Everything you unlock is kept in this browser, on this device. The code below holds all of it. Keep a copy somewhere safe, or use it to carry on somewhere else.' : 'This browser will not keep anything after you close the page. Copy the code below before you do.'),
    el('p', { class: 'label' }, 'Your code'),
    mine,
    el('button', { type: 'button', class: 'buy', 'data-key': 'copy', click: () => on.copy(mine) }, 'Copy the code'),
    el('p', { class: 'label' }, 'Bring back a code'),
    theirs,
    ...(found
      ? [
          el('p', {}, `That code holds ${holds(found)}. You have ${holds(progress)}.`),
          el('div', { class: 'acts' }, el('button', { type: 'button', class: 'buy', 'data-key': 'accept', click: () => on.accept(true) }, 'Replace mine with it'), el('button', { type: 'button', class: 'buy plain', 'data-key': 'refuse', click: () => on.accept(false) }, 'Keep mine')),
        ]
      : [el('button', { type: 'button', class: 'buy', 'data-key': 'read', click: () => on.read(state.typed) }, 'Read the code')]),
  ];
}

/** The pages about your hero come first, and large. */
const ORDER: readonly Tab[] = ['arm', 'skill', 'look', 'class', 'power', 'perk', 'save'];
const HERO_TABS: readonly Tab[] = ['arm', 'skill', 'look'];

/** The purse, large enough to be read at a glance. */
export const purse = (): HTMLElement => el('p', { class: 'purse' }, icon('coin'), el('b', {}, progress.coins.toLocaleString('en')), el('span', {}, progress.coins === 1 ? 'coin' : 'coins'));

/** Who is being dressed: name, class, level and how far to the next. */
function heroHead(hero: Character): HTMLElement {
  const { level, into, next } = standing(hero.xp);
  return el('div', { class: 'hero-head' }, el('strong', {}, nameOf(hero)), el('span', {}, `${CLASSES[hero.classId].name} · Level ${level}${next ? ` · ${into} of ${next} XP` : ''}`),
    el('div', { class: 'gauge', role: 'progressbar', 'aria-label': 'Experience to the next level', 'aria-valuemin': '0', 'aria-valuemax': String(next || 1), 'aria-valuenow': String(next ? into : 1) }, el('i', { style: `width:${next ? (into / next) * 100 : 100}%` })));
}

export function campPage(tab: Tab, state: CampState, on: CampActions, locked = '', retiring = false): HTMLElement {
  const tabs = el('div', { class: 'tabs', role: 'tablist' }, ...ORDER.map((t) => el('button', { type: 'button', role: 'tab', class: HERO_TABS.includes(t) ? 'big' : 'small', 'aria-selected': String(t === tab), 'data-key': `tab-${t}`, click: () => on.tab(t) },
    ...(t === 'arm' ? [icon('armory')] : t === 'skill' ? [icon('skills')] : []), TAB_NAMES[t])));
  const hero = activeHero();
  const dressed = HERO_TABS.includes(tab);
  const shown = tab === 'skill' ? characterOf(progress.characters, who(settings.classId)) : hero;
  const stand = tab === 'look' ? null : dressed && shown ? heroStand(shown.classId, dressOf(wornOf(shown), heldBy(shown))) : null;
  const compare = tab === 'arm' && hero ? comparePanel(hero.classId, heldBy(hero), wornOf(hero)) : null;
  // Only the live bust can show a chosen face, so Appearance has that in place of the full figure.
  const bust = tab === 'look' && hero ? el('figure', { class: 'stand bust', 'aria-label': 'Your hero' }, portrait(hero.classId, heldBy(hero), hero.look)) : null;
  const tryOn = (change?: Partial<ReturnType<typeof dressOf>>): void => {
    stand?.show(change);
    const [piece, id] = Object.entries(change ?? {})[0] ?? [];
    compare?.show(piece as Piece | undefined, id);
  };
  const none = (what: string) => [el('p', {}, `Make a hero to ${what}.`)];
  const body = tab === 'class' ? [el('p', {}, `Choose who goes in. ${progress.characters.length ? `Another hero costs ${coins(HERO_PRICE)}, whatever the class.` : 'Your first hero is free, whatever the class.'}`), heroSlots(hero, on.pick, on.make)]
    : tab === 'skill' ? skillsPage(on)
    : tab === 'arm' ? hero ? [gearPanel(hero, progress, on, tryOn)] : none('choose their gear')
    : tab === 'look' ? hero ? [appearancePage(hero, locked, retiring, on)] : none('change their looks')
    : tab === 'power' ? powersPage(on) : tab === 'perk' ? perksPage(on) : savePage(state, on);
  const side = stand?.node ?? bust;
  return el('section', { class: `camp ${tab}${dressed ? ' wardrobe' : ''}` }, el('h2', {}, 'The camp'), ...(dressed && shown ? [heroHead(shown)] : []), purse(), el('p', { class: 'note' }, 'Choose your gear before the run. Chests give powers, flasks and coins.'), tabs,
    el('div', { class: 'body', role: 'tabpanel' }, ...(side ? [side, el('div', { class: 'choices' }, ...body), ...(compare ? [compare.node] : [])] : body)), el('p', { class: 'said', role: 'status' }, state.said));
}

/** What has been bought, in a line. */
export const boughtLine = (what: Unlock): string => {
  const name = unlockName(what);
  switch (unlockKind(what)) {
    case 'class': return `The ${name.toLowerCase()} is yours to play.`;
    case 'power': return `${name} can now turn up in the dungeon.`;
    default: return `${name} is yours.`;
  }
};

/** Everything someone has picked up in this run, for the pause menu. */
export function boonList(ids: readonly BoonId[], classId: ClassId): HTMLElement {
  const sorted = [...ids].sort((a, b) => Number(BOONS[a].kind === 'gift') - Number(BOONS[b].kind === 'gift') || BOON_IDS.indexOf(a) - BOON_IDS.indexOf(b));
  return el('ul', { class: 'wares' }, ...sorted.map((id) => el('li', { class: familyClass(id) }, gem(id), el('div', {}, el('strong', {}, BOONS[id].name), el('span', { class: 'kin' }, familyName(id)), el('p', {}, boonNote(id, isSkilled(classId)))))));
}

/** What a run has taught, and how far it is to the next level. */
export function learnedPage(name: string, { xp, from, now }: { xp: number; from: number; now: Standing }): HTMLElement {
  const { level, into, next } = now;
  const words = level > from ? `Your ${name} rose from level ${from} to level ${level}.` : `Your ${name} is level ${level}.`;
  const gauge = el('div', { class: 'gauge', role: 'progressbar', 'aria-label': 'Experience to the next level', 'aria-valuemin': '0', 'aria-valuemax': String(next || 1), 'aria-valuenow': String(next ? into : 1) }, el('i', { style: `width:${next ? (into / next) * 100 : 100}%` }));
  return el('div', { class: 'learned' }, el('p', {}, el('strong', {}, `+${xp} XP`), ` ${words}`), gauge, el('p', { class: 'note' }, next ? `${into} of ${next} XP to level ${level + 1}` : 'This is the highest level there is.'));
}