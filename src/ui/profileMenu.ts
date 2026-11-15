import { TICK_RATE } from '../sim/config';
import { levels } from '../levels';
import { exportBackup, importBackup } from '../game/backup';
import { cardHtml, cardParts, unlockText, type CardPart } from '../game/cards';
import { cleanName, loadProfile, NAME_MAX, updateProfile, type Profile } from '../game/profile';
import { medalFor, RecordStore } from '../game/records';
import { loadStats, type StatMode } from '../game/stats';
import { partUnlocked, unlockFacts } from '../game/unlocks';
import { levelFor } from '../game/xp';
import { downloadBlob } from './download';
import { LOCK_ICON as LOCK } from './icons';
import { formatTicks } from './raceHud';
import { t } from '../i18n/i18n';

// The robot moved to the locker (locker milestone 2026-11-15).
type Tab = 'card' | 'records' | 'stats' | 'backup';
const TABS: [Tab, string][] = [
  ['card', t('Card')],
  ['records', t('Records')],
  ['stats', t('Stats')],
  ['backup', t('Backup')],
];
const MODE_NAMES: Record<StatMode, string> = {
  duel: t('Duel'),
  brawl: t('Brawl'),
  tdm: t('Team Deathmatch'),
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * The profile (v3 M30, like the player cards of current shooters): the card with name,
 * emblem, title and level on top; tabs for the robot you are, the card's parts, best
 * times, match stats and a backup of the progress. Locked items say what unlocks them.
 */
export class ProfileMenu {
  private readonly root: HTMLDivElement;
  private readonly body: HTMLDivElement;
  private readonly head: HTMLDivElement;
  private tab: Tab = 'card';
  private profile: Profile = loadProfile();

  constructor(
    parent: HTMLElement,
    private readonly onBack: () => void,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'menu-screen profile-menu';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="menu-panel wide profile-panel">
        <div class="set-header">
          <h2>${t('Profile')}</h2>
          <button class="menu-button primary set-back" data-click="back">${t('Back')}</button>
        </div>
        <div class="profile-head"></div>
        <nav class="profile-tabs">${TABS.map(([id, label]) => `<button class="chip" data-tab="${id}">${label}</button>`).join('')}</nav>
        <div class="profile-body"></div>
        <input class="backup-file" type="file" accept=".json,application/json" hidden>
      </div>`;
    parent.appendChild(this.root);
    this.head = this.root.querySelector('.profile-head') as HTMLDivElement;
    this.body = this.root.querySelector('.profile-body') as HTMLDivElement;
    this.root.addEventListener('click', (e) => this.click(e));
    this.root.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.classList.contains('profile-name')) this.rename(input.value);
      if (input.classList.contains('backup-file') && input.files?.[0])
        void this.restore(input.files[0]);
    });
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on;
    if (!on) return;
    this.profile = loadProfile();
    this.render();
  }

  private click(e: Event): void {
    e.stopPropagation();
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    if (el.dataset.click === 'back') this.onBack();
    else if (el.dataset.tab) {
      this.tab = el.dataset.tab as Tab;
      this.render();
    } else if (el.dataset.part && !el.classList.contains('locked')) {
      const kind = el.dataset.kind as keyof Profile['card'];
      this.profile = updateProfile((p) => (p.card[kind] = el.dataset.part as string));
      this.render();
    } else if (el.dataset.click === 'export') {
      const stamp = new Date().toISOString().slice(0, 10);
      downloadBlob(
        `recoil-progress-${stamp}.json`,
        new Blob([JSON.stringify(exportBackup())], { type: 'application/json' }),
      );
    } else if (el.dataset.click === 'import') {
      (this.root.querySelector('.backup-file') as HTMLInputElement).click();
    }
  }

  private rename(value: string): void {
    const name = cleanName(value);
    if (name.length >= 2) this.profile = updateProfile((p) => (p.name = name));
    this.render();
  }

  private async restore(file: File): Promise<void> {
    const result = importBackup(await file.text());
    const note = this.root.querySelector('.backup-note') as HTMLElement | null;
    if (typeof result === 'string') {
      if (note) note.textContent = result;
      return;
    }
    if (note) note.textContent = t('Restored {n} entries. Reloading…', { n: result });
    window.setTimeout(() => window.location.reload(), 700);
  }

  private render(): void {
    const p = this.profile;
    const facts = unlockFacts(p);
    const info = levelFor(p.xp);
    const pct = Math.round((info.into / info.need) * 100);
    this.head.innerHTML = `${cardHtml(p, info.level)}
      <div class="profile-who">
        <label>${t('Name')} <input class="profile-name" maxlength="${NAME_MAX}" value="${escapeHtml(p.name)}" spellcheck="false"></label>
        <div class="profile-xp"><span>Level ${info.level}</span><span class="xp-bar"><i style="width:${pct}%"></i></span><small>${info.into} / ${info.need} XP</small></div>
      </div>`;
    this.root
      .querySelectorAll<HTMLElement>('[data-tab]')
      .forEach((b) => b.classList.toggle('active', b.dataset.tab === this.tab));
    if (this.tab === 'card') {
      const row = (
        kind: keyof Profile['card'],
        title: string,
        parts: readonly CardPart[],
        face: (x: CardPart) => string,
      ): string =>
        `<h3>${title}</h3><div class="part-row">${parts
          .map((x) => {
            const open = partUnlocked(x, p, facts);
            const on = p.card[kind] === x.id;
            return `<button class="part${on ? ' active' : ''}${open ? '' : ' locked'}" data-kind="${kind}" data-part="${x.id}" title="${open ? x.name : unlockText(x.unlock)}">${face(x)}<small>${open ? x.name : `${LOCK} ${unlockText(x.unlock)}`}</small></button>`;
          })
          .join('')}</div>`;
      this.body.innerHTML =
        row(
          'background',
          t('Background'),
          cardParts.background,
          (x) =>
            `<span class="swatch" style="background:${(x as (typeof cardParts.background)[number]).css}"></span>`,
        ) +
        row(
          'emblem',
          t('Emblem'),
          cardParts.emblem,
          (x) =>
            `<svg viewBox="0 0 24 24"><path d="${(x as (typeof cardParts.emblem)[number]).path}"/></svg>`,
        ) +
        row(
          'title',
          t('Title'),
          cardParts.title,
          (x) => `<span class="title-face">${x.name}</span>`,
        );
    } else if (this.tab === 'records') {
      const records = new RecordStore();
      const rows = Object.values(levels)
        .flatMap((l) => (l.course ? [{ l, course: l.course }] : []))
        .map(({ l, course }) => {
          const best = records.load(l);
          const medal = best ? medalFor(best.ticks / TICK_RATE, course.medals) : null;
          return `<tr><td>${escapeHtml(l.name ?? l.id)}</td><td>${best ? formatTicks(best.ticks) : '–'}</td>
            <td>${medal ? `<span class="medal ${medal}">${medal}</span>` : '–'}</td>
            <td class="dim">${course.medals.gold} / ${course.medals.silver} / ${course.medals.bronze} s</td></tr>`;
        })
        .join('');
      this.body.innerHTML = `<table class="profile-table"><tr><th>${t('Course')}</th><th>${t('Best')}</th><th>${t('Medal')}</th><th>${t('Gold / Silver / Bronze')}</th></tr>${rows}</table>
        <p class="dim">${t('Best runs keep their ghost: race it on the course.')}</p>`;
    } else if (this.tab === 'stats') {
      const s = loadStats();
      const rows = (Object.keys(MODE_NAMES) as StatMode[])
        .map((m) => {
          const x = s.modes[m];
          const kd =
            x.deaths > 0 ? (x.kills / x.deaths).toFixed(2) : x.kills > 0 ? `${x.kills}.00` : '–';
          const rate = x.played > 0 ? `${Math.round((100 * x.won) / x.played)} %` : '–';
          return `<tr><td>${MODE_NAMES[m]}</td><td>${x.played}</td><td>${x.won}</td><td>${rate}</td><td>${x.kills}</td><td>${x.deaths}</td><td>${kd}</td><td>${x.bestStreak}</td></tr>`;
        })
        .join('');
      const history = s.history.length
        ? s.history
            .map(
              (
                h,
              ) => `<li class="${h.result}"><b>${h.result === 'win' ? t('Win') : h.result === 'draw' ? t('Draw') : t('Loss')}</b>
              <span>${MODE_NAMES[h.mode]} · ${escapeHtml(h.map)}</span><span>${escapeHtml(h.score)}</span>
              <span>${h.kills} / ${h.deaths}</span><small>${new Date(h.at).toLocaleDateString()}</small></li>`,
            )
            .join('')
        : `<li class="dim">${t('No matches yet.')}</li>`;
      this.body.innerHTML = `<table class="profile-table"><tr><th>${t('Mode')}</th><th>${t('Played')}</th><th>${t('Won')}</th><th>${t('Win rate')}</th><th>${t('Kills')}</th><th>${t('Deaths')}</th><th>K/D</th><th>${t('Best streak')}</th></tr>${rows}</table>
        <p class="dim">${t('Head shots: {a} · opponents defeated: {b}', { a: p.headshots, b: p.kills })}</p>
        <h3>${t('Last matches')}</h3><ul class="history">${history}</ul>`;
    } else {
      this.body.innerHTML = `<p>${t("Your progress is kept in this browser on this device. Clearing the browser's data or a private window loses it.")}</p>
        <p>${t("The file also holds your friend code's secret, so keep it private.")}</p>
        <p>${t('Save it as a file to keep a copy or to take it to another PC: level, XP, unlocks, card, stats, best times with ghosts and settings (clips stay out: download them as videos).')}</p>
        <div class="backup-actions"><button class="menu-button primary" data-click="export">${t('Save progress file')}</button>
        <button class="menu-button" data-click="import">${t('Load progress file')}</button></div>
        <p class="backup-note dim"></p>`;
    }
  }
}
