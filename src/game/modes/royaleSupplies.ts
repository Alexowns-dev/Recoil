import {
  secondsToTicks,
  type GameConfig,
  type GunConfig,
  type RulesConfig,
} from '../../sim/config';
import type { EntityState } from '../../sim/types';

/**
 * Battle Royale supplies (v4 M37 playtest: "bandages must be applied, shields swapped in,
 * with good animations"): bandages and medkits heal, shield cells and batteries shield.
 * They are carried in stacks and used over time with a key: the gun goes down, the fighter
 * walks slowly, and firing or switching weapons cancels. What it does comes at the end.
 * Deterministic: everything counts in ticks.
 */

export const Supply = { bandage: 0, medkit: 1, cell: 2, battery: 3 } as const;
export type SupplyKind = (typeof Supply)[keyof typeof Supply];
export const SUPPLY_KINDS = 4;
export const SUPPLY_NAMES = ['Bandage', 'Medkit', 'Shield cell', 'Shield battery'] as const;

/** The supply a loot item of `kind` and `tier` is (-1: not a supply). */
export function supplyOf(kind: string, tier: number): number {
  if (kind === 'medkit') return tier > 0 ? Supply.medkit : Supply.bandage;
  if (kind === 'shield') return tier > 0 ? Supply.battery : Supply.cell;
  return -1;
}

/** The loot kind and tier a supply lies on the map as. */
export function lootOfSupply(k: number): ['medkit' | 'shield', number] {
  return [
    k < Supply.cell ? 'medkit' : 'shield',
    k === Supply.medkit || k === Supply.battery ? 1 : 0,
  ];
}

export function carryMax(k: number, rules: RulesConfig): number {
  return k === Supply.bandage
    ? rules.royaleCarryBandage
    : k === Supply.medkit
      ? rules.royaleCarryMedkit
      : k === Supply.cell
        ? rules.royaleCarryCell
        : rules.royaleCarryBattery;
}

/** Ticks a use of supply `k` takes. */
export function useTicksOf(k: number, rules: RulesConfig): number {
  const s =
    k === Supply.bandage
      ? rules.royaleBandageTime
      : k === Supply.medkit
        ? rules.royaleMedkitTime
        : k === Supply.cell
          ? rules.royaleCellTime
          : rules.royaleBatteryTime;
  return secondsToTicks(s);
}

/** Supply `k` would do something for `e` now. */
export function helps(e: EntityState, k: number, rules: RulesConfig, maxHp: number): boolean {
  if (k === Supply.bandage) return e.hp < Math.min(maxHp, rules.royaleBandageCap);
  if (k === Supply.medkit) return e.hp < maxHp;
  return e.shield < rules.royaleMaxShield;
}

/**
 * The heal (or shield) to use for `e`: the big one when 50 or more is missing or the small
 * one cannot help, else the small one. -1 when none it carries would help. The player's
 * quick heal and quick shield keys and the bots use this; the HUD tags the slot it picks.
 */
export function pickSupply(
  e: EntityState,
  shield: boolean,
  rules: RulesConfig,
  maxHp: number,
): number {
  const [small, big] = shield ? [Supply.cell, Supply.battery] : [Supply.bandage, Supply.medkit];
  const missing = shield ? rules.royaleMaxShield - e.shield : maxHp - e.hp;
  const has = (k: number): boolean => (e.supplies[k] ?? 0) > 0 && helps(e, k, rules, maxHp);
  const bigGives = shield ? rules.royaleBattery : rules.royaleMedkit;
  if (has(big) && (missing >= Math.min(bigGives, 50) || !has(small))) return big;
  if (has(small)) return small;
  return -1;
}

/** Why a supply key does nothing (br-supplies: say it instead of nothing happening). */
export const Refusal = { none: 0, hpFull: 1, capped: 2, shieldFull: 3 } as const;

/**
 * Why supply `k` would not start for `e`: none carried, health full, health at the bandage
 * cap, shield full. -1: it would start.
 */
export function refusalOf(e: EntityState, k: number, rules: RulesConfig, maxHp: number): number {
  if ((e.supplies[k] ?? 0) <= 0) return Refusal.none;
  if (k === Supply.cell || k === Supply.battery)
    return e.shield >= rules.royaleMaxShield ? Refusal.shieldFull : -1;
  if (e.hp >= maxHp) return Refusal.hpFull;
  return k === Supply.bandage && e.hp >= rules.royaleBandageCap ? Refusal.capped : -1;
}

/** Why the quick heal (or quick shield) key would not start anything; -1: it would. */
export function quickRefusal(
  e: EntityState,
  shield: boolean,
  rules: RulesConfig,
  maxHp: number,
): number {
  if (pickSupply(e, shield, rules, maxHp) >= 0) return -1;
  const [small, big] = shield ? [Supply.cell, Supply.battery] : [Supply.bandage, Supply.medkit];
  if ((e.supplies[small] ?? 0) + (e.supplies[big] ?? 0) <= 0) return Refusal.none;
  if (shield) return Refusal.shieldFull;
  return e.hp >= maxHp ? Refusal.hpFull : Refusal.capped;
}

/** Starts using supply `k` (it must be carried and help): the gun goes down. */
export function startUse(e: EntityState, k: number, rules: RulesConfig, maxHp: number): boolean {
  if (k < 0 || e.useItem >= 0 || (e.supplies[k] ?? 0) <= 0 || !helps(e, k, rules, maxHp))
    return false;
  e.useItem = k;
  e.useTicks = 0;
  e.reloadTicks = 0;
  e.adsTicks = 0;
  return true;
}

/** Stops a use without effect; the gun comes back up. */
export function cancelUse(e: EntityState, config: GameConfig): void {
  if (e.useItem < 0) return;
  e.useItem = -1;
  e.useTicks = 0;
  raiseGun(e, config);
}

function raiseGun(e: EntityState, config: GameConfig): void {
  e.switchTicks = Math.max(
    e.switchTicks,
    secondsToTicks((config.guns[e.weapon] as GunConfig | undefined)?.switchTime ?? 0.3),
  );
}

/**
 * One tick of a use (after the sim's step): the gun stays down, a walk at most; at the end
 * the heal or shield applies and one is used up. Returns the supply finished, or -1.
 */
export function tickUse(e: EntityState, config: GameConfig): number {
  const k = e.useItem;
  if (k < 0) return -1;
  const rules = config.rules;
  e.switchTicks = Math.max(e.switchTicks, 2);
  e.reloadTicks = 0;
  e.adsTicks = 0;
  if (e.onGround) {
    const v = Math.hypot(e.vel.x, e.vel.z);
    if (v > rules.royaleUseSpeed) {
      e.vel.x *= rules.royaleUseSpeed / v;
      e.vel.z *= rules.royaleUseSpeed / v;
    }
  }
  e.useTicks++;
  if (e.useTicks < useTicksOf(k, rules)) return -1;
  const maxHp = config.weapon.maxHp;
  if (k === Supply.bandage)
    e.hp = Math.max(e.hp, Math.min(rules.royaleBandageCap, e.hp + rules.royaleBandage));
  else if (k === Supply.medkit) e.hp = Math.min(maxHp, e.hp + rules.royaleMedkit);
  else {
    const add = k === Supply.cell ? rules.royaleShieldCell : rules.royaleBattery;
    e.shield = Math.min(rules.royaleMaxShield, e.shield + add);
  }
  e.supplies[k] = (e.supplies[k] ?? 0) - 1;
  e.useItem = -1;
  e.useTicks = 0;
  raiseGun(e, config);
  return k;
}
