import { secondsToTicks } from '../sim/config';
import type { Prng } from '../sim/prng';
import type { EntityState, Vec3 } from '../sim/types';
import { Navigator } from './navigation';
import type { Perch } from './perches';

const DEG = Math.PI / 180;
/** s between two thoughts about going up (it is a thing a player does now and then). */
const THINK_EVERY = 1.5;
/** Chance per thought, by style: the jumper loves it, the others do it sometimes. */
const CHANCE_JUMPER = 0.6;
const CHANCE_OTHER = 0.2;
/** m: perches further than this are not worth the walk. */
const MAX_WALK = 32;
/** s it gives up the walk there (plus a second per 4 m of the way), and stays on top. */
const WALK_TIMEOUT = 6;
// v3 M30 playtest: 5-12 -> 3-6 s (they stayed up there like campers).
const STAY_MIN = 3;
const STAY_MAX = 6;
/** s after one climb before it thinks of the next. */
const REST_MIN = 10;
const REST_MAX = 22;
/** m from the approach spot at which it starts the jump. */
const AT_APPROACH = 0.8;

export const ClimbPhase = { idle: 0, walk: 1, jump: 2, top: 3 } as const;
export type ClimbPhase = (typeof ClimbPhase)[keyof typeof ClimbPhase];

/** What the climb wants this tick (only fields it sets matter). */
export interface ClimbOrder {
  wish: { x: number; z: number };
  yaw: number;
  pitch: number;
  /** Look where it wants to (false: leave the view to the bot). */
  look: boolean;
  jump: boolean;
  fire: boolean;
  crouch: boolean;
  /** Hold the pistol (it climbs with the gun made for it). */
  pistol: boolean;
  /** Walk, do not sprint (the last steps onto the spot). */
  walk: boolean;
}

/**
 * Taking the high ground (v3 M29 playtest: "now and then bots go up a building with the
 * pistol jump"). Now and then, out of a fight, a bot walks to a perch near it, jumps
 * beside the face, shoots straight down twice and lands on top; it stays a few seconds,
 * looks over the arena (crouching at the edge now and then), then walks on, dropping down
 * where its route leads. In a fight it stands and shoots from up there. The rest of the
 * bot is unchanged: this only takes over the walk, the view out of a fight and the jump.
 */
