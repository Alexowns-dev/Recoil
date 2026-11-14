import { secondsToTicks, TICK_DT, WeaponId, type BotDifficulty } from '../sim/config';
import type { Prng } from '../sim/prng';
import type { EntityState, Vec3 } from '../sim/types';
import type { Personality } from './personality';

const DEG = Math.PI / 180;
/**
 * Share of the first aim error left once the aim has settled, up close and at range (bot
 * milestone: the error now drifts all the time instead of being rolled in windows, so a
 * settled bot no longer hits every shot of a window and misses every shot of the next).
 */
const SETTLED_NEAR = 1;
const SETTLED_FAR = 0.35;
/** s: how fast the aim error wanders (a hand drifting around the target). */
const DRIFT_TAU = 0.3;
/** The share of the drift kept per tick, and the fresh share (unit variance kept). */
const DRIFT_KEEP = Math.exp(-TICK_DT / DRIFT_TAU);
const DRIFT_NEW = Math.sqrt(1 - DRIFT_KEEP * DRIFT_KEEP);
/** Factor on the error when only part of the target shows (its head over cover). */
const COVER_ERROR = 1.3;
/** m: closer than this the bot shoots hastily, from `CARE_FULL` on it takes its time. */
const CARE_FROM = 12;
const CARE_FULL = 22;
/** m: beyond this the SMG closes in (its damage falls off from 12 to 28 m). */
const SMG_REACH = 22;
/** m: beyond this the bot aims down sights with the pistol and the SMG too. */
const ADS_RANGE = 14;
/** m: beyond this it aims down sights with the SMG (its hip spray is wide; bot milestone). */
const SMG_ADS_RANGE = 6;

/** What the fight wants this tick, besides the view and the move wish. */
export interface FightIntent {
  /** Far beyond its fight range (or out of the SMG's reach): it closes in. */
  far: boolean;
  /** Aim down sights. */
  ads: boolean;
  /**
   * It is ready to shoot: up close at once, at range once its aim had time to settle
   * (it never peeks at whether the shot would really hit).
   */
  onTarget: boolean;
}

/**
 * How a bot fights once it has reacted (M7, rebuilt in v2 M22 and in the bot milestone):
 * where it wants to aim and how it moves. Its aim error wanders smoothly around the target
 * (each shot hits or misses on its own, no streaks of certain hits), larger right after it
 * spots the target and settling with the difficulty's `settle` time. A target that moves
 * across its view widens the error by its angular speed times `trackJitter`; a target
 * that shows only its head over cover too; so do the bot's own running and stress. Up close
 * it shoots as soon as its aim arrives; at range it waits for the aim to settle first (less
 * with pressure); it aims down sights and stands still to shoot; with the SMG it walks in.
 * Its view kick is pulled down.
 */
export class Fighter {
  /** Standing still to shoot, it crouches (careful players). */
  crouchShoot = false;
  /** The wandering aim error, in units of its spread (unit variance). */
  private driftYaw = 0;
  private driftPitch = 0;
  /** Ticks since it spotted the target (the aim settles with time). */
  private settleTicks = 0;
  private strafeDir = 1;
  private strafeTicks = 0;
  /** This stretch it walks in instead of standing to shoot beyond its range. */
  private advance = false;
  private readonly intent: FightIntent = { far: false, ads: false, onTarget: false };

  /** Side-step the other way (an edge on this side). */
  flip(): void {
    this.strafeDir = -this.strafeDir;
  }

  /** A new target acquisition: a fresh, unsettled error. */
  acquire(rng: Prng): void {
    this.settleTicks = 0;
    this.driftYaw = rng.spread(1);
    this.driftPitch = rng.spread(1);
  }

