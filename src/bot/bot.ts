import { secondsToTicks, TICK_DT, WeaponId, type BotDifficulty } from '../sim/config';
import { adsFraction, gunOf } from '../sim/gun';
import { createInputCmd, quantizePitch, quantizeYaw } from '../sim/input';
import { Prng } from '../sim/prng';
import { raycastLevel } from '../sim/raycast';
import {
  Buttons,
  selectWeaponBits,
  type Box,
  type DuelDef,
  type EntityState,
  type InputCmd,
} from '../sim/types';
import type { World } from '../sim/world';
import { Navigator } from './navigation';
import { canSee, eyeOf } from './perception';

const DEG = Math.PI / 180;
const REPLAN_TICKS = 30;
/** Ticks of target positions kept for the tracking lag. */
const HISTORY = 40;
/** Ticks a bot holds crouch for one of its rare slides. */
const SLIDE_HOLD = 24;
/** m/s it needs before it slides (slides start at 6.6 m/s, sprint is 7.4). */
const SLIDE_SPEED = 7;
/** m: closer than this it takes the SMG, further than this the sniper (if it has them). */
const SMG_RANGE = 9;
const SNIPER_RANGE = 15;
/** Ticks a new weapon choice must hold before it switches (no flip-flopping at a border). */
const SWITCH_PATIENCE = 30;
/** Input directions are quantized to 8 sectors: |cos| above this counts as that axis. */
const AXIS = 0.38;

/** m below the feet that still count as ground ahead (a step down, not the void). */
const MAX_DROP = 2.5;
const probe = { x: 0, y: 0, z: 0 };
const DOWN = { x: 0, y: -1, z: 0 };

/**
 * m behind the bot that must be ground before it fires a charged shot: the recoil slides
 * it back on the ground, and in the air (no friction) it flies much further.
 */
const RECOIL_CHECK_GROUND = 3;
const RECOIL_CHECK_AIR = 9;

