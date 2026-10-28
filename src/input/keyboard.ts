import { boundCodes, defaultBindings } from './bindings';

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
