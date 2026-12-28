/**
 * A computer player. The tests use it to prove a level can be finished, to smoke
 * out bugs that only show up over a whole game, and to judge difficulty.
 */
import { attackOf, attackPhase, hidden } from '../src/sim/combat';
import { BASES, usable } from '../src/sim/data/arms';
import { ENEMIES } from '../src/sim/data/enemies';
import { BAG } from '../src/sim/gear';
import { kitOf, statOf } from '../src/sim/items';
import { distanceTo, FRAGMENTS } from '../src/sim/loot';
import { GIRTH, usable as forMe } from '../src/sim/things';
import { readyTime } from '../src/sim/player';
import { MOST } from '../src/sim/servants';
import { Nav } from '../src/sim/nav';
import { spikesAt } from '../src/sim/traps';
import { angleDiff, dist } from '../src/sim/math';
import { inRoom } from '../src/sim/senses';
import { NO_INPUT, type Chest, type EnemyState, type Item, type PlayerInput } from '../src/sim/types';
import type { Simulation } from '../src/sim/world';
import { makeSolver } from './solver';

export interface Skill {
  /** Seconds late in noticing what a foe is doing. */
  late?: number;
  block?: boolean;
  roll?: boolean;
  parry?: boolean;
  drink?: boolean;
  heavy?: boolean;
  /** Picks up what foes leave and puts on what is better. */
  loot?: boolean;
  /** Looks into every room before facing the boss, instead of only for the key. */
  explore?: boolean;
  /** Opens cursed chests too. */
  bold?: boolean;
}

/** A rough idea of how good something is, to compare two for the same hand. */
function merit(item: Item): number {
  const stats = (['might', 'pace', 'guard', 'timing', 'ward', 'cold', 'recall'] as const).reduce((product, s) => product * statOf(item, s), 1);
  return stats * (1 + 0.05 * item.traits.length) * (1 - 0.01 * (item.weight - BASES[item.base].weight));
}

