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
