import { t } from '../i18n/i18n';
import { TICK_RATE } from '../sim/config';

/** Duel HUD: score and clock at the top, respawn notice, final result. */
export class DuelHud {
  private readonly root: HTMLDivElement;
  private readonly scoreEl: HTMLDivElement;
  private readonly clockEl: HTMLDivElement;
  private readonly respawnEl: HTMLDivElement;
  private readonly endEl: HTMLDivElement;
  private shown = '';

  constructor(parent: HTMLElement, opponentLabel: string) {
    this.root = document.createElement('div');
    this.root.className = 'duel-hud';
    this.root.innerHTML = `
      <div class="duel-score"><span class="you">${t('YOU')}</span><b class="s0">0</b><i>:</i><b class="s1">0</b><span class="bot">${opponentLabel}</span></div>
      <div class="duel-clock">1:00</div>
      <div class="duel-respawn" hidden>${t('Respawning…')}</div>
      <div class="duel-end" hidden></div>`;
    parent.appendChild(this.root);
    const q = (c: string): HTMLDivElement => this.root.querySelector(c) as HTMLDivElement;
    this.scoreEl = q('.duel-score');
    this.clockEl = q('.duel-clock');
    this.respawnEl = q('.duel-respawn');
    this.endEl = q('.duel-end');
  }

  /** Per frame; touches the DOM only when something visible changed. */
  update(scores: readonly [number, number], ticksLeft: number, playerAlive: boolean): void {
    const seconds = Math.ceil(ticksLeft / TICK_RATE);
    const key = `${scores[0]}:${scores[1]}:${seconds}:${playerAlive}`;
    if (key === this.shown) return;
    this.shown = key;
    (this.scoreEl.querySelector('.s0') as HTMLElement).textContent = String(scores[0]);
    (this.scoreEl.querySelector('.s1') as HTMLElement).textContent = String(scores[1]);
    this.clockEl.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    this.clockEl.classList.toggle('low', seconds <= 10);
    this.respawnEl.hidden = playerAlive;
  }

  /** Pulses the score of the side that just scored. */
  flashScore(side: 0 | 1): void {
    const el = this.scoreEl.querySelector(side === 0 ? '.s0' : '.s1') as HTMLElement;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }

  /** `hint` replaces the default line under the score (online: weapon keys, rematch). */
  showEnd(scores: readonly [number, number], hint = t('R to play again')): void {
    const [you, bot] = scores;
    const title = you > bot ? t('YOU WIN') : you < bot ? t('YOU LOSE') : t('DRAW');
    this.endEl.className = `duel-end ${you > bot ? 'win' : you < bot ? 'loss' : 'draw'}`;
    this.endEl.innerHTML = `
      <div class="duel-end-title">${title}</div>
      <div class="duel-end-score">${you} : ${bot}</div>
      <div class="race-finish-hint">${hint}</div>`;
    this.endEl.hidden = false;
  }

  hideEnd(): void {
    this.endEl.hidden = true;
  }
}
