import type { WeaponId } from '../../sim/config';
import {
  GUN_SKINS,
  gunKey,
  gunSkin,
  ROBOT_FINISHES,
  robotFinish,
  robotKey,
  type GunSkin,
  type RobotFinish,
} from './catalog';
import { ECONOMY, RARITIES, type Rarity } from './config';
import { GUNS, grant, loadLoadout, ownsGunSkin, ownsRobotFinish, saveLoadout } from './loadout';
import { readStore, writeStore } from './store';
import { debit, updateWallet } from './wallet';

export type Offer =
  | { kind: 'gun'; skin: string; gun: WeaponId; rarity: Rarity; price: number }
  | { kind: 'robot'; finish: string; rarity: Rarity; price: number };

/** One day's shop (locker milestone 2026-11-15): the same for everyone on that date. */
export interface DailyShop {
  day: string;
  featured: Offer;
  /** Four gun offers, then one robot finish. */
  offers: Offer[];
}

/** FNV-1a: a date string to a 32-bit seed. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** mulberry32: small seeded PRNG in [0, 1). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rollRarity(rnd: () => number, odds: Record<Rarity, number>): Rarity {
  let r = rnd();
  for (const k of RARITIES) {
    r -= odds[k];
    if (r < 0 && odds[k] > 0) return k;
  }
  return [...RARITIES].reverse().find((k) => odds[k] > 0) ?? 'common';
}

const shopSkins = (rarity: Rarity): GunSkin[] =>
  GUN_SKINS.filter((s) => s.source === 'shop' && s.rarity === rarity);
const shopFinishes = (rarity: Rarity): RobotFinish[] =>
  ROBOT_FINISHES.filter((s) => s.source === 'shop' && s.rarity === rarity);

function pick<T>(rnd: () => number, list: readonly T[]): T {
  return list[Math.floor(rnd() * list.length)] as T;
}

function gunOffer(rnd: () => number, odds: Record<Rarity, number>, avoid: Set<string>): Offer {
  for (let tries = 0; ; tries++) {
    const rarity = rollRarity(rnd, odds);
    const skin = pick(rnd, shopSkins(rarity));
    const gun = pick(rnd, GUNS);
    if (!avoid.has(skin.id) || tries > 20) {
      avoid.add(skin.id);
      return { kind: 'gun', skin: skin.id, gun, rarity, price: ECONOMY.gunPrice[rarity] };
    }
  }
}

/** The previous calendar day of a "YYYY-MM-DD" key. */
export function previousDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) - 1));
  return t.toISOString().slice(0, 10);
}

const skinOf = (o: Offer): string => (o.kind === 'gun' ? o.skin : '');

/**
 * A day's featured offer: the first draw that is not yesterday's featured skin. Yesterday's
 * depends on the day before it, so the chain is followed a few days back (a reroll that
 * deep is about one in 20^6).
 */
function featuredOf(day: string, rnd: () => number, depth: number): Offer {
  let offer = gunOffer(rnd, ECONOMY.featuredOdds, new Set());
  if (depth === 0) return offer;
  const before = previousDay(day);
  const yesterday = skinOf(
    featuredOf(before, prng(hashString(`recoil-shop:${before}`)), depth - 1),
  );
  for (let i = 0; i < 8 && skinOf(offer) === yesterday; i++) {
    offer = gunOffer(rnd, ECONOMY.featuredOdds, new Set());
  }
  return offer;
}

/** The shop of a day: only the date decides it, never what the player owns. */
export function dailyShop(day: string): DailyShop {
  const rnd = prng(hashString(`recoil-shop:${day}`));
  const featured = featuredOf(day, rnd, 6);
  const used = new Set([skinOf(featured)]);
  const offers: Offer[] = [];
  for (let i = 0; i < ECONOMY.regularSlots; i++) {
    offers.push(gunOffer(rnd, ECONOMY.regularOdds, used));
  }
  const rarity = rollRarity(rnd, ECONOMY.robotOdds);
  const pool = shopFinishes(rarity);
  const finish = pick(rnd, pool.length > 0 ? pool : shopFinishes('common'));
  offers.push({
    kind: 'robot',
    finish: finish.id,
    rarity: finish.rarity ?? 'common',
    price: ECONOMY.robotPrice[finish.rarity ?? 'common'],
  });
  return { day, featured, offers };
}

export function offerKey(o: Offer): string {
  return o.kind === 'gun' ? gunKey(o.skin, o.gun) : robotKey(o.finish);
}

export function offerOwned(o: Offer): boolean {
  const l = loadLoadout();
  if (o.kind === 'gun') {
    const skin = gunSkin(o.skin);
    return skin ? ownsGunSkin(l, skin, o.gun) : false;
  }
  const f = robotFinish(o.finish);
  return f ? ownsRobotFinish(l, f) : false;
}

export type BuyResult = 'bought' | 'owned' | 'poor' | 'gone';

/** Buys an offer of today's shop with Bolts. */
export function buy(o: Offer, day: string, at: number): BuyResult {
  const shop = dailyShop(day);
  const key = offerKey(o);
  if (![shop.featured, ...shop.offers].some((x) => offerKey(x) === key)) return 'gone';
  if (offerOwned(o)) return 'owned';
  const name =
    o.kind === 'gun'
      ? (gunSkin(o.skin)?.name ?? o.skin)
      : (robotFinish(o.finish)?.name ?? o.finish);
  let paid = false;
  updateWallet((w) => {
    paid = debit(w, o.price, `Bought ${name}`, at);
  });
  if (!paid) return 'poor';
  const l = loadLoadout();
  grant(l, key);
  saveLoadout(l);
  return 'bought';
}

/** ms until the next local midnight (the shop turns over). */
export function msToNextDay(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime();
}

const SEEN_KEY = 'kickflip.shopSeen.v1';

/** Offer keys of `day` the player has looked at (the rest show "New today"). */
export function seenOffers(day: string): Set<string> {
  const raw = readStore(SEEN_KEY) as { day?: unknown; keys?: unknown } | null;
  if (!raw || raw.day !== day || !Array.isArray(raw.keys)) return new Set();
  return new Set(raw.keys.filter((k): k is string => typeof k === 'string'));
}

export function markSeen(day: string, key: string): void {
  const keys = seenOffers(day);
  if (keys.has(key)) return;
  keys.add(key);
  writeStore(SEEN_KEY, { day, keys: [...keys] });
}
