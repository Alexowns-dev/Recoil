import type { GameConfig } from '../sim/config';
import { quantizePitch, quantizeYaw } from '../sim/input';
import { createScenario, run, runUntil, type Scenario } from '../sim/scenario';
import { Buttons, type Box, type LevelDef } from '../sim/types';

/** Safety margin below the simulated maximum rise. */
const RISE_MARGIN = 0.5;
/** Wall-kick shafts: gap between the facing walls, minimum overlap along them and height. */
const SHAFT_MIN_GAP = 1.2;
const SHAFT_MAX_GAP = 3.5;
const SHAFT_MIN_OVERLAP = 1;
const SHAFT_MIN_HEIGHT = 3;

export interface ReachLimits {
  /** m a player can plausibly climb from one surface to the next (2 charges, minus margin). */
  maxRise: number;
  /** m of horizontal gap a running jump clears. */
  maxGap: number;
}

function tap(s: Scenario, buttons: number): void {
  s.cmd.buttons = buttons;
  run(s, 1);
  s.cmd.buttons = 0;
}

/** Measures the limits with the real sim and the given config. */
export function computeReachLimits(config: GameConfig): ReachLimits {
  // Rise: jump + shot straight down in one tick, second shot at the apex.
  const up = createScenario(undefined, config);
  up.cmd.pitch = quantizePitch(-Math.PI / 2);
  tap(up, Buttons.jump | Buttons.fire);
  runUntil(up, () => up.player.vel.y <= 0 && up.player.fireCooldownTicks <= 1);
  tap(up, Buttons.fire);
  let peak = 0;
  runUntil(up, () => {
    peak = Math.max(peak, up.player.pos.y);
    return up.player.onGround;
  });

  // Gap: running jump at ground max speed, no air input.
  const far = createScenario(undefined, config);
  far.cmd.yaw = quantizeYaw(-Math.PI / 2);
  far.cmd.moveZ = 1;
  run(far, 120);
  far.cmd.moveZ = 0;
  const x0 = far.player.pos.x;
  tap(far, Buttons.jump);
  runUntil(far, () => far.player.onGround);

  return { maxRise: peak - RISE_MARGIN, maxGap: far.player.pos.x - x0 };
}

interface Surface {
  name: string;
  y: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Shafts can be entered from any height between their bottom and top. */
  shaftBottom?: number;
}

function gapBetween(a: Surface, b: Surface): number {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const dz = Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ);
  return Math.hypot(dx, dz);
}

/** Two boxes facing each other closely enough to wall-kick up between them. */
function findShafts(boxes: readonly Box[]): Surface[] {
  const shafts: Surface[] = [];
  boxes.forEach((a, i) => {
    boxes.forEach((b, j) => {
      const bottom = Math.max(a.min.y, b.min.y);
      const top = Math.min(a.max.y, b.max.y);
      if (i === j || top - bottom < SHAFT_MIN_HEIGHT) return;
      const gx = b.min.x - a.max.x;
      const overlapZ = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z);
      if (gx >= SHAFT_MIN_GAP && gx <= SHAFT_MAX_GAP && overlapZ >= SHAFT_MIN_OVERLAP) {
        shafts.push({
          name: `shaft between box ${i} and ${j}`,
          y: top,
          shaftBottom: bottom,
          minX: a.max.x,
          maxX: b.min.x,
          minZ: Math.max(a.min.z, b.min.z),
          maxZ: Math.min(a.max.z, b.max.z),
        });
      }
      const gz = b.min.z - a.max.z;
      const overlapX = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x);
      if (gz >= SHAFT_MIN_GAP && gz <= SHAFT_MAX_GAP && overlapX >= SHAFT_MIN_OVERLAP) {
        shafts.push({
          name: `shaft between box ${i} and ${j}`,
          y: top,
          shaftBottom: bottom,
          minX: Math.max(a.min.x, b.min.x),
          maxX: Math.min(a.max.x, b.max.x),
          minZ: a.max.z,
          maxZ: b.min.z,
        });
      }
    });
  });
  return shafts;
}

function canReach(from: Surface, to: Surface, limits: ReachLimits): boolean {
  if (to.shaftBottom !== undefined) {
    // Enter a shaft from a surface inside or next to its bottom part.
    return from.y >= to.shaftBottom - 0.5 && from.y <= to.y && gapBetween(from, to) <= 1;
  }
  return to.y - from.y <= limits.maxRise && gapBetween(from, to) <= limits.maxGap;
}

/**
 * Walks from the surface under the spawn to every box top it can reach (jumps, recoil
 * climbs, drops, wall-kick shafts) and returns the box tops it never reaches.
 */
export function findUnreachable(level: LevelDef, limits: ReachLimits): string[] {
  const surfaces: Surface[] = level.boxes.map((b, i) => ({
    name: `box ${i} (top ${b.max.y} m)`,
    y: b.max.y,
    minX: b.min.x,
    maxX: b.max.x,
    minZ: b.min.z,
    maxZ: b.max.z,
  }));
  const all = [...surfaces, ...findShafts(level.boxes)];
  const s = level.spawn;
  const reached = new Set<Surface>(
    surfaces.filter(
      (f) =>
        Math.abs(f.y - s.y) < 0.01 &&
        s.x >= f.minX &&
        s.x <= f.maxX &&
        s.z >= f.minZ &&
        s.z <= f.maxZ,
    ),
  );
  const queue = [...reached];
  while (queue.length > 0) {
    const from = queue.shift() as Surface;
    for (const to of all) {
      if (reached.has(to) || !canReach(from, to, limits)) continue;
      reached.add(to);
      queue.push(to);
    }
  }
  return surfaces.filter((f) => !reached.has(f)).map((f) => f.name);
}
