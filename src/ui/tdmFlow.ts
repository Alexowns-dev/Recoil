import { t } from '../i18n/i18n';
import type { TdmScore } from '../game/modes/tdm';
import { markRound } from '../game/xp';
import { xpLineHtml } from './xpLine';
import { emptyRoundStats, type FlowState, type RoundStats } from './duelFlow';
import type { BrawlNames } from './brawlHud';
import { teamTables } from './tdmHud';
import { showModeIntro } from './modeIntro';

export interface TdmFlowDeps {
  /** Shown over the title, e.g. "Freighter · 4 vs 4 · Hard bots". */
  subtitle: string;
  kills: number;
  teamSize: number;
  minutes: number;
  names: BrawlNames;
  startRound: () => void;
  requestLock: () => void;
  releaseLock: () => void;
  mainMenu: () => void;
}

/**
 * The Team Deathmatch flow (v3 M28), like the Brawl's: an intro card with the rules, a
 * 3-2-1 countdown, play, then Victory / Defeat / Draw with the final score, both team
 * tables, XP and the own stats; a rematch (R) or the menu (M). While a screen shows the
 * game does not step and the pause menu stays away.
 */
export class TdmFlow {
  state: FlowState = 'pick';
  readonly stats: RoundStats = emptyRoundStats();
  assists = 0;
  private readonly root: HTMLDivElement;
  private countdownAt = 0;

  constructor(
    parent: HTMLElement,
    private readonly deps: TdmFlowDeps,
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
        <h2 class="flow-title">${t('Team Deathmatch')}</h2>
        ${showModeIntro('tdm') ? `<p class="flow-intro">${t('You and {mates} bots on <b class="team-blue">Blue</b> against {foes} on <b class="team-red">Red</b>. Every kill scores for the team: first to <b>{kills}</b>, or the lead after {min} minutes. No friendly fire. Teammates show through walls, enemies on the minimap when they fire. Hold <kbd>Tab</kbd> for the scores.', { mates: this.deps.teamSize - 1, foes: this.deps.teamSize, kills: this.deps.kills, min: this.deps.minutes })}</p>` : ''}
        <div class="flow-actions"><button class="menu-button primary flow-go" data-flow="go">${t('Deploy')} <kbd>Enter</kbd></button></div>
      </div>`;
  }

  /** `winner`: 0 the player's team, 1 the other, -1 a draw. */
  finish(winner: number, teamKills: readonly number[], scores: readonly TdmScore[]): void {
    this.state = 'over';
    const title = winner === 0 ? t('Victory') : winner === 1 ? t('Defeat') : t('Draw');
    const result = winner === 0 ? 'win' : winner === 1 ? 'loss' : 'draw';
    const s = this.stats;
    const accuracy = s.shots > 0 ? `${Math.round((s.hits / s.shots) * 100)} %` : '–';
    this.root.innerHTML = `
      <div class="flow-panel result wide">
        <div class="flow-kicker">${this.deps.subtitle}</div>
        <h2 class="flow-title flow-${result}">${title}</h2>
        <div class="tdm-final"><b class="team-blue">${teamKills[0] ?? 0}</b><span>–</span><b class="team-red">${teamKills[1] ?? 0}</b></div>
        <div class="tdm-board result-board">${teamTables(scores, teamKills, this.deps.names)}</div>
        ${xpLineHtml()}
        <dl class="flow-stats">
          <div><dt>${t('Assists')}</dt><dd>${this.assists}</dd></div>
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
    const step = t < 0.7 ? '3' : t < 1.4 ? '2' : t < 2.1 ? '1' : t < 2.6 ? 'GO' : '';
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
    this.assists = 0;
    markRound();
    this.deps.startRound();
    this.deps.requestLock();
    this.state = 'countdown';
    this.countdownAt = performance.now();
    this.root.innerHTML = '<div class="flow-count"></div>';
  }
}
