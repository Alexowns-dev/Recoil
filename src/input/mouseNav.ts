/** ms after a real side button event in which a history step counts as caused by it. */
const SIDE_WINDOW = 600;
/** How long a side button seen only as a history step counts as held (ms). */
const TAP_MS = 100;

/** Our own history entries: the page sits on `mid`, with `low` below and `top` above. */
type NavMark = 'low' | 'mid' | 'top';
const KEY = 'recoilNav';

function markOf(state: unknown): NavMark | null {
  if (typeof state !== 'object' || state === null) return null;
  const mark = (state as Record<string, unknown>)[KEY];
  return mark === 'low' || mark === 'mid' || mark === 'top' ? mark : null;
}

/**
 * What a history step that landed on an entry with `state` was: `button` is the mouse
 * button it stands for (3 = back = Mouse 4, 4 = forward = Mouse 5), `undo` the step that
 * returns to the middle entry. Null when we are on the middle entry already.
 */
export function historyStep(state: unknown): { button: 3 | 4; undo: number } | null {
  const mark = markOf(state);
  if (mark === 'mid') return null;
  if (mark === 'top') return { button: 4, undo: -1 };
  // `low`, or the page's own entry two below the middle.
  return { button: 3, undo: mark === 'low' ? 1 : 2 };
}

/**
 * Side mouse buttons never leave the page (v3 M29, reworked 2026-11-15).
 *
 * Chrome and Edge hand them to the page as buttons 3 and 4 and go back or forward on
 * `mouseup` unless it is cancelled: cancelled here on every page, and the game reads them
 * from `mousedown` as `Mouse4` / `Mouse5`. (`pointerdown` is not cancelled: that would
 * suppress the `mousedown` the bindings read.)
 *
 * Firefox never hands them to pages: it goes back or forward itself, as do mouse drivers
 * that send the browser's back command. So after the first input the page adds three
 * entries of its own and sits on the middle one: a back or forward lands on an own entry,
 * is undone, and counts as a short press of Mouse 4 / Mouse 5 (a synthetic mouse event,
 * so bindings, the settings and the game see it like a real one). Entries added before
 * any input would be skipped by the browser's back button (both browsers skip entries a
 * page adds without user input), so a back went straight to the page before.
 */
export function blockMouseNavigation(): void {
  const sideAt = { 3: -Infinity, 4: -Infinity };
  const cancel = (e: MouseEvent): void => {
    if (e.button !== 3 && e.button !== 4) return;
    if (e.isTrusted) sideAt[e.button] = performance.now();
    e.preventDefault();
  };
  for (const type of ['mousedown', 'mouseup', 'auxclick', 'pointerup'] as const) {
    window.addEventListener(type, cancel, true);
  }

  let armed = false;
  const arm = (e: Event): void => {
    if (armed) return;
    // Input on a link starts a navigation; our pushState would cancel it (the online
    // error panel's "Main menu" stayed put). The next input elsewhere arms instead.
    const target = e.target;
    if (target instanceof Element && target.closest('a[href]')) return;
    armed = true;
    // After the input's own handling, so the browser has counted it for this page.
    window.setTimeout(() => {
      const url = location.href;
      history.pushState({ [KEY]: 'low' }, '', url);
      history.pushState({ [KEY]: 'mid' }, '', url);
      history.pushState({ [KEY]: 'top' }, '', url);
      history.back();
    }, 0);
  };
  for (const type of ['pointerdown', 'mousedown', 'keydown'] as const) {
    window.addEventListener(type, arm, true);
  }

  const press = (button: 3 | 4): void => {
    const init = { button, bubbles: true, cancelable: true };
    document.dispatchEvent(new MouseEvent('mousedown', init));
    window.setTimeout(() => document.dispatchEvent(new MouseEvent('mouseup', init)), TAP_MS);
  };
  window.addEventListener('popstate', (e) => {
    if (!armed) return;
    const step = historyStep(e.state);
    if (!step) return;
    history.go(step.undo);
    // A real side button event came first (Chrome): it was the press already.
    if (performance.now() - sideAt[step.button] > SIDE_WINDOW) press(step.button);
  });
}
