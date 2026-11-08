/**
 * Browser fullscreen. Browsers only allow it right after a click or key press and end it on
 * every page load, so the game asks for it again whenever it captures the mouse.
 *
 * Normally Esc leaves fullscreen and the mouse capture at once. Where the browser offers
 * Keyboard Lock (Chrome, Edge) the page receives Esc instead: a press only pauses, and
 * holding it leaves fullscreen, as the browser announces.
 */
interface KeyboardLock {
  lock?(keys: string[]): Promise<void>;
  unlock?(): void;
}

function keyboard(): KeyboardLock | undefined {
  return (navigator as unknown as { keyboard?: KeyboardLock }).keyboard;
}

export function isFullscreen(): boolean {
  return document.fullscreenElement !== null;
}

/** Never rejects: a refused request (embedded page, no gesture) just stays windowed. */
export async function enterFullscreen(): Promise<void> {
  if (isFullscreen()) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await keyboard()?.lock?.(['Escape']);
  } catch {
    // Refused: the game plays on in the window.
  }
}

export function exitFullscreen(): void {
  if (!isFullscreen()) return;
  keyboard()?.unlock?.();
  void document.exitFullscreen().catch(() => undefined);
}

/** With Esc held back by Keyboard Lock, the game has to release the mouse itself. */
export function installEscapeRelease(): void {
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && document.pointerLockElement) document.exitPointerLock();
  });
}
