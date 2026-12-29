/**
 * Steps. A foot that has been set down stays where it is, in the world, until it is lifted, and it comes down where the body will be by
 * then: so nobody slides. Walking, the body rides on its legs; doing anything else, the feet go where the pose wants them, a step at a time.
 *
 * Spots are given as the rules give them (x east, y south, metres, angles clockwise from east). The pose is in the figure's own space:
 * x forwards, y to its left, z up, angles in degrees and the other way about.
 */
import { AT, type Key, type Pose, type RigShape } from './rig';

/** How a figure walks, as its poses were drawn. What is not given is as below. */
export interface Walk {
  reach?: number;
  lift?: number;
  bob?: number;
  twist?: number;
  lean?: number;
  sway?: number;
  arm?: number;
  drop?: number;
  wind?: number;
  half?: number;
}
const USUAL: Required<Walk> = { reach: 0.33, lift: 0.12, bob: 0.022, twist: 7, lean: 9, sway: 0.018, arm: 0.05, drop: 0.05, wind: 0, half: 0.12 };

export interface Foot {
  /** 1 for the left, -1 for the right. */
  readonly side: 1 | -1;
  /** Where it stands, or is at the moment, and which way it points. */
  x: number;
  y: number;
  yaw: number;
  up: boolean;
  /** Its place in the cycle: down from 0, up from `split`, and down again at 1. */
  at: number;
  split: number;
  /** Where it was lifted. */
  x0: number;
  y0: number;
  yaw0: number;
  /** A single step: how far along it is, and how long it takes. Below 0 while there is none. */
  step: number;
  takes: number;
}

const DEG = 180 / Math.PI;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const smooth = (t: number): number => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};
/** How much of the way to go in dt, at a given eagerness. */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** From the ankle to the ball of the foot and back to the heel, and how high the ankle is: the foot rolls over these. */
const BALL = 0.13;
const HEEL = 0.05;

export interface Body {
  x: number;
  y: number;
  /** Which way the chest looks. */
  yaw: number;
}

export class Gait {
  readonly feet: [Foot, Foot];
  /** How fast it is going, evened out, and how fast that changes. */
  vx = 0;
  vy = 0;
  ax = 0;
  ay = 0;
  /** Radians a second it is turning. */
  spin = 0;
  /** 0 standing, 1 walking or running at full stretch: how much of the walk there is in the pose. */
  pace = 0;
  /** Which feet came down since last time, for the sound of it. */
  readonly fell: Foot[] = [];
  /** 0..1 through two steps, from the moment the left foot comes down. */
  phase = 0;
  /** How far the hips are turned from the chest, towards where it is going. */
  private hips = 0;
  private back = false;
  private last: Body | null = null;
  private sink = 0;
  // Steering can cancel the velocity vector without stopping the stride.
  private cadence = 0;

