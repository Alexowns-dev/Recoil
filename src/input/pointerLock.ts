/**
 * Pointer Lock with raw mouse input where supported. Any loss of the lock
 * (Esc, tab switch, alt-tab) is reported so the game can pause.
 */
export class PointerLock {
  private locked = false;

  constructor(
    private readonly target: HTMLElement,
    private readonly onChange: (locked: boolean) => void,
  ) {
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.target;
      this.onChange(this.locked);
    });
    document.addEventListener('pointerlockerror', () => {
      this.locked = false;
      this.onChange(false);
    });
  }

  get isLocked(): boolean {
    return this.locked;
  }

  async request(): Promise<void> {
    try {
      // unadjustedMovement disables OS mouse acceleration (Chrome/Edge).
      await this.target.requestPointerLock({ unadjustedMovement: true });
    } catch {
      // Unsupported (e.g. Firefox, some Linux setups): fall back to the default lock.
      try {
        await this.target.requestPointerLock();
      } catch {
        // The browser refused (e.g. request too soon after Esc); the user can click again.
      }
    }
  }
}
