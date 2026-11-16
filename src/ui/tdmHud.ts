import { t } from '../i18n/i18n';
import { MULTI_WINDOW } from '../game/killStreak';
import { TICK_RATE } from '../sim/config';
import type { TdmReason, TdmScore } from '../game/modes/tdm';
import type { BrawlNames } from './brawlHud';

/** s a killfeed line stays. */
const FEED_TIME = 5;
const FEED_LINES = 6;
const MULTI_NAMES = ['', '', t('Double kill'), t('Triple kill'), t('Quad kill'), t('Rampage')];
const SPREE_NAMES: Record<number, string> = {
  5: t('Killing spree'),
  8: t('Unstoppable'),
  12: t('Godlike'),
};

/** Team names and colors (v3 M28): the player's team is always blue. */
export const TEAM_NAMES = ['Blue', 'Red'] as const;
export const TEAM_CSS = ['#5fb4ff', '#ff6b5b'] as const;

/**
 * The Team Deathmatch HUD (v3 M28), like CoD's: at the top both team scores left and right
 * of the clock with a bar each toward the kill target; a killfeed in team colors; multi-kill
 * and spree banners; both team tables (kills, assists, deaths) while Tab is held;
 * "Respawning" while dead. Touches the DOM only when something changed.
 */
export class TdmHud {
  private readonly root: HTMLDivElement;
  private readonly top: HTMLDivElement;
  private readonly feed: HTMLDivElement;
  private readonly banner: HTMLDivElement;
  private readonly board: HTMLDivElement;
  private readonly respawn: HTMLDivElement;
  private readonly cells: HTMLElement[];
  private readonly bars: HTMLElement[];
  private readonly clock: HTMLElement;
  private shown = [-1, -1];
  private shownSeconds = -1;
  private shownAlive = true;
  private multi = 0;
  private lastKillAt = -1e9;
  private spree = 0;
  private boardVersion = -1;

