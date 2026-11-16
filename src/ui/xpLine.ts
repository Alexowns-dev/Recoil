import { t } from '../i18n/i18n';
import { levelFor, roundGain, type LevelInfo } from '../game/xp';
import { loadProfile } from '../game/profile';
import { boltsGained } from '../game/economy/wallet';
import { roundSteps } from '../game/economy/rewards';
import { BOLT_ICON } from './icons';

function bar(info: LevelInfo): string {
  const pct = Math.round((info.into / info.need) * 100);
  return `<span class="xp-bar"><i style="width:${pct}%"></i></span>`;
}

/** Bolts this round brought and each contract step it finished (locker milestone). */
function boltsHtml(): string {
  const bolts = boltsGained();
  const steps = roundSteps
    .map(
      (c) =>
        `<li>${t('{line} {a}/{b} done', { line: t(c.line.title), a: c.index, b: c.line.steps.length })} · +${c.step.bolts}</li>`,
    )
    .join('');
  if (bolts <= 0 && !steps) return '';
  return `<div class="bolt-line"><b>${BOLT_ICON} +${bolts} Bolts</b>${steps ? `<ul>${steps}</ul>` : ''}</div>`;
}

/** Result screens (v2 M26): level, its bar and the XP and Bolts this round brought. */
export function xpLineHtml(): string {
  const { gained, info, before } = roundGain();
  const up = info.level > before.level ? ` <em>${t('Level up!')}</em>` : '';
  return `<div class="xp-line"><span class="xp-level">LV ${info.level}</span>${bar(info)}<b>+${gained} XP</b>${up}</div>${boltsHtml()}`;
}

/** The menu badge: level and a thin bar, the numbers on hover. */
export function xpBadgeHtml(): string {
  const xp = loadProfile().xp;
  const info = levelFor(xp);
  return `<div class="xp-badge" title="${t('{a} / {b} XP to level {n}', { a: info.into, b: info.need, n: info.level + 1 })}"><span class="xp-level">LV ${info.level}</span>${bar(info)}</div>`;
}

/** A short toast for modes without a result panel of their own (time trial, aim). */
export function showXpToast(parent: HTMLElement, gained: number): void {
  if (gained <= 0) return;
  const info = levelFor(loadProfile().xp);
  const before = levelFor(loadProfile().xp - gained);
  const el = document.createElement('div');
  el.className = 'xp-toast';
  const up = info.level > before.level ? ` <em>${t('Level up!')}</em>` : '';
  const bolts = boltsGained();
  const b = bolts > 0 ? `<b class="bolt-tag">${BOLT_ICON} +${bolts}</b>` : '';
  el.innerHTML = `<span class="xp-level">LV ${info.level}</span>${bar(info)}<b>+${gained} XP</b>${b}${up}`;
  parent.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

/** A toast in a match: Bolts of a finished match (Battle Royale) or a finished contract step. */
export function showRewardToast(parent: HTMLElement, html: string): void {
  const el = document.createElement('div');
  el.className = 'reward-toast';
  el.innerHTML = html;
  parent.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}
