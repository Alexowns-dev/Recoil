import { TICK_RATE } from '../sim/config';
import { levels } from '../levels';
import { exportBackup, importBackup } from '../game/backup';
import { cardHtml, cardParts, unlockText, type CardPart } from '../game/cards';
import { cleanName, loadProfile, NAME_MAX, updateProfile, type Profile } from '../game/profile';
import { medalFor, RecordStore } from '../game/records';
import { loadStats, type StatMode } from '../game/stats';
import { partUnlocked, robotUnlocked, unlockFacts } from '../game/unlocks';
import { levelFor } from '../game/xp';
import { robotInfo, ROBOTS, type RobotId } from '../render/robots';
import { downloadBlob } from './download';
import { LOCK_ICON as LOCK } from './icons';
import { formatTicks } from './raceHud';
import { RobotPreview } from './robotPreview';
import type { MenuStage } from './menuStage';

type Tab = 'robot' | 'card' | 'records' | 'stats' | 'backup';
const TABS: [Tab, string][] = [
  ['robot', 'Robot'],
  ['card', 'Card'],
  ['records', 'Records'],
  ['stats', 'Stats'],
  ['backup', 'Backup'],
];
const MODE_NAMES: Record<StatMode, string> = {
  duel: 'Duel',
  brawl: 'Brawl',
  tdm: 'Team Deathmatch',
};

function hexColor(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`;
}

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
  private readonly preview: RobotPreview;
  private readonly canvas: HTMLCanvasElement;
  private tab: Tab = 'robot';
  private profile: Profile = loadProfile();

  constructor(
    parent: HTMLElement,
    private readonly onBack: () => void,
    makeStage: (canvas: HTMLCanvasElement) => MenuStage,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'menu-screen profile-menu';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="menu-panel wide profile-panel">
        <div class="set-header">
          <h2>Profile</h2>
          <button class="menu-button primary set-back" data-click="back">Back</button>
        </div>
        <div class="profile-head"></div>
        <nav class="profile-tabs">${TABS.map(([id, label]) => `<button class="chip" data-tab="${id}">${label}</button>`).join('')}</nav>
        <div class="profile-body"></div>
        <canvas class="robot-canvas"></canvas>
        <input class="backup-file" type="file" accept=".json,application/json" hidden>
      </div>`;
    parent.appendChild(this.root);
    this.head = this.root.querySelector('.profile-head') as HTMLDivElement;
    this.body = this.root.querySelector('.profile-body') as HTMLDivElement;
    this.canvas = this.root.querySelector('.robot-canvas') as HTMLCanvasElement;
    this.preview = new RobotPreview(
      makeStage(this.canvas),
      () => !this.root.hidden && this.tab === 'robot',
    );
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

  warm(): void {
    this.preview.warm(ROBOTS.find((r) => r.id === this.profile.robot)?.id ?? 'standard');
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on;
    if (!on) {
      this.preview.hide();
      return;
    }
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
    } else if (el.dataset.robot && !el.classList.contains('locked')) {
      this.profile = updateProfile((p) => (p.robot = el.dataset.robot as string));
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
    if (note) note.textContent = `Restored ${result} entries. Reloading…`;
    window.setTimeout(() => window.location.reload(), 700);
  }

  private render(): void {
    this.preview.hide();
    const p = this.profile;
    const facts = unlockFacts(p);
    const info = levelFor(p.xp);
    const pct = Math.round((info.into / info.need) * 100);
    this.head.innerHTML = `${cardHtml(p, info.level)}
      <div class="profile-who">
        <label>Name <input class="profile-name" maxlength="${NAME_MAX}" value="${escapeHtml(p.name)}" spellcheck="false"></label>
        <div class="profile-xp"><span>Level ${info.level}</span><span class="xp-bar"><i style="width:${pct}%"></i></span><small>${info.into} / ${info.need} XP</small></div>
      </div>`;
    this.root
      .querySelectorAll<HTMLElement>('[data-tab]')
      .forEach((b) => b.classList.toggle('active', b.dataset.tab === this.tab));
    // The canvas lives on: park it before the body is redrawn, then put it on the stage.
    this.body.before(this.canvas);
    if (this.tab === 'robot') {
      const shown = (robotUnlocked(p.robot, p) ? p.robot : 'standard') as RobotId;
      const info = robotInfo(shown);
      this.body.innerHTML = `<div class="robot-layout"><div class="robot-grid">${ROBOTS.map((r) => {
        const open = robotUnlocked(r.id, p);
        const on = shown === r.id;
        return `<button class="robot-card${on ? ' active' : ''}${open ? '' : ' locked'}" data-robot="${r.id}">
          <i style="background:${hexColor(r.glow)}"></i><b>${r.name}</b>
          <small>${on ? 'Equipped' : open ? '' : `${LOCK} Level ${r.level}`}</small></button>`;
      }).join('')}</div>
        <div class="robot-stage"><div class="stage-info"><b>${info.name}</b><small>${info.blurb}</small></div></div></div>`;
      (this.body.querySelector('.robot-stage') as HTMLElement).prepend(this.canvas);
      this.preview.show(shown);
    } else if (this.tab === 'card') {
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
          'Background',
          cardParts.background,
          (x) =>
            `<span class="swatch" style="background:${(x as (typeof cardParts.background)[number]).css}"></span>`,
        ) +
        row(
          'emblem',
          'Emblem',
          cardParts.emblem,
          (x) =>
            `<svg viewBox="0 0 24 24"><path d="${(x as (typeof cardParts.emblem)[number]).path}"/></svg>`,
        ) +
        row('title', 'Title', cardParts.title, (x) => `<span class="title-face">${x.name}</span>`);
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
      this.body.innerHTML = `<table class="profile-table"><tr><th>Course</th><th>Best</th><th>Medal</th><th>Gold / Silver / Bronze</th></tr>${rows}</table>
        <p class="dim">Best runs keep their ghost: race it on the course.</p>`;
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
              ) => `<li class="${h.result}"><b>${h.result === 'win' ? 'Win' : h.result === 'draw' ? 'Draw' : 'Loss'}</b>
              <span>${MODE_NAMES[h.mode]} · ${escapeHtml(h.map)}</span><span>${escapeHtml(h.score)}</span>
              <span>${h.kills} / ${h.deaths}</span><small>${new Date(h.at).toLocaleDateString()}</small></li>`,
            )
            .join('')
        : '<li class="dim">No matches yet.</li>';
      this.body.innerHTML = `<table class="profile-table"><tr><th>Mode</th><th>Played</th><th>Won</th><th>Win rate</th><th>Kills</th><th>Deaths</th><th>K/D</th><th>Best streak</th></tr>${rows}</table>
        <p class="dim">Head shots: ${p.headshots} · opponents defeated: ${p.kills}</p>
        <h3>Last matches</h3><ul class="history">${history}</ul>`;
    } else {
      this.body.innerHTML = `<p>Your progress is kept in this browser on this device. Clearing the browser's data or a private window loses it.</p>
        <p>The file also holds your friend code's secret, so keep it private.</p>
        <p>Save it as a file to keep a copy or to take it to another PC: level, XP, unlocks, card, stats, best times with ghosts and settings (clips stay out: download them as videos).</p>
        <div class="backup-actions"><button class="menu-button primary" data-click="export">Save progress file</button>
        <button class="menu-button" data-click="import">Load progress file</button></div>
        <p class="backup-note dim"></p>`;
    }
  }
}
