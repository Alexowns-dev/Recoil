import { secondsToTicks, WeaponId, type GameConfig, type GunConfig } from '../../sim/config';
import { hash01, magazineOf, owns } from '../../sim/gun';
import type { EntityState, Vec3 } from '../../sim/types';

/** Loot tiers (v4 M34): grey, blue, gold. */
export const Tier = { grey: 0, blue: 1, gold: 2 } as const;
export const TIER_NAMES = ['Grey', 'Blue', 'Gold'] as const;

/** One gun lying on the map. */
export interface LootItem {
  pos: Vec3;
  weapon: number;
  tier: number;
  taken: boolean;
  /** A supply drop (v4 M35): falls from the sky, can be taken from `landTick` on. */
  drop?: boolean;
  landTick?: number;
}

/** Chance of grey and blue per loot spot rank (open, indoors, hidden); the rest is gold. */
const TIER_ODDS: readonly (readonly [number, number])[] = [
  [0.8, 0.18],
  [0.5, 0.38],
  [0.2, 0.45],
];

/** m around a body's feet (flat, and up and down) where it picks up what lies there. */
const REACH = 1.3;
const REACH_UP = 1.6;

/**
 * The guns on the map (v4 M34): one per loot spot of the level, gun and tier rolled from
 * the seed (pistol 25 %, SMG 40 %, sniper 35 %; the tier by the spot's rank). Walking
 * over a gun takes it if it is new or better than the one carried. Deterministic.
 */
export class RoyaleLoot {
  readonly items: LootItem[] = [];
  /** Goes up whenever an item is taken (the renderer hides it then). */
  version = 0;
  /** Goes up with every new roll (a restart): tiers changed. */
  round = 0;

  reset(spots: readonly Vec3[], seed: number, ranks: readonly number[] = []): void {
    this.items.length = 0;
    spots.forEach((pos, i) => {
      const g = hash01(seed, i, 11);
      const t = hash01(seed, i, 12);
      const weapon = g < 0.25 ? WeaponId.pistol : g < 0.65 ? WeaponId.smg : WeaponId.sniper;
      // Better guns where they are harder to find (v4 M35 playtest: "more hidden in houses").
      const [grey, blue] = TIER_ODDS[ranks[i] ?? 0] ?? ([0.8, 0.18] as const);
      const tier = t < grey ? Tier.grey : t < grey + blue ? Tier.blue : Tier.gold;
      this.items.push({ pos, weapon, tier, taken: false });
    });
    this.version++;
    this.round++;
  }

  /** A supply drop: a gold gun falling onto `pos`, there from `landTick` on. */
  drop(pos: Vec3, weapon: number, landTick: number): LootItem {
    const item: LootItem = { pos, weapon, tier: Tier.gold, taken: false, drop: true, landTick };
    this.items.push(item);
    this.version++;
    return item;
  }

  /** `e` would take this gun: one it does not carry, or a better tier of one it does. */
  wants(e: EntityState, item: LootItem): boolean {
    return !item.taken && (!owns(e, item.weapon) || item.tier > (e.tiers[item.weapon] ?? 0));
  }

  /**
   * Lets `e` pick up whatever it stands on. Returns the item taken (or null). A new gun is
   * drawn at once when the pistol is in hand; the magazine is full.
   */
  pickUp(e: EntityState, config: GameConfig, tick = 0): LootItem | null {
    for (const item of this.items) {
      if (item.taken || (item.landTick ?? 0) > tick) continue;
      if (Math.abs(item.pos.x - e.pos.x) > REACH || Math.abs(item.pos.z - e.pos.z) > REACH)
        continue;
      if (Math.abs(item.pos.y - e.pos.y) > REACH_UP || !this.wants(e, item)) continue;
      const fresh = !owns(e, item.weapon);
      item.taken = true;
      this.version++;
      e.owned |= 1 << item.weapon;
      e.tiers[item.weapon] = item.tier;
      e.ammo[item.weapon] = magazineOf(e, item.weapon, config);
      if (fresh && e.weapon === WeaponId.pistol && item.weapon !== WeaponId.pistol) {
        e.weapon = item.weapon;
        e.switchTicks = secondsToTicks((config.guns[item.weapon] as GunConfig).switchTime);
        e.adsTicks = 0;
        e.reloadTicks = 0;
        e.spray = 0;
      }
      return item;
    }
    return null;
  }
}
