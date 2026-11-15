import { WeaponId, type GameConfig, type GunConfig, type RulesConfig } from '../../sim/config';
import { hash01, magazineOf } from '../../sim/gun';
import { clearSlot, freeSlot, giveGun, GUN_SLOTS, storeHeld } from '../../sim/inventory';
import type { EntityState, Vec3 } from '../../sim/types';
import { carryMax, lootOfSupply, SUPPLY_KINDS, supplyOf } from './royaleSupplies';

/** Loot tiers (v4 M34): grey, blue, gold. */
export const Tier = { grey: 0, blue: 1, gold: 2 } as const;
export const TIER_NAMES = ['Grey', 'Blue', 'Gold'] as const;

/**
 * What lies on the map (v4 M36): a gun, an ammo box, a chest, healing ('medkit': tier 0 a
 * bandage, 1 a medkit) or shield ('shield': tier 0 a cell, 1 a battery), see royaleSupplies.
 */
export type LootKind = 'gun' | 'ammo' | 'medkit' | 'shield' | 'chest';

export interface LootItem {
  kind: LootKind;
  pos: Vec3;
  /** Gun: its `WeaponId`; ammo box: the gun kind it fits. */
  weapon: number;
  tier: number;
  /** Gun: rounds in its magazine; ammo box: rounds in it; supplies: how many. */
  amount: number;
  taken: boolean;
  /** A supply drop (v4 M35): falls from the sky, can be taken from `landTick` on. */
  drop?: boolean;
  landTick?: number;
  /** A chest from a secret (island life): a golden egg, or one the fox dug up. */
  look?: 'egg' | 'buried';
}

/** Chance of grey and blue per loot spot rank (open, indoors, hidden); the rest is gold. */
// v4 M37 playtest ("gold rarer"): gold 2 / 12 / 35 % -> 1 / 6 / 15 % (open, indoors, hidden).
// Bot milestone (user: "gold the best, but rarer"): 1 / 6 / 15 % -> 0.5 / 3 / 8 %.
const TIER_ODDS: readonly (readonly [number, number])[] = [
  [0.825, 0.17],
  [0.62, 0.35],
  [0.42, 0.5],
];

/** m around a body's feet (flat, and up and down) where it walks over something. */
const REACH = 1.3;
const REACH_UP = 1.6;
/** m within which F picks up or swaps a gun. */
const USE_REACH = 2.2;

export function maxReserve(rules: RulesConfig, weapon: number): number {
  return weapon === WeaponId.sniper
    ? rules.royaleMaxSniper
    : weapon === WeaponId.smg
      ? rules.royaleMaxSmg
      : rules.royaleMaxPistol;
}

export function boxRounds(rules: RulesConfig, weapon: number): number {
  return weapon === WeaponId.sniper
    ? rules.royaleBoxSniper
    : weapon === WeaponId.smg
      ? rules.royaleBoxSmg
      : rules.royaleBoxPistol;
}

/** How good a gun is for keeping: tier first, a rifle or SMG over the pistol. */
function worth(weapon: number, tier: number): number {
  return tier * 10 + (weapon === WeaponId.pistol ? 0 : 3);
}

/**
 * Everything on the map (v4 M34, M36): per loot spot of the level a gun (55 %), an ammo box
 * (25 %), a medkit (10 %) or a shield cell (10 %), rolled from the seed; a gun's tier by
 * the spot's rank; most guns come with an ammo box beside them. Ammo, medkits and shield
 * cells are taken by walking over them when they help; guns go into a free slot the same
 * way, and F swaps the held gun for one on the floor (bots swap when it is better).
 * Fallen fighters drop what they carried. Deterministic.
 */
export class RoyaleLoot {
  readonly items: LootItem[] = [];
  /** Goes up whenever the items change (the renderer places them again then). */
  version = 0;
  /** Goes up with every new roll (a restart). */
  round = 0;

