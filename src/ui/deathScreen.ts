import { t } from '../i18n/i18n';
/** What the death card says about the one who got you. */
export interface KillerInfo {
  name: string;
  color: string;
  weapon: string;
  /** Its health left (-1: unknown, e.g. a fall). */
  hp: number;
}

/**
 * The death and respawn screens (v3 M31 playtest: cleaner, modern): when you die the picture
 * drains of color and dims; a slim strip low on the screen says who got you, with which
 * gun and how much health it had left, a hairline filling toward the respawn; when you
 * come back the picture opens up from a soft fade. A fall out of the map fades to black
 * first. Only class changes on the transitions, no work per frame.
 */
export class DeathScreen {
  private readonly root: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private dead = false;
  private fading = false;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'death-screen';
    this.root.innerHTML = '<div class="death-card"></div><div class="death-void"></div>';
    parent.appendChild(this.root);
    this.card = this.root.querySelector('.death-card') as HTMLDivElement;
  }

  /** s until a respawn (the hairline fills in that time). */
  setRespawnTime(seconds: number): void {
    this.root.style.setProperty('--respawn', `${seconds}s`);
  }

  /**
   * Per frame; acts only on changes. `killer` is read on the death, `fade`: a fall out of
   * the map, the picture goes dark.
   */
  update(alive: boolean, killer: KillerInfo | null, fade = false): void {
    if (fade !== this.fading) {
      this.fading = fade;
      this.root.classList.toggle('void', fade);
    }
    if (!alive && !this.dead) {
      this.dead = true;
      this.card.innerHTML = killer
        ? `<i class="death-bar"></i><small>${t('Eliminated by')}</small><b style="color:${killer.color}">${escapeHtml(killer.name)}</b><span>${escapeHtml(killer.weapon)}${killer.hp >= 0 ? ` <em>${killer.hp} HP left</em>` : ''}</span>`
        : `<i class="death-bar"></i><small>${t('Eliminated')}</small><b>${t('You fell')}</b>`;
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
    this.fading = false;
    this.root.classList.remove('dead', 'spawn', 'void');
    this.root.parentElement?.classList.remove('player-dead');
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
