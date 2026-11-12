import type { PerspectiveCamera } from 'three';
import type { EntityState } from '../sim/types';
import type { Session } from './session';

/** s the death card stays before the view moves to someone else. */
const DEATH_HOLD = 2.5;
/** m behind and above the fighter the spectator camera rides. */
const BEHIND = 4.2;
const ABOVE = 1.9;
/** Share of the way to the wanted camera spot per 1/60 s (smooth, never stuck). */
const FOLLOW = 0.12;

/**
 * The Battle Royale cameras (v4 M36): after the player is out, a third-person view behind a
 * fighter still in (the one who got you first; Space, a click or the arrow keys switch),
 * and at the end a slow orbit around the winner. Render only: the match goes on as it is.
 */
export class RoyaleCamera {
  /** Entity watched (-1: none). */
  target = -1;
  /** The winner, once there is one: the camera circles it. */
  winner = -1;
  private deadSince = -1;
  private readonly pos = { x: 0, y: 0, z: 0 };
  private placed = false;
  private orbitStart = 0;
  private readonly at = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly session: Session,
    private readonly fighters: () => readonly number[],
  ) {}

  reset(): void {
    this.target = -1;
    this.winner = -1;
    this.deadSince = -1;
    this.placed = false;
  }

  /** The player was taken out by `killer` (-1: the zone, a fall). */
  playerOut(killer: number, now: number): void {
    this.deadSince = now;
    this.target = killer >= 0 && this.alive(killer) ? killer : this.next(0, 1);
  }

  /** Spectating someone now (the death card is over). */
  spectating(now: number): boolean {
    return this.winner < 0 && this.deadSince >= 0 && now - this.deadSince > DEATH_HOLD * 1000;
  }

  /** Another fighter to watch: `dir` +1 the next, -1 the one before. */
  cycle(dir: number): void {
    this.target = this.next(this.target, dir);
    this.placed = false;
  }

  crown(entity: number, now: number): void {
    this.winner = entity;
    this.orbitStart = now;
    this.placed = false;
  }

  /** Places `camera`; false when the normal first-person view should run. */
  update(camera: PerspectiveCamera, now: number, dt: number): boolean {
    const world = this.session.world;
    if (this.winner >= 0) {
      const w = world.entities[this.winner] as EntityState;
      const a = ((now - this.orbitStart) / 1000) * 0.35;
      const r = 6.5 - Math.min(2, (now - this.orbitStart) / 2500);
      this.at.x = w.pos.x;
      this.at.y = w.pos.y + 1.2;
      this.at.z = w.pos.z;
      this.move(w.pos.x + Math.sin(a) * r, w.pos.y + 2.6, w.pos.z + Math.cos(a) * r, dt);
      camera.position.set(this.pos.x, this.pos.y, this.pos.z);
      camera.lookAt(this.at.x, this.at.y, this.at.z);
      return true;
    }
    if (!this.spectating(now)) return false;
    if (!this.alive(this.target)) this.target = this.next(this.target, 1);
    if (this.target < 0) return false;
    const t = world.entities[this.target] as EntityState;
    // Behind its view, a little above, looking where it looks.
    const fx = -Math.sin(t.yaw);
    const fz = -Math.cos(t.yaw);
    this.move(t.pos.x - fx * BEHIND, t.pos.y + ABOVE + 0.6, t.pos.z - fz * BEHIND, dt);
    camera.position.set(this.pos.x, this.pos.y, this.pos.z);
    camera.lookAt(t.pos.x + fx * 6, t.pos.y + 1.4 + Math.sin(t.pitch) * 3, t.pos.z + fz * 6);
    return true;
  }

  private move(x: number, y: number, z: number, dt: number): void {
    if (!this.placed) {
      this.pos.x = x;
      this.pos.y = y;
      this.pos.z = z;
      this.placed = true;
      return;
    }
    const k = 1 - Math.pow(1 - FOLLOW, dt * 60);
    this.pos.x += (x - this.pos.x) * k;
    this.pos.y += (y - this.pos.y) * k;
    this.pos.z += (z - this.pos.z) * k;
  }

  private alive(e: number): boolean {
    return e > 0 && (this.session.world.entities[e]?.alive ?? false);
  }

  private next(from: number, dir: number): number {
    const list = this.fighters();
    const n = list.length;
    if (n === 0) return -1;
    let i = Math.max(0, list.indexOf(from));
    for (let k = 0; k < n; k++) {
      i = (i + dir + n) % n;
      const e = list[i] as number;
      if (this.alive(e)) return e;
    }
    return -1;
  }
}