  reset(
    spots: readonly Vec3[],
    seed: number,
    ranks: readonly number[],
    rules: RulesConfig,
    config: GameConfig,
  ): void {
    this.items.length = 0;
    spots.forEach((pos, i) => {
      const k = hash01(seed, i, 10);
      const g = hash01(seed, i, 11);
      const weapon = g < 0.25 ? WeaponId.pistol : g < 0.65 ? WeaponId.smg : WeaponId.sniper;
      // A chest now and then indoors or in a hidden spot (v4 M36): F opens it.
      if ((ranks[i] ?? 0) >= 1 && hash01(seed, i, 15) < 0.13) {
        this.add(
          'chest',
          pos,
          -1,
          // A chest a tier above its spot 50 -> 30 % (gold rarer, v4 M37 playtest), 30 -> 20 %
          // (bot milestone: gold rarer still).
          Math.min(2, (ranks[i] ?? 0) - 1 + (hash01(seed, i, 16) < 0.2 ? 1 : 0)),
          0,
        );
        return;
      }
      if (k < 0.5) {
        // Better guns where they are harder to find (v4 M35 playtest: "more hidden in houses").
        const t = hash01(seed, i, 12);
        const [grey, blue] = TIER_ODDS[ranks[i] ?? 0] ?? ([0.8, 0.18] as const);
        const tier = t < grey ? Tier.grey : t < grey + blue ? Tier.blue : Tier.gold;
        const mag = (config.guns[weapon] as GunConfig).magazine;
        this.add('gun', pos, weapon, tier, mag);
        if (hash01(seed, i, 13) < 0.7) {
          const a = hash01(seed, i, 14) * Math.PI * 2;
          const beside = { x: pos.x + Math.cos(a) * 0.8, y: pos.y, z: pos.z + Math.sin(a) * 0.8 };
          this.add('ammo', beside, weapon, 0, boxRounds(rules, weapon));
        }
      } else if (k < 0.72) this.add('ammo', pos, weapon, 0, boxRounds(rules, weapon));
      else if (k < 0.84) {
        // Healing: three bandages, or now and then a medkit.
        if (hash01(seed, i, 17) < 0.7) this.add('medkit', pos, -1, 0, 3);
        else this.add('medkit', pos, -1, 1, 1);
      } else {
        // Shields (v4 M37 playtest: "more shields, snipers one-shot from afar"): two cells or
        // a battery.
        if (hash01(seed, i, 17) < 0.65) this.add('shield', pos, -1, 0, 2);
        else this.add('shield', pos, -1, 1, 1);
      }
    });
    this.version++;
    this.round++;
  }

  add(kind: LootKind, pos: Vec3, weapon: number, tier: number, amount: number): LootItem {
    const item: LootItem = { kind, pos: { ...pos }, weapon, tier, amount, taken: false };
    this.items.push(item);
    this.version++;
    return item;
  }

  /** A supply drop: a gold gun (and its ammo) falling onto `pos`, there from `landTick` on. */
  drop(pos: Vec3, weapon: number, landTick: number, config: GameConfig): LootItem {
    const mag = (config.guns[weapon] as GunConfig).magazine * 2;
    const item = this.add('gun', pos, weapon, Tier.gold, mag);
    item.drop = true;
    item.landTick = landTick;
    const box = this.add(
      'ammo',
      { x: pos.x + 0.9, y: pos.y, z: pos.z },
      weapon,
      0,
      boxRounds(config.rules, weapon) * 2,
    );
    box.landTick = landTick;
    return item;
  }

  /** What a fallen fighter carried: its guns and its reserve, in a ring where it fell. */
  dropAll(e: EntityState, at: Vec3, rules: RulesConfig): void {
    const things: [LootKind, number, number, number][] = [];
    for (let s = 0; s < GUN_SLOTS; s++) {
      const w = e.slotWeapons[s] as number;
      if (w < 0) continue;
      const ammo = s === e.slot ? (e.ammo[w] as number) : (e.slotAmmo[s] as number);
      things.push(['gun', w, e.slotTiers[s] as number, ammo]);
    }
    for (const w of [WeaponId.pistol, WeaponId.smg, WeaponId.sniper]) {
      const r = e.reserve[w] ?? 0;
      if (r > 0) things.push(['ammo', w, 0, Math.min(r, maxReserve(rules, w))]);
    }
    for (let k = 0; k < SUPPLY_KINDS; k++) {
      const n = e.supplies[k] ?? 0;
      if (n <= 0) continue;
      const [kind, tier] = lootOfSupply(k);
      things.push([kind, -1, tier, n]);
    }
    things.forEach(([kind, w, tier, amount], i) => {
      const a = (i / Math.max(1, things.length)) * Math.PI * 2;
      this.add(
        kind,
        { x: at.x + Math.cos(a) * 1.1, y: at.y, z: at.z + Math.sin(a) * 1.1 },
        w,
        tier,
        amount,
      );
    });
  }

  /** `item` would help `e`: a gun better than its worst, ammo it can use, supplies it has room for. */
  wants(e: EntityState, item: LootItem, rules: RulesConfig, _maxHp?: number): boolean {
    if (item.taken) return false;
    if (item.kind === 'gun') {
      if (freeSlot(e) >= 0) return true;
      return worth(item.weapon, item.tier) > worth(...this.worst(e));
    }
    if (item.kind === 'ammo') {
      return (
        (e.reserve[item.weapon] ?? 0) < maxReserve(rules, item.weapon) && carries(e, item.weapon)
      );
    }
    if (item.kind === 'chest') return true;
    const k = supplyOf(item.kind, item.tier);
    return k >= 0 && (e.supplies[k] ?? 0) < carryMax(k, rules);
  }

  /** The gun slot worth least: [weapon, tier] (and its index via `worstSlot`). */
  private worst(e: EntityState): [number, number] {
    const s = this.worstSlot(e);
    return [e.slotWeapons[s] as number, e.slotTiers[s] as number];
  }

  worstSlot(e: EntityState): number {
    let best = 0;
    for (let s = 1; s < GUN_SLOTS; s++) {
      if (
        worth(e.slotWeapons[s] as number, e.slotTiers[s] as number) <
        worth(e.slotWeapons[best] as number, e.slotTiers[best] as number)
      )
        best = s;
    }
    return best;
  }

