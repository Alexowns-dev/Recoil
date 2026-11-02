import { mouseCode } from './bindings';

/** ms after a side button in which a history step counts as caused by it. */
const SIDE_WINDOW = 600;

/**
 * Side mouse buttons never leave the game (v3 M29 playtest): the browser turns them into
 * back and forward. Their mouse events are cancelled on every page; some mouse drivers
 * send the browser's own back command instead, which a page cannot cancel, so a history
 * step is undone too: always in a match (back has no use there), in the menu only right
 * after a side button.
 */
export function blockMouseNavigation(inMatch: boolean): void {
  let sideAt = -Infinity;
  const cancel = (e: MouseEvent): void => {
    if (e.button !== 3 && e.button !== 4) return;
    sideAt = performance.now();
    if (mouseCode(e.button)) e.preventDefault();
  };
  for (const type of ['mousedown', 'mouseup', 'auxclick'] as const) {
    window.addEventListener(type, cancel, true);
  }
  // A history entry to fall back on: going back lands here, and we step forward again.
  history.pushState({ guard: true }, '', location.href);
  window.addEventListener('popstate', () => {
    if (inMatch || performance.now() - sideAt < SIDE_WINDOW) {
      history.pushState({ guard: true }, '', location.href);
    } else history.back();
  });
}
