import { lang, t } from '../i18n/i18n';
import { MULTI_WINDOW } from '../game/killStreak';
import { TICK_RATE } from '../sim/config';
import type { BrawlReason, BrawlScore } from '../game/modes/brawl';

/** s a killfeed line stays. */
const FEED_TIME = 5;
const FEED_LINES = 5;
const MULTI_NAMES = ['', '', t('Double kill'), t('Triple kill'), t('Quad kill'), t('Rampage')];
const SPREE_NAMES: Record<number, string> = {
  5: t('Killing spree'),
  8: t('Unstoppable'),
  12: t('Godlike'),
};

function ordinal(n: number): string {
  if (lang() === 'de') return `${n}.`;
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

export interface BrawlNames {
  /** Display name and CSS color per entity. */
  name(entity: number): string;
  color(entity: number): string;
}

/**
 * The Brawl HUD (v2 M24): at the top three big numbers (your place, your kills, the
 * leader's kills or your lead), a bar toward the kill target and the clock; a killfeed on the right; multi-kill and spree banners; the scoreboard while Tab
 * is held; "Respawning" while dead.
 */
export class BrawlHud {
  private readonly root: HTMLDivElement;
  private readonly top: HTMLDivElement;
  private readonly feed: HTMLDivElement;
  private readonly banner: HTMLDivElement;
  private readonly board: HTMLDivElement;
  private readonly respawn: HTMLDivElement;
  private shownRanking: readonly BrawlScore[] | null = null;
  private shownSeconds = -1;
  private shownAlive = false;
  private multi = 0;
  private lastKillAt = -1e9;
  private spree = 0;
  private boardKey = '';

  constructor(
    parent: HTMLElement,
    private readonly names: BrawlNames,
    private readonly target: number,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'brawl-hud';
    this.root.innerHTML = `
      <div class="brawl-top"></div>
      <div class="brawl-feed"></div>
      <div class="brawl-banner"></div>
      <div class="brawl-board" hidden></div>
      <div class="duel-respawn" hidden>${t('Respawning…')}</div>`;
    parent.appendChild(this.root);
    const q = (c: string): HTMLDivElement => this.root.querySelector(c) as HTMLDivElement;
    this.top = q('.brawl-top');
    this.feed = q('.brawl-feed');
    this.banner = q('.brawl-banner');
    this.board = q('.brawl-board');
    this.respawn = q('.duel-respawn');
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Tab') return;
      e.preventDefault();
      this.board.hidden = false;
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Tab') this.board.hidden = true;
    });
  }

  /** Per frame; touches the DOM only when something changed. */
  update(ranking: readonly BrawlScore[], ticksLeft: number, playerAlive: boolean): void {
    const seconds = Math.ceil(ticksLeft / TICK_RATE);
    // A new ranking array means a score changed; compare without building strings per frame.
    const changed =
      ranking !== this.shownRanking ||
      seconds !== this.shownSeconds ||
      playerAlive !== this.shownAlive;
    if (changed) {
      this.shownRanking = ranking;
      this.shownSeconds = seconds;
      this.shownAlive = playerAlive;
      const place = ranking.findIndex((s) => s.entity === 0) + 1;
      const you = ranking[place - 1];
      const lead = ranking[0];
      const second = ranking[1];
      const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      const mine = you?.kills ?? 0;
      // Leading: how far ahead of second place; otherwise the leader's kills to chase.
      const leading = place === 1;
      const other = leading ? mine - (second?.kills ?? 0) : (lead?.kills ?? 0);
      const pct = (k: number): number => Math.min(100, (k / this.target) * 100);
      this.top.classList.toggle('leading', leading);
      this.top.innerHTML = `
        <div class="bt-cell bt-place"><b>${ordinal(place)}</b><small>${t('of {n}', { n: ranking.length })}</small></div>
        <div class="bt-cell bt-you"><b>${mine}</b><small>${t('Your kills')}</small></div>
        <div class="bt-cell bt-lead"><b>${leading ? `+${other}` : other}</b><small>${leading ? t('Lead') : t('Leader')}</small></div>
        <div class="bt-bar" title="${t('First to {n}', { n: this.target })}"><i class="bt-bar-lead" style="width:${pct(lead?.kills ?? 0)}%"></i><i class="bt-bar-you" style="width:${pct(mine)}%"></i></div>
        <div class="bt-clock">${clock} · first to ${this.target}</div>`;
      this.respawn.hidden = playerAlive;
    }
    if (!this.board.hidden) this.renderBoard(ranking);
  }

  /** A kill, ring-out or fall: a feed line, and banners for the player's streaks. */
  onScore(killer: number, victim: number, reason: BrawlReason, weapon: string): void {
    const now = performance.now() / 1000;
    const line = document.createElement('div');
    line.className = `feed-line${killer === 0 ? ' mine' : victim === 0 ? ' me' : ''}`;
    const how =
      reason === 'kill'
        ? weapon
        : reason === 'ringOut'
          ? 'ring-out'
          : reason === 'zone'
            ? 'zone'
            : 'fell';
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
    if (killer !== 0) return;
    this.multi = now - this.lastKillAt <= MULTI_WINDOW ? this.multi + 1 : 1;
    this.lastKillAt = now;
    this.spree++;
    const text =
      this.multi >= 2
        ? (MULTI_NAMES[Math.min(this.multi, MULTI_NAMES.length - 1)] as string)
        : (SPREE_NAMES[this.spree] ?? '');
    // v3 M31: the banner grows with the count (2, 3, 4+), a spree has its own look.
    if (text) this.showBanner(text, this.multi >= 2 ? Math.min(this.multi, 4) : 5);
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
    this.shownRanking = null;
  }

  private showBanner(text: string, tier: number): void {
    this.banner.textContent = text;
    this.banner.dataset.tier = String(tier);
    this.banner.classList.remove('pop');
    void this.banner.offsetWidth;
    this.banner.classList.add('pop');
  }

  private renderBoard(ranking: readonly BrawlScore[]): void {
    const key = ranking.map((s) => `${s.entity}:${s.kills}:${s.deaths}`).join('|');
    if (key === this.boardKey) return;
    this.boardKey = key;
    const row = (s: BrawlScore, i: number): string =>
      `<div class="board-row${s.entity === 0 ? ' me' : ''}"><span>${i + 1}</span><span style="color:${this.names.color(s.entity)}">${this.names.name(s.entity)}</span><span>${s.kills}</span><span>${s.deaths}</span></div>`;
    // A Battle Royale has 41: the top twelve, and your own row further down.
    const me = ranking.findIndex((s) => s.entity === 0);
    let rows = ranking.slice(0, 12).map(row).join('');
    if (me >= 12)
      rows += `<div class="board-row gap"><span>⋯</span></div>${row(ranking[me] as BrawlScore, me)}`;
    this.board.innerHTML =
      `<div class="board-row head"><span>#</span><span>${t('Player')}</span><span>${t('Kills')}</span><span>${t('Deaths')}</span></div>` +
      rows;
  }
}
