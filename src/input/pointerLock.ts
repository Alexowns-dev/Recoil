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

  /** Requests the lock. Resolves to null on success, otherwise to a message for the player. */
  async request(): Promise<string | null> {
    try {
      // unadjustedMovement disables OS mouse acceleration (Chrome/Edge).
      await this.target.requestPointerLock({ unadjustedMovement: true });
      return null;
    } catch (rawError) {
      if (errorName(rawError) === 'WrongDocumentError') return describe(rawError);
      // Raw input unsupported (e.g. Firefox, some Linux setups): fall back to the default lock.
      try {
        await this.target.requestPointerLock();
        return null;
      } catch (error) {
        return describe(error);
      }
    }
  }
}

function errorName(error: unknown): string {
  return error instanceof DOMException ? error.name : '';
}

function describe(error: unknown): string {
  switch (errorName(error)) {
    case 'WrongDocumentError':
      // Embedded views (e.g. app preview panes) do not allow capturing the mouse.
      return `This view cannot capture the mouse. Open ${window.location.origin} in Chrome, Edge or Firefox.`;
    case 'NotAllowedError':
    case 'SecurityError':
      // Chrome refuses a new lock for about a second after Esc.
      return 'The browser refused mouse capture. Wait a second and click again.';
    default:
      return `Mouse capture failed${error instanceof Error ? `: ${error.message}` : ''}. Click again.`;
  }
}
