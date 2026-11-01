import type { GameConfig } from '../sim/config';
import { quantizePitch, quantizeYaw } from '../sim/input';
import { createScenario, run, runUntil, type Scenario } from '../sim/scenario';
import { Buttons, type LevelDef } from '../sim/types';

/** Safety margin below the simulated maximum rise. */
const RISE_MARGIN = 0.5;

export interface ReachLimits {
  /** m a player can plausibly climb from one surface to the next (2 charges, minus margin). */
  maxRise: number;
  /** m of horizontal gap a running jump clears. */
  maxGap: number;
  /** m of height a plain jump gains. */
  jumpHeight: number;
  /** m of gap a running jump clears with a shot backwards (no extra height). */
  maxBoostGap: number;
  /** m/s^2, for jump pad arcs (v2 M25). */
  gravity: number;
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
    gravity: config.movement.gravity,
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
  /** The other end of a moving platform (riding it gets there), v2 M25. */
  twin?: Surface;
  /** A jump pad on this surface: extra rise and gap from its launch (v2 M25). */
  pad?: { rise: number; gap: number };
}

function gapBetween(a: Surface, b: Surface): number {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const dz = Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ);
  return Math.hypot(dx, dz);
}

function canReach(from: Surface, to: Surface, limits: ReachLimits): boolean {
  const rise = to.y - from.y;
  const gap = gapBetween(from, to);
  if (from.pad && rise <= from.pad.rise && gap <= from.pad.gap) return true;
  if (rise <= limits.maxRise && gap <= limits.maxGap) return true;
  // Recoil long jump: a shot backwards trades the climb for distance.
  return rise <= limits.jumpHeight && gap <= limits.maxBoostGap;
}

/**
 * Walks from the surface under the spawn to every box top it can reach (jumps, recoil
 * climbs and long jumps, drops) and returns what it never reaches:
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
  // Moving platforms: both ends are surfaces, linked to each other (v2 M25).
  (level.movers ?? []).forEach((m, i) => {
    const at = (k: number): Surface => ({
      name: `mover ${i}${k === 0 ? '' : ' (far end)'}`,
      walkable: true,
      y: m.max.y + m.travel.y * k,
      minX: m.min.x + m.travel.x * k,
      maxX: m.max.x + m.travel.x * k,
      minZ: m.min.z + m.travel.z * k,
      maxZ: m.max.z + m.travel.z * k,
    });
    const a = at(0);
    const b = at(1);
    a.twin = b;
    b.twin = a;
    surfaces.push(a, b);
  });
  // Jump pads: a surface of the pad's footprint with the launch's reach.
  for (const [i, p] of (level.pads ?? []).entries()) {
    const up = p.launch.y;
    const air = (2 * up) / limits.gravity;
    const speed = Math.max(Math.hypot(p.launch.x, p.launch.z), limits.maxGap / 0.63);
    surfaces.push({
      name: `pad ${i}`,
      walkable: false,
      y: p.min.y,
      minX: p.min.x,
      maxX: p.max.x,
      minZ: p.min.z,
      maxZ: p.max.z,
      // Shots at the top add height; the arc is conservative for the distance.
      pad: { rise: (up * up) / (2 * limits.gravity) + 1.5, gap: speed * air * 0.8 },
    });
  }
  const all = surfaces;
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
    if (from.twin && !reached.has(from.twin)) {
      reached.add(from.twin);
      queue.push(from.twin);
    }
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
