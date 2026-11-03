import type { BotLevel } from '../sim/config';

/** What the player has done so far (M17): unlocks skins. Stored per browser. */
export interface Profile {
  /** Duels won against each bot level. */
  wins: Record<BotLevel, number>;
  /** Opponents (bots, online players) the player defeated. */
  kills: number;
  /** Hits on opponents' heads (dummies do not count). */
  headshots: number;
  /** Selected weapon skin id. */
  skin: string;
  /** Arena ids where the player beat an Insane bot (M22: the animated skin). */
  insaneArenas: string[];
  /** Experience from every mode (v2 M26). */
  xp: number;
  /** Shown in kill feeds, name tags and on the card (v3 M30). */
  name: string;
  /** The robot the player is (see render/robots.ts). */
  robot: string;
  /** The player card: background, emblem and title ids (see game/cards.ts). */
  card: { background: string; emblem: string; title: string };
}

/** Letters, digits, spaces and a few marks; 2-16 characters. */
export const NAME_MAX = 16;

/** A typed name made safe for the HUD, or '' if nothing usable is left. */
export function cleanName(raw: string): string {
  return raw
    .replace(/[^\p{L}\p{N} _\-.]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
}

const STORAGE_KEY = 'kickflip.profile.v1';

export function emptyProfile(): Profile {
  return {
    wins: { easy: 0, medium: 0, hard: 0, insane: 0 },
    kills: 0,
    headshots: 0,
    skin: 'sandstone',
    insaneArenas: [],
    xp: 0,
    name: 'Player',
    robot: 'standard',
    card: { background: 'dusk', emblem: 'bolt', title: 'rookie' },
  };
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Any stored value -> a valid profile. */
export function sanitizeProfile(raw: unknown): Profile {
  const p = emptyProfile();
  if (typeof raw !== 'object' || raw === null) return p;
  const r = raw as Record<string, unknown>;
  const wins = (typeof r.wins === 'object' && r.wins !== null ? r.wins : {}) as Record<
    string,
    unknown
  >;
  p.wins = {
    easy: count(wins.easy),
    medium: count(wins.medium),
    hard: count(wins.hard),
    insane: count(wins.insane),
  };
  p.kills = count(r.kills);
  p.headshots = count(r.headshots);
  p.xp = count(r.xp);
  if (typeof r.skin === 'string') p.skin = r.skin;
  if (typeof r.name === 'string' && cleanName(r.name).length >= 2) p.name = cleanName(r.name);
  if (typeof r.robot === 'string') p.robot = r.robot;
  const card = (typeof r.card === 'object' && r.card !== null ? r.card : {}) as Record<
    string,
    unknown
  >;
  for (const k of ['background', 'emblem', 'title'] as const) {
    if (typeof card[k] === 'string') p.card[k] = card[k];
  }
  if (Array.isArray(r.insaneArenas)) {
    p.insaneArenas = [...new Set(r.insaneArenas.filter((v): v is string => typeof v === 'string'))];
  }
  return p;
}

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return sanitizeProfile(raw ? JSON.parse(raw) : null);
  } catch {
    return emptyProfile();
  }
}

export function saveProfile(p: Profile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Storage blocked: progress lasts for this page only.
  }
}

/** Loads, changes and saves the profile in one step (several tabs never lose a count). */
export function updateProfile(change: (p: Profile) => void): Profile {
  const p = loadProfile();
  change(p);
  saveProfile(p);
  return p;
}
