/**
 * The skills that answer to something: a parry, a kill, a kick that lands. Like the powers, they
 * look on at what has happened during the tick, and those that shield someone are reckoned
 * afresh at the start of each. Skills that bear on a movement or a blow itself are in player.ts and combat.ts.
 */
import { setAction, stagger } from './actor';
import { knows } from './build';
import { harm, hidden } from './combat';
import { ENEMIES } from './data/enemies';
import { kitOf } from './items';
import { dist } from './math';
import { mend, shadowBurst, type PowerContext } from './powers';
import type { EnemyState, PlayerState, WorldState } from './types';

/** How near a companion must be to count as beside you, and a foe to be pressing you. */
const BESIDE = 4;
const PRESSING = 5;
/** A servant's bones flying out, and what each kill of theirs gives back. */
const BONES = { r: 1.8, damage: 14 };
const TITHE = 4;
/** A lingering prayer gives this much, this often in seconds. */
const LINGERS = { gives: 1, every: 0.5, lasts: 6 };

const there = (e: EnemyState): boolean => e.action !== 'dead' && !hidden(e);
const up = (p: PlayerState): boolean => p.action !== 'dead';

/** How much of any harm gets through to each player just now. */
export function mindCover(state: WorldState): void {
  const { players, enemies, servants } = state;
  const pressed = (p: PlayerState) => enemies.filter((e) => there(e) && dist(e.x, e.y, p.x, p.y) - e.radius <= PRESSING).length >= 2;
  const walls = players.filter((p) => up(p) && knows(p, 'k_shoulder') && pressed(p));
  const shelters = players.filter((p) => up(p) && p.spans.p_shelter);
  for (const p of players) {
    const beside = (o: PlayerState) => dist(o.x, o.y, p.x, p.y) <= BESIDE;
    let cover = 1;
    if (walls.some(beside)) cover *= 0.9;
    if (shelters.some(beside)) cover *= 0.6;
    if (p.spans.p_steady) cover *= 0.8;
    if (p.spans.p_aegis) cover *= 0.65;
    if (p.spans.m_ice_armour) cover *= 0.7;
    if (knows(p, 'w_loyal') && servants.some((e) => e.owner === p.id && e.action !== 'dead' && dist(e.x, e.y, p.x, p.y) <= BESIDE)) cover *= 0.85;
    p.cover = cover;
  }
}

function onParry(p: PlayerState, by: number, ctx: PowerContext): void {
  if (knows(p, 'p_aegis')) {
    for (const o of ctx.state.players) if (up(o)) o.spans.p_aegis = 2.5;
    ctx.events.push({ type: 'burst', kind: 'holy', x: p.x, y: p.y, r: 2.2 });
  }
  if (knows(p, 'k_riposte')) p.spans.k_riposte = 2;
  if (knows(p, 'p_steady')) p.spans.p_steady = 2.5;
  if (!knows(p, 'k_jar')) return;
  const off = (e: EnemyState) => dist(p.x, p.y, e.x, e.y);
  const next = ctx.state.enemies.filter((e) => there(e) && e.id !== by && off(e) <= 3 && ctx.map.lineOfSight(p.x, p.y, e.x, e.y)).sort((a, b) => off(a) - off(b))[0];
  if (next && !ENEMIES[next.type].boss) stagger(next, 0.9);
}

function onKill(p: PlayerState, foe: EnemyState): void {
  if (knows(p, 'm_again') && foe.chill > 0) p.skillRest = Math.max(0, p.skillRest - 1);
  if (knows(p, 'a_slip')) p.spans.a_slip = 2;
}

