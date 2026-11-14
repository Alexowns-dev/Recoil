import type { BotDifficulty } from '../sim/config';
import type { EntityState } from '../sim/types';
import type { Personality } from './personality';

/**
 * Battle Royale: when a bot breaks off a fight to heal and shield up, and when it is done
 * (bots-tougher, user: "bots at low health should pull back fast, heal, shields, everything,
 * and fight on"). Supplies by `SupplyKind` order (src/game/modes/royaleSupplies.ts): bandage,
 * medkit, shield cell, shield battery.
 */
const BANDAGE = 0;
const MEDKIT = 1;
const CELL = 2;
const BATTERY = 3;

/** Share of its health below which it heals (as the match's bot rule in royale.ts). */
export const HEAL_BELOW = 0.75;
/** Share of health plus shield below which it breaks off; health share alone. */
const LOW_TOTAL = 0.5;
const LOW_HP = 0.5;
/** Health share under which a broken shield sends it back. */
const BROKEN_HP = 0.75;
/** Health share for the second roll of a fight (the first failed). */
export const LAST_CALL = 0.3;
/** Visible health under which an opponent is finished first (and below half its own). */
const FINISH = 40;

/** It carries a heal that would help now. */
export function canHeal(me: EntityState, maxHp: number): boolean {
  if (me.hp >= maxHp * HEAL_BELOW) return false;
  return (me.supplies[MEDKIT] ?? 0) > 0 || (me.supplies[BANDAGE] ?? 0) > 0;
}

/** It carries a shield that would help now. */
export function canShield(me: EntityState, maxShield: number): boolean {
  if (me.shield >= maxShield) return false;
  return (me.supplies[CELL] ?? 0) > 0 || (me.supplies[BATTERY] ?? 0) > 0;
}

/**
 * Low enough to break off, with something to use: under half its health plus shield, under
 * half its health, or its shield just broke and it is hurt. Not while the opponent it sees
 * is nearly dead (it finishes that one first).
 */
export function wantsMend(
  me: EntityState,
  foe: EntityState,
  maxHp: number,
  maxHealth: number,
  shieldBroke: boolean,
  seesFoe = true,
): boolean {
  if (!me.inventory) return false;
  const health = me.hp + me.shield;
  const low =
    health < maxHealth * LOW_TOTAL ||
    me.hp < maxHp * LOW_HP ||
    (shieldBroke && me.hp < maxHp * BROKEN_HP);
  if (!low) return false;
  const foeHealth = foe.hp + foe.shield;
  if (seesFoe && foe.alive && foeHealth < FINISH && foeHealth < health * 0.5) return false;
  return canHeal(me, maxHp) || canShield(me, maxHealth - maxHp);
}

/** Chance it breaks off when low: high at every level, a bit lower for pushy styles. */
export function mendChance(s: BotDifficulty, p: Personality): number {
  return (0.6 + 0.4 * s.tactics) * (1 - 0.3 * p.aggression);
}

/** Healed and shielded as far as its supplies go: back into the fight. */
export function mended(me: EntityState, maxHp: number, maxHealth: number): boolean {
  return !canHeal(me, maxHp) && !canShield(me, maxHealth - maxHp);
}
