/**
 * The archer's precise manual aim in the shoulder view: the arrow leaves the drawn bow, flies straight through the
 * point under the crosshair (height included), lands where it crosses the drawn body, and does more in the head.
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Figure } from '../src/client/world/figure';
import { type Raw, toPose } from '../src/client/world/rig';
import * as drawn from '../src/client/world/bolts';
import { unpack } from '../src/client/world/load';
import * as shoulder from '../src/client/camera/shoulderInput';
import { followCamera, lookDirection } from '../src/client/camera/shoulder';
import * as aim from '../src/sim/aim';
import { cleanInput } from '../src/sim/input';
import { kitOf } from '../src/sim/items';
import { NO_INPUT, type Bolt, type EnemyState, type PlayerState, type SimEvent } from '../src/sim/types';
import { arena, only } from './arena';
import { broken } from './invariants';

const FOE = { x: 18, y: 13 };
const ARCHER = { x: 10, y: 13 };

function range(type: 'skeleton' | 'armored' | 'magmahound' = 'armored') {
  const a = arena({ classId: 'archer', foes: [[type, FOE.x, FOE.y]], at: ARCHER, still: true });
  a.me.facing = 0;
  return { ...a, foe: a.foes[0] };
}

/** Looses one light arrow at a sight and lets it fly. */
function shootAt(a: ReturnType<typeof range>, sight: { x: number; y: number; h: number } | undefined, watch?: (b: Bolt) => void) {
  const to = sight ?? FOE;
  const dir = Math.atan2(to.y - a.me.y, to.x - a.me.x);
  const held = a.foe.hp;
  const events = [
    ...a.step(1 / 60, { aim: dir, attack: true, ...(sight ? { sight } : {}) }, () => a.sim.state.bolts.forEach((b) => watch?.(b))),
    ...a.step(1, { aim: dir, sight }, () => a.sim.state.bolts.forEach((b) => watch?.(b))),
  ];
  return { events, lost: held - a.foe.hp };
}

const headOf = (foe: EnemyState) => aim.headOf(foe)!;

