import { t } from '../i18n/i18n';
/** Every stored key of the game starts with this (profile, stats, records, settings). */
const PREFIX = 'kickflip.';
const APP = 'recoil-progress';
const VERSION = 1;

export interface Backup {
  app: typeof APP;
  version: number;
  /** ms since 1970. */
  savedAt: number;
  data: Record<string, string>;
}

/**
 * The player's progress as one file (v3 M30, "do I lose my progress?"): the browser keeps
 * everything, but only on this device and until its data is cleared. The file carries
 * level, XP, unlocks, card, stats, best times with their ghosts and the settings to
 * another browser or PC. Clips stay out (they are big; download them as videos).
 */
export function exportBackup(): Backup {
  const data: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(PREFIX)) data[key] = localStorage.getItem(key) ?? '';
  }
  return { app: APP, version: VERSION, savedAt: Date.now(), data };
}

/**
 * Reads a backup file's text. Only the game's own keys are taken over, as strings; each
 * module checks its values when it loads them, as always. Returns the number of entries,
 * or an error message.
 */
export function importBackup(text: string): number | string {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return t('This is not a RECOIL progress file.');
  }
  const b = raw as Partial<Backup>;
  if (
    typeof b !== 'object' ||
    b === null ||
    b.app !== APP ||
    typeof b.data !== 'object' ||
    !b.data
  ) {
    return t('This is not a RECOIL progress file.');
  }
  if (typeof b.version !== 'number' || b.version > VERSION) {
    return t('This file is from a newer version of the game.');
  }
  const entries = Object.entries(b.data).filter(
    ([k, v]) => k.startsWith(PREFIX) && typeof v === 'string' && v.length < 2_000_000,
  );
  try {
    for (const [k, v] of entries) localStorage.setItem(k, v as string);
  } catch {
    return t('The browser did not let the game store it.');
  }
  return entries.length;
}
