import type { Scene, Vector3 } from 'three';
import { hash01 } from '../sim/gun';
import { raycastLevel } from '../sim/raycast';
import type { Box, GroundGrid } from '../sim/types';
import type { Atmosphere } from '../render/scene';
import { Weather } from '../render/island/weather';

/** Share of matches with a storm. */
const STORM_CHANCE = 1 / 6;
/** s after the match starts the storm comes, rolled between these; s it builds, holds, clears. */
const START_MIN = 100;
const START_SPAN = 120;
const BUILD = 25;
const HOLD = 80;
const CLEAR = 25;
/** s between two strikes at the storm's height, rolled between these. */
const STRIKE_MIN = 4;
const STRIKE_SPAN = 9;
/** Tall places lightning likes (map x, top, z): the lighthouse, the chapel's belfry. */
const TALL: readonly (readonly [number, number, number])[] = [
  [0, 23.4, 276],
  [159.5, 18.4, 225.5],
];
const SOUND = 343;
const up = { x: 0, y: 1, z: 0 };

/**
 * When a match has its storm (island life): about one match in six, rolled from the seed, so
 * `&seed=` replays it too. Seconds after the match's start; null: no storm.
 */
export function stormStart(seed: number): number | null {
  if (hash01(seed, 91, 0) >= STORM_CHANCE) return null;
  return START_MIN + hash01(seed, 91, 1) * START_SPAN;
}

/** 0..1 storm `t` s after the match started, for a storm starting at `start`. */
export function stormAmount(start: number | null, t: number): number {
  if (start === null) return 0;
  const s = t - start;
  if (s <= 0 || s >= BUILD + HOLD + CLEAR) return 0;
  if (s < BUILD) return s / BUILD;
  if (s < BUILD + HOLD) return 1;
  return 1 - (s - BUILD - HOLD) / CLEAR;
}

/**
 * The storm in a match (island life, render and sound only; bots never see it): drives the
 * weather's look, picks lightning strikes (tall places close by, the sea far off) and sends
 * each one's thunder after the light, later the farther it struck.
 */
export class IslandStorm {
  readonly weather: Weather;
  /** 0..1 the camera is under the open sky (smoothed). */
  outdoors = 1;
  private roofClock = 0;
  private nextStrike = 0;
  private readonly thunderAt = [-1, -1, -1, -1];
  private readonly thunderPos: Vector3[] = [];
  private readonly thunderLevel = [0, 0, 0, 0];

  constructor(
    scene: Scene,
    air: Atmosphere,
    drops: number,
    private readonly boxes: readonly Box[],
    private readonly ground: GroundGrid | undefined,
    private readonly thunder: (x: number, y: number, z: number, level: number) => void,
  ) {
    this.weather = new Weather(scene, air, drops);
  }

  update(now: number, dt: number, amount: number, camera: Vector3, yaw: number): void {
    this.roofClock -= dt;
    if (this.roofClock <= 0 && amount > 0) {
      this.roofClock = 0.25;
      const roof = raycastLevel(camera, up, this.boxes, 40);
      this.target = roof ? 0 : 1;
    }
    this.outdoors += (this.target - this.outdoors) * Math.min(1, dt * 3);
    this.weather.update(now, dt, amount, this.outdoors, camera);
    if (amount > 0.45 && now >= this.nextStrike) {
      this.nextStrike = now + STRIKE_MIN + Math.random() * STRIKE_SPAN;
      this.strike(now, camera, yaw);
    }
    for (let i = 0; i < this.thunderAt.length; i++) {
      const at = this.thunderAt[i] as number;
      if (at < 0 || now < at) continue;
      this.thunderAt[i] = -1;
      const p = this.thunderPos[i] as Vector3;
      this.thunder(p.x, p.y, p.z, this.thunderLevel[i] as number);
    }
  }

  private target = 1;

  private strike(now: number, camera: Vector3, yaw: number): void {
    let x = 0;
    let y = -1.3;
    let z = 0;
    const tall = TALL.find(([tx, , tz]) => Math.hypot(tx - camera.x, tz - camera.z) < 450);
    if (tall && Math.random() < 0.3) {
      [x, y, z] = tall;
    } else {
      // Over the sea, somewhere ahead: seen, not too close.
      let found = false;
      for (let k = 0; k < 10 && !found; k++) {
        const a = yaw + (Math.random() - 0.5) * 2.2;
        const d = 260 + Math.random() * 520;
        x = camera.x - Math.sin(a) * d;
        z = camera.z - Math.cos(a) * d;
        found = this.sea(x, z);
      }
      if (!found) return;
    }
    this.weather.strike(x, y, z, camera.x, camera.z, now);
    const d = Math.hypot(x - camera.x, y - camera.y, z - camera.z);
    const slot = this.thunderAt.indexOf(-1);
    if (slot < 0) return;
    this.thunderAt[slot] = now + Math.min(6, d / SOUND);
    const p = this.thunderPos[slot];
    if (p) p.set(x, y, z);
    else this.thunderPos[slot] = camera.clone().set(x, y, z);
    this.thunderLevel[slot] = d < 300 ? 1 : 0.5;
  }

  private sea(x: number, z: number): boolean {
    const g = this.ground;
    if (!g) return true;
    const cx = Math.floor((x + g.half) / g.cell);
    const cz = Math.floor((z + g.half) / g.cell);
    if (cx < 0 || cz < 0 || cx >= g.count || cz >= g.count) return true;
    return g.cells[cz * g.count + cx] === 0;
  }
}
