import { t } from '../i18n/i18n';
/**
 * The loading screen in index.html (v3 M29 playtest: "the page goes white while it
 * loads"): dark from the first byte, it names the map and shows progress until the first
 * frame is drawn, then fades away.
 */
export function bootProgress(share: number, label?: string): void {
  const el = document.getElementById('boot');
  if (!el) return;
  // The page's own first word (index.html) in the player's language.
  const status = el.querySelector('.boot-status');
  if (status && status.textContent === 'Loading') status.textContent = t('Loading');
  el.style.setProperty('--boot-progress', String(Math.max(0, Math.min(1, share))));
  const text = el.querySelector('.boot-status');
  if (label && text) text.textContent = label;
}

/** Names what is loading, e.g. the map. */
export function bootTitle(title: string): void {
  const el = document.querySelector('#boot .boot-map');
  if (el) el.textContent = title;
}

/** The first frame is on screen: marks the time (load measurements) and fades out. */
export function bootDone(): void {
  performance.mark('recoil-first-frame');
  const el = document.getElementById('boot');
  if (!el || el.classList.contains('done')) return;
  bootProgress(1);
  el.classList.add('done');
  window.setTimeout(() => el.remove(), 450);
}