/** Is there ground `ahead` m (default: by speed) in the direction (dx, dz)? */
function groundAhead(
  boxes: readonly Box[],
  me: EntityState,
  dx: number,
  dz: number,
  ahead = Math.max(1.2, Math.hypot(me.vel.x, me.vel.z) * 0.25),
): boolean {
  const len = Math.hypot(dx, dz);
  if (len === 0) return true;
  probe.x = me.pos.x + (dx / len) * ahead;
  probe.y = me.pos.y + 0.5;
  probe.z = me.pos.z + (dz / len) * ahead;
  return raycastLevel(probe, DOWN, boxes, MAX_DROP + 0.5);
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * A duel bot (SPEC M7). It only reads the world and returns an InputCmd for its entity,
 * exactly like a player's input: same sim, same charges, fire rate and physics. Human-like
 * limits (reaction time, turn speed, aim error) come from its difficulty and a seeded PRNG,
 * so a bot with the same seed always plays the same way.
 */
export class Bot {
  private readonly cmd = createInputCmd();
  private readonly rng: Prng;
  private readonly nav: Navigator;
  private seenTicks = 0;
  private yaw = 0;
  private pitch = 0;
  private errYaw = 0;
  private errPitch = 0;
  private errTicks = 0;
  private strafeDir = 1;
  private strafeTicks = 0;
  private replanTicks = 0;
  private readonly lastSeen = { x: 0, y: 0, z: 0 };
  private readonly aimAt = { x: 0, y: 0, z: 0 };
  /** Middle of the arena (mean of the waypoints): where it backs off to from an edge. */
  private readonly center = { x: 0, z: 0 };
  /** Reaction rolled per sighting (humans are not equally quick every time). */
  private reactTicks = 0;
  private slideHold = 0;
  private weapon: number = WeaponId.pistol;
  private wantWeapon: number = WeaponId.pistol;
  private wantTicks = 0;
  private readonly history = new Float64Array(HISTORY * 3);
  private historyCount = 0;
  private historyNext = 0;

  constructor(
    duel: DuelDef,
    private readonly skill: BotDifficulty,
    seed: number,
  ) {
    this.rng = new Prng(seed);
    this.nav = new Navigator(duel.waypoints);
    for (const w of duel.waypoints) {
      this.center.x += w.pos.x / duel.waypoints.length;
      this.center.z += w.pos.z / duel.waypoints.length;
    }
  }

  /** Call when the bot (re)spawns. */
  reset(yaw: number): void {
    this.yaw = yaw;
    this.pitch = 0;
    this.seenTicks = 0;
    this.replanTicks = 0;
    this.slideHold = 0;
    this.historyCount = 0;
    this.wantTicks = 0;
  }

  /** Picks a gun for the distance to the target, with some patience before switching. */
  private chooseWeapon(distance: number): void {
    const has = (w: number): boolean => this.skill.weapons.includes(w);
    const pick =
      distance < SMG_RANGE && has(WeaponId.smg)
        ? WeaponId.smg
        : distance > SNIPER_RANGE && has(WeaponId.sniper)
          ? WeaponId.sniper
          : has(WeaponId.pistol)
            ? WeaponId.pistol
            : (this.skill.weapons[0] ?? WeaponId.pistol);
    if (pick !== this.wantWeapon) {
      this.wantWeapon = pick;
      this.wantTicks = 0;
    } else if (++this.wantTicks >= SWITCH_PATIENCE) this.weapon = pick;
  }

  /** Where the target was `lag` ticks ago (or now, without enough history). */
  private lagged(foe: EntityState, lag: number, out: { x: number; y: number; z: number }): void {
    const o = this.historyNext * 3;
    this.history[o] = foe.pos.x;
    this.history[o + 1] = foe.pos.y;
    this.history[o + 2] = foe.pos.z;
    this.historyNext = (this.historyNext + 1) % HISTORY;
    this.historyCount = Math.min(HISTORY, this.historyCount + 1);
    const back = Math.min(lag, this.historyCount - 1);
    const i = (((this.historyNext - 1 - back) % HISTORY) + HISTORY) % HISTORY;
    out.x = this.history[i * 3] as number;
    out.y = this.history[i * 3 + 1] as number;
    out.z = this.history[i * 3 + 2] as number;
  }

  /** Decides this tick's input for entity `self` against entity `target`. Read-only. */
  think(world: World, self: number, target: number): InputCmd {
    const me = world.entities[self] as EntityState;
    const foe = world.entities[target] as EntityState;
    const c = this.cmd;
    c.moveX = 0;
    c.moveZ = 0;
    c.buttons = 0;
    if (!me.alive) {
      this.seenTicks = 0;
      return this.output();
    }

    const { config, level } = world;
    const s = this.skill;
    const visible = canSee(me, foe, s.aimHeight, level.boxes, config);
    if (visible) {
      if (this.seenTicks === 0) {
        this.reactTicks = secondsToTicks(s.reaction * (0.75 + this.rng.next() * 0.5));
      }
      this.seenTicks++;
      this.lastSeen.x = foe.pos.x;
      this.lastSeen.y = foe.pos.y;
      this.lastSeen.z = foe.pos.z;
    } else this.seenTicks = 0;
    const reacting = visible && this.seenTicks > this.reactTicks;
    this.lagged(foe, secondsToTicks(s.trackLag), this.aimAt);
    const seenAt = this.seenTicks > 0 ? foe.pos : this.lastSeen;
    this.chooseWeapon(Math.hypot(seenAt.x - me.pos.x, seenAt.z - me.pos.z));
    c.buttons |= selectWeaponBits(this.weapon);
    const gun = gunOf(me, config);
    const scoped = me.weapon === WeaponId.sniper;

    // Movement goal: a spot in range of the target, or where it was last seen.
    if (--this.replanTicks <= 0) {
      this.replanTicks = REPLAN_TICKS;
      const range = this.rng.range(s.rangeMin, s.rangeMax);
      const goal =
        this.seenTicks > 0 ? this.nav.atRange(foe.pos, range) : this.nav.nearest(this.lastSeen);
      this.nav.setGoal(me.pos, goal);
    }
    const waypoint = this.nav.steer(me.pos);
    let wishX = waypoint ? waypoint.x - me.pos.x : 0;
    let wishZ = waypoint ? waypoint.z - me.pos.z : 0;

    // View: at the target (with aim error) once reacting, else along the way.
    let wantYaw = this.yaw;
    let wantPitch = 0;
    if (reacting) {
      if (--this.errTicks <= 0) {
        this.errTicks = secondsToTicks(this.rng.range(0.35, 0.8));
        this.errYaw = this.rng.spread(s.aimError * DEG);
        this.errPitch = this.rng.spread(s.aimError * DEG * 0.6);
      }
      const eye = eyeOf(me, config);
      // Aim where the target was a moment ago: moving targets are harder to hit.
      const dx = this.aimAt.x - eye.x;
      const dy = this.aimAt.y + s.aimHeight - eye.y;
      const dz = this.aimAt.z - eye.z;
      // Running and gunning is less accurate.
      const own = Math.min(1, Math.hypot(me.vel.x, me.vel.z) / 8);
      const spread = 1 + s.moveSpread * own;
      // The shot goes where the view kick points: pull part of it back down.
      wantYaw = Math.atan2(-dx, -dz) + this.errYaw * spread - me.punchYaw * s.recoilControl;
      wantPitch =
        Math.atan2(dy, Math.hypot(dx, dz)) +
        this.errPitch * spread -
        me.punchPitch * s.recoilControl;
      if (scoped) c.buttons |= Buttons.aim;
      if (s.strafe) {
        if (--this.strafeTicks <= 0) {
          this.strafeTicks = secondsToTicks(this.rng.range(0.4, 1.0));
          const r = this.rng.next();
          // Stand still (0) for part of the fight, else side-step left or right.
          this.strafeDir = r >= s.strafeDuty ? 0 : r < s.strafeDuty / 2 ? -1 : 1;
        }
        if (this.strafeDir === 0) {
          wishX = 0;
          wishZ = 0;
        } else {
          // Side-step across the line to the target, keep some of the path.
          const len = Math.hypot(dx, dz) || 1;
          wishX = wishX * 0.4 + (-dz / len) * this.strafeDir * 3;
          wishZ = wishZ * 0.4 + (dx / len) * this.strafeDir * 3;
        }
      }
      if (this.rng.next() < s.hopChance) c.buttons |= Buttons.jump;
    } else if (wishX !== 0 || wishZ !== 0) {
      wantYaw = Math.atan2(-wishX, -wishZ);
    }

    const maxTurn = s.turnRate * DEG * TICK_DT;
    const dYaw = wrapAngle(wantYaw - this.yaw);
    this.yaw += Math.max(-maxTurn, Math.min(maxTurn, dYaw));
    this.pitch += Math.max(-maxTurn, Math.min(maxTurn, wantPitch - this.pitch));

    const offTarget = Math.hypot(wrapAngle(wantYaw - this.yaw), wantPitch - this.pitch);
    // A charged shot throws the shooter backwards: no shot with the back to an edge.
    const recoilSafe =
      !gun.usesCharge ||
      me.charges === 0 ||
      groundAhead(
        level.boxes,
        me,
        Math.sin(this.yaw),
        Math.cos(this.yaw),
        me.onGround ? RECOIL_CHECK_GROUND : RECOIL_CHECK_AIR,
      );
    // A sniper only shoots once fully scoped (like a quickscope).
    const ready = !scoped || adsFraction(me, gun) >= 1;
    if (reacting && ready && recoilSafe && offTarget < s.fireCone * DEG) c.buttons |= Buttons.fire;
    // Out of a fight with a half-empty magazine: reload.
    if (!visible && (me.ammo[me.weapon] as number) < gun.magazine / 2) c.buttons |= Buttons.reload;
    // Back to the edge while fighting: step toward the middle of the arena first.
    if (reacting && !recoilSafe) {
      wishX = this.center.x - me.pos.x;
      wishZ = this.center.z - me.pos.z;
    }

    // Like a human, never step off an edge on purpose: strafe the other way or follow the
    // path, and stand still if even that has no ground ahead. (Hits can still push it off.)
    if (!groundAhead(level.boxes, me, wishX, wishZ)) {
      this.strafeDir = -this.strafeDir;
      wishX = waypoint ? waypoint.x - me.pos.x : 0;
      wishZ = waypoint ? waypoint.z - me.pos.z : 0;
      if (!groundAhead(level.boxes, me, wishX, wishZ)) {
        wishX = 0;
        wishZ = 0;
      }
    }
    // Drifting toward an edge (recoil, a hit): push against the motion until it stops.
    const drift = Math.hypot(me.vel.x, me.vel.z);
    if (drift > 2 && !groundAhead(level.boxes, me, me.vel.x, me.vel.z, drift * 0.3 + 0.8)) {
      wishX = -me.vel.x;
      wishZ = -me.vel.z;
    }

    // World wish direction -> move axes relative to the current view.
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.3) {
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const fwd = (-sin * wishX - cos * wishZ) / wishLen;
      const right = (cos * wishX - sin * wishZ) / wishLen;
      c.moveZ = fwd > AXIS ? 1 : fwd < -AXIS ? -1 : 0;
      c.moveX = right > AXIS ? 1 : right < -AXIS ? -1 : 0;
    }
    // On its way it sprints like a player holding Shift (and now and then slides); while
    // fighting it walks, like a player who wants to hit.
    if (!reacting) {
      c.buttons |= Buttons.sprint;
      const speed = Math.hypot(me.vel.x, me.vel.z);
      if (
        this.slideHold === 0 &&
        me.onGround &&
        c.moveZ > 0 &&
        speed >= SLIDE_SPEED &&
        this.rng.next() < s.slideChance
      ) {
        this.slideHold = SLIDE_HOLD;
      }
    }
    if (this.slideHold > 0) {
      this.slideHold--;
      c.buttons |= Buttons.crouch;
    }
    return this.output();
  }

  private output(): InputCmd {
    this.cmd.yaw = quantizeYaw(this.yaw);
    this.cmd.pitch = quantizePitch(this.pitch);
    return this.cmd;
  }
}