describe('where the arrow leaves the bow', () => {
  it('sets off from the bow hand in front of the archer, at its height, not from the chest behind it', () => {
    const a = range();
    const sight = { x: 18, y: 13, h: 1.34 };
    let first: Bolt | null = null;
    a.step(1 / 60, { aim: 0, attack: true, sight });
    a.step(0.3, { aim: 0, sight }, () => {
      if (a.sim.state.bolts[0]) first ??= structuredClone(a.sim.state.bolts[0]);
    });
    expect(first).toBeTruthy();
    const muzzle = aim.muzzleOf(a.me, 0);
    expect(first!.from).toEqual({ x: muzzle.x, y: muzzle.y });
    expect(first!.from!.x - a.me.x).toBeCloseTo(aim.MUZZLE.ahead, 6);
    expect(first!.h).toBeCloseTo(aim.MUZZLE.high, 1);
  });

  it('puts that muzzle on the rendered bow hand at the release pose', () => {
    const { me: p } = arena({ classId: 'archer' });
    const data = JSON.parse(readFileSync('public/assets/archer.json', 'utf8'));
    const clips = Object.fromEntries(Object.keys(data.clips).map((k) => [k, data.clips[k].filter((x: Raw | number) => typeof x !== 'number').map((x: Raw) => toPose(x, data.base))]));
    const tex = new THREE.Texture();
    const walk = clips.walk[0].map((_: number, i: number) => clips.walk.reduce((n: number, pose: Float32Array) => n + pose[i], 0) / clips.walk.length);
    const f = new Figure({ ...data, name: 'archer', clips, alts: {}, carriage: { walk }, body: new THREE.BufferGeometry(), low: new THREE.BufferGeometry(), cloth: null, skin: { map: tex, normalMap: tex, detail: tex }, env: tex }, null, p);
    for (const facing of [0, 2.1]) {
      p.facing = facing;
      p.action = 'idle';
      let seconds = 0;
      for (let i = 0; i < 40; i++) f.update(p, { x: p.x, y: p.y, wet: false }, (seconds += 1 / 60), 1 / 60);
      p.action = 'attack';
      p.heavy = false;
      for (let t = 0; t <= kitOf(p).attack.windup + 1e-9; t += 1 / 60) {
        p.actionTime = t;
        f.update(p, { x: p.x, y: p.y, wet: false }, (seconds += 1 / 60), 1 / 60);
      }
      f.group.updateMatrixWorld(true);
      const hand = f.spot('off', 0, 0, 0);
      const muzzle = aim.muzzleOf(p, facing);
      expect(Math.hypot(hand.x - muzzle.x, hand.z - muzzle.y, hand.y - muzzle.h), `facing ${facing}`).toBeLessThan(0.1);
    }
    f.dispose();
  });

  it('draws a new arrow at the bow, however far behind the host the picture runs, then lets it catch up', () => {
    const a = range();
    const sight = { x: 18, y: 13, h: 1.2 };
    a.step(1 / 60, { aim: 0, attack: true, sight });
    a.step(0.3, { aim: 0, sight });
    const b = a.sim.state.bolts[0];
    expect(b.from).toBeDefined();
    // A guest's picture runs seven ticks behind the host.
    const late = 7 / 60;
    const rewound = { x: b.x - b.vx * late, y: b.y - b.vy * late };
    expect(rewound.x).toBeLessThan(a.me.x); // the old picture: behind the archer
    const shown = drawn.drawnFlight(b, rewound);
    expect(shown.x).toBeGreaterThanOrEqual(b.from!.x - 1e-9);
    expect(shown.x).toBeLessThanOrEqual(b.x);
    expect(shown.h).toBeCloseTo(aim.MUZZLE.high, 6);
    // Once well away, it is drawn exactly as late as everything else.
    const far = { ...b, x: b.x + 4, h: b.h };
    const back = { x: far.x - far.vx * late, y: far.y - far.vy * late };
    const inFlight = drawn.drawnFlight(far, back);
    expect(inFlight.x).toBeCloseTo(back.x, 9);
    expect(inFlight.h).toBeCloseTo(far.h! - far.vh! * late, 9);
    // What has no launch point (a foe's quarrel) is drawn as before, at the flat height.
    const quarrel = { ...b, from: undefined, h: undefined, vh: undefined };
    expect(drawn.drawnFlight(quarrel, rewound)).toEqual({ x: rewound.x, y: rewound.y, h: drawn.FLAT_HEIGHT, climb: 0 });
  });

  it('puts the baked arrowhead, not its nock, at the authoritative hit point', () => {
    const asset = JSON.parse(readFileSync('public/assets/arms.json', 'utf8'));
    const original = unpack(Uint8Array.from(Buffer.from(asset.data, 'base64')).buffer, asset.parts.arrow);
    original.computeBoundingBox();
    const flight = drawn.arrowFlightGeometry(original);
    flight.computeBoundingBox();
    expect(original.boundingBox!.min.z).toBeGreaterThan(-0.1);
    expect(original.boundingBox!.max.z).toBeGreaterThan(0.7);
    expect(flight.boundingBox!.min.z).toBeCloseTo(0, 6);
    expect(flight.boundingBox!.max.z).toBeGreaterThan(0.7);
  });
});

describe('precise manual aim', () => {
  it('flies straight through the sighted point, in height as well', () => {
    const a = range();
    const sight = { x: 15, y: 13.6, h: 0.9 };
    let crossed: { y: number; h: number } | null = null;
    let last: Bolt | null = null;
    shootAt(a, sight, (b) => {
      if (last && last.x < sight.x && b.x >= sight.x) {
        const k = (sight.x - last.x) / (b.x - last.x);
        crossed = { y: last.y + (b.y - last.y) * k, h: last.h! + (b.h! - last.h!) * k };
      }
      last = structuredClone(b);
    });
    expect(crossed).not.toBeNull();
    expect(crossed!.y).toBeCloseTo(sight.y, 4);
    expect(crossed!.h).toBeCloseTo(sight.h, 4);
  });

  it('misses a foe when the arrow passes over its head: aiming matters', () => {
    const a = range('skeleton');
    const { lost, events } = shootAt(a, { x: FOE.x, y: FOE.y, h: aim.drawnHeight(a.foe) + 0.35 });
    expect(lost).toBe(0);
    expect(only(events, 'hit').length + only(events, 'headshot').length).toBe(0);
  });

  it('hits a short beast when aimed down at it, though the flat missile height passes over its back', () => {
    const a = range('magmahound');
    expect(aim.drawnHeight(a.foe)).toBeLessThan(1.12);
    const { lost, events } = shootAt(a, { x: FOE.x - 0.3, y: FOE.y, h: 0.6 });
    expect(lost).toBeGreaterThan(0);
    expect(only(events, 'headshot')).toHaveLength(0); // a beast has no head to aim for
  });

  it('keeps the flat missile path for a shot without a sight (overhead view)', () => {
    const a = range('skeleton');
    let seen: Bolt | null = null;
    const { lost } = shootAt(a, undefined, (b) => (seen ??= structuredClone(b)));
    expect(lost).toBeGreaterThan(0);
    expect(seen!.h).toBeUndefined();
    expect(seen!.vh).toBeUndefined();
  });

  it('stops an arrow sent into the floor where it meets the floor', () => {
    const a = range();
    const { events, lost } = shootAt(a, { x: 13, y: 13, h: 0 });
    const stop = only(events, 'boltStopped')[0];
    expect(stop).toBeDefined();
    expect(stop.x).toBeGreaterThan(12.4);
    expect(stop.x).toBeLessThan(13.4);
    expect(lost).toBe(0);
  });

  it('ignores a sight that could only steer the shot sideways or behind, and shoots ahead', () => {
    const a = range('skeleton');
    const sight = { x: ARCHER.x - 5, y: ARCHER.y, h: 1.3 };
    const events = [...a.step(1 / 60, { aim: 0, attack: true, sight }), ...a.step(1, { aim: 0, sight })];
    expect(only(events, 'hit').some((e) => e.targetId === a.foe.id)).toBe(true);
    expect(only(events, 'headshot')).toHaveLength(0);
  });
});