  /**
   * Writes the wanted view into `view` and changes the move wish `wish` (world x/z).
   */
  update(
    me: EntityState,
    aimAt: Readonly<Vec3>,
    eye: Readonly<Vec3>,
    s: BotDifficulty,
    p: Personality,
    stress: number,
    rng: Prng,
    wish: { x: number; z: number },
    view: { yaw: number; pitch: number },
    /** m above the target's feet it aims at (its chest, or the head if only that shows). */
    aimHeight = s.aimHeight,
    /** Factor on the aim error (a target in the air is harder to hit). */
    hardness = 1,
    /** rad/s the target moves across its view (strafing, jumping, sliding). */
    motion = 0,
    /** This fight's plan is a push: it closes in while it shoots. */
    push = false,
    /**
     * Battle Royale: it is breaking off (to heal, duck, flank or leave). It keeps going while
     * it shoots back, never stops or aims down sights (bots-tougher: it stood in the open).
     */
    flee = false,
  ): FightIntent {
    // Aim where the target was a moment ago: moving targets are harder to hit.
    const dx = aimAt.x - eye.x;
    const dy = aimAt.y + aimHeight - eye.y;
    const dz = aimAt.z - eye.z;
    const dist = Math.hypot(dx, dz);
    // Up close a player shoots hastily (the error is re-rolled often and never settles,
    // like the M7 bots); at range it takes its time. `care` blends between the two.
    const care = Math.max(0, Math.min(1, (dist - CARE_FROM) / (CARE_FULL - CARE_FROM)));
    // The error wanders: most of the last tick's, a little fresh (unit variance kept).
    this.driftYaw = this.driftYaw * DRIFT_KEEP + rng.spread(1) * DRIFT_NEW;
    this.driftPitch = this.driftPitch * DRIFT_KEEP + rng.spread(1) * DRIFT_NEW;
    this.settleTicks++;
    const floor = SETTLED_NEAR + (SETTLED_FAR - SETTLED_NEAR) * care;
    const settle = floor + (1 - floor) * Math.exp(-(this.settleTicks * TICK_DT) / s.settle);
    // Running and gunning is less accurate, so is a stressed hand; cover hides the body.
    const own = Math.min(1, Math.hypot(me.vel.x, me.vel.z) / 8);
    const cover = aimHeight !== s.aimHeight ? COVER_ERROR : 1;
    const base = s.aimError * DEG * settle * (1 + s.moveSpread * own) * (1 + stress * 0.5);
    // A target moving across the view: tracking it is off by its angular speed times a
    // timing error (rewards strafing, jumps and slides at every distance alike).
    const track = motion * s.trackJitter;
    const spread = Math.sqrt(base * base + track * track) * hardness * cover;
    const trueYaw = Math.atan2(-dx, -dz);
    const truePitch = Math.atan2(dy, dist);
    // The shot goes where the view kick points: pull part of it back down.
    view.yaw = trueYaw + this.driftYaw * spread - me.punchYaw * s.recoilControl;
    view.pitch = truePitch + this.driftPitch * spread * 0.6 - me.punchPitch * s.recoilControl;

    // Trigger discipline: up close it fires as soon as its aim arrives, at range once the
    // aim had time to settle (with pressure sooner). It does not know where the shot lands.
    const wait = s.settle * care * (1 - s.pressure) * 1.5;
    const intent = this.intent;
    intent.onTarget = this.settleTicks * TICK_DT >= wait;

    const smg = me.weapon === WeaponId.smg;
    intent.far = dist > Math.max(22, s.rangeMax * p.rangeScale * 1.8) || (smg && dist > SMG_REACH);
    intent.ads =
      me.weapon === WeaponId.sniper ||
      (dist > (smg ? SMG_ADS_RANGE : ADS_RANGE) && me.weapon !== WeaponId.knife);
    if (flee) {
      intent.ads = false;
      return intent;
    }
    if (!s.strafe || intent.far) return intent;
    if (--this.strafeTicks <= 0) {
      this.strafeTicks = secondsToTicks(rng.range(0.3, 0.9));
      const r = rng.next();
      // At range a player stands still to shoot: less side-stepping the further it is.
      const duty = s.strafeDuty * Math.max(0.25, Math.min(1, 1 - (dist - 12) / 25));
      // Stand still (0) for part of the fight, else side-step left or right.
      this.strafeDir = r >= duty ? 0 : r < duty / 2 ? -1 : 1;
      this.crouchShoot = this.strafeDir === 0 && p.aggression < 0.5 && rng.next() < s.tactics;
      // v3 M31 playtest (teams shot at each other across the middle, each standing in its
      // own half): beyond its range a driven bot walks in instead of standing still.
      this.advance = push || rng.next() < p.aggression;
    }
    const beyond = push || dist > s.rangeMax * p.rangeScale;
    if (this.strafeDir === 0 && !(beyond && this.advance)) {
      wish.x = 0;
      wish.z = 0;
    } else if (this.strafeDir === 0) {
      // A driven bot does not stop to shoot beyond its range: it walks on in (keeps the path).
    } else {
      // Side-step across the line to the target, keep some of the path. Beyond its range
      // a driven bot keeps more of it: it closes in while side-stepping (v3 M31 playtest:
      // the teams shot at each other across the middle, each from its own half).
      const len = dist || 1;
      const path = beyond ? 0.4 + p.aggression : 0.4;
      wish.x = wish.x * path + (-dz / len) * this.strafeDir * 3;
      wish.z = wish.z * path + (dx / len) * this.strafeDir * 3;
    }
    return intent;
  }
}
