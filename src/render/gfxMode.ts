/**
 * Graphics generation (graphics modernization, docs/GRAFIK-MODERNISIERUNG.md): `classic` is
 * the game's look as it shipped; `next` turns on the new graphics stage by stage while they
 * are tested. `?gfx=next` switches it on and remembers it in this browser (so it holds
 * across the menu's page loads), `?gfx=classic` switches back. Test mode (e2e) stays
 * classic unless the URL asks. Render only: nothing here reaches the sim.
 */
export type GfxMode = 'classic' | 'next';

const KEY = 'recoil.gfx';
let resolved: GfxMode | null = null;

export function gfxMode(): GfxMode {
  if (resolved) return resolved;
  let mode: GfxMode = 'classic';
  try {
    const params = new URLSearchParams(window.location.search);
    const asked = params.get('gfx');
    if (asked === 'next' || asked === 'classic') {
      mode = asked;
      try {
        if (asked === 'next') localStorage.setItem(KEY, 'next');
        else localStorage.removeItem(KEY);
      } catch {
        // Not remembered: the URL decides each time.
      }
    } else if (!params.has('test')) {
      try {
        if (localStorage.getItem(KEY) === 'next') mode = 'next';
      } catch {
        // No storage: classic.
      }
    }
  } catch {
    // No window (tests, workers): classic.
  }
  resolved = mode;
  return mode;
}
