import { secondsToTicks, TICK_DT, type BotDifficulty } from '../sim/config';
import { createInputCmd, quantizePitch, quantizeYaw } from '../sim/input';
import { Prng } from '../sim/prng';
import { Buttons, type DuelDef, type EntityState, type InputCmd } from '../sim/types';
import type { World } from '../sim/world';
import { Navigator } from './navigation';
import { canSee, eyeOf } from './perception';

const DEG = Math.PI / 180;
const REPLAN_TICKS = 30;
/** Input directions are quantized to 8 sectors: |cos| above this counts as that axis. */
const AXIS = 0.38;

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

  constructor(
    duel: DuelDef,
    private readonly skill: BotDifficulty,
    seed: number,
  ) {
    this.rng = new Prng(seed);
    this.nav = new Navigator(duel.waypoints);
  }

  /** Call when the bot (re)spawns. */
  reset(yaw: number): void {
    this.yaw = yaw;
    this.pitch = 0;
    this.seenTicks = 0;
    this.replanTicks = 0;
  }

  /** Decides this tick's input for entity `self` against entity `target`. Read-only. */
  think(world: World, self: number, target: number): InputCmd {
    const me = world.entities[self] as EntityState;
    const foe = world.entities[target] as EntityState;
    const c = this.cmd;
    c.moveX = 0;
    c.moveZ = 0;
    // Like a player holding Shift: the sim only sprints when moving forward (M10).
    c.buttons = Buttons.sprint;
    if (!me.alive) {
      this.seenTicks = 0;
      return this.output();
    }

    const { config, level } = world;
    const s = this.skill;
    const visible = canSee(me, foe, s.aimHeight, level.boxes, config);
    if (visible) {
      this.seenTicks++;
      this.lastSeen.x = foe.pos.x;
      this.lastSeen.y = foe.pos.y;
      this.lastSeen.z = foe.pos.z;
    } else this.seenTicks = 0;
    const reacting = visible && this.seenTicks > secondsToTicks(s.reaction);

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
      const dx = foe.pos.x - eye.x;
      const dy = foe.pos.y + s.aimHeight - eye.y;
      const dz = foe.pos.z - eye.z;
      wantYaw = Math.atan2(-dx, -dz) + this.errYaw;
      wantPitch = Math.atan2(dy, Math.hypot(dx, dz)) + this.errPitch;
      if (s.strafe) {
        if (--this.strafeTicks <= 0) {
          this.strafeTicks = secondsToTicks(this.rng.range(0.4, 1.0));
          this.strafeDir = this.rng.next() < 0.5 ? -1 : 1;
        }
        // Side-step across the line to the target, keep some of the path.
        const len = Math.hypot(dx, dz) || 1;
        wishX = wishX * 0.4 + (-dz / len) * this.strafeDir * 3;
        wishZ = wishZ * 0.4 + (dx / len) * this.strafeDir * 3;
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
    if (reacting && offTarget < s.fireCone * DEG) c.buttons |= Buttons.fire;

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
    return this.output();
  }

  private output(): InputCmd {
    this.cmd.yaw = quantizeYaw(this.yaw);
    this.cmd.pitch = quantizePitch(this.pitch);
    return this.cmd;
  }
}
