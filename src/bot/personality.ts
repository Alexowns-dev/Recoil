import { WeaponId } from '../sim/config';
import type { Prng } from '../sim/prng';

/**
 * How a bot likes to play (M22), rolled per round: the difficulty sets how well it plays,
 * the personality what it does. Values are 0..1 unless noted.
 */
export interface Personality {
  name: 'rusher' | 'flanker' | 'sniper' | 'duelist' | 'support';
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
  /** Chance per think to go for the high ground (a recoil climb onto a perch). */
  highGround: number;
  /**
   * Team Deathmatch (v3 M31 playtest): how deep it goes, 0 the middle, 1 the enemy base, and
   * how often it goes straight there, past far fights and callouts (scaled by the level).
   */
  reachMin: number;
  reachMax: number;
  drive: number;
}

/**
 * The bot types (v3 M31 playtest): rusher (runs at you, SMG, slides in), flanker (the outer
 * lanes, routes around you, was the lurker), sniper (high ground and long lines, moves on
 * often), duelist (the best movement, jumps and slides while it shoots, was the jumper),
 * support (stays with teammates and fights beside them).
 */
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
    highGround: 0.2,
    reachMin: 0.8,
    reachMax: 1.2,
    drive: 1,
  },
  {
    name: 'flanker',
    aggression: 0.3,
    // v3 M30 playtest ("they camp in corners"): hold times lurker 2.5 -> 1.2 s, sniper
    // 3 -> 1.5 s, jumper 1.2 -> 0.8 s.
    holdTime: 1.2,
    flank: 1,
    jumpy: 0.3,
    rangeScale: 1,
    prefer: -1,
    variety: 1.5,
    highGround: 0.4,
    reachMin: 0.7,
    reachMax: 1.2,
    drive: 0.85,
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
    highGround: 0.8,
    reachMin: -0.5,
    reachMax: 0.45,
    drive: 0,
  },
  {
    name: 'duelist',
    aggression: 0.7,
    holdTime: 0.8,
    flank: 0.5,
    jumpy: 3,
    rangeScale: 1,
    prefer: WeaponId.pistol,
    variety: 1.2,
    highGround: 0.6,
    reachMin: 0.5,
    reachMax: 1.1,
    drive: 0.65,
  },
  {
    name: 'support',
    aggression: 0.6,
    holdTime: 0.7,
    flank: 0.3,
    jumpy: 0.8,
    rangeScale: 0.9,
    prefer: -1,
    variety: 0.9,
    highGround: 0.3,
    reachMin: 0.2,
    reachMax: 0.8,
    drive: 0,
  },
];

/** How many of a type a team may have, and how likely each is to be drawn. */
const MIX: readonly (readonly [Personality['name'], number, number])[] = [
  ['rusher', 2, 3],
  ['duelist', 2, 3],
  ['flanker', 2, 2],
  ['support', 1, 2],
  ['sniper', 1, 1.5],
];

/**
 * A team of `size` bots with a mixed bag of types (v3 M31 playtest): drawn by weight, never
 * more of a type than it may have, so never one type only, and different from match to
 * match. A team of 5 or more may hold a second sniper.
 */
export function rollTeam(rng: Prng, size: number): Personality['name'][] {
  const left = new Map(MIX.map(([name, most]) => [name, most]));
  if (size >= 5) left.set('sniper', 2);
  const team: Personality['name'][] = [];
  while (team.length < size) {
    const open = MIX.filter(([name]) => (left.get(name) ?? 0) > 0);
    // Bigger teams than the limits allow: anything goes again.
    const from = open.length > 0 ? open : MIX;
    let roll = rng.next() * from.reduce((sum, [, , weight]) => sum + weight, 0);
    let pick = from[0] as (typeof MIX)[number];
    for (const type of from) {
      pick = type;
      roll -= type[2];
      if (roll <= 0) break;
    }
    team.push(pick[0]);
    left.set(pick[0], (left.get(pick[0]) ?? 0) - 1);
  }
  return team;
}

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
