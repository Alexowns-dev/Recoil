import { lang, t } from '../i18n/i18n';
import type { BrawlScore } from '../game/modes/brawl';
import { markRound } from '../game/xp';
import { xpLineHtml } from './xpLine';
import { emptyRoundStats, type FlowState, type RoundStats } from './duelFlow';
import type { BrawlNames } from './brawlHud';
import { showModeIntro } from './modeIntro';

export interface BrawlFlowDeps {
  /** Shown over the title, e.g. "Foundry · vs 6 Hard bots". */
  subtitle: string;
  kills: number;
  names: BrawlNames;
  /** Another mode on the Brawl flow (Battle Royale): its title and intro. */
  title?: string;
  intro?: string;
  /** Or a whole block instead of the intro line (Battle Royale: the tips card). */
  introHtml?: () => string;
  startRound: () => void;
  requestLock: () => void;
  releaseLock: () => void;
  mainMenu: () => void;
}

/** 1st, 2nd, 3rd, 4th ... 11th, 12th, 13th ... 21st, 41st. */
function ordinal(n: number): string {
  const tens = n % 100;
  const one = n % 10;
  const end =
    tens >= 11 && tens <= 13 ? 'th' : one === 1 ? 'st' : one === 2 ? 'nd' : one === 3 ? 'rd' : 'th';
  return lang() === 'de' ? `${n}.` : `${n}${end}`;
}
/** Rows of the result board (more fighters than this: the top and your own row). */
const BOARD_ROWS = 8;

/**
 * The Brawl's round flow (v2 M24), like the duel's: an intro card (all guns, first to N
 * kills), a 3-2-1 countdown, play, then the standings with a rematch (R) or the menu (M).
 * While a screen shows the game does not step and the pause menu stays away.
 */
export class BrawlFlow {
  state: FlowState = 'pick';
  readonly stats: RoundStats = emptyRoundStats();
  private readonly root: HTMLDivElement;
  private countdownAt = 0;

  constructor(
    parent: HTMLElement,
    private readonly deps: BrawlFlowDeps,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'duel-flow';
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      e.stopPropagation();
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-flow]');
      if (el?.dataset.flow === 'go') this.go();
      else if (el?.dataset.flow === 'menu') deps.mainMenu();
    });
    window.addEventListener('keydown', (e) => {
      if (this.state !== 'pick' && this.state !== 'over') return;
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR') {
        e.preventDefault();
        this.go();
      } else if (e.code === 'KeyM' && this.state === 'over') deps.mainMenu();
    });
  }

  get holding(): boolean {
    return this.state !== 'playing';
  }

  get ownsScreen(): boolean {
    return this.state !== 'playing';
  }

  start(): void {
    this.state = 'pick';
    this.countdownAt = 0;
    this.root.innerHTML = `
      <div class="flow-panel">
        <div class="flow-kicker">${this.deps.subtitle}</div>
        <h2 class="flow-title">${this.deps.title ?? t('Brawl')}</h2>
        ${this.deps.introHtml ? this.deps.introHtml() : this.deps.intro ? `<p class="flow-intro">${this.deps.intro}</p>` : showModeIntro('brawl') ? `<p class="flow-intro">${t('Everyone against everyone. First to <b>{n}</b> kills, or the most kills after 5 minutes. All guns and the knife (1-4). Ring-outs count for whoever hit last. Hold <kbd>Tab</kbd> for the scores.', { n: this.deps.kills })}</p>` : ''}
        <div class="flow-actions"><button class="menu-button primary flow-go" data-flow="go">${t('Fight')} <kbd>Enter</kbd></button></div>
      </div>`;
  }

  finish(ranking: readonly BrawlScore[]): void {
    this.state = 'over';
    const place = ranking.findIndex((s) => s.entity === 0);
    const title = place === 0 ? t('Victory') : t('{n} place', { n: ordinal(place + 1) });
    const result = place === 0 ? 'win' : place < 3 ? 'draw' : 'loss';
    const s = this.stats;
    const accuracy = s.shots > 0 ? `${Math.round((s.hits / s.shots) * 100)} %` : '–';
    // The top ten, and your own row under a gap when you are further down (v4 M37 playtest:
    // 41 rows in a Battle Royale ran off the screen).
    const row = (r: BrawlScore, i: number): string =>
      `<div class="board-row${r.entity === 0 ? ' me' : ''}"><span>${i + 1}</span><span style="color:${this.deps.names.color(r.entity)}">${this.deps.names.name(r.entity)}</span><span>${r.kills}</span><span>${r.deaths}</span></div>`;
    let rows = ranking.slice(0, BOARD_ROWS).map(row).join('');
    if (place >= BOARD_ROWS) {
      rows += `<div class="board-row gap"><span>⋯</span></div>${row(ranking[place] as BrawlScore, place)}`;
    }
    this.root.innerHTML = `
      <div class="flow-panel result">
        <div class="flow-kicker">${this.deps.subtitle}</div>
        <h2 class="flow-title flow-${result}">${title}</h2>
        <div class="brawl-board result-board"><div class="board-row head"><span>#</span><span>${t('Player')}</span><span>${t('Kills')}</span><span>${t('Deaths')}</span></div>${rows}</div>
        ${xpLineHtml()}
        <dl class="flow-stats">
          <div><dt>${t('Ring-outs')}</dt><dd>${s.ringOuts}</dd></div>
          <div><dt>${t('Accuracy')}</dt><dd>${accuracy}</dd></div>
          <div><dt>${t('Headshots')}</dt><dd>${s.headshots}</dd></div>
        </dl>
        <div class="flow-actions">
          <button class="menu-button primary flow-go" data-flow="go">${t('Rematch')} <kbd>R</kbd></button>
          <button class="menu-button flow-menu" data-flow="menu">${t('Main menu')} <kbd>M</kbd></button>
        </div>
      </div>`;
    this.deps.releaseLock();
  }

  update(now: number): void {
    if (this.countdownAt === 0) return;
    const t = (now - this.countdownAt) / 1000;
    const step = t < 0.7 ? '3' : t < 1.4 ? '2' : t < 2.1 ? '1' : t < 2.6 ? 'FIGHT' : '';
    const el = this.root.querySelector<HTMLElement>('.flow-count');
    if (el && el.dataset.step !== step) {
      el.dataset.step = step;
      el.textContent = step;
      el.classList.remove('pop');
      void el.offsetWidth;
      el.classList.add('pop');
    }
    if (t >= 2.1 && this.state === 'countdown') this.state = 'playing';
    if (t >= 2.6 || this.state === 'over') {
      if (this.state !== 'over') this.root.replaceChildren();
      this.countdownAt = 0;
    }
  }

  private go(): void {
    Object.assign(this.stats, emptyRoundStats());
    markRound();
    this.deps.startRound();
    this.deps.requestLock();
    this.state = 'countdown';
    this.countdownAt = performance.now();
    this.root.innerHTML = '<div class="flow-count"></div>';
  }
}
