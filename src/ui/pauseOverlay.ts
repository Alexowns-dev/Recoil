/** Full-screen overlay shown while the game is paused (no pointer lock). */
export class PauseOverlay {
  private readonly root: HTMLDivElement;
  private readonly error: HTMLParagraphElement;

  constructor(parent: HTMLElement, onResume: () => void) {
    this.root = document.createElement('div');
    this.root.className = 'pause-overlay';
    this.root.innerHTML = `
      <div class="pause-panel">
        <h1>KICKFLIP</h1>
        <p class="pause-hint">Click to play</p>
        <p class="pause-keys">WASD move &middot; Mouse aim, left click shoot &middot; Space jump / wall-kick &middot; Shift or C crouch / slide &middot; R restart &middot; H debug &middot; Esc pause</p>
        <p class="pause-error" hidden></p>
      </div>`;
    this.error = this.root.querySelector('.pause-error') as HTMLParagraphElement;
    this.root.addEventListener('click', onResume);
    parent.appendChild(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    if (!visible) this.setError(null);
  }

  /** Shows why resuming failed (or hides the message with null). */
  setError(message: string | null): void {
    this.error.textContent = message ?? '';
    this.error.hidden = message === null;
  }
}
