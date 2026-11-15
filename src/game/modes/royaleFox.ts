import { hash01 } from '../../sim/gun';
import { raycastLevel } from '../../sim/raycast';
import type { Box, Vec3, Waypoint } from '../../sim/types';

const up = { x: 0, y: 1, z: 0 };
const from = { x: 0, y: 0, z: 0 };

/** Nothing over the waypoint for `m` m: out in the open (no roof, no tree crown). */
function open(w: Waypoint, boxes: readonly Box[], m = 25): boolean {
  from.x = w.pos.x;
  from.y = w.pos.y + 0.5;
  from.z = w.pos.z;
  return !raycastLevel(from, up, boxes, m);
}

/** What the fox does. */
export const FoxStage = {
  /** Not there yet (it shows up some time after the player lands). */
  waiting: 0,
  /** Sitting a little way off, looking at the player, until the player comes close. */
  sitting: 1,
  /** Running its trail ahead of the player (it stops and looks back when left behind). */
  running: 2,
  /** At the trail's end, digging up the chest. */
  digging: 3,
  /** The chest is up: it trots off and fades (render), then is gone. */
  leaving: 4,
  gone: 5,
} as const;

/** s after the player lands until the fox shows up, rolled between these. */
const APPEAR_MIN = 35;
const APPEAR_SPAN = 40;
/** m from the player the fox shows up at. */
const APPEAR_NEAR = 22;
const APPEAR_FAR = 40;
/** m: the player this close makes it run; this far behind makes it wait. */
const FOLLOW = 18;
const LEFT_BEHIND = 30;
/** m/s on its trail, and when the player is right on its tail. */
const SPEED = 6.5;
const SPEED_CLOSE = 8.5;
/** m of trail it leads, rolled between these. */
const TRAIL_MIN = 140;
const TRAIL_MAX = 230;
/** s it digs; s it trots off before it is gone; s it sits before it gives up on a player far away. */
const DIG = 2.5;
const LEAVE = 4;
const PATIENCE = 75;

/**
 * Island life: a fox that shows up near the player some time after the landing, sits and
 * watches, and runs off when the player comes close, along a trail over the bot graph's
 * ground waypoints, stopping to look back whenever it is left behind. At the trail's end
 * it digs up a gold chest. Only the player (seat 0) counts; deterministic (seed and tick).
 */
export class RoyaleFox {
  stage: number = FoxStage.waiting;
  readonly pos = { x: 0, y: 0, z: 0 };
  /** Facing (radians, like an entity's yaw: 0 looks down -z). */
  yaw = 0;
  /** Moving this tick (render: runs or stands). */
  moving = false;
  /** Tick the stage began. */
  since = 0;
  /** The trail's points (ground waypoints) and how far along it the fox is (m). */
  readonly trail: Vec3[] = [];
  along = 0;
  private appearTick = -1;
  private seed = 0;

  reset(seed: number): void {
    this.seed = seed;
    this.stage = FoxStage.waiting;
    this.appearTick = -1;
    this.trail.length = 0;
    this.along = 0;
    this.moving = false;
  }

  /** The trail's end (the chest's spot); null before there is a trail. */
  end(): Vec3 | null {
    return this.trail[this.trail.length - 1] ?? null;
  }

  /**
   * One tick. `player`: seat 0's feet, null while it is not on the ground (in the sky, out).
   * Returns the chest's spot on the tick the fox digs it up, else null.
   */
  tick(
    tick: number,
    player: Vec3 | null,
    waypoints: readonly Waypoint[],
    boxes: readonly Box[],
  ): Vec3 | null {
    this.moving = false;
    const s = this.stage;
    if (s === FoxStage.gone) return null;
    if (!player && s !== FoxStage.leaving && s !== FoxStage.waiting) {
      this.to(FoxStage.gone, tick);
      return null;
    }
    if (s === FoxStage.waiting) {
      if (!player) return null;
      if (this.appearTick < 0) {
        this.appearTick =
          tick + Math.round((APPEAR_MIN + hash01(this.seed, 81, 0) * APPEAR_SPAN) * 60);
      }
      if (tick >= this.appearTick && this.appear(player, waypoints, boxes))
        this.to(FoxStage.sitting, tick);
      return null;
    }
    if (s === FoxStage.leaving) {
      if (tick - this.since > LEAVE * 60) this.to(FoxStage.gone, tick);
      else this.step(SPEED * 0.5, this.yaw);
      return null;
    }
    const p = player as Vec3;
    const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
    if (s === FoxStage.sitting) {
      this.yaw = Math.atan2(-(p.x - this.pos.x), -(p.z - this.pos.z));
      if (d < FOLLOW) this.to(FoxStage.running, tick);
      else if (tick - this.since > PATIENCE * 60) this.to(FoxStage.gone, tick);
      return null;
    }
    if (s === FoxStage.running) {
      if (d > LEFT_BEHIND) {
        // Left behind: it stops and looks back.
        this.yaw = Math.atan2(-(p.x - this.pos.x), -(p.z - this.pos.z));
        return null;
      }
      this.along += (d < FOLLOW * 0.4 ? SPEED_CLOSE : SPEED) / 60;
      this.moving = true;
      if (this.place()) this.to(FoxStage.digging, tick);
      return null;
    }
    // Digging.
    if (tick - this.since >= DIG * 60) {
      this.to(FoxStage.leaving, tick);
      return this.end();
    }
    return null;
  }

