/** Keys the game uses; their browser default (scrolling, find-as-you-type) is suppressed. */
const GAME_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'KeyC',
  'KeyR',
  'KeyH',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

/** Typing into a text field (e.g. the tuning panel) must not steer the player. */
function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/** Tracks held keys by `KeyboardEvent.code` (layout independent). */
export class Keyboard {
  private readonly held = new Set<string>();
  /** Keys pressed since the last `consumePress`, so taps shorter than a tick still count. */
  private readonly latched = new Set<string>();

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (isEditable(e.target)) return;
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!e.repeat) this.latched.add(e.code);
      this.held.add(e.code);
    });
    target.addEventListener('keyup', (e) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      this.held.delete(e.code);
    });
    // Releasing keys while unfocused would otherwise leave them stuck.
    target.addEventListener('blur', () => {
      this.held.clear();
      this.latched.clear();
    });
  }

  isDown(code: string): boolean {
    return this.held.has(code);
  }

  /** True if the key went down since the last call for it. */
  consumePress(code: string): boolean {
    return this.latched.delete(code);
  }
}
