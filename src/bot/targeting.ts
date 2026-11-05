import { BOT_TARGET_HOLD, secondsToTicks } from '../sim/config';
import { gunOf } from '../sim/gun';
import type { EntityState } from '../sim/types';
import type { World } from '../sim/world';
import { visibleHeight } from './perception';

/**
 * Chooses only visible enemies, with identical rules for human and bot seats. A fight
 * gets a short commitment, then distance, visible health and damage received decide.
 * Returns -1 when none is visible; the caller can use hearing or team memory to search.
 * No allocations or state writes: safe for deterministic headless/server simulation.
 */
export function visibleCombatTarget(
  world: World,
  self: number,
  current: number,
  acquiredTick: number,
  attacker: number,
  hitTick: number,
  maxDistance = Infinity,
): number {
  const me = world.entities[self] as EntityState;
  const hold = secondsToTicks(BOT_TARGET_HOLD);
  const maxHp = world.config.weapon.maxHp;
  let best = -1;
  let bestCost = Infinity;
  let currentVisible = false;
  let urgent = -1;
  for (let o = 0; o < world.entities.length; o++) {
    const e = world.entities[o] as EntityState;
    if (o === self || !e.alive || (me.team >= 0 && e.team === me.team)) continue;
    // Never look up HP or weapon threat through walls.
    if (visibleHeight(me, e, 1.2, world.dynamic.solids, world.config) < 0) continue;
    const distance = Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y, e.pos.z - me.pos.z);
    if (distance > maxDistance) continue;
    const recent = o === attacker && world.tick - hitTick < hold;
    const protectedTarget = e.invulnerable;
    if (o === current && !protectedTarget) currentVisible = true;
    // Survival can interrupt a commitment when the visible attacker can finish us now.
    if (recent && !protectedTarget && me.hp <= gunOf(e, world.config).damage) urgent = o;
    // Low-health enemies are easier to finish. The current target keeps its old 25% edge.
    let cost = (distance * (1 + Math.max(0, e.hp) / maxHp)) / 2;
    if (o === current) cost *= 0.75;
    // Recent damage matters in proportion to our missing health, not the opponent's seat.
    if (recent) cost *= Math.max(1, me.hp) / maxHp;
    if (protectedTarget) cost *= 3;
    // Deterministic rotating tie order: seat 0 must not always win equal-cost choices.
    const rank = (o - self + world.entities.length) % world.entities.length;
    const bestRank = (best - self + world.entities.length) % world.entities.length;
    if (cost < bestCost || (cost === bestCost && rank < bestRank)) {
      bestCost = cost;
      best = o;
    }
  }
  if (urgent >= 0) return urgent;
  if (currentVisible && world.tick - acquiredTick < hold) return current;
  return best;
}
