/**
 * Graphics generation (graphics modernization, docs/GRAFIK-MODERNISIERUNG.md): `next` is the
 * new look and the default since the glow-up (2026-11-14); `classic` is the game's look as it
 * first shipped. `?gfx=classic` switches back and remembers it in this browser (so it holds
 * across the menu's page loads), `?gfx=next` returns to the default. Test mode (e2e) stays
 * classic unless the URL asks, so its screenshots keep comparing like with like. Render
 * only: nothing here reaches the sim.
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
        if (asked === 'classic') localStorage.setItem(KEY, 'classic');
        else localStorage.removeItem(KEY);
      } catch {
        // Not remembered: the URL decides each time.
      }
    } else if (!params.has('test')) {
      mode = 'next';
      try {
        if (localStorage.getItem(KEY) === 'classic') mode = 'classic';
      } catch {
        // No storage: the default.
      }
    }
  } catch {
    // No window (tests, workers): classic.
  }
  resolved = mode;
  return mode;
}
