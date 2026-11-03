import { WeaponId } from '../sim/config';
import type { Prng } from '../sim/prng';

/**
 * How a bot likes to play (M22), rolled per round: the difficulty sets how well it plays,
 * the personality what it does. Values are 0..1 unless noted.
 */
export interface Personality {
  name: 'rusher' | 'lurker' | 'sniper' | 'jumper';
  /** Pushes in instead of waiting; low values hold angles longer. */
  aggression: number;
  /** s it holds an angle where it expects the opponent before it goes looking. */
  holdTime: number;
  /** How strongly its routes avoid ground the opponent can see. */
  flank: number;
  /** Chance scale of hops, slides and recoil boosts. */
  jumpy: number;
  /** Factor on its preferred fight distance. */
  rangeScale: number;
  /** Gun it prefers when it may choose (-1: by distance). */
  prefer: number;
  /** Route variety: waypoint costs vary up to 1 + this. */
  variety: number;
}

const PERSONALITIES: readonly Personality[] = [
  {
    name: 'rusher',
    aggression: 0.9,
    holdTime: 0.6,
    flank: 0.2,
    jumpy: 1,
    rangeScale: 0.7,
    prefer: WeaponId.smg,
    variety: 0.8,
  },
  {
    name: 'lurker',
    aggression: 0.3,
    // v3 M30 playtest ("they camp in corners"): hold times lurker 2.5 -> 1.2 s, sniper
    // 3 -> 1.5 s, jumper 1.2 -> 0.8 s.
    holdTime: 1.2,
    flank: 1,
    jumpy: 0.3,
    rangeScale: 1,
    prefer: -1,
    variety: 1.5,
  },
  {
    name: 'sniper',
    aggression: 0.2,
    holdTime: 1.5,
    flank: 0.7,
    jumpy: 0.2,
    rangeScale: 1.6,
    prefer: WeaponId.sniper,
    variety: 1,
  },
  {
    name: 'jumper',
    aggression: 0.7,
    holdTime: 0.8,
    flank: 0.5,
    jumpy: 3,
    rangeScale: 1,
    prefer: WeaponId.pistol,
    variety: 1.2,
  },
];

/** A personality by name (Team Deathmatch gives each bot a role, v3 M29). */
export function personalityNamed(name: Personality['name']): Personality {
  return PERSONALITIES.find((p) => p.name === name) ?? (PERSONALITIES[1] as Personality);
}

/** A random personality that fits the guns it has (a sniper needs the sniper). */
export function rollPersonality(rng: Prng, weapons: readonly number[]): Personality {
  const fits = PERSONALITIES.filter((p) => p.prefer < 0 || weapons.includes(p.prefer));
  return fits[Math.floor(rng.next() * fits.length)] ?? (PERSONALITIES[1] as Personality);
}

/** m: closer than this it takes the SMG, further than this the sniper (if it has them). */
const SMG_RANGE = 9;
const SNIPER_RANGE = 15;
/** m a rusher without a sniper still takes its SMG to. */
const SMG_RUSH_RANGE = 25;

/** The gun for a distance: its favorite if the distance suits it, else by distance. */
export function pickWeapon(weapons: readonly number[], prefer: number, distance: number): number {
  const has = (w: number): boolean => weapons.includes(w);
  // A rusher without a rifle keeps its SMG further out (v3 M29: Team Deathmatch roles).
  const suits =
    prefer === WeaponId.smg
      ? distance < (has(WeaponId.sniper) ? SNIPER_RANGE : SMG_RUSH_RANGE)
      : prefer === WeaponId.sniper
        ? distance > SMG_RANGE
        : prefer >= 0;
  if (suits && has(prefer)) return prefer;
  if (distance < SMG_RANGE && has(WeaponId.smg)) return WeaponId.smg;
  if (distance > SNIPER_RANGE && has(WeaponId.sniper)) return WeaponId.sniper;
  if (has(WeaponId.pistol)) return WeaponId.pistol;
  return weapons[0] ?? WeaponId.pistol;
}
