import { boundCodes, defaultBindings, mouseCode } from './bindings';

/** Typing into a text field (e.g. the tuning panel) must not steer the player. */
function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/**
 * Tracks held keys by `KeyboardEvent.code` (layout independent), and the middle and side
 * mouse buttons as `Mouse3` / `Mouse4` / `Mouse5` (v3 M29), so any action can sit on them.
 */
export class Keyboard {
  private readonly held = new Set<string>();
  /** Keys pressed since the last `consumePress`, so taps shorter than a tick still count. */
  private readonly latched = new Set<string>();
  /** Keys whose browser default (scrolling, find-as-you-type) is suppressed. */
  private gameKeys = boundCodes(defaultBindings);

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (isEditable(e.target)) return;
      if (this.gameKeys.has(e.code)) e.preventDefault();
      if (!e.repeat) this.latched.add(e.code);
      this.held.add(e.code);
    });
    target.addEventListener('keyup', (e) => {
      if (this.gameKeys.has(e.code)) e.preventDefault();
      this.held.delete(e.code);
    });
    target.addEventListener('mousedown', (e) => {
      const code = mouseCode(e.button);
      if (!code) return;
      // The side buttons would go back or forward in the browser's history.
      e.preventDefault();
      this.latched.add(code);
      this.held.add(code);
    });
    target.addEventListener('mouseup', (e) => {
      const code = mouseCode(e.button);
      if (!code) return;
      e.preventDefault();
      this.held.delete(code);
    });
    target.addEventListener('auxclick', (e) => {
      if (mouseCode(e.button)) e.preventDefault();
    });
    // Releasing keys while unfocused would otherwise leave them stuck.
    target.addEventListener('blur', () => {
      this.held.clear();
      this.latched.clear();
    });
  }

  setGameKeys(codes: Set<string>): void {
    this.gameKeys = codes;
  }

  isDown(code: string): boolean {
    return this.held.has(code);
  }

  /** True if the key went down since the last call for it. */
  consumePress(code: string): boolean {
    return this.latched.delete(code);
  }
}
