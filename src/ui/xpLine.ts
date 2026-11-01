import { levelFor, roundGain, type LevelInfo } from '../game/xp';
import { loadProfile } from '../game/profile';

function bar(info: LevelInfo): string {
  const pct = Math.round((info.into / info.need) * 100);
  return `<span class="xp-bar"><i style="width:${pct}%"></i></span>`;
}

/** Result screens (v2 M26): level, its bar and the XP this round brought. */
export function xpLineHtml(): string {
  const { gained, info, before } = roundGain();
  const up = info.level > before.level ? ' <em>Level up!</em>' : '';
  return `<div class="xp-line"><span class="xp-level">LV ${info.level}</span>${bar(info)}<b>+${gained} XP</b>${up}</div>`;
}

/** The menu badge: level and a thin bar, the numbers on hover. */
export function xpBadgeHtml(): string {
  const xp = loadProfile().xp;
  const info = levelFor(xp);
  return `<div class="xp-badge" title="${info.into} / ${info.need} XP to level ${info.level + 1}"><span class="xp-level">LV ${info.level}</span>${bar(info)}</div>`;
}

/** A short toast for modes without a result panel of their own (time trial, aim). */
export function showXpToast(parent: HTMLElement, gained: number): void {
  if (gained <= 0) return;
  const info = levelFor(loadProfile().xp);
  const before = levelFor(loadProfile().xp - gained);
  const el = document.createElement('div');
  el.className = 'xp-toast';
  const up = info.level > before.level ? ' <em>Level up!</em>' : '';
  el.innerHTML = `<span class="xp-level">LV ${info.level}</span>${bar(info)}<b>+${gained} XP</b>${up}`;
  parent.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}