  constructor(
    parent: HTMLElement,
    private readonly names: BrawlNames,
    private readonly target: number,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'brawl-hud tdm-hud';
    this.root.innerHTML = `
      <div class="tdm-top">
        <div class="tdm-team blue"><small>${t(TEAM_NAMES[0])}</small><b>0</b><i class="tdm-bar"><i></i></i></div>
        <div class="tdm-clock"><b>8:00</b><small>first to ${target}</small></div>
        <div class="tdm-team red"><small>${t(TEAM_NAMES[1])}</small><b>0</b><i class="tdm-bar"><i></i></i></div>
      </div>
      <div class="brawl-feed"></div>
      <div class="brawl-banner"></div>
      <div class="brawl-board tdm-board" hidden></div>
      <div class="duel-respawn" hidden>${t('Respawning…')}</div>`;
    parent.appendChild(this.root);
    const q = (c: string): HTMLDivElement => this.root.querySelector(c) as HTMLDivElement;
    this.top = q('.tdm-top');
    this.feed = q('.brawl-feed');
    this.banner = q('.brawl-banner');
    this.board = q('.brawl-board');
    this.respawn = q('.duel-respawn');
    this.cells = [...this.top.querySelectorAll<HTMLElement>('.tdm-team b')];
    this.bars = [...this.top.querySelectorAll<HTMLElement>('.tdm-bar i')];
    this.clock = this.top.querySelector('.tdm-clock b') as HTMLElement;
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Tab') return;
      e.preventDefault();
      this.board.hidden = false;
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Tab') this.board.hidden = true;
    });
  }

  /** Per frame. `scores` with `version` (redrawn only when it changes). */
  update(
    teamKills: readonly number[],
    scores: readonly TdmScore[],
    version: number,
    ticksLeft: number,
    playerAlive: boolean,
  ): void {
    for (let t = 0; t < 2; t++) {
      const k = teamKills[t] ?? 0;
      if (k === this.shown[t]) continue;
      this.shown[t] = k;
      (this.cells[t] as HTMLElement).textContent = String(k);
      (this.bars[t] as HTMLElement).style.transform = `scaleX(${Math.min(1, k / this.target)})`;
      const lead = (teamKills[0] ?? 0) - (teamKills[1] ?? 0);
      this.top.dataset.lead = lead > 0 ? 'blue' : lead < 0 ? 'red' : 'tie';
    }
    const seconds = Math.ceil(ticksLeft / TICK_RATE);
    if (seconds !== this.shownSeconds) {
      this.shownSeconds = seconds;
      this.clock.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      this.top.classList.toggle('late', seconds <= 30);
    }
    if (playerAlive !== this.shownAlive) {
      this.shownAlive = playerAlive;
      this.respawn.hidden = playerAlive;
    }
    if (!this.board.hidden && version !== this.boardVersion) {
      this.boardVersion = version;
      this.board.innerHTML = teamTables(scores, teamKills, this.names);
    }
  }

  /** A kill, ring-out or fall: a feed line, and banners for the player's streaks. */
  onScore(
    killer: number,
    victim: number,
    reason: TdmReason,
    weapon: string,
    assisted: boolean,
  ): void {
    const now = performance.now() / 1000;
    const line = document.createElement('div');
    line.className = `feed-line${killer === 0 ? ' mine' : victim === 0 ? ' me' : ''}`;
    const how = reason === 'kill' ? weapon : reason === 'ringOut' ? 'ring-out' : 'fell';
    const who = (e: number): string =>
      `<b style="color:${this.names.color(e)}">${this.names.name(e)}</b>`;
    line.innerHTML =
      killer >= 0 ? `${who(killer)}<i>${how}</i>${who(victim)}` : `${who(victim)}<i>${how}</i>`;
    this.feed.prepend(line);
    while (this.feed.children.length > FEED_LINES) this.feed.lastElementChild?.remove();
    setTimeout(() => line.classList.add('gone'), FEED_TIME * 1000);
    setTimeout(() => line.remove(), FEED_TIME * 1000 + 400);

    if (victim === 0) {
      this.spree = 0;
      this.multi = 0;
    }
    if (assisted && killer !== 0) this.showBanner(t('Assist'), true);
    if (killer !== 0) return;
    this.multi = now - this.lastKillAt <= MULTI_WINDOW ? this.multi + 1 : 1;
    this.lastKillAt = now;
    this.spree++;
    const text =
      this.multi >= 2
        ? (MULTI_NAMES[Math.min(this.multi, MULTI_NAMES.length - 1)] as string)
        : (SPREE_NAMES[this.spree] ?? '');
    // v3 M31: the banner grows with the count (2, 3, 4+), a spree has its own look.
    const tier = this.multi >= 2 ? Math.min(this.multi, 4) : 5;
    if (text) this.showBanner(text, false, tier);
  }

  hide(): void {
    this.root.hidden = true;
  }

  show(): void {
    this.root.hidden = false;
  }

  reset(): void {
    this.feed.replaceChildren();
    this.multi = 0;
    this.spree = 0;
    this.shown = [-1, -1];
    this.boardVersion = -1;
  }

  private showBanner(text: string, small: boolean, tier = 0): void {
    this.banner.textContent = text;
    this.banner.dataset.tier = String(tier);
    this.banner.classList.toggle('small', small);
    this.banner.classList.remove('pop');
    void this.banner.offsetWidth;
    this.banner.classList.add('pop');
  }
}

/** Both teams' tables, the player's team first (also on the result screen). */
export function teamTables(
  scores: readonly TdmScore[],
  teamKills: readonly number[],
  names: BrawlNames,
): string {
  return [0, 1]
    .map((team) => {
      const rows = scores
        .filter((s) => s.team === team)
        .sort((a, b) => b.kills - a.kills || b.assists - a.assists || a.deaths - b.deaths)
        .map(
          (s) =>
            `<div class="board-row${s.entity === 0 ? ' me' : ''}"><span style="color:${names.color(s.entity)}">${names.name(s.entity)}</span><span>${s.kills}</span><span>${s.assists}</span><span>${s.deaths}</span></div>`,
        )
        .join('');
      return `<div class="tdm-table ${team === 0 ? 'blue' : 'red'}">
        <div class="tdm-table-head"><b>${TEAM_NAMES[team]}</b><span>${teamKills[team] ?? 0}</span></div>
        <div class="board-row head"><span>${t('Player')}</span><span>K</span><span>A</span><span>D</span></div>${rows}</div>`;
    })
    .join('');
}