describe('headshots', () => {
  it('does half as much again for an arrow to the head of an ordinary foe, and says so', () => {
    const body = range();
    const chest = shootAt(body, { x: FOE.x, y: FOE.y, h: 1.0 });
    const head = range();
    const h = headOf(head.foe);
    const top = shootAt(head, { x: h.x, y: h.y, h: h.h });
    expect(chest.lost).toBeGreaterThan(0);
    expect(only(chest.events, 'headshot')).toHaveLength(0);
    const shot = only(top.events, 'headshot');
    expect(shot).toHaveLength(1);
    expect(shot[0]).toMatchObject({ actorId: head.me.id, targetId: head.foe.id, times: aim.HEADSHOT });
    expect(top.lost / chest.lost).toBeCloseTo(aim.HEADSHOT, 1);
  });

  it('counts only the head: the shoulder just below it is a body shot', () => {
    const a = range();
    const h = headOf(a.foe);
    const { events, lost } = shootAt(a, { x: a.foe.x, y: a.foe.y, h: h.h - h.r - 0.12 });
    expect(lost).toBeGreaterThan(0);
    expect(only(events, 'headshot')).toHaveLength(0);
  });

  it('gives a boss the smaller extra share', () => {
    const a = arena({ classId: 'archer', foes: [['warlord', FOE.x, FOE.y]], at: ARCHER, still: true });
    const foe = a.foes[0];
    expect(aim.headshotAt(foe, aim.headOf(foe)!.x, aim.headOf(foe)!.y, aim.headOf(foe)!.h)).toBe(aim.BOSS_HEADSHOT);
    expect(aim.headshotAt(foe, foe.x, foe.y, 1)).toBe(1);
  });

  it('works the same for a guest of a hosted party, whose sight comes over the wire', () => {
    const a = range();
    const guest = a.sim.addPlayer('p2', 'archer') as PlayerState;
    Object.assign(guest, { x: ARCHER.x, y: ARCHER.y + 2, facing: 0 });
    const h = headOf(a.foe);
    const wire = JSON.parse(JSON.stringify({ ...NO_INPUT, aim: Math.atan2(h.y - guest.y, h.x - guest.x), attack: true, sight: { x: h.x, y: h.y, h: h.h } }));
    const events: SimEvent[] = [];
    for (let i = 0; i < 60; i++) {
      const now = a.sim.step({ p1: { ...NO_INPUT, aim: 0 }, p2: cleanInput({ ...wire, attack: i === 0 }, guest.facing) });
      expect(broken(a.sim, now)).toBeNull();
      events.push(...now);
      Object.assign(a.foe, { x: FOE.x, y: FOE.y, kx: 0, ky: 0, cooldown: 9, think: 9, trick: 9, targetId: null });
    }
    expect(only(events, 'headshot').map((e) => e.actorId)).toEqual([guest.id]);
  });
});

describe('what comes in over the wire', () => {
  it('keeps a sane sight and drops one that is not three finite numbers, never leaving NaN in the air', () => {
    const base = { ...NO_INPUT, aim: 0.5 };
    expect(cleanInput({ ...base, sight: { x: 1, y: 2, h: 1.3 } }, 0).sight).toEqual({ x: 1, y: 2, h: 1.3 });
    for (const sight of [{ x: NaN, y: 2, h: 1 }, { x: 1, y: Infinity, h: 1 }, { x: 1, y: 2 }, { x: '1', y: 2, h: 1 }, 'here', null, 7]) {
      expect(cleanInput({ ...base, sight }, 0)).not.toHaveProperty('sight');
    }
    expect(cleanInput(base, 0)).toEqual(base);
    const a = range();
    for (const sight of [{ x: NaN, y: 2, h: 1 }, { x: 1e300, y: 1e300, h: 1e300 }, { x: a.me.x, y: a.me.y, h: 1 }]) {
      const now = a.sim.step({ p1: cleanInput({ ...base, aim: 0, attack: true, sight }, 0) });
      expect(broken(a.sim, now)).toBeNull();
      for (const b of a.sim.state.bolts) expect([b.x, b.y, b.vx, b.vy, b.h ?? 0, b.vh ?? 0].every(Number.isFinite)).toBe(true);
      a.step(1);
    }
  });
});

