import type { Profile } from './profile';
import { t } from '../i18n/i18n';

/** What unlocks a card part, checked against the profile and the player's level. */
export interface Unlock {
  level?: number;
  kills?: number;
  headshots?: number;
  duelWins?: number;
  insane?: boolean;
  goldMedals?: number;
}

export interface CardPart {
  id: string;
  name: string;
  unlock: Unlock;
}

export interface CardBackground extends CardPart {
  /** CSS background of the card. */
  css: string;
}

export interface CardEmblem extends CardPart {
  /** SVG path in a 24 x 24 box. */
  path: string;
}

export const BACKGROUNDS: readonly CardBackground[] = [
  { id: 'dusk', name: t('Dusk'), unlock: {}, css: 'linear-gradient(120deg, #3b2a4f, #c46a4a)' },
  { id: 'noon', name: t('Noon'), unlock: {}, css: 'linear-gradient(120deg, #2f6d9a, #e8c98a)' },
  {
    id: 'ember',
    name: t('Ember'),
    unlock: { level: 3 },
    css: 'linear-gradient(120deg, #2a0f0a, #d2451e 60%, #ffb347)',
  },
  {
    id: 'ocean',
    name: t('Deep Sea'),
    unlock: { level: 6 },
    css: 'linear-gradient(120deg, #06243b, #0f7a8a 70%, #7ff5dc)',
  },
  {
    id: 'forest',
    name: t('Overgrown'),
    unlock: { kills: 100 },
    css: 'linear-gradient(120deg, #13261a, #3f7a3a 65%, #c9e27a)',
  },
  {
    id: 'aurora',
    name: t('Aurora'),
    unlock: { level: 12 },
    css: 'linear-gradient(110deg, #0b1030, #3a2f8f 40%, #2fd1a8 75%, #e6ff9a)',
  },
  {
    id: 'gold',
    name: t('Insane Gold'),
    unlock: { insane: true },
    css: 'linear-gradient(120deg, #3a2608, #c8901e 45%, #fff1b0 60%, #b87a12)',
  },
  {
    id: 'neon',
    name: t('Neon'),
    unlock: { level: 25 },
    css: 'linear-gradient(120deg, #12001f, #ff2bd6 50%, #19f0ff)',
  },
];

export const EMBLEMS: readonly CardEmblem[] = [
  { id: 'bolt', name: t('Bolt'), unlock: {}, path: 'M13 2 4 14h6l-1 8 9-12h-6z' },
  {
    id: 'star',
    name: t('Star'),
    unlock: {},
    path: 'm12 2 3 7 7 .5-5.5 4.5 2 7-6.5-4-6.5 4 2-7L2 9.5 9 9z',
  },
  {
    id: 'cross',
    name: t('Crosshair'),
    unlock: { level: 2 },
    path: 'M11 2h2v5h-2zm0 15h2v5h-2zM2 11h5v2H2zm15 0h5v2h-5zm-5-3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  },
  {
    id: 'crown',
    name: t('Crown'),
    unlock: { level: 8 },
    path: 'M3 7l4.5 4L12 4l4.5 7L21 7l-2 11H5zm2 12h14v2H5z',
  },
  {
    id: 'flame',
    name: t('Flame'),
    unlock: { headshots: 50 },
    path: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-7 0 2 1 3 2 3 0-3-1-5 1-8z',
  },
  {
    id: 'wing',
    name: t('Wing'),
    unlock: { level: 15 },
    path: 'M2 6c6 0 11 2 14 6 2-2 4-2 6-2-2 3-4 5-7 6-3 1-7 1-11-1 3 0 5-1 6-2-3 0-6-2-8-7z',
  },
  {
    id: 'medal',
    name: t('Gold Medal'),
    unlock: { goldMedals: 1 },
    path: 'M7 2h4l1 5 1-5h4l-3 8a6 6 0 1 1-4 0zm5 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  },
  {
    id: 'mask',
    name: t('Mask'),
    unlock: { kills: 500 },
    path: 'M12 3c5 0 9 2 9 7 0 6-4 11-9 11S3 16 3 10c0-5 4-7 9-7zm-5 6 3 2-3 1zm10 0-3 2 3 1z',
  },
];

export const TITLES: readonly CardPart[] = [
  { id: 'rookie', name: t('Rookie'), unlock: {} },
  { id: 'jumper', name: t('Sky Diver'), unlock: { level: 4 } },
  { id: 'duelist', name: t('Duelist'), unlock: { duelWins: 10 } },
  { id: 'headhunter', name: t('Headhunter'), unlock: { headshots: 50 } },
  { id: 'runner', name: t('Gold Runner'), unlock: { goldMedals: 1 } },
  { id: 'slayer', name: t('Insane Slayer'), unlock: { insane: true } },
  { id: 'veteran', name: t('Veteran'), unlock: { level: 20 } },
  { id: 'legend', name: t('Untouchable'), unlock: { level: 30 } },
];

/** What the unlock checks need beyond the profile (the level; gold medals from records). */
export interface UnlockFacts {
  level: number;
  goldMedals: number;
}

export function isUnlocked(u: Unlock, p: Profile, f: UnlockFacts): boolean {
  const duelWins = p.wins.easy + p.wins.medium + p.wins.hard + p.wins.insane;
  return (
    f.level >= (u.level ?? 0) &&
    p.kills >= (u.kills ?? 0) &&
    p.headshots >= (u.headshots ?? 0) &&
    duelWins >= (u.duelWins ?? 0) &&
    (!u.insane || p.wins.insane > 0) &&
    f.goldMedals >= (u.goldMedals ?? 0)
  );
}

/** "Level 12", "100 kills", ... */
export function unlockText(u: Unlock): string {
  if (u.level) return t('Level {n}', { n: u.level });
  if (u.kills) return t('{n} kills', { n: u.kills });
  if (u.headshots) return t('{n} head shots', { n: u.headshots });
  if (u.duelWins) return t('{n} duel wins', { n: u.duelWins });
  if (u.insane) return t('Beat an Insane bot');
  if (u.goldMedals) return t('A gold medal');
  return '';
}

function find<T extends CardPart>(list: readonly T[], id: string): T {
  return list.find((x) => x.id === id) ?? (list[0] as T);
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** The player card as HTML (menu badge, profile, result screens). */
export function cardHtml(p: Profile, level: number, size: 'small' | 'large' = 'large'): string {
  const bg = find(BACKGROUNDS, p.card.background);
  const emblem = find(EMBLEMS, p.card.emblem);
  const title = find(TITLES, p.card.title);
  return `<div class="player-card ${size}" style="background:${bg.css}">
    <svg class="card-emblem" viewBox="0 0 24 24"><path d="${emblem.path}"/></svg>
    <div class="card-text"><b>${escapeHtml(p.name)}</b><small>${escapeHtml(title.name)}</small></div>
    <span class="card-level">${level}</span>
  </div>`;
}

export const cardParts = { background: BACKGROUNDS, emblem: EMBLEMS, title: TITLES } as const;
export { find as findCardPart };
