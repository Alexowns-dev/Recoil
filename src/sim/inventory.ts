import { secondsToTicks, WeaponId, type GameConfig, type GunConfig } from './config';
import type { EntityState } from './types';

/**
 * Battle Royale inventory (v4 M36): three gun slots and the knife. Any gun fits any slot
 * (two snipers are fine); each slot keeps its gun's tier and magazine. Rounds outside the
 * magazines are a reserve per gun kind, found on the map; a reload takes from it. Off
 * (`e.inventory` false) everywhere else: there a slot is simply the `WeaponId`.
 */

/** Gun slots before the knife's. */
export const GUN_SLOTS = 3;
export const KNIFE_SLOT = 3;

/** The slot the knife sits in, and the slot to ask for to hold `weapon` (best tier first). */
export function slotFor(e: EntityState, weapon: number): number {
  if (!e.inventory) return weapon;
  if (weapon === WeaponId.knife) return KNIFE_SLOT;
  let best = -1;
  for (let s = 0; s < GUN_SLOTS; s++) {
    if (e.slotWeapons[s] !== weapon) continue;
    if (best < 0 || (e.slotTiers[s] as number) > (e.slotTiers[best] as number)) best = s;
  }
  return best < 0 ? e.slot : best;
}

/** Puts the held gun's state back into its slot (before a switch or a swap). */
export function storeHeld(e: EntityState): void {
  if (e.slot < 0 || e.slot >= GUN_SLOTS) return;
  e.slotAmmo[e.slot] = e.ammo[e.weapon] as number;
}

/** Takes slot `s` in hand: its gun, tier and magazine become the held ones. */
export function holdSlot(e: EntityState, s: number, config: GameConfig): void {
  const weapon = s === KNIFE_SLOT ? WeaponId.knife : (e.slotWeapons[s] as number);
  if (weapon < 0) return;
  e.slot = s;
  e.weapon = weapon;
  if (s < GUN_SLOTS) {
    e.ammo[weapon] = e.slotAmmo[s] as number;
    e.tiers[weapon] = e.slotTiers[s] as number;
  }
  e.switchTicks = secondsToTicks((config.guns[weapon] as GunConfig).switchTime);
  e.adsTicks = 0;
  e.reloadTicks = 0;
  e.spray = 0;
}

/** Weapon choice with an inventory: `want` is a slot (-1 keeps the held one). */
export function selectSlot(e: EntityState, want: number, config: GameConfig): void {
  const filled = (s: number): boolean => s === KNIFE_SLOT || (e.slotWeapons[s] as number) >= 0;
  if (want >= 0 && want <= KNIFE_SLOT && want !== e.slot && filled(want)) {
    storeHeld(e);
    holdSlot(e, want, config);
    return;
  }
  // The held slot was emptied (swapped away, dropped): the first one with a gun, else the knife.
  if (!filled(e.slot)) {
    let s = 0;
    while (s < GUN_SLOTS && !filled(s)) s++;
    holdSlot(e, s, config);
  }
}

/** Gun kinds of the reserve (the knife needs none). */
export function reserveOf(e: EntityState, weapon: number): number {
  return e.reserve[weapon] ?? 0;
}

/** A finished reload: rounds from the reserve into the magazine, as many as fit and are there. */
export function refill(e: EntityState, magazine: number): void {
  const have = e.ammo[e.weapon] as number;
  const take = Math.max(0, Math.min(magazine - have, reserveOf(e, e.weapon)));
  e.ammo[e.weapon] = have + take;
  e.reserve[e.weapon] = reserveOf(e, e.weapon) - take;
}

/** Puts a gun into slot `s` (replacing what was there), with `ammo` rounds loaded. */
export function giveGun(
  e: EntityState,
  s: number,
  weapon: number,
  tier: number,
  ammo: number,
  config: GameConfig,
): void {
  if (s === e.slot) storeHeld(e);
  e.slotWeapons[s] = weapon;
  e.slotTiers[s] = tier;
  e.slotAmmo[s] = ammo;
  e.owned = ownedOf(e);
  if (s === e.slot) holdSlot(e, s, config);
}

/** Empties slot `s` (its gun was dropped or swapped). */
export function clearSlot(e: EntityState, s: number): void {
  e.slotWeapons[s] = -1;
  e.slotTiers[s] = 0;
  e.slotAmmo[s] = 0;
  e.owned = ownedOf(e);
}

/** Bit per gun kind carried, for code that asks "does it have a sniper". */
export function ownedOf(e: EntityState): number {
  let owned = 1 << WeaponId.knife;
  for (let s = 0; s < GUN_SLOTS; s++) {
    const w = e.slotWeapons[s] as number;
    if (w >= 0) owned |= 1 << w;
  }
  return owned;
}

/** The first empty gun slot, -1 if all three are full. */
export function freeSlot(e: EntityState): number {
  for (let s = 0; s < GUN_SLOTS; s++) if ((e.slotWeapons[s] as number) < 0) return s;
  return -1;
}

/** Starts a Battle Royale inventory: a grey pistol with a full magazine and `reserve` rounds. */
export function startInventory(e: EntityState, config: GameConfig, reserve: number): void {
  e.inventory = true;
  for (let s = 0; s < GUN_SLOTS; s++) clearSlot(e, s);
  for (let w = 0; w < e.reserve.length; w++) e.reserve[w] = 0;
  e.reserve[WeaponId.pistol] = reserve;
  for (let i = 0; i < e.supplies.length; i++) e.supplies[i] = 0;
  e.useItem = -1;
  e.useTicks = 0;
  e.slot = 0;
  giveGun(e, 0, WeaponId.pistol, 0, (config.guns[WeaponId.pistol] as GunConfig).magazine, config);
  holdSlot(e, 0, config);
  e.switchTicks = 0;
}