describe('the crosshair in the shoulder view', () => {
  /** The camera the game would have, looking along yaw and pitch from behind the archer. */
  function view(me: { x: number; y: number }, yaw: number, pitch: number) {
    const eye = followCamera(new THREE.Vector3(me.x, 1.47, me.y), yaw, pitch, 4, []).position;
    return { eye, dir: lookDirection(yaw, pitch) };
  }
  /** The yaw and pitch that put the centre of the screen on a point, found as a player would, by nudging. */
  function lookAt(me: { x: number; y: number }, at: { x: number; y: number; h: number }) {
    let yaw = Math.PI / 2, pitch = 0;
    for (let i = 0; i < 60; i++) {
      const { eye } = view(me, yaw, pitch);
      const dx = at.x - eye.x, dz = at.y - eye.z, dh = at.h - eye.y;
      yaw = Math.atan2(dx, -dz);
      pitch = Math.atan2(dh, Math.hypot(dx, dz));
    }
    return { yaw, pitch, ...view(me, yaw, pitch) };
  }

  it('finds the head under the crosshair, and the arrow sent through it is a headshot', () => {
    const a = range();
    const h = headOf(a.foe);
    const { eye, yaw, pitch } = lookAt(a.me, h);
    const sight = shoulder.crosshairSight(eye, yaw, pitch, a.me, [{ foe: a.foe, x: a.foe.x, y: a.foe.y }], (ax, ay, bx, by) => a.sim.map.clearShot(ax, ay, bx, by), 13);
    expect(sight.x).toBeLessThan(a.foe.x); // the near side of the body, not its middle
    const dir = Math.atan2(sight.y - a.me.y, sight.x - a.me.x);
    const events = [...a.step(1 / 60, { aim: dir, attack: true, sight }), ...a.step(1, { aim: dir, sight })];
    expect(only(events, 'headshot')).toHaveLength(1);
  });

  it('stops at a wall, or reaches the far end of the shot, and never chooses a target for the player', () => {
    const a = range();
    // Looking along the room to its eastern edge (the final open tile ends at x = 30).
    Object.assign(a.foe, { y: 18 });
    const { eye, yaw, pitch } = lookAt(a.me, { x: 28, y: 13, h: 1.4 });
    const sight = shoulder.crosshairSight(eye, yaw, pitch, a.me, [{ foe: a.foe, x: a.foe.x, y: a.foe.y }], (ax, ay, bx, by) => a.sim.map.clearShot(ax, ay, bx, by), 40);
    expect(sight.x).toBeCloseTo(30, 2);
    expect(sight.y).toBeCloseTo(13, 0);
    const short = shoulder.crosshairSight(eye, yaw, pitch, a.me, [], () => true, 5);
    expect(Math.hypot(short.x - a.me.x, short.y - a.me.y)).toBeGreaterThan(5);
    expect([short.x, short.y, short.h].every(Number.isFinite)).toBe(true);
  });

  it('lands on the floor when looking down at it', () => {
    const a = range();
    const { eye, yaw, pitch } = lookAt(a.me, { x: 13, y: 13, h: 0 });
    const sight = shoulder.crosshairSight(eye, yaw, pitch, a.me, [], () => true, 13);
    expect(sight.h).toBeCloseTo(0, 6);
    expect(sight.x).toBeCloseTo(13, 2);
  });

  it('keeps bow aim pointing forward when a steep centre ray meets the floor behind it', () => {
    const yaw = Math.PI / 2, pitch = -1.15;
    const eye = new THREE.Vector3(ARCHER.x - 1, 0.3, ARCHER.y + 0.48);
    const raw = shoulder.crosshairSight(eye, yaw, pitch, ARCHER, [], () => true, 13);
    expect(raw.x).toBeLessThan(ARCHER.x);
    const shot = shoulder.bowReticle(ARCHER, yaw, raw);
    expect(shot.aim).toBeCloseTo(0);
    expect(aim.sightLine(aim.muzzleOf(ARCHER, shot.aim), shot.aim, shot.sight)?.climb).toBeLessThan(-1);
  });
});