export class Climber {
  phase: ClimbPhase = ClimbPhase.idle;
  private perch: Perch | null = null;
  private nav: Navigator;
  private ticks = 0;
  private walkLimit = 0;
  private thinkTicks = 0;
  private restTicks = 0;
  private shots = 0;
  private lookYaw = 0;
  private lookTicks = 0;
  private crouch = false;
  readonly order: ClimbOrder = {
    wish: { x: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    look: false,
    jump: false,
    fire: false,
    crouch: false,
    pistol: false,
    walk: false,
  };

  constructor(
    private readonly perches: readonly Perch[],
    nav: Navigator,
    private readonly center: { x: number; z: number },
  ) {
    this.nav = nav;
  }

  /** A new life: on the ground, nothing planned; the first climb a while later. */
  reset(rng: Prng): void {
    this.phase = ClimbPhase.idle;
    this.perch = null;
    this.restTicks = secondsToTicks(rng.range(4, 12));
  }

  /** Starts a climb to perch `i` now (tests and tools). */
  start(i: number, me: EntityState): void {
    const perch = this.perches[i];
    if (!perch) return;
    this.perch = perch;
    this.phase = ClimbPhase.walk;
    this.ticks = 0;
    this.walkLimit = secondsToTicks(WALK_TIMEOUT + flat(perch.approach, me.pos) / 4);
    this.nav.setGoal(me.pos, perch.waypoint);
  }

  /**
   * Per tick. `free`: out of a fight and not falling back (it may go up now). `jumper`:
   * its style. Returns the order, or null when the bot does as it would anyway.
   */
  update(
    me: EntityState,
    free: boolean,
    fighting: boolean,
    jumper: boolean,
    rng: Prng,
  ): ClimbOrder | null {
    const o = this.order;
    o.look = false;
    o.jump = false;
    o.fire = false;
    o.crouch = false;
    o.pistol = false;
    o.walk = false;
    o.wish.x = 0;
    o.wish.z = 0;
    if (this.restTicks > 0) this.restTicks--;
    if (this.phase === ClimbPhase.idle) {
      if (!free || this.restTicks > 0 || --this.thinkTicks > 0) return null;
      this.thinkTicks = secondsToTicks(THINK_EVERY);
      if (rng.next() >= (jumper ? CHANCE_JUMPER : CHANCE_OTHER)) return null;
      const pick = this.pick(me, rng);
      if (pick < 0) return null;
      this.start(pick, me);
    }
    const perch = this.perch as Perch;
    this.ticks++;
    if (this.phase === ClimbPhase.walk) {
      // Shot at on the way: forget it, fight like always.
      if (fighting || this.ticks > this.walkLimit) return this.stop(rng);
      const dx = perch.approach.x - me.pos.x;
      const dz = perch.approach.z - me.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 6) {
        o.wish.x = dx;
        o.wish.z = dz;
      } else {
        const wp = this.nav.steer(me.pos);
        o.wish.x = (wp ?? perch.approach).x - me.pos.x;
        o.wish.z = (wp ?? perch.approach).z - me.pos.z;
      }
      o.pistol = true;
      // The last steps walking (not sprinting), facing the wall.
      if (d < 4) {
        o.walk = true;
        o.look = true;
        o.yaw = perch.faceYaw;
        o.pitch = 0;
      }
      const still = Math.hypot(me.vel.x, me.vel.z) < 4.5;
      if (d < AT_APPROACH && me.onGround && still && me.charges >= 2) {
        this.phase = ClimbPhase.jump;
        this.ticks = 0;
        this.shots = 0;
        o.wish.x = 0;
        o.wish.z = 0;
      }
      return o;
    }
    if (this.phase === ClimbPhase.jump) {
      o.pistol = true;
      o.look = true;
      o.yaw = perch.faceYaw;
      o.pitch = -84 * DEG;
      if (this.ticks === 1) o.jump = true;
      // Two shots straight down: one right after leaving the ground, one as it slows.
      if (!me.onGround && me.charges > 0) {
        if (this.shots === 0 && this.ticks >= 4) {
          o.fire = true;
          this.shots++;
        } else if (this.shots === 1 && me.vel.y < 2.5 && me.pos.y < perch.top + 0.3) {
          o.fire = true;
          this.shots++;
        }
      }
      // Over the edge: lean in onto the top.
      if (me.pos.y > perch.top - 0.6 || this.shots === 2) {
        o.wish.x = perch.stand.x - me.pos.x;
        o.wish.z = perch.stand.z - me.pos.z;
      }
      if (me.onGround && this.ticks > 8) {
        if (me.pos.y > perch.top - 0.2) {
          this.phase = ClimbPhase.top;
          this.ticks = 0;
          this.lookTicks = 0;
          this.lookYaw = Math.atan2(-(this.center.x - me.pos.x), -(this.center.z - me.pos.z));
        } else return this.stop(rng); // did not make it: try again some other time
      }
      return o;
    }
    // On top: to the middle of it, then watch the arena; in a fight stand and shoot.
    if (this.ticks > secondsToTicks(this.stay) || me.pos.y < perch.top - 0.5) return this.stop(rng);
    if (fighting) {
      o.crouch = this.crouch;
      return o;
    }
    const dx = perch.stand.x - me.pos.x;
    const dz = perch.stand.z - me.pos.z;
    if (Math.hypot(dx, dz) > 0.7) {
      o.wish.x = dx;
      o.wish.z = dz;
    }
    if (--this.lookTicks <= 0) {
      this.lookTicks = secondsToTicks(rng.range(1, 2.5));
      const toCenter = Math.atan2(-(this.center.x - me.pos.x), -(this.center.z - me.pos.z));
      this.lookYaw = toCenter + rng.spread(70 * DEG);
      this.crouch = rng.next() < 0.3;
    }
    o.look = true;
    o.yaw = this.lookYaw;
    o.pitch = -8 * DEG;
    o.crouch = this.crouch;
    return o;
  }

  /** The view was not down yet: the shot comes on a later tick. */
  retryShot(): void {
    this.shots = Math.max(0, this.shots - 1);
  }

  /** s it stays on top this time (rolled when it starts). */
  private stay = STAY_MIN;

  private stop(rng: Prng): null {
    this.phase = ClimbPhase.idle;
    this.perch = null;
    this.crouch = false;
    this.restTicks = secondsToTicks(rng.range(REST_MIN, REST_MAX));
    this.stay = rng.range(STAY_MIN, STAY_MAX);
    return null;
  }

  /** A perch within walking range, better ones (more view, nearer) more often. */
  private pick(me: EntityState, rng: Prng): number {
    let total = 0;
    const weights: number[] = [];
    for (const p of this.perches) {
      const d = flat(p.approach, me.pos);
      const w = d > MAX_WALK || me.pos.y > p.top - 0.5 ? 0 : p.overlook * (1 - d / MAX_WALK);
      weights.push(w);
      total += w;
    }
    if (total <= 0) return -1;
    let r = rng.next() * total;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i] as number;
      if (r <= 0 && (weights[i] as number) > 0) return i;
    }
    return -1;
  }
}

function flat(a: Readonly<Vec3>, b: Readonly<Vec3>): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