export function makeBot(sim: Simulation, playerId: string, skill: Skill = {}) {
  const { late = 0, roll = true, drink = true, heavy = true, loot = true, explore = false, bold = true } = skill;
  const nav = new Nav(sim.map);
  /** When each foe's current attack was first seen, for slow reactions. */
  const noticed = new Map<number, number>();
  /** Ticks spent going after each thing on the floor, to give up on one that cannot be had. */
  const tried = new Map<number, number>();

  const solve = makeSolver();
  /** Offers seen so far, to take a different one each time. */
  let offers = 0;

  /** The chest it is on its way to. */
  let aim: Chest | undefined;

  /** Walking and getting nowhere, wedged in some corner: for how long, and for how long yet to back out of it. */
  const jam = { x: 0, y: 0, way: NaN, still: 0, out: 0 };
  const play = (): PlayerInput => {
    const me = sim.state.players.find((p) => p.playerId === playerId)!;
    const input: PlayerInput = { ...NO_INPUT, aim: me.facing };
    const cls = kitOf(me);
    const { roll: rolling, parryWindow, parryWindowHeavy } = cls;
    const chargeTime = readyTime(me);
    const block = skill.block !== false && cls.shieldArc > 0;
    const parry = skill.parry === true && cls.shieldArc > 0;
    const { state } = sim;
    const { traps, barriers, exit } = sim.dungeon;
    const foes = state.enemies.filter((e) => e.action !== 'dead' && !hidden(e));
    if (me.action === 'dead') return input;
    if (me.offer) input.choose = offers++ % me.offer.length;
    const better = loot && me.bag.find((i) => usable(i.base, me.classId) && merit(i) > merit(me.gear[BASES[i.base].slot]) * 1.02);
    if (better) input.order = { act: 'equip', item: better.id };
    const gapTo = (e: { x: number; y: number }) => dist(me.x, me.y, e.x, e.y);
    const go = (angle: number) => {
      input.moveX = Math.cos(angle);
      input.moveY = Math.sin(angle);
    };
    /** Of these headings, the one with the most open floor. */
    const open = (angles: number[]) =>
      angles.reduce((best, a) => {
        const room = (k: number) => [0.8, 1.6, 2.4].filter((s) => nav.clearPath(me.x, me.y, me.x + Math.cos(k) * s, me.y + Math.sin(k) * s, me.radius)).length;
        return room(a) > room(best) ? a : best;
      });
    const canRoll = roll && me.stamina > rolling.stamina && !me.dodgeHeld;

    for (const e of foes) {
      if (e.action !== 'attack') noticed.delete(e.id);
      else if (!noticed.has(e.id)) noticed.set(e.id, sim.state.tick);
    }
    const seen = (e: EnemyState) => (sim.state.tick - (noticed.get(e.id) ?? sim.state.tick)) / 60 >= late;

    // Cannonballs: out of the ring before they land.
    const shell = state.shells.find((b) => b.left < 0.9 && gapTo(b) < b.r + me.radius + 0.25);
    if (shell && roll) {
      const out = Math.atan2(me.y - shell.y, me.x - shell.x);
      go(open([out, out + 0.8, out - 0.8, out + 1.6, out - 1.6]));
      input.dodge = canRoll && shell.left < 0.25;
      return input;
    }

    // Bolts first: shield up towards them, or roll across their path.
    const bolt = sim.state.bolts.find((b) => !b.fromPlayer && gapTo(b) < 3.2 && Math.abs(angleDiff(Math.atan2(me.y - b.y, me.x - b.x), Math.atan2(b.vy, b.vx))) < 0.3);
    if (bolt && late < 0.3) {
      input.aim = Math.atan2(bolt.y - me.y, bolt.x - me.x);
      if (block && me.stamina > 18) input.block = !parry || gapTo(bolt) < 1.9;
      else if (canRoll) {
        go(input.aim + Math.PI / 2);
        input.dodge = true;
      }
      return input;
    }

    // Then blows that are on their way.
    for (const e of foes) {
      if (e.action !== 'attack' || !seen(e)) continue;
      const def = attackOf(e);
      if (def.ranged) continue;
      const { phase } = attackPhase(def, e.actionTime);
      if (phase === 'recovery') continue;
      const left = def.windup - e.actionTime;
      const to = Math.atan2(e.y - me.y, e.x - me.x);
      const gap = gapTo(e);
      if (def.shape === 'charge') {
        const off = angleDiff(Math.atan2(me.y - e.y, me.x - e.x), e.facing);
        if (Math.abs(off) > 0.6 && gap > 2) continue;
        const side = e.facing + (off >= 0 ? Math.PI / 2 : -Math.PI / 2);
        go(open([side, side + Math.PI]));
        input.dodge = canRoll && left < 0.02 && gap < 4.5;
        return input;
      }
      if (def.shape === 'slam') {
        const [cx, cy] = [e.x + Math.cos(e.facing) * def.ahead!, e.y + Math.sin(e.facing) * def.ahead!];
        if (dist(cx, cy, me.x, me.y) > def.reach + 1) continue;
        const out = Math.atan2(me.y - cy, me.x - cx);
        go(open([out, out + 0.8, out - 0.8, out + 1.6, out - 1.6]));
        input.dodge = canRoll && left < 0.2;
        return input;
      }
      if (def.shape === 'whirl') {
        if (gap > def.ahead! + 1.3) continue;
        go(open([to + Math.PI, to + Math.PI - 0.8, to + Math.PI + 0.8]));
        input.dodge = canRoll && gap > 1.6 && gap < def.ahead! + 0.9 && left < 0.05;
        return input;
      }
      if (def.shape === 'throw') {
        const off = angleDiff(Math.atan2(me.y - e.y, me.x - e.x), e.facing);
        if (gap > def.ahead! + 1 || Math.abs(off) * gap > 1.4) continue;
        const side = e.facing + (off >= 0 ? Math.PI / 2 : -Math.PI / 2);
        go(open([side, side + Math.PI]));
        input.dodge = canRoll && left < 0.12;
        return input;
      }
      if (gap > def.reach + me.radius + (def.heavy ? 0.7 : 0.3)) continue;
      input.aim = to;
      if (parry && left <= (def.heavy ? parryWindowHeavy : parryWindow) - 0.05) {
        input.block = true;
        return input;
      }
      if (parry && left > 0 && block) return input; // wait for it
      if (def.heavy) {
        go(open([to + Math.PI, to + Math.PI - 0.7, to + Math.PI + 0.7, to + 1.7, to - 1.7]));
        input.dodge = canRoll && left < 0.1;
        return input;
      }
      if (left > def.windup * 0.55) continue;
      if (block && me.stamina > 18) {
        input.block = true;
        return input;
      }
    }

    const near = foes.length ? foes.reduce((a, b) => (gapTo(a) < gapTo(b) ? a : b)) : null;
    // A drink, if there is a moment for it.
    const moment = !near || gapTo(near) > 4.5 || near.action === 'stagger';
    if (me.action === 'drink') return input;
    if (drink && me.hp < me.maxHp * 0.5 && me.flasks > 0 && moment && me.action !== 'attack') {
      input.drink = !me.drinkHeld;
      return input;
    }

    // The ability, whenever it would do some good. It is not worth the last of the breath a dodge would take.
    const able = cls.ability;
    if (able && me.abilityRest <= 0 && !me.abilityHeld && me.stamina > able.stamina + (able.stamina ? 20 : 0) && me.action !== 'attack' && me.action !== 'roll' && me.action !== 'skill') {
      const seenBy = foes.filter((e) => sim.map.lineOfSight(me.x, me.y, e.x, e.y));
      const within = (r: number) => seenBy.filter((e) => gapTo(e) - e.radius < r).length;
      const first = seenBy.sort((a, b) => gapTo(a) - gapTo(b))[0];
      const worth = {
        rush: within(3.2) > 0, thrust: within(2.6) > 0, judge: seenBy.some((e) => Math.abs(gapTo(e) - 3) < 1.2), shout: within(5) > 0 && me.stamina < 45, shelter: within(3.5) > 1 || (within(3.5) > 0 && me.hp < me.maxHp * 0.6),
        hands: me.hp < me.maxHp * 0.6 && within(2.5) === 0, flame: within(2.6) > 0, freeze: within(3) > 0, step: within(1.8) > 1 && me.hp < me.maxHp * 0.6, rain: within(8) > 0, spring: within(2.6) > 0, snare: within(4) > 0,
        frenzy: within(7) > 0, harvest: within(3) > 1 || (within(3) > 0 && me.hp < me.maxHp * 0.7), dread: within(3.6) > 1,
      }[able.kind];
      if (worth) {
        if (first) input.aim = Math.atan2(first.y - me.y, first.x - me.x);
        if (able.kind === 'step' && first) go(open([input.aim + Math.PI, input.aim + 2.2, input.aim - 2.2]));
        input.ability = true;
        return input;
      }
    }

    /** Walks to a place, minding the spikes and rolling under the blades. */
    const travel = (x: number, y: number) => {
      const to = nav.clearPath(me.x, me.y, x, y, me.radius) ? { x, y } : (nav.waypoint(me.x, me.y, x, y) ?? { x, y });
      const heading = Math.atan2(to.y - me.y, to.x - me.x);
      const inside = (t: (typeof traps)[number], px: number, py: number) => px > t.x0 - 0.35 && px < t.x1 + 1.35 && py > t.y0 - 0.35 && py < t.y1 + 1.35;
      const [ax, ay] = [me.x + Math.cos(heading) * 0.6, me.y + Math.sin(heading) * 0.6];
      for (const t of traps) {
        if (t.kind === 'spikes') {
          const now = spikesAt(t, state.tick / 60);
          if (!inside(t, me.x, me.y) && inside(t, ax, ay) && (now.state !== 'down' || now.progress > 0.4)) {
            // Two sets side by side keep different time: wait before the middle of one, not between them.
            const off = (t.x0 + t.x1 + 1) / 2 - me.x;
            if (Math.abs(Math.sin(heading)) > 0.7 && Math.abs(off) > 0.2) input.moveX = Math.sign(off);
            return;
          }
        } else if (Math.abs(me.y - t.y0) < 1.1 && Math.abs(me.y - t.y0) > 0.3 && me.x > t.x0 - 1 && me.x < t.x1 + 1 && Math.sign(to.y - me.y) === Math.sign(t.y0 - me.y)) {
          input.dodge = canRoll;
        }
      }
      go(heading);
    };

    // A foe in sight, or one lying in wait or standing guard in the room to be cleared next.
    let goal: EnemyState | null = near && gapTo(near) < 7 && sim.map.lineOfSight(me.x, me.y, near.x, near.y) ? near : null;
    const engaged = foes.find((e) => e.targetId === me.id && gapTo(e) < 9);
    goal ??= engaged ?? null;
    if (!goal) {
      // The nearest chest it has not opened. It cannot tell from outside which of them holds a piece of the key.
      const wanted = explore || state.fragments < FRAGMENTS ? state.chests.filter((c) => !c.open && (explore || c.kind !== 'mimic') && !(c.kind === 'cursed' && (me.curse || !bold)) && !state.rooms[c.roomId].shut && !sim.dungeon.secretRooms.includes(c.roomId)) : [];
      const steps = nav.steps(me.x, me.y);
      const far = (c: { x: number; y: number }) => (steps(c.x, c.y + 0.95) + 1 || 1e6) - (c === aim ? 6 : 0);
      const chest = wanted.length ? wanted.reduce((a, b) => (far(b) < far(a) ? b : a)) : undefined;
      aim = chest;
      const gate = barriers.find((b) => b.kind === 'gate' && !state.opened.includes(b.id));
      // Those lying in ambush come last: they will not stir before the bars are down, nor all of them at once then.
      const later = (e: EnemyState) => (hidden(e) && e.wave > 0 ? 1000 : 0) + gapTo(e);
      const standing = (roomId: number) => state.enemies.filter((e) => e.roomId === roomId && e.action !== 'dead').sort((a, b) => later(a) - later(b))[0];
      const use = (x: number, y: number, reach: number) => {
        input.aim = Math.atan2(y - me.y, x - me.x);
        const gap = gapTo({ x, y });
        if (gap < reach) input.use = !me.useHeld;
        // Right up to it, or something else may be nearer.
        if (gap > Math.min(reach, 0.9)) travel(x, y);
        return input;
      };
      const phial = me.flasks < me.flaskCap && state.phials.filter((o) => gapTo(o) < 14 && (tried.get(-1e6 - o.id) ?? 0) < 600).sort((a, b) => gapTo(a) - gapTo(b))[0];
      if (phial) {
        tried.set(-1e6 - phial.id, (tried.get(-1e6 - phial.id) ?? 0) + 1);
        travel(phial.x, phial.y);
        return input;
      }
      const find = loot && me.bag.length < BAG && state.drops.filter((d) => gapTo(d) < 9 && (tried.get(d.item.id) ?? 0) < 600).sort((a, b) => gapTo(a) - gapTo(b))[0];
      if (find) {
        tried.set(find.item.id, (tried.get(find.item.id) ?? 0) + 1);
        return use(find.x, find.y, 0.5);
      }
      // Whatever is there for the taking: a power, a drink from the spring, something it can afford.
      const here = sim.dungeon.rooms.find((r) => me.x >= r.x0 && me.x <= r.x1 + 1 && me.y >= r.y0 && me.y <= r.y1 + 1);
      const thing = state.things.find((t) => forMe(t, me, state) && (tried.get(-t.id) ?? 0) < 900 && t.roomId > 0 &&
        ((t.kind === 'relic' && (explore || gapTo(t) < 14)) || (t.kind === 'fountain' && explore && me.hp < me.maxHp * 0.6) || (t.kind === 'altar' && explore && me.maxHp - me.toll > 90 && me.toll === 0) || (t.kind === 'ware' && !(t.ware!.kind === 'boon' && me.boons.includes(t.ware!.id)) && (explore || here?.id === t.roomId) && t.ware!.price <= me.coins && (t.ware!.kind !== 'item' || me.bag.length < BAG))));
      if (thing) {
        tried.set(-thing.id, (tried.get(-thing.id) ?? 0) + 1);
        return use(thing.x, thing.y, 1 + (GIRTH[thing.kind] ?? 0));
      }
      const unseen = explore ? state.rooms.find((r) => !r.entered && !sim.dungeon.secretRooms.includes(r.id) && (sim.dungeon.rooms[r.id].role === 'shrine' || sim.dungeon.rooms[r.id].role === 'merchant')) : undefined;
      if (unseen && !wanted.length) {
        const { x0, y0, x1, y1 } = sim.dungeon.rooms[unseen.id];
        let near = { x: me.x, y: me.y, far: Infinity };
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (steps(x + 0.5, y + 0.5) >= 0 && steps(x + 0.5, y + 0.5) < near.far) near = { x: x + 0.5, y: y + 0.5, far: steps(x + 0.5, y + 0.5) };
        travel(near.x, near.y);
        return input;
      }
      if (chest) {
        const puzzle = sim.dungeon.puzzles.find((q) => q.roomId === chest.roomId && !state.puzzles[q.id].solved);
        const guard = standing(chest.roomId);
        // One of a party sees to it, and the rest keep out from under their feet.
        if (puzzle && !guard && state.players.find((p) => p.action !== 'dead') !== me) return input;
        // Only from inside the room: from next door it would steer at the thing through the wall.
        // Most puzzles are worked only from inside their room (from next door it would steer at things through the wall), but the skulls and the bells send you elsewhere.
        const room = puzzle && sim.dungeon.rooms[puzzle.roomId];
        const inIt = room && me.x >= room.x0 && me.x <= room.x1 + 1 && me.y >= room.y0 && me.y <= room.y1 + 1;
        if (puzzle && !guard && (inIt || puzzle.kind === 'skulls' || puzzle.kind === 'bells') && solve(puzzle, { sim, me, input, travel, go })) return input;
        if (!guard) return use(chest.x, chest.y, 1.3);
        goal = guard;
      } else if (gate) return use((gate.x0 + gate.x1 + 1) / 2, gate.y1 + 1.5, 0.8);
      else {
        goal = state.enemies.find((e) => e.action !== 'dead' && ENEMIES[e.type].style === 'captain') ?? state.enemies.find((e) => e.action !== 'dead' && ENEMIES[e.type].boss) ?? null;
        if (!goal && exit) {
          travel(exit.x, exit.y);
          return input;
        }
        goal ??= foes[0] ?? null;
      }
      if (!goal) return input;
    }

    const d = gapTo(goal) - goal.radius;
    input.aim = Math.atan2(goal.y - me.y, goal.x - me.x);
    if (hidden(goal)) {
      // An ambush waits for somebody to walk well in, so make for whoever lies furthest from the doors.
      const { roomId } = goal;
      const inward = (e: EnemyState) => Math.min(...barriers.filter((b) => b.roomId === roomId).map((b) => distanceTo(b, e.x, e.y)));
      const spot = goal.wave > 0 ? state.enemies.filter((e) => e.roomId === roomId && e.wave > 0 && e.action !== 'dead').reduce((a, e) => (inward(e) > inward(a) ? e : a)) : goal;
      travel(spot.x, spot.y);
      return input;
    }
    const clear = nav.clearPath(me.x, me.y, goal.x, goal.y, me.radius);
    if (d > 1.12 || !clear) {
      travel(goal.x, goal.y);
    }

    // With a bow or a staff: hold off, keep shooting, and throw back whoever gets too close.
    if (cls.attack.ranged) {
      // A warlock wants company before anything else.
      if (cls.skill!.weapon === 'raise' && me.skillRest <= 0 && me.stamina > cls.skill!.stamina && me.action !== 'attack' && state.servants.filter((e) => e.owner === me.id && e.action !== 'dead').length < MOST) {
        input.block = !me.blockHeld;
        return input;
      }
      const crowd = foes.filter((e) => gapTo(e) - e.radius < cls.skill!.reach * 0.85 && e.action !== 'stagger');
      if (crowd.length && me.skillRest <= 0 && me.stamina > cls.skill!.stamina && me.action !== 'attack') {
        const first = crowd[0];
        input.aim = Math.atan2(first.y - me.y, first.x - me.x);
        input.block = !me.blockHeld;
        return input;
      }
      // A boss mends for as long as nobody has come in to him, so shooting from the passage is no use.
      const den = sim.dungeon.rooms[goal.roomId];
      const outside = ENEMIES[goal.type].boss && !inRoom(den, me.x, me.y, 0.8) && inRoom(den, goal.x, goal.y);
      const clearShot = !outside && sim.map.clearShot(me.x, me.y, goal.x, goal.y);
      if (clearShot && d < cls.attack.reach - 1.5) {
        [input.moveX, input.moveY] = [0, 0];
        const back = input.aim + Math.PI;
        if (d < 4) go(open([back, back + 0.7, back - 0.7, back + 1.4, back - 1.4]));
        const time = heavy && d > 3.5 && me.stamina > cls.heavyStamina + cls.attackStamina;
        if (me.action === 'charge') input.attack = me.actionTime < chargeTime + 0.05;
        else if (me.action === 'attack') input.attack = me.mayCharge && time;
        else if (me.stamina > cls.attackStamina) input.attack = !me.attackHeld || time;
      } else travel(goal.x, goal.y);
      return input;
    }

    // Tap to cut. Hold for the heavy blow when there is armour to get through and time to do it.
    const close = d < 1.6 && Math.abs(angleDiff(input.aim, me.facing)) < 0.8;
    const worth = heavy && ENEMIES[goal.type].frontArmor > 0 && goal.action === 'stagger' && goal.staggerFor - goal.actionTime > 0.6;
    if (me.action === 'charge') input.attack = me.actionTime < chargeTime + 0.05;
    else if (me.action === 'attack') input.attack = worth && me.mayCharge;
    else if (close && me.stamina > 24) input.attack = true;
    return input;
  };
  return () => {
    const input = play();
    const me = sim.state.players.find((p) => p.playerId === playerId)!;
    const going = (input.moveX || input.moveY) && (me.action === 'idle' || me.action === 'move');
    jam.still = going && Math.hypot(me.x - jam.x, me.y - jam.y) < 0.004 ? jam.still + 1 : 0;
    [jam.x, jam.y] = [me.x, me.y];
    if (jam.still > 40) [jam.way, jam.out, jam.still] = [Math.atan2(input.moveY, input.moveX) + Math.PI + 1.2 * Math.sin(sim.state.tick), 30, 0];
    if (jam.out-- > 0) [input.moveX, input.moveY] = [Math.cos(jam.way), Math.sin(jam.way)];
    return input;
  };
}
