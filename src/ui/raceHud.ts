import { t } from '../i18n/i18n';
import { TICK_RATE } from '../sim/config';
import type { Medal } from '../game/records';

const SPLIT_SHOW_MS = 2000;

/** mm:ss.mmm from ticks. */
export function formatTicks(ticks: number): string {
  const ms = Math.round((ticks * 1000) / TICK_RATE);
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}

/** Signed difference in seconds, e.g. "-0.250" or "+1.017". */
export function formatDiff(ticks: number): string {
  const ms = Math.round((Math.abs(ticks) * 1000) / TICK_RATE);
  return `${ticks <= 0 ? '-' : '+'}${(ms / 1000).toFixed(3)}`;
}

export interface FinishInfo {
  ticks: number;
  medal: Medal | null;
  medalsProvisional: boolean;
  newBest: boolean;
  bestTicks: number | null;
  tuned: boolean;
}

/** Time-trial HUD: timer, checkpoint count, split difference and the finish panel. */
export class RaceHud {
  private readonly root: HTMLDivElement;
  private readonly timeEl: HTMLDivElement;
  private readonly cpEl: HTMLDivElement;
  private readonly splitEl: HTMLDivElement;
  private readonly tunedEl: HTMLDivElement;
  private readonly finishEl: HTMLDivElement;
  private shownTicks = -1;
  private splitUntil = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'race-hud';
    this.root.innerHTML = `
      <div class="race-time">00:00.000</div>
      <div class="race-cp"></div>
      <div class="race-split" hidden></div>
      <div class="race-tuned" hidden>${t('TUNED CONFIG - no records')}</div>
      <div class="race-finish" hidden></div>`;
    parent.appendChild(this.root);
    const q = (c: string): HTMLDivElement => this.root.querySelector(c) as HTMLDivElement;
    this.timeEl = q('.race-time');
    this.cpEl = q('.race-cp');
    this.splitEl = q('.race-split');
    this.tunedEl = q('.race-tuned');
    this.finishEl = q('.race-finish');
  }

  /** Called every frame; touches the DOM only when the shown tick changes. */
  update(ticks: number, passed: number, total: number, nowMs: number): void {
    if (ticks !== this.shownTicks) {
      this.shownTicks = ticks;
      this.timeEl.textContent = formatTicks(ticks);
      this.cpEl.textContent = t('Checkpoint {a}/{b}', { a: passed, b: total });
    }
    if (!this.splitEl.hidden && nowMs > this.splitUntil) this.splitEl.hidden = true;
  }

  /** Difference to the best run at a checkpoint (null: no best run yet). */
  showSplit(diffTicks: number | null, nowMs: number): void {
    if (diffTicks === null) return;
    this.splitEl.textContent = formatDiff(diffTicks);
    this.splitEl.classList.toggle('faster', diffTicks <= 0);
    this.splitEl.hidden = false;
    this.splitUntil = nowMs + SPLIT_SHOW_MS;
  }

  setTuned(tuned: boolean): void {
    this.tunedEl.hidden = !tuned;
  }

  showFinish(info: FinishInfo): void {
    const medal = info.medal
      ? `<div class="race-medal ${info.medal}">${info.medal.toUpperCase()}${info.medalsProvisional ? ` <small>${t('(provisional times)')}</small>` : ''}</div>`
      : `<div class="race-medal none">${t('no medal')}</div>`;
    let best = '';
    if (info.tuned) best = `<div class="race-best">${t('tuned config: not saved')}</div>`;
    else if (info.newBest) best = `<div class="race-best new">${t('NEW BEST')}</div>`;
    else if (info.bestTicks !== null) {
      best = `<div class="race-best">best ${formatTicks(info.bestTicks)} (${formatDiff(info.ticks - info.bestTicks)})</div>`;
    }
    this.finishEl.innerHTML = `
      <div class="race-finish-title">${t('FINISH')}</div>
      <div class="race-finish-time">${formatTicks(info.ticks)}</div>
      ${medal}${best}
      <div class="race-finish-hint">${t('R to restart')}</div>`;
    this.finishEl.hidden = false;
  }

  hideFinish(): void {
    this.finishEl.hidden = true;
    this.splitEl.hidden = true;
  }
}
