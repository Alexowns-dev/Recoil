/**
 * Leaving the main menu for a game page (moved out of mainMenu.ts, 2026-11-14).
 */

/**
 * Fades the menu to the loading screen's color, then loads `url` (v3 M29 playtest: the
 * page went white): the new page starts on the same dark loading screen.
 */
export function leaveTo(url: string): void {
  if (document.querySelector('.page-leave')) return;
  const veil = document.createElement('div');
  veil.className = 'page-leave';
  document.body.appendChild(veil);
  void veil.offsetWidth;
  veil.classList.add('on');
  window.setTimeout(() => {
    window.location.href = url;
  }, 200);
}

/** Starts a solo game on `levelId`, optionally with a bot level, aim drill or mode. */
export function goTo(levelId: string, bot?: string, aim?: string, mode?: string): void {
  const botPart = bot ? `&bot=${encodeURIComponent(bot)}` : '';
  const aimPart = aim ? `&aim=${encodeURIComponent(aim)}` : '';
  const modePart = mode ? `&mode=${encodeURIComponent(mode)}` : '';
  leaveTo(`?level=${encodeURIComponent(levelId)}${modePart}${botPart}${aimPart}`);
}

/** Opens an online game; keeps `server`, `lag` and `jitter` from the menu's URL. */
export function goOnline(room: string, level?: string, invite?: string): void {
  const params = new URLSearchParams({ online: room });
  if (level) params.set('level', level);
  if (invite) params.set('invite', invite);
  const current = new URLSearchParams(window.location.search);
  for (const key of ['server', 'lag', 'jitter']) {
    const value = current.get(key);
    if (value !== null) params.set(key, value);
  }
  leaveTo(`?${params.toString()}`);
}
