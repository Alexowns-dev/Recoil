/** Full-screen overlay shown while the game is paused (no pointer lock). */
export class PauseOverlay {
  private readonly root: HTMLDivElement;

  constructor(parent: HTMLElement, onResume: () => void) {
    this.root = document.createElement('div');
    this.root.className = 'pause-overlay';
    this.root.innerHTML = `
      <div class="pause-panel">
        <h1>KICKFLIP</h1>
        <p class="pause-hint">Click to play</p>
        <p class="pause-keys">WASD move &middot; Space jump &middot; R restart &middot; H debug &middot; Esc pause</p>
      </div>`;
    this.root.addEventListener('click', onResume);
    parent.appendChild(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }
}
