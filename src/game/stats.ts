/** Fights with their own numbers on the profile page. */
export type StatMode = 'duel' | 'brawl' | 'tdm';

export interface ModeStats {
  played: number;
  won: number;
  kills: number;
  deaths: number;
  /** Most kills in a row without dying, in one match. */
  bestStreak: number;
}

export interface MatchEntry {
  /** ms since 1970. */
  at: number;
  mode: StatMode;
  map: string;
  result: 'win' | 'loss' | 'draw';
  kills: number;
  deaths: number;
  /** "3 : 1", "2nd of 7", "50 : 42". */
  score: string;
}

export interface Stats {
  modes: Record<StatMode, ModeStats>;
  /** Newest first. */
  history: MatchEntry[];
}

const STORAGE_KEY = 'kickflip.stats.v1';
export const HISTORY_MAX = 20;
const MODES: readonly StatMode[] = ['duel', 'brawl', 'tdm'];

function emptyMode(): ModeStats {
  return { played: 0, won: 0, kills: 0, deaths: 0, bestStreak: 0 };
}

export function emptyStats(): Stats {
  return { modes: { duel: emptyMode(), brawl: emptyMode(), tdm: emptyMode() }, history: [] };
}

function count(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** Any stored value -> valid stats (unknown parts dropped). */
export function sanitizeStats(raw: unknown): Stats {
  const s = emptyStats();
  if (typeof raw !== 'object' || raw === null) return s;
  const r = raw as Record<string, unknown>;
  const modes = (typeof r.modes === 'object' && r.modes !== null ? r.modes : {}) as Record<
    string,
    unknown
  >;
  for (const m of MODES) {
    const v = (typeof modes[m] === 'object' && modes[m] !== null ? modes[m] : {}) as Record<
      string,
      unknown
    >;
    s.modes[m] = {
      played: count(v.played),
      won: count(v.won),
      kills: count(v.kills),
      deaths: count(v.deaths),
      bestStreak: count(v.bestStreak),
    };
  }
  if (Array.isArray(r.history)) {
    for (const e of r.history.slice(0, HISTORY_MAX)) {
      if (typeof e !== 'object' || e === null) continue;
      const x = e as Record<string, unknown>;
      const mode = MODES.find((m) => m === x.mode);
      const result = (['win', 'loss', 'draw'] as const).find((v) => v === x.result);
      if (!mode || !result || typeof x.map !== 'string' || typeof x.score !== 'string') continue;
      s.history.push({
        at: count(x.at),
        mode,
        map: x.map,
        result,
        kills: count(x.kills),
        deaths: count(x.deaths),
        score: x.score,
      });
    }
  }
  return s;
}

export function loadStats(): Stats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return sanitizeStats(raw ? JSON.parse(raw) : null);
  } catch {
    return emptyStats();
  }
}

function saveStats(s: Stats): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Storage blocked: the numbers last for this page only.
  }
}

/**
 * The player's kills, deaths and streaks in one match (v3 M30). `note` per score:
 * `killer` got the point for `victim` (-1: a fall, nobody's kill).
 */
export class MatchTally {
  kills = 0;
  deaths = 0;
  private streak = 0;
  best = 0;

  note(killer: number, victim: number): void {
    if (killer === 0 && victim !== 0) {
      this.kills++;
      this.streak++;
      this.best = Math.max(this.best, this.streak);
    }
    if (victim === 0) {
      this.deaths++;
      this.streak = 0;
    }
  }

  reset(): void {
    this.kills = 0;
    this.deaths = 0;
    this.streak = 0;
    this.best = 0;
  }
}

/** A finished match: adds it to the mode's totals and the history. */
export function recordMatch(
  mode: StatMode,
  map: string,
  result: MatchEntry['result'],
  tally: MatchTally,
  score: string,
): void {
  const s = loadStats();
  const m = s.modes[mode];
  m.played++;
  if (result === 'win') m.won++;
  m.kills += tally.kills;
  m.deaths += tally.deaths;
  m.bestStreak = Math.max(m.bestStreak, tally.best);
  s.history.unshift({
    at: Date.now(),
    mode,
    map,
    result,
    kills: tally.kills,
    deaths: tally.deaths,
    score,
  });
  s.history.length = Math.min(s.history.length, HISTORY_MAX);
  saveStats(s);
}
