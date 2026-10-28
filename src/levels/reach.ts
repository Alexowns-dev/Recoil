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
  /** m of height a plain jump gains. */
  jumpHeight: number;
  /** m of gap a running jump clears with a shot backwards (no extra height). */
  maxBoostGap: number;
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

  const jump = runningJump(config, false);
  const boost = runningJump(config, true);
  return {
    maxRise: peak - RISE_MARGIN,
    maxGap: jump.distance,
    jumpHeight: jump.height,
    maxBoostGap: boost.distance,
  };
}

/** Sprinting jump along +X (the fastest run-up), optionally with a shot backwards. */
function runningJump(config: GameConfig, boost: boolean): { distance: number; height: number } {
  const s = createScenario(undefined, config);
  s.cmd.yaw = quantizeYaw(-Math.PI / 2);
  s.cmd.moveZ = 1;
  s.cmd.buttons = Buttons.sprint;
  run(s, 120);
  s.cmd.buttons = 0;
  s.cmd.moveZ = 0;
  if (boost) s.cmd.yaw = quantizeYaw(Math.PI / 2); // look back along -X
  const x0 = s.player.pos.x;
  tap(s, Buttons.jump | (boost ? Buttons.fire : 0));
  let height = 0;
  runUntil(s, () => {
    height = Math.max(height, s.player.pos.y);
    return s.player.onGround;
  });
  return { distance: s.player.pos.x - x0, height };
}

interface Surface {
  name: string;
  /** Box tops that should be reachable (wall tops may be out of reach on purpose). */
  walkable?: boolean;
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
  const rise = to.y - from.y;
  const gap = gapBetween(from, to);
  if (rise <= limits.maxRise && gap <= limits.maxGap) return true;
  // Recoil long jump: a shot backwards trades the climb for distance.
  return rise <= limits.jumpHeight && gap <= limits.maxBoostGap;
}

/**
 * Walks from the surface under the spawn to every box top it can reach (jumps, recoil
 * climbs and long jumps, drops, wall-kick shafts) and returns what it never reaches:
 * walkable box tops (floor and platform; wall tops may be out of reach on purpose) and
 * time-trial checkpoints (they must lie on a reached surface).
 */
export function findUnreachable(level: LevelDef, limits: ReachLimits): string[] {
  const surfaces: Surface[] = level.boxes.map((b, i) => ({
    name: `box ${i} (top ${b.max.y} m)`,
    walkable: b.material !== 'wall',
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
  const problems = surfaces.filter((f) => f.walkable && !reached.has(f)).map((f) => f.name);
  level.course?.checkpoints.forEach((cp, i) => {
    const onReached = surfaces.some(
      (f) =>
        reached.has(f) &&
        f.y >= cp.min.y - 0.05 &&
        f.y <= cp.max.y &&
        f.minX < cp.max.x &&
        f.maxX > cp.min.x &&
        f.minZ < cp.max.z &&
        f.maxZ > cp.min.z,
    );
    if (!onReached) problems.push(`checkpoint ${i}`);
  });
  return problems;
}