  private to(stage: number, tick: number): void {
    this.stage = stage;
    this.since = tick;
  }

  /** Puts the fox on its trail at `along`; true once it is at the end. */
  private place(): boolean {
    let left = this.along;
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1] as Vec3;
      const b = this.trail[i] as Vec3;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (left <= len) {
        const k = len > 0 ? left / len : 1;
        this.pos.x = a.x + (b.x - a.x) * k;
        this.pos.y = a.y + (b.y - a.y) * k;
        this.pos.z = a.z + (b.z - a.z) * k;
        this.yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
        return false;
      }
      left -= len;
    }
    const last = this.end();
    if (last) Object.assign(this.pos, last);
    return true;
  }

  private step(speed: number, yaw: number): void {
    this.pos.x -= Math.sin(yaw) * (speed / 60);
    this.pos.z -= Math.cos(yaw) * (speed / 60);
    this.moving = true;
  }

  /**
   * Picks where it shows up (a ground waypoint `APPEAR_NEAR`..`APPEAR_FAR` m from the
   * player) and its trail from there: the ground waypoint graph searched breadth first, the
   * end a waypoint `TRAIL_MIN`..`TRAIL_MAX` m of trail away. Once per match.
   */
  private appear(player: Vec3, waypoints: readonly Waypoint[], boxes: readonly Box[]): boolean {
    // Only ground waypoints under the open sky (a fox in a house looks lost); each checked once.
    const seen = new Int8Array(waypoints.length);
    const ground = (i: number): boolean => {
      const w = waypoints[i];
      if (w === undefined || w.pos.y >= 0.5) return false;
      if (seen[i] === 0) seen[i] = open(w, boxes) ? 1 : -1;
      return seen[i] === 1;
    };
    const near: number[] = [];
    waypoints.forEach((w, i) => {
      if (!ground(i) || w.links.length < 2) return;
      const d = Math.hypot(w.pos.x - player.x, w.pos.z - player.z);
      if (d >= APPEAR_NEAR && d <= APPEAR_FAR) near.push(i);
    });
    const start = near[Math.floor(hash01(this.seed, 81, 1) * near.length)];
    if (start === undefined) return false;
    // Breadth first over ground links: the trail length to each waypoint reached.
    const parent = new Int32Array(waypoints.length).fill(-2);
    const dist = new Float64Array(waypoints.length);
    const queue = [start];
    parent[start] = -1;
    const ends: number[] = [];
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q] as number;
      const w = waypoints[i] as Waypoint;
      const di = dist[i] as number;
      if (di >= TRAIL_MIN && di <= TRAIL_MAX && w.links.length >= 3) ends.push(i);
      if (di > TRAIL_MAX) continue;
      for (const n of w.links) {
        if (parent[n] !== -2 || !ground(n)) continue;
        parent[n] = i;
        const v = (waypoints[n] as Waypoint).pos;
        dist[n] = di + Math.hypot(v.x - w.pos.x, v.z - w.pos.z);
        queue.push(n);
      }
    }
    const end = ends[Math.floor(hash01(this.seed, 81, 2) * ends.length)];
    if (end === undefined) return false;
    this.trail.length = 0;
    for (let i = end; i >= 0; i = parent[i] as number) {
      this.trail.push({ ...(waypoints[i] as Waypoint).pos });
    }
    this.trail.reverse();
    this.along = 0;
    this.place();
    this.yaw = Math.atan2(-(player.x - this.pos.x), -(player.z - this.pos.z));
    return true;
  }
}