  constructor(
    private readonly rig: RigShape,
    /** How much larger than its bones the figure is drawn. */
    private readonly scale: number,
    private readonly player = false,
  ) {
    const foot = (side: 1 | -1): Foot => ({ side, x: 0, y: 0, yaw: 0, up: false, at: 0, split: 0.6, x0: 0, y0: 0, yaw0: 0, step: -1, takes: 0.2 });
    this.feet = [foot(1), foot(-1)];
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vy);
  }

  /** Puts everything where the pose has it, as if it had always stood there. */
  reset(b: Body, q: Pose): void {
    this.last = { ...b };
    this.vx = this.vy = this.ax = this.ay = this.spin = this.pace = this.hips = this.sink = 0;
    this.cadence = this.phase = 0;
    this.idle = true;
    this.back = false;
    for (const f of this.feet) {
      this.wish(b, q, f);
      f.x = this.wx;
      f.y = this.wy;
      f.yaw = this.wyaw;
      f.up = false;
      f.step = -1;
    }
  }

  // Where the pose has a foot, in the world.
  private wx = 0;
  private wy = 0;
  private wyaw = 0;
  private wish(b: Body, q: Pose, f: Foot): void {
    const at = f.side > 0 ? AT.footL : AT.footR;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const ahead = (q[AT.root] + q[at]) * this.scale;
    const left = (q[AT.root + 1] + q[at + 1]) * this.scale;
    this.wx = b.x + ahead * c + left * s;
    this.wy = b.y + ahead * s - left * c;
    this.wyaw = b.yaw - q[f.side > 0 ? AT.splayL : AT.splayR] / DEG;
  }

  /** Writes a foot into the pose: where it is, how far off the ground and how tilted. */
  private write(b: Body, q: Pose, f: Foot, up: number, tilt: number): void {
    const at = f.side > 0 ? AT.footL : AT.footR;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const h = this.rig.ankle;
    // Heel up, it turns about its ball; toes up, about its heel.
    const a = Math.abs(tilt) / DEG;
    const arm = tilt > 0 ? BALL : HEEL;
    const along = tilt > 0 ? arm * (1 - Math.cos(a)) + h * Math.sin(a) : -arm * (1 - Math.cos(a)) - h * Math.sin(a);
    const rise = arm * Math.sin(a) + h * (Math.cos(a) - 1);
    const dx = (f.x - b.x) / this.scale;
    const dy = (f.y - b.y) / this.scale;
    const turn = f.yaw - b.yaw;
    q[at] = dx * c + dy * s + along * Math.cos(turn) - q[AT.root];
    q[at + 1] = dx * s - dy * c - along * Math.sin(turn) - q[AT.root + 1];
    q[at + 2] = up + rise;
    q[f.side > 0 ? AT.toeL : AT.toeR] = tilt;
    q[f.side > 0 ? AT.splayL : AT.splayR] = -wrap(turn) * DEG;
  }

  private land(f: Foot): void {
    f.up = false;
    f.step = -1;
    this.fell.push(f);
  }

  /**
   * One frame on.
   * q: the pose it would hold standing still; what the walk does is worked into it.
   * walk: how it walks, or null if it is doing something that says itself where the feet belong.
   * loose: 0..1, how far the feet do just as the pose says, as in a roll or a leap.
   * hold: how far off a foot may be before it takes a step to where the pose wants it, in metres.
   */
  update(b: Body, q: Pose, dt: number, walk: Walk | null, loose = 0, hold = 0.1): void {
    this.fell.length = 0;
    const { last } = this;
    if (!last || Math.hypot(b.x - last.x, b.y - last.y) > 1.6) return this.reset(b, q);
    if (dt <= 0) return this.rest(b, q, walk, loose);

    const nx = (b.x - last.x) / dt;
    const ny = (b.y - last.y) / dt;
    const k = ease(18, dt);
    const ox = this.vx;
    const oy = this.vy;
    this.vx += (nx - ox) * k;
    this.vy += (ny - oy) * k;
    const ka = ease(9, dt);
    this.ax += ((this.vx - ox) / dt - this.ax) * ka;
    this.ay += ((this.vy - oy) / dt - this.ay) * ka;
    this.spin += (wrap(b.yaw - last.yaw) / dt - this.spin) * ease(14, dt);
    last.x = b.x;
    last.y = b.y;
    last.yaw = b.yaw;

    this.cadence += (Math.hypot(nx, ny) - this.cadence) * k;
    const v = this.player ? this.cadence : this.speed;
    const going = !!walk && v > 0.35;
    this.pace += ((going ? clamp(v / (1.7 * Math.sqrt(this.scale)), 0.35, 1) : 0) - this.pace) * ease(going ? 12 : 9, dt);
    if (loose >= 1) this.follow(b, q, dt);
    else if (going) this.walk(b, q, dt, { ...USUAL, ...walk }, v);
    else {
      // A walk clip averages in the airborne poses. While the first position is still
      // arriving those heights are not a request to lift both feet at once.
      if (this.player && walk) q[AT.footL + 2] = q[AT.footR + 2] = 0;
      this.stand(b, q, dt, loose, hold);
    }
  }

  /** Nothing moves; the feet stay as they are. */
  private rest(b: Body, q: Pose, walk: Walk | null, loose: number): void {
    if (loose >= 1 || !this.last) return;
    const v = this.player ? this.cadence : this.speed;
    if (walk && v > 0.35) this.carry(b, q, { ...USUAL, ...walk }, v, 0);
    else for (const f of this.feet) this.write(b, q, f, f.step >= 0 ? this.stepUp(f) : 0, 0);
  }

  /** Off the ground, or falling: the pose has it all its own way. */
  private follow(b: Body, q: Pose, dt: number): void {
    this.hips *= 1 - ease(12, dt);
    this.sink *= 1 - ease(12, dt);
    for (const f of this.feet) {
      this.wish(b, q, f);
      f.x = this.wx;
      f.y = this.wy;
      f.yaw = this.wyaw;
      f.up = true;
      f.step = -1;
      f.at = 0.99;
    }
  }

  // Of the walk at this moment, worked out in walk() and used by carry().
  private long = 1;
  private down = 0.6;
  private run = 0;
  private along = 1;
  private legs = 0;

  private walk(b: Body, q: Pose, dt: number, w: Required<Walk>, v: number): void {
    const s = this.scale;
    const way = Math.atan2(this.vy, this.vx);
    const rel = wrap(way - b.yaw);
    // Beyond the shoulder one goes backwards rather than cross one's legs.
    this.back = Math.abs(rel) > (this.back ? 1.65 : 1.95);
    const legs = this.back ? wrap(rel - Math.PI) : rel;
    this.hips += (clamp(legs * 0.62, -0.95, 0.95) - this.hips) * ease(11, dt);
    const askew = Math.cos(legs - this.hips);
    this.legs = legs;
    const blend = this.player && !this.idle ? ease(20, dt) : 1;
    this.along += (askew * (this.back ? -1 : 1) - this.along) * blend;
    const stride = Math.max(0.5 * s, 1.45 * s * Math.sqrt(v / (1.4 * Math.sqrt(s))) * (0.62 + 0.38 * askew * askew) * (this.back ? 0.8 : 1));
    this.long += (stride - this.long) * blend;
    let down = clamp(0.62 - 0.095 * (v / Math.sqrt(s) - 1.4), 0.34, 0.66);
    down = Math.min(down, (2 * 0.42 * s) / this.long);
    this.down = down;
    this.run = smooth((0.56 - down) / 0.18);

    const [l, r] = this.feet;
    // Setting off: whichever foot is further behind goes first.
    if (l.step >= 0 || r.step >= 0 || (this.idle && !l.up && !r.up)) {
      const c = Math.cos(way);
      const sn = Math.sin(way);
      const behind = (f: Foot) => (f.x - b.x) * c + (f.y - b.y) * sn;
      const first = l.step >= 0 ? l : r.step >= 0 ? r : behind(l) < behind(r) ? l : r;
      const other = first === l ? r : l;
      first.at = down;
      other.at = (down + 0.5) % 1 > down ? down * 0.45 : (down + 0.5) % 1;
      if (first.step >= 0) {
        // It is in the air already: it goes on from there.
        first.at = down + (1 - down) * Math.min(0.6, first.step);
        first.up = true;
        first.split = down;
        first.step = -1;
      }
      other.step = -1;
      if (other.up) other.at = Math.max(other.at, down);
      this.idle = false;
    }
    const go = (v / this.long) * dt;
    const lead = l.at;
    for (const f of this.feet) {
      f.at += go;
      // The two keep half a cycle apart.
      if (f === r) f.at += wrap((lead + 0.5 - r.at) * 2 * Math.PI) / (2 * Math.PI) * ease(5, dt);
      const far = Math.hypot(f.x - b.x, f.y - b.y);
      if (!f.up && (f.at >= down || far > 0.62 * s)) {
        f.up = true;
        f.at = Math.max(f.at, down);
        f.split = Math.min(f.at, 0.9);
        f.x0 = f.x;
        f.y0 = f.y;
        f.yaw0 = f.yaw;
      }
      if (f.up) {
        const t = clamp((f.at - f.split) / (1 - f.split), 0, 1);
        const left = Math.max(0, 1 - f.at) * this.long;
        // Half a stride's worth of standing ahead of where the body will be, and to its own side of it.
        const a = left + (down * this.long) / 2;
        // The smoothed velocity divided by cadence shortens the prediction through a pivot
        // rather than flinging a lifted foot a full stride in the opposite direction.
        const c = this.vx / v;
        const sn = this.vy / v;
        const turned = b.yaw + this.hips;
        const wide = w.half * s * (1 - 0.35 * this.run) * (1 - 0.25 * (1 - askew * askew));
        const x1 = b.x + c * a + Math.sin(turned) * f.side * wide;
        const y1 = b.y + sn * a - Math.cos(turned) * f.side * wide;
        const e = smooth(t);
        // If the target changes mid-swing the foot has only the remaining time to get there.
        // Plant where it actually reached, so the footprint and landing sound agree.
        const dx = f.x0 + (x1 - f.x0) * e - f.x;
        const dy = f.y0 + (y1 - f.y0) * e - f.y;
        const travel = this.player ? Math.min(1, (9 * s * dt) / Math.max(1e-6, Math.hypot(dx, dy))) : 1;
        f.x += dx * travel;
        f.y += dy * travel;
        const out = ((f.side > 0 ? 10 : -10) * (1 - 0.4 * this.run)) / DEG;
        f.yaw = f.yaw0 + wrap(turned - out - f.yaw0) * smooth(Math.min(1, t * 1.25));
        if (f.at >= 1) {
          f.at -= 1;
          this.land(f);
        }
      } else if (f.at >= 1) f.at -= 1;
    }
    this.phase = ((l.at % 1) + 1) % 1;
    this.carry(b, q, w, v, dt);
  }
  private idle = true;

  /** Works the walk into the pose: feet, hips, back and arms. */
  private carry(b: Body, q: Pose, w: Required<Walk>, v: number, dt: number): void {
    const { run, down, along, pace, phase } = this;
    const TAU = Math.PI * 2;
    const roll = Math.abs(along);
    const off = along > 0 ? (34 + 18 * run) * roll : 9;
    const on = along > 0 ? -(15 - 4 * run) * roll : 15;
    const vigour = clamp(v / (2.6 * Math.sqrt(this.scale)), 0.4, 1.35);
    const lift = w.lift * (0.8 + 0.75 * run) * (0.6 + 0.4 * vigour);
    for (const f of this.feet) {
      let tilt: number;
      let up = 0;
      if (f.up) {
        const t = clamp((f.at - f.split) / (1 - f.split), 0, 1);
        tilt = off + (on - off) * smooth(t / 0.82);
        up = lift * Math.sin(Math.PI * t ** 0.85);
      } else {
        const t = clamp(f.at / down, 0, 1);
        tilt = t < 0.2 ? on * (1 - t / 0.2) : t > 0.52 ? off * smooth((t - 0.52) / 0.48) : 0;
      }
      this.write(b, q, f, up, tilt * pace);
    }
    const middle = TAU * (phase - down / 2);
    // Walking one is highest with a leg straight below, running lowest.
    const bob = w.bob * (1 - 2.3 * run) * Math.cos(2 * middle) * vigour;
    const swing = Math.cos(TAU * phase);
    const add = (k: Key, by: number, i = 0) => (q[AT[k] + i] += by * pace);
    add('drop', w.drop - q[AT.drop] - bob);
    add('sway', w.sway * Math.cos(middle));
    const hips = -this.hips * DEG;
    const forward = this.player ? smooth((along + 0.6) / 1.2) : along < 0 ? 0 : 1;
    const twist = w.twist * (0.8 + 0.35 * run) * Math.min(1, vigour) * (2 * forward - 1);
    add('pelvis_yaw', hips - twist * swing);
    add('chest_yaw', -hips + twist * 1.7 * swing);
    add('head_yaw', -twist * 0.7 * swing);
    add('pelvis_roll', 2.4 * Math.cos(middle) * vigour);
    add('chest_roll', -1.8 * Math.cos(middle) * vigour);
    // It leans the way it goes.
    const rel = this.back ? this.legs + Math.PI : this.legs;
    const lean = w.lean * vigour * (this.player ? this.speed / v : 1);
    add('chest_pitch', lean * Math.cos(rel) * (this.back ? 0.35 : 1));
    add('head_pitch', -lean * 0.7 * Math.cos(rel) * (this.back ? 0.35 : 1));
    add('chest_roll', lean * 0.45 * Math.sin(rel));
    const arm = w.arm * (1 + 0.7 * run) * Math.min(1.2, vigour) * (1.6 * forward - 0.6);
    add('handR', arm * swing);
    add('handL', -arm * swing);
    const jog = 0.018 * vigour;
    add('handR', jog * Math.cos(2 * middle + 0.6), 2);
    add('handL', jog * Math.cos(2 * middle + 1.4), 2);
    add('wind', w.wind + 0.035 * v);
    this.reach(q, 0.99, dt);
  }

  private stepUp(f: Foot): number {
    return 0.075 * Math.sin(Math.PI * clamp(f.step, 0, 1));
  }

  /** Standing, striking, holding: a foot that is too far from where the pose wants it takes a step there, one after the other. */
  private stand(b: Body, q: Pose, dt: number, loose: number, hold: number): void {
    this.idle = true;
    this.hips *= 1 - ease(9, dt);
    const [l, r] = this.feet;
    const s = this.scale;
    let worst: Foot | null = null;
    let most = 1;
    for (const f of this.feet) {
      this.wish(b, q, f);
      const far = Math.hypot(f.x - this.wx, f.y - this.wy);
      const round = Math.abs(wrap(f.yaw - this.wyaw));
      if (f.up && f.step < 0) {
        // It was in mid-stride when the walking stopped.
        f.step = 0.3;
        f.takes = 0.16;
        f.x0 = f.x;
        f.y0 = f.y;
        f.yaw0 = f.yaw;
      }
      if (f.step >= 0) continue;
      const need = Math.max(far / (hold * s), round / 0.62);
      if (need > most) {
        most = need;
        worst = f;
      }
    }
    const busy = l.step >= 0 || r.step >= 0;
    if (worst && (!busy || most > 2.4)) {
      this.wish(b, q, worst);
      const far = Math.hypot(worst.x - this.wx, worst.y - this.wy) / s;
      worst.step = 0;
      worst.up = true;
      worst.takes = clamp(0.13 + 0.16 * far, 0.13, 0.26) * (hold < 0.1 ? 1.15 : 0.8);
      worst.x0 = worst.x;
      worst.y0 = worst.y;
      worst.yaw0 = worst.yaw;
    }
    for (const f of this.feet) {
      this.wish(b, q, f);
      const at = f.side > 0 ? AT.footL : AT.footR;
      const raised = q[at + 2];
      if (raised > 0.02 || loose > 0) {
        // The pose has this foot in the air: it goes along with the pose.
        const k = ease(26, dt);
        f.x += (this.wx - f.x) * k;
        f.y += (this.wy - f.y) * k;
        f.yaw += wrap(this.wyaw - f.yaw) * k;
        f.up = true;
        f.step = 0.7;
        // Resume from the actual ankle, not a previous step's take-off (or the map origin).
        f.x0 = f.x;
        f.y0 = f.y;
        f.yaw0 = f.yaw;
        const tilt = q[f.side > 0 ? AT.toeL : AT.toeR];
        this.write(b, q, f, raised, 0);
        q[f.side > 0 ? AT.toeL : AT.toeR] = tilt;
        continue;
      }
      if (f.step >= 0) {
        f.step += dt / f.takes;
        const e = smooth(f.step);
        f.x = f.x0 + (this.wx - f.x0) * e;
        f.y = f.y0 + (this.wy - f.y0) * e;
        f.yaw = f.yaw0 + wrap(this.wyaw - f.yaw0) * e;
        if (f.step >= 1) this.land(f);
      }
      // A pose may stand on its toes; then the heel is up where the foot is, too.
      const tiptoe = Math.max(0, q[f.side > 0 ? AT.toeL : AT.toeR]);
      this.write(b, q, f, f.step >= 0 ? this.stepUp(f) : 0, f.step >= 0 ? 14 * Math.sin(Math.PI * f.step) : tiptoe);
    }
    // Hips lie between where the feet point and where the chest looks.
    const mean = (wrap(l.yaw - b.yaw) + wrap(r.yaw - b.yaw)) / 2;
    const lag = clamp(mean, -0.6, 0.6) * 0.45 + this.hips;
    q[AT.pelvis_yaw] -= lag * DEG;
    q[AT.chest_yaw] += lag * DEG;
    this.reach(q, 0.99, dt);
  }

  /** Lets the hips down, within reason, as far as it takes for the legs that stand to reach the ground. */
  private reach(q: Pose, most: number, dt: number): void {
    const { hip_h, hip_w, thigh, shin, ankle } = this.rig;
    const leg = (thigh + shin) * most;
    let need = 0;
    const turn = q[AT.pelvis_yaw] / DEG;
    for (const f of this.feet) {
      if (f.up) continue;
      const at = f.side > 0 ? AT.footL : AT.footR;
      const hx = q[AT.shift] - Math.sin(turn) * f.side * hip_w;
      const hy = q[AT.sway] + Math.cos(turn) * f.side * hip_w;
      const flat = Math.hypot(q[at] - hx, q[at + 1] - hy);
      const tall = Math.sqrt(Math.max(0.09, leg * leg - flat * flat));
      const over = hip_h - 0.02 - (q[at + 2] + ankle) - tall;
      if (over > need) need = over;
    }
    const more = Math.max(0, Math.min(need - q[AT.drop], 0.16));
    this.sink += (more - this.sink) * ease(more > this.sink ? 30 : 12, dt);
    q[AT.drop] += this.sink;
  }
}