/** One of the bound dead has fallen. */
function onFallen(e: EnemyState, ctx: PowerContext): void {
  const p = ctx.state.players.find((o) => o.id === e.owner);
  if (!p || !knows(p, 'w_burst')) return;
  ctx.events.push({ type: 'burst', kind: 'bone', x: e.x, y: e.y, r: BONES.r });
  for (const foe of ctx.state.enemies) {
    if (there(foe) && dist(e.x, e.y, foe.x, foe.y) - foe.radius <= BONES.r && ctx.map.lineOfSight(e.x, e.y, foe.x, foe.y)) harm(foe, BONES.damage, p.id, undefined, ctx.events, Math.atan2(foe.y - e.y, foe.x - e.x));
  }
}

/** Runs after the powers have had their turn. Whoever dies of it is dealt with in the same pass, since the list grows as it is read. */
export function runPassives(ctx: PowerContext): void {
  const { state, events, dt } = ctx;
  const { players, enemies, servants } = state;
  const player = (id: number) => players.find((p) => p.id === id);
  const caught = new Map<PlayerState, number>();
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.type === 'parry') {
      const p = player(ev.targetId);
      if (p) onParry(p, ev.sourceId, ctx);
    } else if (ev.type === 'death') {
      const fallen = servants.find((e) => e.id === ev.actorId);
      if (fallen) {
        onFallen(fallen, ctx);
        continue;
      }
      const foe = enemies.find((e) => e.id === ev.actorId);
      if (!foe) continue;
      if (foe.doom) {
        const { by } = foe.doom;
        foe.doom = null; // each enemy can detonate once, including during a chain of cursed deaths
        shadowBurst(foe, 2.25, 17, by, ctx);
      }
      const by = player(ev.by);
      if (by) onKill(by, foe);
      const master = player(servants.find((e) => e.id === ev.by)?.owner ?? -1);
      if (master) mend(master, (knows(master, 'w_tithe') ? TITHE : 0) + kitOf(master).leech, events);
    } else if (ev.type === 'hit') {
      const p = player(ev.sourceId);
      const foe = enemies.find((e) => e.id === ev.targetId);
      if (!p || !foe || (ev.how !== 'strike' && ev.how !== 'heavy' && ev.how !== 'skill')) continue;
      if (ev.how === 'heavy') caught.set(p, (caught.get(p) ?? 0) + 1);
      if (!there(foe)) continue;
      if (knows(p, 'k_challenge')) {
        foe.targetId = p.id;
        foe.retargetIn = 1.1;
      }
      if (ev.how === 'heavy' && knows(p, 'w_weak')) foe.weak = 5;
      if (ev.how === 'heavy' && knows(p, 'w_terror') && !ENEMIES[foe.type].boss && foe.intro <= 0 && foe.action !== 'roar') {
        foe.weak = Math.max(foe.weak, 2.5);
        if (!foe.terrorRest) {
          foe.terrorRest = 4;
          foe.dread = Math.max(foe.dread, 1.35);
          if (foe.action === 'attack' || foe.action === 'stagger') setAction(foe, 'idle');
        }
      }
      if (ev.how !== 'skill' || p.action !== 'skill') continue;
      if (knows(p, 'a_boot')) p.spans.a_boot = 2;
      if (knows(p, 'a_reel') && foe.action === 'stagger') foe.staggerFor += 0.5;
    } else if (ev.type === 'rolled') {
      const p = player(ev.actorId);
      if (p && knows(p, 'm_free')) p.spans.m_free = 2;
    } else if (ev.type === 'prayer') {
      const p = player(ev.actorId);
      if (p && knows(p, 'p_linger')) for (const o of players) if (up(o) && dist(o.x, o.y, p.x, p.y) <= ev.r) o.spans.p_linger = LINGERS.lasts;
    }
  }
  for (const [p, n] of caught) if (n >= 2 && knows(p, 'm_wind')) p.stamina = Math.min(p.maxStamina, p.stamina + 15);
  for (const p of players) {
    const left = p.spans.p_linger;
    if (left && up(p) && Math.floor(left / LINGERS.every) !== Math.floor((left - dt) / LINGERS.every)) mend(p, LINGERS.gives, events);
  }
}
