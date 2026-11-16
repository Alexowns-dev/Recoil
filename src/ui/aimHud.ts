import { t } from '../i18n/i18n';
import { TICK_RATE } from '../sim/config';
import type { AimMode, AimResult } from '../game/modes/aimTraining';

const TITLES: Record<AimMode, string> = { flick: t('Flick'), tracking: t('Tracking') };
const HINTS: Record<AimMode, string> = {
  flick: t('Shoot the target to start'),
  tracking: t('Put your crosshair on the target to start'),
};

/** Aim training HUD (M13): mode, time, score; a short result panel at the end. */
export class AimHud {
  private readonly bar: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly end: HTMLDivElement;
  private shown = '';

  constructor(
    parent: HTMLElement,
    private readonly mode: AimMode,
  ) {
    this.bar = document.createElement('div');
    this.bar.className = 'aim-bar';
    this.hint = document.createElement('div');
    this.hint.className = 'aim-hint';
    this.hint.textContent = HINTS[mode];
    this.end = document.createElement('div');
    this.end.className = 'aim-end';
    this.end.hidden = true;
    parent.append(this.bar, this.hint, this.end);
  }

  update(started: boolean, ticksLeft: number, score: number): void {
    this.hint.hidden = started;
    const seconds = Math.ceil(ticksLeft / TICK_RATE);
    const value = this.mode === 'tracking' ? `${score} %` : `${score}`;
    const text = `${TITLES[this.mode]}|0:${String(seconds).padStart(2, '0')}|${value}`;
    if (text === this.shown) return;
    this.shown = text;
    const [title, time, val] = text.split('|');
    this.bar.innerHTML = `<span class="aim-mode">${title}</span><b>${time}</b><span class="aim-score">${val}</span>`;
  }

  showEnd(r: AimResult, best: number | null, newBest: boolean): void {
    const pct = (n: number): string => `${n} %`;
    const lines =
      r.mode === 'flick'
        ? [
            [t('Targets'), `${r.hits}`],
            [t('Accuracy'), r.shots > 0 ? pct(Math.round((r.hits / r.shots) * 100)) : '–'],
            [t('Center hits'), `${r.precise}`],
            [t('Reaction'), r.reactionMs !== null ? `${r.reactionMs} ms` : '–'],
          ]
        : [[t('On target'), pct(r.score)]];
    const bestText = best === null ? '' : r.mode === 'tracking' ? pct(best) : `${best}`;
    this.end.innerHTML = `
      <div class="aim-end-title">${newBest ? t('New best!') : t('Round over')}</div>
      <div class="aim-end-score">${r.mode === 'tracking' ? pct(r.score) : r.score}</div>
      <dl>${lines.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
      ${bestText ? `<div class="aim-end-best">Best ${bestText}</div>` : ''}
      <div class="aim-end-hint">${t('R: again · Esc: menu')}</div>`;
    this.end.hidden = false;
  }

  hideEnd(): void {
    this.end.hidden = true;
  }
}
