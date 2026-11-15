import { t } from '../i18n/i18n';
import { markRound } from '../game/xp';
import { xpLineHtml } from './xpLine';
import { showModeIntro } from './modeIntro';

export type FlowState = 'pick' | 'countdown' | 'playing' | 'over';

export interface RoundStats {
  kills: number;
  ringOuts: number;
  deaths: number;
  shots: number;
  hits: number;
  headshots: number;
}

export function emptyRoundStats(): RoundStats {
  return { kills: 0, ringOuts: 0, deaths: 0, shots: 0, hits: 0, headshots: 0 };
}

export interface DuelFlowDeps {
  /** Shown over the cards, e.g. "Sky Crown · vs Hard bot". */
  subtitle: string;
  /** The keys of the four guns, as labels ("1", "Q"). */
  gunKeys: () => readonly string[];
  /** Start a round (resets the duel); called before the countdown. */
  startRound: () => void;
  /** Capture the mouse for playing (a click or key press is the user gesture). */
  requestLock: () => void;
  releaseLock: () => void;
  mainMenu: () => void;
}

/** The guns of an offline duel, all in hand from the start, in key order. */
const DUEL_GUNS = ['Pistol', 'Sniper', 'SMG', 'Knife'];

/**
 * The duel's round flow (M21): a start screen, a 3-2-1 countdown, play, then a result
 * screen where R (or a click) starts the rematch. Every gun is in hand (v3 M30 playtest:
 * no class pick). While it shows a screen the game does not step and the pause menu stays
 * away.
 */
export class DuelFlow {
  state: FlowState = 'pick';
  readonly stats: RoundStats = emptyRoundStats();
  private readonly root: HTMLDivElement;
  private countdownAt = 0;

  constructor(
    parent: HTMLElement,
    private readonly deps: DuelFlowDeps,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'duel-flow';
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      e.stopPropagation();
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-flow]');
      if (!el) return;
      const what = el.dataset.flow;
      if (what === 'go') this.go();
      else if (what === 'menu') deps.mainMenu();
    });
    window.addEventListener('keydown', (e) => {
      if (this.state !== 'pick' && this.state !== 'over') return;
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR') {
        e.preventDefault();
        this.go();
      } else if (e.code === 'KeyM' && this.state === 'over') deps.mainMenu();
    });
  }

  /** The game must not step (choosing, counting down, result shown). */
  get holding(): boolean {
    return this.state !== 'playing';
  }

  /** A flow screen is up: losing the mouse capture must not open the pause menu. */
  get ownsScreen(): boolean {
    return this.state !== 'playing';
  }

  /** Opens the start screen before the first round. */
  start(): void {
    this.state = 'pick';
    this.countdownAt = 0;
    this.render();
  }

  /** The round is over: release the mouse and show the result. */
  finish(scores: readonly [number, number]): void {
    this.state = 'over';
    this.render(scores);
    this.deps.releaseLock();
  }

  /** Per frame: runs the countdown. */
  update(now: number): void {
    // Runs on past "playing" for the moment "FIGHT" stays up.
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

  private render(scores?: readonly [number, number]): void {
    let head = `<div class="flow-kicker">${this.deps.subtitle}</div><h2 class="flow-title">${t('Duel')}</h2>`;
    if (!scores && showModeIntro('duel')) {
      const keys = this.deps.gunKeys();
      const guns = DUEL_GUNS.map(
        (name, i) => `<span class="flow-arm"><kbd>${keys[i] ?? ''}</kbd>${t(name)}</span>`,
      ).join('');
      head += `<div class="flow-sub">${t('Every gun in hand: switch with the keys or the mouse wheel')}</div>
        <div class="flow-arms">${guns}</div>`;
    }
    let actions = `<button class="menu-button primary flow-go" data-flow="go">${t('Fight')} <kbd>Enter</kbd></button>`;
    if (scores) {
      const [you, them] = scores;
      const result = you > them ? 'win' : you < them ? 'loss' : 'draw';
      const title = result === 'win' ? t('Victory') : result === 'loss' ? t('Defeat') : t('Draw');
      const s = this.stats;
      const accuracy = s.shots > 0 ? `${Math.round((s.hits / s.shots) * 100)} %` : '–';
      head = `
        <div class="flow-kicker">${this.deps.subtitle}</div>
        <h2 class="flow-title flow-${result}">${title}</h2>
        <div class="flow-score">${you} <i>:</i> ${them}</div>
        ${xpLineHtml()}
        <dl class="flow-stats">
          <div><dt>${t('Kills')}</dt><dd>${s.kills}</dd></div>
          <div><dt>${t('Ring-outs')}</dt><dd>${s.ringOuts}</dd></div>
          <div><dt>${t('Deaths')}</dt><dd>${s.deaths}</dd></div>
          <div><dt>${t('Accuracy')}</dt><dd>${accuracy}</dd></div>
          <div><dt>${t('Headshots')}</dt><dd>${s.headshots}</dd></div>
        </dl>`;
      actions = `
        <button class="menu-button primary flow-go" data-flow="go">${t('Rematch')} <kbd>R</kbd></button>
        <button class="menu-button flow-menu" data-flow="menu">${t('Main menu')} <kbd>M</kbd></button>`;
    }
    this.root.innerHTML = `
      <div class="flow-panel${scores ? ' result' : ''}">
        ${head}
        <div class="flow-actions">${actions}</div>
      </div>`;
  }
}
