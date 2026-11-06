import type { ArenaMode } from '../levels/arenas';

const seen = new Set<ArenaMode>();

/** Shows each mode's help once per browser profile, or once per page if storage is blocked. */
export function showModeIntro(mode: ArenaMode): boolean {
  if (seen.has(mode)) return false;
  seen.add(mode);
  const key = `kickflip.modeIntro.v1.${mode}`;
  try {
    if (localStorage.getItem(key) === '1') return false;
    localStorage.setItem(key, '1');
  } catch {
    // The in-memory flag still applies.
  }
  return true;
}
