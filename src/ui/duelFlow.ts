import { WeaponId } from '../sim/config';
import { markRound } from '../game/xp';
import { xpLineHtml } from './xpLine';

/**
 * The classes of a duel round (v3 M29 playtest): the pistol always, with the sniper or the
 * SMG, the knife comes along. Stat bars of the class gun (0..1) and a one-line role.
 */
export const DUEL_CLASSES: {
  gun: number;
  name: string;
  role: string;
  stats: [string, number][];
}[] = [
  {
    gun: WeaponId.sniper,
    name: 'Marksman',
    role: 'Pistol + Sniper. One head shot kills: quickscope it',
    stats: [
      ['Damage', 1],
      ['Fire rate', 0.12],
      ['Range', 1],
      ['Mobility', 0.6],
    ],
  },
  {
    gun: WeaponId.smg,
    name: 'Rusher',
    role: 'Pistol + SMG. Shreds up close, pull against the climb',
    stats: [
      ['Damage', 0.3],
      ['Fire rate', 1],
      ['Range', 0.35],
      ['Mobility', 1],
    ],
  },
];

const PICK_KEY = 'kickflip.duelClass';

/** The class picked last time (its gun, `WeaponId`; the Marksman if none). */
export function loadPickedWeapon(): number {
  try {
    const saved = Number(localStorage.getItem(PICK_KEY));
    if (DUEL_CLASSES.some((c) => c.gun === saved)) return saved;
  } catch {
    // Storage blocked.
  }
  return WeaponId.sniper;
}

export function savePickedWeapon(weapon: number): void {
  try {
    localStorage.setItem(PICK_KEY, String(weapon));
  } catch {
    // Not remembered.
  }
}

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
  /** Start a round with this weapon (resets the duel); called before the countdown. */
  startRound: (weapon: number) => void;
  /** Capture the mouse for playing (a click or key press is the user gesture). */
  requestLock: () => void;
  releaseLock: () => void;
  mainMenu: () => void;
}

/**
 * The duel's round flow (M21): pick a weapon, a 3-2-1 countdown, play, then a result
 * screen where R (or a click) starts the rematch, optionally with another weapon. While
 * it shows a screen the game does not step and the pause menu stays away.
 */
export class DuelFlow {
  state: FlowState = 'pick';
  readonly stats: RoundStats = emptyRoundStats();
  private weapon: number = WeaponId.sniper;
  private readonly root: HTMLDivElement;
  private countdownAt = 0;

  constructor(
    parent: HTMLElement,
    private readonly deps: DuelFlowDeps,
  ) {
    this.weapon = loadPickedWeapon();
    this.root = document.createElement('div');
    this.root.className = 'duel-flow';
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      e.stopPropagation();
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-flow]');
      if (!el) return;
      const what = el.dataset.flow;
      if (what === 'gun') this.select(Number(el.dataset.gun));
      else if (what === 'go') this.go();
      else if (what === 'menu') deps.mainMenu();
    });
    window.addEventListener('keydown', (e) => {
      if (this.state !== 'pick' && this.state !== 'over') return;
      if (e.code === 'Digit1' || e.code === 'Digit2') {
        this.select(DUEL_CLASSES[Number(e.code.slice(5)) - 1]?.gun ?? -1);
      } else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR') {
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

  /** Opens the weapon pick before the first round. */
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

  private select(weapon: number): void {
    if (!DUEL_CLASSES.some((c) => c.gun === weapon)) return;
    this.weapon = weapon;
    savePickedWeapon(weapon);
    this.root.querySelectorAll<HTMLElement>('[data-gun]').forEach((card) => {
      card.classList.toggle('active', Number(card.dataset.gun) === weapon);
    });
  }

  private go(): void {
    Object.assign(this.stats, emptyRoundStats());
    markRound();
    this.deps.startRound(this.weapon);
    this.deps.requestLock();
    this.state = 'countdown';
    this.countdownAt = performance.now();
    this.root.innerHTML = '<div class="flow-count"></div>';
  }

  private render(scores?: readonly [number, number]): void {
    const cards = DUEL_CLASSES.map((info, i) => {
      const bars = info.stats
        .map(
          ([label, v]) =>
            `<span class="flow-stat"><small>${label}</small><i><b style="transform:scaleX(${v})"></b></i></span>`,
        )
        .join('');
      return `<button class="flow-gun${info.gun === this.weapon ? ' active' : ''}" data-flow="gun" data-gun="${info.gun}">
        <span class="flow-key">${i + 1}</span>
        <b class="flow-gun-name">${info.name}</b>
        <small class="flow-role">${info.role}</small>
        ${bars}
      </button>`;
    }).join('');
    let head = `<div class="flow-kicker">${this.deps.subtitle}</div><h2 class="flow-title">Choose your class</h2>`;
    let actions = `<button class="menu-button primary flow-go" data-flow="go">Fight <kbd>Enter</kbd></button>`;
    if (scores) {
      const [you, them] = scores;
      const result = you > them ? 'win' : you < them ? 'loss' : 'draw';
      const title = result === 'win' ? 'Victory' : result === 'loss' ? 'Defeat' : 'Draw';
      const s = this.stats;
      const accuracy = s.shots > 0 ? `${Math.round((s.hits / s.shots) * 100)} %` : '–';
      head = `
        <div class="flow-kicker">${this.deps.subtitle}</div>
        <h2 class="flow-title flow-${result}">${title}</h2>
        <div class="flow-score">${you} <i>:</i> ${them}</div>
        ${xpLineHtml()}
        <dl class="flow-stats">
          <div><dt>Kills</dt><dd>${s.kills}</dd></div>
          <div><dt>Ring-outs</dt><dd>${s.ringOuts}</dd></div>
          <div><dt>Deaths</dt><dd>${s.deaths}</dd></div>
          <div><dt>Accuracy</dt><dd>${accuracy}</dd></div>
          <div><dt>Headshots</dt><dd>${s.headshots}</dd></div>
        </dl>
        <div class="flow-sub">Next round</div>`;
      actions = `
        <button class="menu-button primary flow-go" data-flow="go">Rematch <kbd>R</kbd></button>
        <button class="menu-button flow-menu" data-flow="menu">Main menu <kbd>M</kbd></button>`;
    }
    this.root.innerHTML = `
      <div class="flow-panel${scores ? ' result' : ''}">
        ${head}
        <div class="flow-guns">${cards}</div>
        <div class="flow-actions">${actions}</div>
      </div>`;
  }
}