  /**
   * Walking over things: ammo, medkits and shield cells it can use, a gun into a free slot.
   * Returns what it took (one per tick), or null.
   */
  walkOver(e: EntityState, config: GameConfig, tick: number): LootItem | null {
    const rules = config.rules;
    for (const item of this.items) {
      if (item.taken || (item.landTick ?? 0) > tick) continue;
      if (Math.abs(item.pos.x - e.pos.x) > REACH || Math.abs(item.pos.z - e.pos.z) > REACH)
        continue;
      if (Math.abs(item.pos.y - e.pos.y) > REACH_UP) continue;
      if (item.kind === 'chest') continue;
      if (item.kind === 'gun') {
        const s = freeSlot(e);
        if (s < 0) continue;
        this.take(item);
        giveGun(e, s, item.weapon, item.tier, item.amount, config);
        return item;
      }
      if (!this.wants(e, item, rules, config.weapon.maxHp)) continue;
      this.take(item);
      if (item.kind === 'ammo') {
        const max = maxReserve(rules, item.weapon);
        const have = e.reserve[item.weapon] ?? 0;
        const room = max - have;
        e.reserve[item.weapon] = have + Math.min(room, item.amount);
        // What did not fit stays on the floor.
        if (item.amount > room) this.add('ammo', item.pos, item.weapon, 0, item.amount - room);
      } else {
        // Into the pack, as many as fit; the rest stays on the floor.
        const k = supplyOf(item.kind, item.tier);
        const have = e.supplies[k] ?? 0;
        const room = carryMax(k, rules) - have;
        e.supplies[k] = have + Math.min(room, item.amount);
        if (item.amount > room) this.add(item.kind, item.pos, -1, item.tier, item.amount - room);
      }
      return item;
    }
    return null;
  }

  /**
   * A chest opens (v4 M36): a gun of its tier or better, rounds for it, and a medkit or a
   * shield cell, spilled around it.
   */
  open(chest: LootItem, seed: number, config: GameConfig): void {
    this.take(chest);
    const i = this.items.length;
    const g = hash01(seed, i, 31);
    const weapon = g < 0.2 ? WeaponId.pistol : g < 0.6 ? WeaponId.smg : WeaponId.sniper;
    // A tier up now and then (35 -> 20 %, v4 M37 playtest: gold rarer; 20 -> 12 %, bot milestone).
    const tier = Math.min(2, chest.tier + (hash01(seed, i, 32) < 0.12 ? 1 : 0));
    const at = (a: number): Vec3 => ({
      x: chest.pos.x + Math.cos(a) * 0.9,
      y: chest.pos.y,
      z: chest.pos.z + Math.sin(a) * 0.9,
    });
    this.add('gun', chest.pos, weapon, tier, (config.guns[weapon] as GunConfig).magazine);
    this.add('ammo', at(0.4), weapon, 0, boxRounds(config.rules, weapon) * 2);
    if (hash01(seed, i, 33) < 0.4) this.add('medkit', at(2.5), -1, 1, 1);
    else this.add('shield', at(2.5), -1, hash01(seed, i, 34) < 0.5 ? 1 : 0, 2);
  }

  /** What F acts on for `e`: the nearest gun or closed chest within reach. */
  nearestUse(e: EntityState, tick: number): LootItem | null {
    let best: LootItem | null = null;
    let bestD = USE_REACH;
    for (const item of this.items) {
      if ((item.kind !== 'gun' && item.kind !== 'chest') || item.taken) continue;
      if ((item.landTick ?? 0) > tick) continue;
      if (Math.abs(item.pos.y - e.pos.y) > REACH_UP) continue;
      const d = Math.hypot(item.pos.x - e.pos.x, item.pos.z - e.pos.z);
      if (d < bestD) {
        bestD = d;
        best = item;
      }
    }
    return best;
  }

  /**
   * F: the gun goes into a free slot, else in place of the held gun (with the knife in hand,
   * in place of the worst), which drops where the new one lay.
   */
  swap(e: EntityState, item: LootItem, config: GameConfig, slot = -1): void {
    let s = slot >= 0 ? slot : freeSlot(e);
    if (s < 0) s = e.slot < GUN_SLOTS ? e.slot : this.worstSlot(e);
    this.take(item);
    const old = e.slotWeapons[s] as number;
    if (old >= 0) {
      if (s === e.slot) storeHeld(e);
      this.add('gun', item.pos, old, e.slotTiers[s] as number, e.slotAmmo[s] as number);
      clearSlot(e, s);
    }
    giveGun(e, s, item.weapon, item.tier, item.amount, config);
  }

  private take(item: LootItem): void {
    item.taken = true;
    this.version++;
  }
}

/** `e` carries a gun of kind `weapon`. */
function carries(e: EntityState, weapon: number): boolean {
  for (let s = 0; s < GUN_SLOTS; s++) if (e.slotWeapons[s] === weapon) return true;
  return false;
}

/** Rounds in a full magazine of `weapon` at `tier` (for dropped guns and the HUD). */
export function fullMagazine(config: GameConfig, weapon: number, tier: number): number {
  const probe = { tiers: [tier, tier, tier, tier] } as unknown as EntityState;
  return magazineOf(probe, weapon, config);
}
