import type { LevelDef } from '../sim/types';
import { TICK_RATE } from '../sim/config';
import { levels } from '../levels';
import { ARENAS, footprint } from '../levels/arenas';
import { playground } from '../levels/playground';
import { medalFor, type RecordStore } from '../game/records';
import { formatTicks } from './raceHud';
import { t } from '../i18n/i18n';

/**
 * Pieces of the main menu's markup (v2 M27): the map tiles, the mode cards, the practice
 * list and the online row. The menu itself (state, pickers, preview) is in mainMenu.ts.
 */

export const RANDOM = 'random';
export const MODES = ['duel', 'brawl', 'tdm', 'royale', 'practice'] as const;
export type MenuMode = (typeof MODES)[number];

/** Map card accent per arena mood. */
export const MOOD_COLORS: Record<string, string> = {
  Noon: '#ffc94a',
  Sunset: '#ff8a4a',
  Dusk: '#8aa4ff',
  Haze: '#9fc0d0',
  Morning: '#5fd0c4',
};

export const ONLINE_ROW = `
  <button class="menu-row online-row online-entry" data-click="online">
    <span class="menu-row-text"><b>${t('Play with a friend')}</b><small>${t('Private online duel · create or join')}</small></span>
    <span class="menu-chevron" aria-hidden="true">↗</span>
  </button>`;

function courseMeta(level: LevelDef, records: RecordStore): string {
  const course = level.course;
  if (!course) return '';
  const best = records.load(level);
  const gold = t('gold {s} s', { s: course.medals.gold });
  if (!best) return `${t('Time trial')} · ${t('no time yet')} · ${gold}`;
  const medal = medalFor(best.ticks / TICK_RATE, course.medals);
  const badge = medal ? ` <span class="medal-badge ${medal}">${t(medal)}</span>` : '';
  return `${t('Time trial')} · ${t('best {time}', { time: formatTicks(best.ticks) })}${badge} · ${gold}`;
}

export function title(level: string): string {
  return t(`${level.charAt(0).toUpperCase()}${level.slice(1)}`);
}

export function arenaCards(thumbs: ReadonlyMap<string, string>): string {
  const bySize = ARENAS.map((a) => {
    const [w, d] = footprint(a.level);
    return { a, w, d, area: w * d };
  }).sort((left, right) => left.area - right.area);
  const cards = bySize.map(({ a, w, d }) => {
    const mood = MOOD_COLORS[a.mood] ?? '#ffc94a';
    return `<button class="arena-card" data-arena="${a.level.id}" data-modes="${a.modes.join(' ')}" style="--mood:${mood}">
        <img alt="" class="loading" src="${thumbs.get(a.level.id) ?? ''}">
        <b>${a.name}</b><small>${t(a.size)} · ${w}×${d} m · ${t(a.mood)}</small>
      </button>`;
  });
  // The Battle Royale island (v4 M36): its own card, only in that mode.
  cards.push(`<button class="arena-card" data-arena="royale" data-modes="royale" style="--mood:#c58cff">
        <img alt="" class="loading" src="${thumbs.get('royale') ?? ''}">
        <b>Halcyon Isle</b><small>${t('Island · 650×650 m · 21 places')}</small>
      </button>`);
  cards.push(`<button class="arena-card random" data-arena="${RANDOM}" data-modes="duel brawl tdm" style="--mood:#c9c2b2">
      <span class="random-mark">?</span>
      <b>${t('Random')}</b><small>${t('A different arena each time')}</small>
    </button>`);
  return cards.join('');
}

/** The game modes: a row of buttons on the Play page (until 2026-11-14 in a picker). */
export const MODE_CARDS: readonly {
  mode: MenuMode;
  name: string;
  /** The label in the mode row. */
  short: string;
  text: string;
  color: string;
}[] = [
  {
    mode: 'duel',
    name: t('Duel'),
    short: t('Duel'),
    text: t('1 vs 1 against a bot'),
    color: '#ffc94a',
  },
  {
    mode: 'brawl',
    name: t('Brawl'),
    short: t('Brawl'),
    text: t('Free for all · first to 20'),
    color: '#ff6a3d',
  },
  {
    mode: 'tdm',
    name: t('Team Deathmatch'),
    short: t('TDM'),
    text: t('Team Deathmatch · 4 vs 4 · first to 50'),
    color: '#5fb4ff',
  },
  {
    mode: 'royale',
    name: t('Battle Royale'),
    short: t('Royale'),
    text: t('You + 44 bots · last one standing'),
    color: '#c58cff',
  },
  {
    mode: 'practice',
    name: t('Practice'),
    short: t('Practice'),
    text: t('Playground · time trials · aim'),
    color: '#8fe07a',
  },
];

/** The mode row of the Play page: one small button per mode, its color under the chosen. */
export function modeSwitch(): string {
  return MODE_CARDS.map(
    (m) =>
      `<button class="mode-tab" data-mode="${m.mode}" style="--mode:${m.color}" title="${m.name}" aria-pressed="false">${m.short}</button>`,
  ).join('');
}

export function practicePane(records: RecordStore): string {
  const courses = Object.values(levels).filter((l) => l.course);
  return `
    <button class="menu-row link" data-level="${playground.id}">
      <span class="menu-row-text"><b>${t('Playground')}</b><small>${t('Free movement, recoil jumps, targets')}</small></span>
      <span class="menu-chevron">›</span>
    </button>
    ${courses
      .map(
        (l) => `<button class="menu-row link" data-level="${l.id}">
          <span class="menu-row-text"><b>${levelLabel(l)}</b><small>${courseMeta(l, records)}</small></span>
          <span class="menu-chevron">›</span>
        </button>`,
      )
      .join('')}
    <div class="menu-row">
      <div class="menu-row-text"><b>${t('Aim training')}</b><small>${t('30-second warm-up rounds')}</small></div>
      <div class="segmented">
        <button class="seg-button" data-level="aim-range" data-aim="flick">${t('Flick')}</button>
        <button class="seg-button" data-level="aim-range" data-aim="tracking">${t('Tracking')}</button>
      </div>
    </div>`;
}

/** Course names for the practice list. */
function levelLabel(level: LevelDef): string {
  return level.id === 'course-1' ? t('Course 1') : (level.name ?? level.id);
}
