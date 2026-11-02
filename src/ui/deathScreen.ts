/** What the death card says about the one who got you. */
export interface KillerInfo {
  name: string;
  color: string;
  weapon: string;
  /** Its health left (-1: unknown, e.g. a fall). */
  hp: number;
}

/**
 * The death and respawn screens (v3 M29 playtest), like current shooters: when you die
 * the picture drains of color behind a dark red vignette and a card says who got you,
 * with which gun and how much health it had left; when you come back the picture fades
 * in from black. Only class changes on the transitions, no work per frame.
 */
export class DeathScreen {
  private readonly root: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private dead = false;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'death-screen';
    this.root.innerHTML = '<div class="death-card"></div>';
    parent.appendChild(this.root);
    this.card = this.root.querySelector('.death-card') as HTMLDivElement;
  }

  /** Per frame; acts only when `alive` changes. `killer` is read on the death. */
  update(alive: boolean, killer: KillerInfo | null): void {
    if (!alive && !this.dead) {
      this.dead = true;
      this.card.innerHTML = killer
        ? `<small>Eliminated by</small><b style="color:${killer.color}">${escapeHtml(killer.name)}</b><span>${escapeHtml(killer.weapon)}${killer.hp >= 0 ? ` · <i>${killer.hp} HP left</i>` : ''}</span>`
        : '<small>Eliminated</small><b>You fell</b>';
      this.root.classList.remove('spawn');
      this.root.classList.add('dead');
      this.root.parentElement?.classList.add('player-dead');
    } else if (alive && this.dead) {
      this.dead = false;
      this.root.classList.remove('dead');
      this.root.parentElement?.classList.remove('player-dead');
      // Restart the fade-in from black.
      this.root.classList.remove('spawn');
      void this.root.offsetWidth;
      this.root.classList.add('spawn');
    }
  }

  /** A new round: no death screen, no fade. */
  reset(): void {
    this.dead = false;
    this.root.classList.remove('dead', 'spawn');
    this.root.parentElement?.classList.remove('player-dead');
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
